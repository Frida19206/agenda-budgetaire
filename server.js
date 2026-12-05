const http = require("http"), fs = require("fs"), path = require("path"), crypto = require("crypto");
const PORT = process.env.PORT || 3000;
const SECRET = process.env.SECRET || "dev-only-change-me";
const PUB = path.join(__dirname, "public");
const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".webmanifest": "application/manifest+json", ".png": "image/png", ".svg": "image/svg+xml" };

// ---------- Base de données : TiDB (MySQL) si DB_HOST existe, sinon fichier data.json (développement) ----------
let db;
if (process.env.DB_HOST) {
  const mysql = require("mysql2/promise");
  const pool = mysql.createPool({
    host: process.env.DB_HOST, port: +process.env.DB_PORT || 4000,
    user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: process.env.DB_NAME || "test",
    ssl: process.env.DB_SSL === "off" ? undefined : { minVersion: "TLSv1.2", rejectUnauthorized: true },
    waitForConnections: true, connectionLimit: 5, enableKeepAlive: true
  });
  const q = async (sql, args) => (await pool.query(sql, args))[0];
  db = {
    init: async () => {
      const sql = fs.readFileSync(path.join(__dirname, "schema.sql"), "utf8").split(";").map(x => x.trim()).filter(Boolean);
      for (const st of sql) await pool.query(st);
    },
    byEmail: async e => (await q("SELECT * FROM users WHERE email=?", [e]))[0],
    byId: async i => (await q("SELECT * FROM users WHERE id=?", [i]))[0],
    add: async u => { const r = await q("INSERT INTO users(email,pw,nom,prenom,age,state) VALUES(?,?,?,?,?,?)", [u.email, u.pw, u.nom, u.prenom, u.age, "{}"]); return { ...u, id: r.insertId, state: {} }; },
    save: (id, s) => pool.query("UPDATE users SET state=? WHERE id=?", [JSON.stringify(s), id]),
    setPw: (id, pw) => pool.query("UPDATE users SET pw=? WHERE id=?", [pw, id]),
    del: async id => { await pool.query("DELETE FROM resets WHERE uid=?", [id]); await pool.query("DELETE FROM users WHERE id=?", [id]); },
    addReset: async (uid, h, exp) => { await pool.query("DELETE FROM resets WHERE exp<?", [Date.now()]); await pool.query("INSERT INTO resets(h,uid,exp) VALUES(?,?,?)", [h, uid, exp]); },
    takeReset: async h => {
      const r = (await q("SELECT * FROM resets WHERE h=?", [h]))[0];
      if (!r) return null;
      const [d] = await pool.query("DELETE FROM resets WHERE h=?", [h]);
      return d.affectedRows === 1 ? { uid: Number(r.uid), exp: Number(r.exp) } : null;
    }
  };
} else {
  const F = path.join(__dirname, "data.json");
  let D = { n: 0, users: [], resets: [] };
  try { D = { resets: [], ...JSON.parse(fs.readFileSync(F, "utf8")) }; } catch (e) {}
  const flush = () => fs.writeFileSync(F, JSON.stringify(D));
  db = {
    init: async () => {},
    byEmail: async e => D.users.find(u => u.email === e),
    byId: async i => D.users.find(u => u.id === i),
    add: async u => { const r = { ...u, id: ++D.n, state: {} }; D.users.push(r); flush(); return r; },
    save: async (id, s) => { D.users.find(u => u.id === id).state = s; flush(); },
    setPw: async (id, pw) => { D.users.find(u => u.id === id).pw = pw; flush(); },
    del: async id => { D.users = D.users.filter(u => u.id !== id); D.resets = D.resets.filter(r => r.uid !== id); flush(); },
    addReset: async (uid, h, exp) => { D.resets = D.resets.filter(r => r.exp > Date.now()); D.resets.push({ h, uid, exp }); flush(); },
    takeReset: async h => { const i = D.resets.findIndex(r => r.h === h); if (i < 0) return null; const r = D.resets.splice(i, 1)[0]; flush(); return { uid: r.uid, exp: r.exp }; }
  };
}

