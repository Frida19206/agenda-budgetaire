// Fonctions avancées : historique complet, opérations automatiques, objectifs, plafonds, tontines de groupe, compte, guide.
// Ce fichier utilise les variables de l’appli (S, render, save, toast, fmt, esc, uid, today, pm, md, rec, avail, U).
const CATS = ["Alimentation", "Transport", "Santé", "Logement", "Famille", "Autre"];
const catOpts = (sel, extra) => [...new Set([...CATS, ...(extra ? [extra] : [])])].map(c => `<option${c === sel ? " selected" : ""}>${esc(c)}</option>`).join("");
const sgn = v => (v > 0 ? "+" : "") + fmt(v);
const fdate = (d, y) => new Date(d).toLocaleDateString("fr-FR", y ? { day: "numeric", month: "short", year: "numeric" } : { day: "numeric", month: "short" });
const dlg = id => { let d = document.getElementById(id); if (!d) { d = document.createElement("dialog"); d.id = id; document.body.appendChild(d); } return d; };
const dayStr = (m, day) => m + "-" + String(Math.min(day, new Date(+m.slice(0, 4), +m.slice(5), 0).getDate())).padStart(2, "0");
let hMax = 60;

function migrate() {
  S.rec = S.rec || []; S.caps = S.caps || {}; S.goals = S.goals || []; S.groups = S.groups || [];
  S.groups.forEach(g => { g.late = g.late || {}; g.paid = g.paid || []; });
  S.log.forEach(l => { if (!l.id) l.id = uid(); });
}
function monthRoll() {               // nouveau mois : les cotisations sont à repayer
  const cm = today().slice(0, 7);
  if (S.mk && S.mk < cm) S.tontines.forEach(t => { t.paid = false; });
  S.mk = cm;
}

// ---------- Opérations automatiques ----------
function runRecurring() {
  const cm = today().slice(0, 7); let n = 0;
  S.rec.forEach(r => {
    let m = r.last ? pm(r.last, 1) : r.from.slice(0, 7);
    while (m <= cm) {
      const d = dayStr(m, r.day);
      if (d > today()) break;
      if (d >= r.from) { const v = (r.type === "in" ? 1 : -1) * r.amt; S.cap += v; rec(r.n, v, r.type === "in" ? "Revenus" : r.c, d, "r:" + r.id); n++; }
      r.last = m; m = pm(m, 1);
    }
  });
  return n;
}
function nextDue(r) {
  const base = r.last ? pm(r.last, 1) : r.from.slice(0, 7);
  for (let k = 0; k < 14; k++) { const d = dayStr(pm(base, k), r.day); if (d >= r.from) return d; }
  return null;
}
function upcoming() {
  const t = today(), td = new Date(t + "T12:00:00"), out = [];
  const days = d => Math.round((new Date(d + "T12:00:00") - td) / 864e5);
  S.tontines.forEach(x => { if (!x.j || x.paid) return; const k = days(dayStr(t.slice(0, 7), x.j)); if (k <= 7) out.push({ k, t: `Cotisation « ${x.n} » : ${fmt(x.cot)}` }); });
  S.rec.forEach(r => { const d = nextDue(r); if (!d) return; const k = days(d); if (k <= 7) out.push({ k, t: `${r.type === "in" ? "Entrée" : "Dépense"} automatique « ${r.n} » : ${fmt(r.amt)}` }); });
  S.groups.forEach(g => { if (!g.paid.includes(g.members[g.me])) out.push({ k: 0, t: `Tontine « ${g.n} » : ta cotisation du tour ${g.round + 1} n’est pas payée` }); });
  return out.sort((a, b) => a.k - b.k).slice(0, 6);
}

