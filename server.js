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
    init: () => pool.query(fs.readFileSync(path.join(__dirname, "schema.sql"), "utf8")),
    byEmail: async e => (await q("SELECT * FROM users WHERE email=?", [e]))[0],
    byId: async i => (await q("SELECT * FROM users WHERE id=?", [i]))[0],
    add: async u => { const r = await q("INSERT INTO users(email,pw,nom,prenom,age,state) VALUES(?,?,?,?,?,?)", [u.email, u.pw, u.nom, u.prenom, u.age, "{}"]); return { ...u, id: r.insertId, state: {} }; },
    save: (id, s) => pool.query("UPDATE users SET state=? WHERE id=?", [JSON.stringify(s), id])
  };
} else {
  const F = path.join(__dirname, "data.json");
  let D = { n: 0, users: [] };
  try { D = JSON.parse(fs.readFileSync(F, "utf8")); } catch (e) {}
  const flush = () => fs.writeFileSync(F, JSON.stringify(D));
  db = {
    init: async () => {},
    byEmail: async e => D.users.find(u => u.email === e),
    byId: async i => D.users.find(u => u.id === i),
    add: async u => { const r = { ...u, id: ++D.n, state: {} }; D.users.push(r); flush(); return r; },
    save: async (id, s) => { D.users.find(u => u.id === id).state = s; flush(); }
  };
}

// ---------- Sécurité : mots de passe (scrypt) et session (cookie signé) ----------
const sign = p => crypto.createHmac("sha256", SECRET).update(p).digest("base64url");
const token = id => { const p = Buffer.from(JSON.stringify({ id, exp: Date.now() + 30 * 864e5 })).toString("base64url"); return p + "." + sign(p); };
function who(req) {
  const m = /(?:^|; )sid=([^;]+)/.exec(req.headers.cookie || "");
  if (!m) return null;
  const [p, s] = m[1].split(".");
  if (!p || !s) return null;
  const a = Buffer.from(sign(p)), b = Buffer.from(s);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try { const d = JSON.parse(Buffer.from(p, "base64url")); return d.exp > Date.now() ? d.id : null; } catch (e) { return null; }
}
const hash = pw => { const s = crypto.randomBytes(16).toString("hex"); return s + ":" + crypto.scryptSync(pw, s, 64).toString("hex"); };
const check = (pw, h) => { const [s, k] = h.split(":"), a = crypto.scryptSync(pw, s, 64), b = Buffer.from(k, "hex"); return a.length === b.length && crypto.timingSafeEqual(a, b); };
const cookie = (req, v, age) => `sid=${v}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${age}${req.headers["x-forwarded-proto"] === "https" ? "; Secure" : ""}`;
const tries = new Map();
const limited = ip => { const n = Date.now(), t = (tries.get(ip) || []).filter(x => n - x < 9e5); t.push(n); tries.set(ip, t); return t.length > 15; };

const send = (res, code, obj, h = {}) => { res.writeHead(code, { "Content-Type": "application/json", ...h }); res.end(JSON.stringify(obj)); };
const body = req => new Promise((ok, ko) => {
  let d = "";
  req.on("data", c => { d += c; if (d.length > 1e6) { ko(new Error("trop gros")); req.destroy(); } });
  req.on("end", () => { try { ok(JSON.parse(d || "{}")); } catch (e) { ko(e); } });
});
const prof = u => ({ uid: u.id, prenom: u.prenom, nom: u.nom, age: u.age, state: typeof u.state === "string" ? JSON.parse(u.state) : (u.state || {}) });

const server = http.createServer(async (req, res) => {
  try {
    if (req.headers["x-forwarded-proto"] === "http") { res.writeHead(301, { Location: "https://" + req.headers.host + req.url }); return res.end(); }
    const p = new URL(req.url, "http://x").pathname;
    if (p.startsWith("/api/")) {
      const ip = String(req.headers["x-forwarded-for"] || req.socket.remoteAddress || "").split(",")[0].trim();
      if (req.method === "POST" && p === "/api/signup") {
        if (limited(ip)) return send(res, 429, { error: "Trop de tentatives, réessaie dans quelques minutes." });
        const d = await body(req), email = String(d.email || "").trim().toLowerCase(), age = parseInt(d.age, 10), pw = String(d.password || "");
        const prenom = String(d.prenom || "").trim().slice(0, 60), nom = String(d.nom || "").trim().slice(0, 60);
        if (!prenom || !nom) return send(res, 400, { error: "Indique ton prénom et ton nom." });
        if (!(age >= 13 && age <= 120)) return send(res, 400, { error: "L’âge doit être compris entre 13 et 120 ans." });
        if (!/^\S+@\S+\.\S+$/.test(email)) return send(res, 400, { error: "Adresse e-mail invalide." });
        if (pw.length < 8) return send(res, 400, { error: "Le mot de passe doit contenir au moins 8 caractères." });
        if (await db.byEmail(email)) return send(res, 409, { error: "Un compte existe déjà avec cet e-mail." });
        const u = await db.add({ email, pw: hash(pw), nom, prenom, age });
        return send(res, 200, prof(u), { "Set-Cookie": cookie(req, token(u.id), 2592000) });
      }
      if (req.method === "POST" && p === "/api/login") {
        if (limited(ip)) return send(res, 429, { error: "Trop de tentatives, réessaie dans quelques minutes." });
        const d = await body(req), u = await db.byEmail(String(d.email || "").trim().toLowerCase());
        if (!u || !check(String(d.password || ""), u.pw)) return send(res, 401, { error: "E-mail ou mot de passe incorrect." });
        return send(res, 200, prof(u), { "Set-Cookie": cookie(req, token(u.id), 2592000) });
      }
      if (req.method === "POST" && p === "/api/logout") return send(res, 200, { ok: true }, { "Set-Cookie": cookie(req, "", 0) });
      const id = who(req);
      if (!id) return send(res, 401, { error: "Non connecté." });
      if (req.method === "GET" && p === "/api/me") {
        const u = await db.byId(id);
        return u ? send(res, 200, prof(u)) : send(res, 401, { error: "Non connecté." });
      }
      if (req.method === "PUT" && p === "/api/state") {
        const d = await body(req);
        if (!d || typeof d.cap !== "number" || !Array.isArray(d.needs) || !Array.isArray(d.tontines)) return send(res, 400, { error: "Données invalides." });
        await db.save(id, d);
        return send(res, 200, { ok: true });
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