// ---------- Sécurité : mots de passe (scrypt) et session (cookie signé, lié au mot de passe) ----------
const sha = s => crypto.createHash("sha256").update(s).digest("hex");
const ver = pw => sha(pw).slice(0, 12);
const sign = p => crypto.createHmac("sha256", SECRET).update(p).digest("base64url");
const token = u => { const p = Buffer.from(JSON.stringify({ id: u.id, v: ver(u.pw), exp: Date.now() + 30 * 864e5 })).toString("base64url"); return p + "." + sign(p); };
function who(req) {
  const m = /(?:^|; )sid=([^;]+)/.exec(req.headers.cookie || "");
  if (!m) return null;
  const [p, s] = m[1].split(".");
  if (!p || !s) return null;
  const a = Buffer.from(sign(p)), b = Buffer.from(s);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try { const d = JSON.parse(Buffer.from(p, "base64url")); return d.exp > Date.now() ? d : null; } catch (e) { return null; }
}
const hash = pw => { const s = crypto.randomBytes(16).toString("hex"); return s + ":" + crypto.scryptSync(pw, s, 64).toString("hex"); };
const check = (pw, h) => { const [s, k] = h.split(":"), a = crypto.scryptSync(pw, s, 64), b = Buffer.from(k, "hex"); return a.length === b.length && crypto.timingSafeEqual(a, b); };
const cookie = (req, v, age) => `sid=${v}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${age}${req.headers["x-forwarded-proto"] === "https" ? "; Secure" : ""}`;
const tries = new Map();
const limited = ip => { const n = Date.now(), t = (tries.get(ip) || []).filter(x => n - x < 9e5); t.push(n); tries.set(ip, t); return t.length > 15; };

// ---------- E-mail (Brevo) : réinitialisation du mot de passe ----------
async function mail(to, subject, html, devText) {
  if (!process.env.BREVO_API_KEY || !process.env.MAIL_FROM) {
    console.log("[e-mail non configuré] " + subject + " pour " + to);
    if (process.env.DEV_LOG_MAIL === "1") console.log("[DEV] " + devText);
    return false;
  }
  const r = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": process.env.BREVO_API_KEY, "Content-Type": "application/json", accept: "application/json" },
    body: JSON.stringify({ sender: { name: process.env.MAIL_NAME || "Agenda budgétaire", email: process.env.MAIL_FROM }, to: [{ email: to }], subject, htmlContent: html })
  });
  if (!r.ok) { console.error("Échec de l’envoi d’e-mail :", r.status, await r.text()); return false; }
  return true;
}
const baseUrl = req => process.env.APP_URL || ((req.headers["x-forwarded-proto"] || "http") + "://" + req.headers.host);

const send = (res, code, obj, h = {}) => { res.writeHead(code, { "Content-Type": "application/json", ...h }); res.end(JSON.stringify(obj)); };
const body = req => new Promise((ok, ko) => {
  let d = "";
  req.on("data", c => { d += c; if (d.length > 1e6) { ko(new Error("trop gros")); req.destroy(); } });
  req.on("end", () => { try { ok(JSON.parse(d || "{}")); } catch (e) { ko(e); } });
});
const prof = u => ({ uid: u.id, prenom: u.prenom, nom: u.nom, age: u.age, state: typeof u.state === "string" ? JSON.parse(u.state) : (u.state || {}) });
const NON = { error: "Non connecté." };