// ---------- Affichage ----------
function renderExtra() {
  migrate();
  renderHistory(); renderUpcoming(); renderRec(); renderGoals(); renderGroups(); renderCaps();
}
function renderHistory() {
  const q = ($("#hs").value || "").toLowerCase().trim(), mo = $("#hm").value;
  const L = S.log.filter(l => (!mo || l.d.slice(0, 7) === mo) && (!q || (l.t + " " + (l.c || "")).toLowerCase().includes(q)));
  $("#hl").innerHTML = L.length ? L.slice(0, hMax).map(l => `<li><span>${esc(l.t)}${String(l.r || "").startsWith("r:") ? " (auto)" : ""}<br><small>${fdate(l.d, 1)} · ${esc(l.c || "Autre")}</small></span><span class="hr"><b class="${l.v < 0 ? "neg" : "pos"}">${sgn(l.v)}</b><button class="x" data-x="edit" data-id="${l.id}" aria-label="Modifier">✎</button><button class="x" data-x="del" data-id="${l.id}" aria-label="Supprimer">×</button></span></li>`).join("") + (L.length > hMax ? `<li><button class="btn ghost sm" data-x="more">Afficher plus (${L.length - hMax})</button></li>` : "") : `<p class="empty">Aucun mouvement trouvé.</p>`;
  $("#rl").innerHTML = S.log.slice(0, 4).map(l => `<li><span>${esc(l.t)}<br><small>${fdate(l.d)} · ${esc(l.c || "Autre")}</small></span><b class="${l.v < 0 ? "neg" : "pos"}">${sgn(l.v)}</b></li>`).join("") || `<p class="empty">Tes mouvements d’argent apparaîtront ici.</p>`;
}
function renderUpcoming() {
  const lab = k => k < 0 ? "en retard de " + (-k) + " j" : k === 0 ? "aujourd’hui" : k === 1 ? "demain" : "dans " + k + " jours";
  const L = upcoming();
  $("#up").innerHTML = L.length ? L.map(x => `<li><span>${esc(x.t)}</span><b class="${x.k < 0 ? "neg" : ""}">${lab(x.k)}</b></li>`).join("") : `<p class="empty">Rien d’important dans les 7 prochains jours.</p>`;
}
function renderRec() {
  const nt = r => { const d = nextDue(r); return d ? new Date(d + "T12:00:00").toLocaleDateString("fr-FR", { day: "numeric", month: "long" }) : "-"; };
  $("#al").innerHTML = S.rec.length ? S.rec.map(r => `<li class="item"><div class="mid"><b>${r.type === "in" ? "＋" : "−"} ${esc(r.n)}</b><small>${fmt(r.amt)}, le ${r.day} de chaque mois${r.type === "in" ? "" : " · " + esc(r.c)}</small><small>Prochaine fois : ${nt(r)}</small></div><button class="x" data-x="delrec" data-id="${r.id}" aria-label="Supprimer">×</button></li>`).join("") : `<p class="empty">Aucune opération automatique pour l’instant.</p>`;
}
function renderGoals() {
  const cm = today().slice(0, 7);
  $("#ol").innerHTML = S.goals.length ? S.goals.map(g => {
    const left = Math.max(0, g.target - g.saved); let plan = "";
    if (g.by && left > 0) { const n = (+g.by.slice(0, 4) - +cm.slice(0, 4)) * 12 + (+g.by.slice(5) - +cm.slice(5)) + 1; plan = n > 0 ? `Pour y arriver : ${fmt(left / n)} par mois (${n} mois)` : "La date prévue est passée."; }
    return `<div class="item"><div class="mid"><b>${esc(g.n)}</b><small>${fmt(g.saved)} sur ${fmt(g.target)}${left ? ", il reste " + fmt(left) : ", objectif atteint"}</small><div class="bar"><i data-w="${Math.min(100, g.saved / g.target * 100)}"></i></div>${plan ? `<small>${plan}</small>` : ""}
      <div class="row"><input type="number" min="1" inputmode="numeric" placeholder="Montant" aria-label="Montant" data-gi="${g.id}"><button class="btn sm" data-x="gadd" data-id="${g.id}">Mettre de côté</button><button class="btn ghost sm" data-x="gtake" data-id="${g.id}">Reprendre</button></div></div>
      <button class="x" data-x="gdel" data-id="${g.id}" aria-label="Supprimer">×</button></div>`;
  }).join("") : `<p class="empty">Aucun objectif pour l’instant.</p>`;
}
function renderGroups() {
  $("#gl").innerHTML = S.groups.length ? S.groups.map(g => {
    const n = g.members.length, ben = g.members[g.round % n], mine = g.round % n === g.me;
    return `<div class="item" style="display:block"><div style="display:flex;gap:8px;justify-content:space-between;align-items:center"><b>${esc(g.n)}</b><button class="x" data-x="grdel" data-id="${g.id}" aria-label="Supprimer">×</button></div>
    <small>Tour ${g.round + 1} · c’est le tour de <b>${esc(ben)}</b>${mine ? " (toi)" : ""} · pot de ${fmt(g.cot * n)}</small>
    <div class="bar"><i data-w="${g.paid.length / n * 100}"></i></div><small>${g.paid.length} membre(s) sur ${n} ont payé</small>
    <ul>${g.members.map((m, i) => `<li style="display:flex;justify-content:space-between;gap:8px;align-items:center;padding:6px 0;border-bottom:1px solid var(--bd)"><span>${esc(m)}${i === g.me ? " (toi)" : ""}${g.late[m] ? ` <small class="neg">${g.late[m]} retard(s)</small>` : ""}</span><button class="btn ${g.paid.includes(m) ? "" : "ghost "}sm" data-x="gpay" data-id="${g.id}" data-i="${i}">${g.paid.includes(m) ? "A payé" : "Pas payé"}</button></li>`).join("")}</ul>
    <div class="row"><button class="btn sm" data-x="gclose" data-id="${g.id}">Clôturer le tour</button></div></div>`;
  }).join("") : `<p class="empty">Aucune tontine de groupe pour l’instant.</p>`;
}
function renderCaps() {
  const a = md($("#am").value || today().slice(0, 7)), ent = Object.entries(S.caps);
  $("#pl").innerHTML = ent.length ? ent.map(([c, v]) => { const sp = a.cat[c] || 0, r = sp / v; return `<li class="item"><div class="mid"><b>${esc(c)}</b><small>${fmt(sp)} sur ${fmt(v)} (${Math.round(r * 100)} %)</small><div class="bar"><i class="${r > 1 ? "hot" : ""}" data-w="${Math.min(100, r * 100)}"></i></div>${r > 1 ? `<small class="neg">Plafond dépassé de ${fmt(sp - v)}</small>` : r > .8 ? "<small>Tu approches du plafond.</small>" : ""}</div><button class="x" data-x="capdel" data-id="${esc(c)}" aria-label="Supprimer">×</button></li>`; }).join("") : `<p class="empty">Aucun plafond pour l’instant.</p>`;
}
function capAlert(c) {
  const v = S.caps && S.caps[c]; if (!v) return;
  const sp = md(today().slice(0, 7)).cat[c] || 0;
  if (sp > v) toast("Plafond dépassé pour « " + c + " » : " + fmt(sp) + " sur " + fmt(v) + ".");
  else if (sp > v * .8) toast("Attention : " + Math.round(sp / v * 100) + " % du plafond « " + c + " ».");
}

// ---------- Modifier / supprimer un mouvement ----------
function openEdit(id) {
  const l = S.log.find(x => x.id === id); if (!l) return;
  const out = l.v < 0, d = dlg("ed");
  d.innerHTML = `<h3>Modifier le mouvement</h3><form class="nform"><label class="full">Libellé<input name="t" required maxlength="60" value="${esc(l.t)}"></label><label>Montant (FCFA)<input name="v" type="number" min="1" required inputmode="numeric" value="${Math.abs(l.v)}"></label><label>Date<input name="d" type="date" required max="${today()}" value="${l.d.slice(0, 10)}"></label>${out ? `<label class="full">Catégorie<select name="c">${catOpts(l.c, l.c)}</select></label>` : ""}<button class="btn">Enregistrer</button><button type="button" class="btn ghost" id="edx">Annuler</button></form>`;
  d.querySelector("#edx").onclick = () => d.close();
  d.querySelector("form").onsubmit = ev => {
    ev.preventDefault(); const f = new FormData(ev.target), v = (out ? -1 : 1) * Math.abs(+f.get("v"));
    S.cap += v - l.v; l.v = v; l.t = String(f.get("t")).trim(); if (out) l.c = f.get("c");
    const nd = f.get("d"); if (nd !== l.d.slice(0, 10)) l.d = nd === today() ? new Date().toISOString() : nd + "T12:00:00.000Z";
    S.log.sort((a, b) => b.d.localeCompare(a.d)); d.close(); save(); render(); toast("Mouvement modifié.");
  };
  d.showModal();
}
function delMove(id) {
  const i = S.log.findIndex(x => x.id === id), l = S.log[i]; if (!l) return;
  if (!confirm("Supprimer « " + l.t + " » ? Le capital sera recalculé.")) return;
  S.cap -= l.v; S.log.splice(i, 1);
  const r = String(l.r || "");
  if (r.startsWith("n:")) { const n = S.needs.find(x => x.id === r.slice(2)); if (n) n.done = false; }
  if (r.startsWith("t:")) { const t = S.tontines.find(x => x.id === r.slice(2)); if (t) t.paid = false; }
  if (r.startsWith("g:")) { const [, gid, rd, mi] = r.split(":"), g = S.groups.find(x => x.id === gid); if (g && g.round === +rd) g.paid = g.paid.filter(x => x !== g.members[+mi]); }
  save(); render(); toast("Mouvement supprimé.");
}