const server = http.createServer(async (req, res) => {
  try {
    if (req.headers["x-forwarded-proto"] === "http") { res.writeHead(301, { Location: "https://" + req.headers.host + req.url }); return res.end(); }
    const p = new URL(req.url, "http://x").pathname;
    if (p.startsWith("/api/")) {
      const ip = String(req.headers["x-forwarded-for"] || req.socket.remoteAddress || "").split(",")[0].trim();
      const M = req.method;
      if (M === "POST" && p === "/api/signup") {
        if (limited(ip)) return send(res, 429, { error: "Trop de tentatives, réessaie dans quelques minutes." });
        const d = await body(req), email = String(d.email || "").trim().toLowerCase(), age = parseInt(d.age, 10), pw = String(d.password || "");
        const prenom = String(d.prenom || "").trim().slice(0, 60), nom = String(d.nom || "").trim().slice(0, 60);
        if (!prenom || !nom) return send(res, 400, { error: "Indique ton prénom et ton nom." });
        if (!(age >= 13 && age <= 120)) return send(res, 400, { error: "L’âge doit être compris entre 13 et 120 ans." });
        if (!/^\S+@\S+\.\S+$/.test(email)) return send(res, 400, { error: "Adresse e-mail invalide." });
        if (pw.length < 8) return send(res, 400, { error: "Le mot de passe doit contenir au moins 8 caractères." });
        if (await db.byEmail(email)) return send(res, 409, { error: "Un compte existe déjà avec cet e-mail." });
        const u = await db.add({ email, pw: hash(pw), nom, prenom, age });
        return send(res, 200, prof(u), { "Set-Cookie": cookie(req, token(u), 2592000) });
      }
      if (M === "POST" && p === "/api/login") {
        if (limited(ip)) return send(res, 429, { error: "Trop de tentatives, réessaie dans quelques minutes." });
        const d = await body(req), u = await db.byEmail(String(d.email || "").trim().toLowerCase());
        if (!u || !check(String(d.password || ""), u.pw)) return send(res, 401, { error: "E-mail ou mot de passe incorrect." });
        return send(res, 200, prof(u), { "Set-Cookie": cookie(req, token(u), 2592000) });
      }
      if (M === "POST" && p === "/api/logout") return send(res, 200, { ok: true }, { "Set-Cookie": cookie(req, "", 0) });
      if (M === "POST" && p === "/api/reset-request") {
        if (limited(ip)) return send(res, 429, { error: "Trop de tentatives, réessaie dans quelques minutes." });
        const d = await body(req), u = await db.byEmail(String(d.email || "").trim().toLowerCase());
        if (u) {
          const t = crypto.randomBytes(32).toString("hex"), link = baseUrl(req) + "/reinitialiser?token=" + t;
          await db.addReset(u.id, sha(t), Date.now() + 36e5);
          await mail(u.email, "Réinitialise ton mot de passe",
            `<p>Bonjour ${String(u.prenom).replace(/[<>&"]/g, "")},</p><p>Pour choisir un nouveau mot de passe, clique sur ce lien (valable 1 heure) :</p><p><a href="${link}">${link}</a></p><p>Si tu n’as rien demandé, ignore ce message : ton mot de passe ne change pas.</p>`, link);
        }
        return send(res, 200, { ok: true }); // même réponse, que le compte existe ou non
      }
      if (M === "POST" && p === "/api/reset") {
        if (limited(ip)) return send(res, 429, { error: "Trop de tentatives, réessaie dans quelques minutes." });
        const d = await body(req), pw = String(d.password || "");
        if (pw.length < 8) return send(res, 400, { error: "Le mot de passe doit contenir au moins 8 caractères." });
        const r = await db.takeReset(sha(String(d.token || "")));
        if (!r || r.exp < Date.now()) return send(res, 400, { error: "Ce lien n’est plus valable. Demande-en un nouveau." });
        await db.setPw(r.uid, hash(pw));
        return send(res, 200, { ok: true });
      }
      // ----- à partir d’ici : il faut être connecté (et la session doit correspondre au mot de passe actuel) -----
      const s = who(req), u = s && await db.byId(s.id);
      if (!u || ver(u.pw) !== s.v) return send(res, 401, NON);
      if (M === "GET" && p === "/api/me") return send(res, 200, prof(u));
      if (M === "PUT" && p === "/api/state") {
        const d = await body(req);
        if (!d || typeof d.cap !== "number" || !Array.isArray(d.needs) || !Array.isArray(d.tontines)) return send(res, 400, { error: "Données invalides." });
        await db.save(u.id, d);
        return send(res, 200, { ok: true });
      }
      if (M === "POST" && p === "/api/password") {
        if (limited(ip)) return send(res, 429, { error: "Trop de tentatives, réessaie dans quelques minutes." });
        const d = await body(req), nw = String(d.nw || "");
        if (!check(String(d.old || ""), u.pw)) return send(res, 403, { error: "Le mot de passe actuel est incorrect." });
        if (nw.length < 8) return send(res, 400, { error: "Le nouveau mot de passe doit contenir au moins 8 caractères." });
        const h = hash(nw);
        await db.setPw(u.id, h);
        return send(res, 200, { ok: true }, { "Set-Cookie": cookie(req, token({ id: u.id, pw: h }), 2592000) });
      }
      if (M === "DELETE" && p === "/api/account") {
        if (limited(ip)) return send(res, 429, { error: "Trop de tentatives, réessaie dans quelques minutes." });
        const d = await body(req);
        if (!check(String(d.pw || ""), u.pw)) return send(res, 403, { error: "Mot de passe incorrect." });
        await db.del(u.id);
        return send(res, 200, { ok: true }, { "Set-Cookie": cookie(req, "", 0) });
      }
      return send(res, 404, { error: "Introuvable." });
    }
    // Pages statiques : / -> index.html, /connexion -> connexion.html, /app -> app.html
    let f = decodeURIComponent(p);
    if (f.endsWith("/")) f += "index";
    if (!path.extname(f)) f += ".html";
    const fp = path.join(PUB, f);
    if (!fp.startsWith(PUB + path.sep) || !fs.existsSync(fp) || !fs.statSync(fp).isFile()) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      return res.end("Page introuvable");
    }
    const nc = /sw\.js$|\.webmanifest$/.test(fp), https = req.headers["x-forwarded-proto"] === "https";
    res.writeHead(200, { "Content-Type": TYPES[path.extname(fp)] || "application/octet-stream", "X-Content-Type-Options": "nosniff", ...(nc ? { "Cache-Control": "no-cache" } : {}), ...(https ? { "Strict-Transport-Security": "max-age=31536000" } : {}) });
    fs.createReadStream(fp).pipe(res);
  } catch (e) {
    console.error(e);
    if (!res.headersSent) send(res, e.code === "ER_DUP_ENTRY" ? 409 : 500, { error: e.code === "ER_DUP_ENTRY" ? "Un compte existe déjà avec cet e-mail." : "Erreur du serveur." });
  }
});

db.init().then(() => server.listen(PORT, () => console.log("Agenda budgétaire sur le port " + PORT)))
  .catch(e => { console.error("Base de données inaccessible :", e.message); process.exit(1); });