// ---------- Actions des boutons ----------
const A = {
  edit: id => openEdit(id),
  del: id => delMove(id),
  more: () => { hMax += 60; renderHistory(); },
  delrec: id => { S.rec = S.rec.filter(r => r.id !== id); },
  gadd: id => {
    const g = S.goals.find(x => x.id === id), v = +document.querySelector(`[data-gi="${id}"]`).value;
    if (!(v > 0)) return toast("Entre un montant supérieur à 0.");
    if (v > Math.max(0, avail())) return toast("Ton disponible est insuffisant : il te reste " + fmt(Math.max(0, avail())) + ".");
    g.saved += v;
  },
  gtake: id => {
    const g = S.goals.find(x => x.id === id), v = +document.querySelector(`[data-gi="${id}"]`).value;
    if (!(v > 0)) return toast("Entre un montant supérieur à 0.");
    g.saved = Math.max(0, g.saved - v);
  },
  gdel: id => { if (confirm("Supprimer cet objectif ? L’argent mis de côté redevient disponible.")) S.goals = S.goals.filter(g => g.id !== id); },
  capdel: id => { delete S.caps[id]; },
  grdel: id => { if (confirm("Supprimer cette tontine de groupe ?")) S.groups = S.groups.filter(g => g.id !== id); },
  gpay: (id, i) => {
    const g = S.groups.find(x => x.id === id), m = g.members[+i], on = g.paid.includes(m), ref = "g:" + g.id + ":" + g.round + ":" + i;
    if (on) { g.paid = g.paid.filter(x => x !== m); if (+i === g.me) { const k = S.log.findIndex(l => l.r === ref); if (k >= 0) { S.log.splice(k, 1); S.cap += g.cot; } } return; }
    if (+i === g.me) { if (S.cap < g.cot) return toast("Le capital ne couvre pas ta cotisation."); S.cap -= g.cot; rec("Tontine " + g.n + " : ma cotisation (tour " + (g.round + 1) + ")", -g.cot, "Cotisations", undefined, ref); }
    g.paid.push(m);
  },
  gclose: id => {
    const g = S.groups.find(x => x.id === id), n = g.members.length, non = g.members.filter(m => !g.paid.includes(m));
    if (non.length && !confirm(non.length + " membre(s) n’ont pas payé (" + non.join(", ") + "). Clôturer quand même ? Ils seront notés en retard.")) return;
    non.forEach(m => { g.late[m] = (g.late[m] || 0) + 1; });
    if (g.round % n === g.me && g.paid.length) { const v = g.cot * g.paid.length; S.cap += v; rec("Tour reçu : " + g.n, v, "Revenus"); toast(fmt(v) + " ajoutés au capital."); }
    g.round++; g.paid = [];
  },
  "exp-json": () => { dl("agenda-budgetaire-donnees.json", "application/json", JSON.stringify({ profil: { prenom: U.prenom, nom: U.nom, age: U.age }, donnees: S }, null, 2)); return "none"; },
  "exp-csv": () => {
    const q = s => '"' + String(s).replace(/"/g, '""') + '"';
    dl("agenda-budgetaire-mouvements.csv", "text/csv;charset=utf-8", "\ufeff" + ["Date;Libellé;Catégorie;Montant"].concat(S.log.map(l => [l.d.slice(0, 10), q(l.t), q(l.c || "Autre"), l.v].join(";"))).join("\r\n"));
    return "none";
  },
  guide: () => { guide(0); return "none"; }
};
function dl(name, type, text) {
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
document.addEventListener("click", e => {
  const b = e.target.closest("[data-x]"); if (!b || !A[b.dataset.x]) return;
  const r = A[b.dataset.x](b.dataset.id, b.dataset.i);
  if (r === "none" || ["edit", "del", "more"].includes(b.dataset.x)) return;
  save(); render();
});

// ---------- Formulaires ----------
const fd = e => { e.preventDefault(); return Object.fromEntries(new FormData(e.target)); };
$("#fG").addEventListener("submit", e => {
  const f = fd(e), members = [...new Set(String(f.m).split("\n").map(x => x.trim()).filter(Boolean))], me = +f.me;
  if (members.length < 2) return toast("Ajoute au moins deux membres, un nom par ligne.");
  if (!(me >= 1 && me <= members.length)) return toast("Ton rang doit être entre 1 et " + members.length + ".");
  S.groups.push({ id: uid(), n: f.n.trim(), cot: +f.cot, members, me: me - 1, round: 0, paid: [], late: {} });
  e.target.reset(); save(); render();
});
$("#fO").addEventListener("submit", e => { const f = fd(e); S.goals.push({ id: uid(), n: f.n.trim(), target: +f.target, saved: 0, by: f.by || "" }); e.target.reset(); save(); render(); });
$("#fA").addEventListener("submit", e => {
  const f = fd(e); S.rec.push({ id: uid(), type: f.type, n: f.n.trim(), amt: +f.amt, c: f.type === "out" ? f.c : "Revenus", day: +f.day, from: f.from, last: "" });
  const n = runRecurring(); e.target.reset(); $("#fA [name=from]").value = today(); save(); render();
  toast(n ? n + " opération(s) ajoutée(s) tout de suite." : "Opération automatique enregistrée.");
});
$("#fP").addEventListener("submit", e => { const f = fd(e); S.caps[f.c] = +f.amt; e.target.reset(); $("#fP [name=c]").innerHTML = catOpts(f.c); save(); render(); });
$("#fW").addEventListener("submit", async e => {
  const f = fd(e);
  try {
    const r = await fetch("/api/password", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ old: f.old, nw: f.nw }) });
    const j = await r.json().catch(() => ({}));
    if (r.ok) { e.target.reset(); toast("Mot de passe modifié."); } else toast(j.error || "Une erreur est survenue.");
  } catch (x) { toast("Connexion impossible : le mot de passe se change en ligne."); }
});
$("#fD").addEventListener("submit", async e => {
  const f = fd(e);
  if (!confirm("Supprimer définitivement ton compte et toutes tes données ?")) return;
  try {
    const r = await fetch("/api/account", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pw: f.pw }) });
    const j = await r.json().catch(() => ({}));
    if (r.ok) { try { localStorage.removeItem(CK); localStorage.removeItem("ab_theme"); } catch (x) {} location.replace("/"); } else toast(j.error || "Une erreur est survenue.");
  } catch (x) { toast("Connexion impossible : la suppression se fait en ligne."); }
});
$("#hs").addEventListener("input", () => { hMax = 60; renderHistory(); });
$("#hm").addEventListener("change", () => { hMax = 60; renderHistory(); });
$("#fA [name=c]").innerHTML = catOpts("Autre");
$("#fP [name=c]").innerHTML = catOpts("Alimentation");
$("#fA [name=from]").value = today();

// ---------- Guide de démarrage ----------
const STEPS = [
  ["Bienvenue", "Ton agenda garde ton argent en ordre : ton capital, tes besoins, tes cotisations et tes objectifs, sur des pages que tu tournes comme dans un cahier."],
  ["1. Note ton argent", "Sur la page Capital, utilise le cadre vert quand tu reçois de l’argent et le cadre rouge quand tu en dépenses. Une erreur ? Tu peux la corriger dans l’Historique."],
  ["2. Classe tes besoins", "Dans Besoins, ajoute ce que tu dois payer, du plus urgent au moins urgent. L’appli répartit ton argent pour toi, et tu barres ce qui est réglé."],
  ["3. Laisse l’appli t’aider", "Le loyer ou le salaire peuvent s’ajouter tout seuls (page Automatique). L’Analyse te montre où tu dépenses trop, et le Bilan se télécharge en PDF."],
  ["Même sans internet", "Tu peux utiliser l’appli hors connexion : tes données sont envoyées dès que la connexion revient. Touche « Installer l’application » pour l’avoir sur ton écran d’accueil."]
];
function guide(i) {
  const d = dlg("gd"), last = i === STEPS.length - 1;
  d.innerHTML = `<h3>${STEPS[i][0]}</h3><p>${STEPS[i][1]}</p><p style="color:var(--mu)">${STEPS.map((_, k) => k === i ? "●" : "○").join(" ")}</p><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" id="gn">${last ? "Commencer" : "Suivant"}</button>${last ? "" : '<button class="btn ghost" id="gs">Passer</button>'}</div>`;
  const fin = () => { d.close(); if (!S.guide) { S.guide = true; save(); } };
  d.querySelector("#gn").onclick = () => last ? fin() : guide(i + 1);
  if (!last) d.querySelector("#gs").onclick = fin;
  d.oncancel = () => { if (!S.guide) { S.guide = true; save(); } };
  if (!d.open) d.showModal();
}
function afterBoot() {
  migrate(); monthRoll();
  const n = runRecurring();
  if (n) toast(n + " opération(s) automatique(s) ajoutée(s).");
  save(); render();
  if (!S.guide) guide(0);
}
