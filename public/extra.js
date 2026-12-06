// Fonctions avancées : historique complet, opérations automatiques, objectifs, plafonds, tontines de groupe, compte, guide.
// Ce fichier utilise les variables de l’appli (S, render, save, toast, fmt, esc, uid, today, pm, md, rec, avail, U).
const EXTRA_V = "7";
const CATS = ["Alimentation", "Transport", "Santé", "Logement", "Famille", "Autre"];
const catOpts = (sel, extra) => [...new Set([...CATS, ...(extra ? [extra] : [])])].map(c => `<option${c === sel ? " selected" : ""}>${esc(c)}</option>`).join("");
const sgn = v => (v > 0 ? "+" : "") + fmt(v);
const fdate = (d, y) => new Date(d).toLocaleDateString("fr-FR", y ? { day: "numeric", month: "short", year: "numeric" } : { day: "numeric", month: "short" });
const dlg = id => { let d = document.getElementById(id); if (!d) { d = document.createElement("dialog"); d.id = id; document.body.appendChild(d); } return d; };
const dayStr = (m, day) => m + "-" + String(Math.min(day, new Date(+m.slice(0, 4), +m.slice(5), 0).getDate())).padStart(2, "0");
let hMax = 60;

function migrate() {
  S.rec = S.rec || []; S.caps = S.caps || {}; S.goals = S.goals || []; S.groups = S.groups || []; S.loans = S.loans || [];
  S.loans.forEach(l => { l.notes = l.notes || []; l.rep = l.rep || 0; });
  S.groups.forEach(g => { g.late = g.late || {}; g.paid = g.paid || []; });
  S.log.forEach(l => { if (!l.id) l.id = uid(); });
  // Anciennes versions : les cotisations simples deviennent des dépenses automatiques, les objectifs deviennent des besoins.
  const cm = today().slice(0, 7);
  if (S.tontines.length) {
    S.tontines.forEach(t => S.rec.push({ id: t.id, type: "out", n: t.n, amt: t.cot, c: "Autre", day: t.j || 1, from: today(), last: cm }));
    S.tontines = []; toast("Tes anciennes cotisations sont maintenant dans « Automatique ».");
  }
  if (S.goals.length) {
    S.goals.forEach(g => S.needs.push({ id: g.id, n: g.n, amt: g.target, p: 2, m: g.by || "", done: false }));
    S.goals = []; toast("Tes anciens objectifs sont maintenant des besoins.");
  }
}
function monthRoll() { S.mk = today().slice(0, 7); }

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
  S.rec.forEach(r => { const d = nextDue(r); if (!d) return; const k = days(d); if (k <= 7) out.push({ k, t: `${r.type === "in" ? "Entrée" : "Dépense"} automatique « ${r.n} » : ${fmt(r.amt)}` }); });
  S.loans.forEach(l => { if (lrest(l) <= 0.5) return; const k = days(l.due); if (k <= 7) out.push({ k, t: l.dir === "gave" ? `${l.who} doit te rembourser ${fmt(lrest(l))}` : `Tu dois rembourser ${fmt(lrest(l))} à ${l.who}` }); });
  S.groups.forEach(g => { if (!g.paid.includes(g.members[g.me])) out.push({ k: 0, t: `Tontine « ${g.n} » : ta cotisation du tour ${g.round + 1} n’est pas payée` }); });
  return out.sort((a, b) => a.k - b.k).slice(0, 6);
}

// ---------- Affichage ----------
function renderExtra() {
  migrate();
  for (const f of [renderHistory, renderUpcoming, renderRec, renderGroups, renderLoans, renderCaps]) { try { f(); } catch (x) { showErr(x); } }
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
function renderGroups() {
  $("#gl").innerHTML = S.groups.length ? S.groups.map(g => {
    const n = g.members.length, ben = g.members[g.round % n], mine = g.round % n === g.me;
    return `<div class="item" style="display:block"><div style="display:flex;gap:8px;justify-content:space-between;align-items:center"><b>${esc(g.n)}</b><button class="x" data-x="grdel" data-id="${g.id}" aria-label="Supprimer">×</button></div>
    <small>Tour ${g.round + 1} · c’est le tour de <b>${esc(ben)}</b>${mine ? " (toi)" : ""} · pot de ${fmt(g.cot * n)}</small>
    <div class="bar"><i data-w="${g.paid.length / n * 100}"></i></div><small>${g.paid.length} membre(s) sur ${n} ont payé</small>
    <ul>${g.members.map((m, i) => `<li style="display:flex;justify-content:space-between;gap:8px;align-items:center;padding:6px 0;border-bottom:1px solid var(--bd)"><span>${esc(m)}${i === g.me ? " (toi)" : ""}${g.late[m] ? ` <small class="neg">${g.late[m]} retard(s)</small>` : ""}</span><button class="btn ${g.paid.includes(m) ? "" : "ghost "}sm" data-x="gpay" data-id="${g.id}" data-i="${i}">${g.paid.includes(m) ? "A payé" : "Pas payé"}</button></li>`).join("")}</ul>
    <div class="row"><button class="btn sm" data-x="gclose" data-id="${g.id}">Clôturer le tour</button></div></div>`;
  }).join("") : `<p class="empty">Aucune tontine pour l’instant.</p>`;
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
  if (String(l.r || "").startsWith("l:")) return toast("Ce mouvement vient de la page Prêts : modifie-le là-bas.");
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
  if (r.startsWith("l:")) { const [, lid, kind, pid] = r.split(":"), ln = S.loans.find(x => x.id === lid); if (ln && kind === "pay") ln.pay = ln.pay.filter(p => p.id !== pid); }
  if (r.startsWith("g:")) { const [, gid, rd, mi] = r.split(":"), g = S.groups.find(x => x.id === gid); if (g && g.round === +rd) g.paid = g.paid.filter(x => x !== g.members[+mi]); }
  save(); render(); toast("Mouvement supprimé.");
}

// ---------- Actions des boutons ----------
const A = {
  edit: id => openEdit(id),
  del: id => delMove(id),
  more: () => { hMax += 60; renderHistory(); },
  delrec: id => { S.rec = S.rec.filter(r => r.id !== id); },
  capdel: id => { delete S.caps[id]; },
  grdel: id => { if (confirm("Supprimer cette tontine ?")) S.groups = S.groups.filter(g => g.id !== id); },
  gpay: (id, i) => {
    const g = S.groups.find(x => x.id === id), m = g.members[+i], on = g.paid.includes(m), ref = "g:" + g.id + ":" + g.round + ":" + i;
    if (on) { g.paid = g.paid.filter(x => x !== m); if (+i === g.me) { const k = S.log.findIndex(l => l.r === ref); if (k >= 0) { S.log.splice(k, 1); S.cap += g.cot; } } return; }
    if (+i === g.me) { if (S.cap < g.cot) return toast("Le capital ne couvre pas ta cotisation."); S.cap -= g.cot; rec("Tontine " + g.n + " : ma cotisation (tour " + (g.round + 1) + ")", -g.cot, "Tontines", undefined, ref); }
    g.paid.push(m);
  },
  gclose: id => {
    const g = S.groups.find(x => x.id === id), n = g.members.length, non = g.members.filter(m => !g.paid.includes(m));
    if (non.length && !confirm(non.length + " membre(s) n’ont pas payé (" + non.join(", ") + "). Clôturer quand même ? Ils seront notés en retard.")) return;
    non.forEach(m => { g.late[m] = (g.late[m] || 0) + 1; });
    if (g.round % n === g.me && g.paid.length) { const v = g.cot * g.paid.length; S.cap += v; rec("Tour reçu : " + g.n, v, "Revenus"); toast(fmt(v) + " ajoutés au capital."); }
    g.round++; g.paid = [];
  },
  "exp-xlsx": () => {
    const ser = d => { const [y, m, dd] = d.slice(0, 10).split("-").map(Number); return Math.floor(Date.UTC(y, m - 1, dd) / 864e5) + 25569; };
    const inn = l => l.v > 0 ? XL.n(l.v) : XL.e(), out = l => l.v < 0 ? XL.n(-l.v) : XL.e();
    const mv = [[XL.h("Date"), XL.h("Libellé"), XL.h("Catégorie"), XL.h("Type"), XL.h("Entrée (FCFA)"), XL.h("Dépense (FCFA)")]]
      .concat(S.log.map(l => [XL.d(ser(l.d)), XL.s(l.t), XL.s(l.c || "Autre"), XL.s(l.c === "Revenus" ? "Entrée" : l.c === "Prêts" ? "Prêt" : "Dépense"), inn(l), out(l)]));
    const tin = S.log.filter(l => l.c === "Revenus").reduce((a, l) => a + l.v, 0), tout = -S.log.filter(l => l.c !== "Revenus" && l.c !== "Prêts").reduce((a, l) => a + l.v, 0);
    mv.push([XL.s("TOTAL"), XL.e(), XL.e(), XL.e(), XL.n(tin), XL.n(tout)]);
    const mo = [...new Set(S.log.map(l => l.d.slice(0, 7)))].sort().reverse();
    const pm2 = [[XL.h("Mois"), XL.h("Entrées (FCFA)"), XL.h("Dépenses (FCFA)"), XL.h("Reste (FCFA)")]].concat(mo.map(m => { const a = md(m); return [XL.s(mois(m)), XL.n(a.inn), XL.n(a.out), XL.n(a.inn - a.out)]; }));
    const cat = {}; S.log.forEach(l => { if (l.c !== "Revenus" && l.c !== "Prêts") cat[l.c || "Autre"] = (cat[l.c || "Autre"] || 0) - l.v; });
    const pc = [[XL.h("Catégorie"), XL.h("Total dépensé (FCFA)"), XL.h("Part")]].concat(Object.entries(cat).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]).map(([c, v]) => [XL.s(c), XL.n(v), XL.p(v / (tout || 1))]));
    const PRI = { 1: "Urgent", 2: "Important", 3: "Peut attendre" };
    const bs = [[XL.h("Besoin"), XL.h("Montant (FCFA)"), XL.h("Priorité"), XL.h("Mois prévu"), XL.h("État")]].concat(S.needs.map(n => [XL.s(n.n), XL.n(n.amt), XL.s(PRI[n.p] || ""), XL.s(n.m ? mois(n.m) : ""), XL.s(n.done ? "Réglé" : "À payer")]));
    const file = xlsxBlob([
      { name: "Mouvements", widths: [13, 36, 16, 10, 16, 16], rows: mv },
      { name: "Par mois", widths: [18, 18, 18, 18], rows: pm2 },
      { name: "Par catégorie", widths: [20, 22, 10], rows: pc },
      { name: "Besoins", widths: [30, 16, 16, 18, 12], rows: bs }
    ]);
    const a = document.createElement("a"); a.href = URL.createObjectURL(file); a.download = "agenda-budgetaire.xlsx";
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast("Fichier Excel téléchargé.");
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
$("#hc").addEventListener("click", () => { $("#hs").value = ""; $("#hm").value = ""; hMax = 60; renderHistory(); });
$("#fA [name=c]").innerHTML = catOpts("Autre");
$("#fP [name=c]").innerHTML = catOpts("Alimentation");
$("#fA [name=from]").value = today();

// ---------- Prêts ----------
const serial = d => { const [y, m, dd] = d.slice(0, 10).split("-").map(Number); return Math.floor(Date.UTC(y, m - 1, dd) / 864e5) + 25569; };
const addMonths = (d, n) => {
  const [y, m, dd] = d.split("-").map(Number), t = new Date(Date.UTC(y, m - 1 + n, 1));
  t.setUTCDate(Math.min(dd, new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate()));
  return t.toISOString().slice(0, 10);
};
const PERS = { m: "par mois", a: "par an", u: "une seule fois" };
const lint = l => Math.round(l.per === "u" ? l.amt * l.rate / 100 : l.per === "a" ? l.amt * l.rate / 100 * l.months / 12 : l.amt * l.rate / 100 * l.months);
const ltot = l => l.amt + lint(l);
const lpaid = l => l.pay.reduce((a, p) => a + p.a, 0);
const lrest = l => Math.max(0, ltot(l) - lpaid(l));
const llate = l => lrest(l) > 0.5 && l.due < today() ? Math.round((new Date(today()) - new Date(l.due)) / 864e5) : 0;
const lstate = l => lrest(l) <= 0.5 ? "Remboursé" : llate(l) ? "En retard de " + llate(l) + " jour(s)" : "En cours";
function renderLoans() {
  const g = S.loans.filter(l => l.dir === "gave"), t = S.loans.filter(l => l.dir === "took"), sum = (L, f) => L.reduce((a, l) => a + f(l), 0);
  $("#ls").innerHTML = `<div class="acard"><small>On me doit</small><b class="pos">${fmt(sum(g, lrest))}</b></div><div class="acard"><small>Je dois</small><b class="neg">${fmt(sum(t, lrest))}</b></div><div class="acard"><small>Intérêts prévus sur mes prêts</small><b>${fmt(sum(g, lint))}</b></div><div class="acard"><small>Déjà reçu sur mes prêts</small><b>${fmt(sum(g, lpaid))}</b></div>`;
  const L = S.loans.slice().sort((a, b) => (lrest(a) <= .5) - (lrest(b) <= .5) || a.due.localeCompare(b.due));
  $("#ll").innerHTML = L.length ? L.map(l => {
    const rest = lrest(l), tot = ltot(l), paid = lpaid(l), late = llate(l), i = lint(l);
    return `<li class="item" style="display:block"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><span><b>${esc(l.who)}</b><span class="tag2">${l.dir === "gave" ? "J’ai prêté" : "J’ai emprunté"}</span></span><button class="x" data-x="ldel" data-id="${l.id}" aria-label="Supprimer ce prêt">×</button></div>
    <small>${fmt(l.amt)} le ${fdate(l.date, 1)} · ${l.rate ? l.rate + " % " + PERS[l.per] : "sans intérêt"} · ${l.months} mois${l.note ? " · " + esc(l.note) : ""}</small>
    <small>À rembourser : <b>${fmt(tot)}</b>${i ? " dont " + fmt(i) + " d’intérêt" : ""}, avant le ${fdate(l.due, 1)}${l.rep ? " (reporté " + l.rep + " fois)" : ""}</small>
    <div class="bar"><i data-w="${Math.min(100, paid / tot * 100)}"></i></div>
    <small>Remboursé ${fmt(paid)} · Reste ${fmt(rest)} · <b class="${late ? "neg" : ""}">${lstate(l)}</b></small>
    ${l.pay.length ? `<ul>${l.pay.map(p => `<li class="lpay"><small>${fdate(p.d, 1)} : ${fmt(p.a)}</small><button class="x" data-x="lunpay" data-id="${l.id}" data-i="${p.id}" aria-label="Supprimer ce remboursement">×</button></li>`).join("")}</ul>` : ""}
    ${l.notes.length ? `<ul>${l.notes.map(n => `<li class="lpay"><small>${fdate(n.d, 1)} : ${esc(n.t)}</small><button class="x" data-x="lunote" data-id="${l.id}" data-i="${n.id}" aria-label="Supprimer cette note">×</button></li>`).join("")}</ul>` : ""}
    ${rest > .5 ? `<div class="row"><input type="number" min="1" inputmode="numeric" placeholder="Montant" aria-label="Montant remboursé" data-pa="${l.id}"><input type="date" aria-label="Date du remboursement" data-pd="${l.id}" value="${today()}" max="${today()}"><button class="btn sm" data-x="lpay" data-id="${l.id}">Enregistrer</button></div>` : ""}
    <div class="row"><input placeholder="Noter (n’a pas payé, relancé…)" aria-label="Note de suivi" maxlength="100" data-nt="${l.id}"><button class="btn ghost sm" data-x="lnote" data-id="${l.id}">Noter</button></div>
    <div class="row">${rest > .5 ? `<button class="btn ghost sm" data-x="lreport" data-id="${l.id}">Reporter d’un mois</button>` : ""}<button class="btn ghost sm" data-x="ledit" data-id="${l.id}">Modifier</button></div></li>`;
  }).join("") : `<p class="empty">Aucun prêt pour l’instant.</p>`;
}
function previewLoan() {
  const f = Object.fromEntries(new FormData($("#fL"))), amt = +f.amt || 0, months = Math.max(1, Math.round(+f.months) || 1);
  const l = { amt, rate: Math.max(0, +f.rate || 0), per: f.per, months }, d = f.date || today();
  $("#lp").textContent = amt ? `À rembourser : ${fmt(ltot(l))}${lint(l) ? ", dont " + fmt(lint(l)) + " d’intérêt" : ""}, avant le ${fdate(addMonths(d, months), 1)}.` : "";
}
$("#fL").addEventListener("input", previewLoan);
$("#fL").addEventListener("submit", e => {
  const f = fd(e), amt = +f.amt, months = Math.max(1, Math.round(+f.months) || 1), inCap = !!f.cap;
  const l = { id: uid(), dir: f.dir, who: f.who.trim(), amt, date: f.date, rate: Math.max(0, +f.rate || 0), per: f.per, months, due: addMonths(f.date, months), inCap, note: (f.note || "").trim(), pay: [], notes: [], rep: 0 };
  if (inCap) {
    const v = l.dir === "gave" ? -amt : amt;
    if (v < 0 && S.cap < amt) return toast("Ton capital ne couvre pas ce prêt. Décoche « Compter dans mon capital » si l’argent ne vient pas de là.");
    S.cap += v; rec((l.dir === "gave" ? "Prêt à " : "Emprunt auprès de ") + l.who, v, "Prêts", l.date, "l:" + l.id + ":p");
  }
  S.loans.push(l); e.target.reset(); $("#fL [name=date]").value = today(); previewLoan(); save(); render(); toast("Prêt enregistré.");
});
$("#fL [name=date]").value = today();
A.lpay = id => {
  const l = S.loans.find(x => x.id === id), a = +document.querySelector(`[data-pa="${id}"]`).value, d = document.querySelector(`[data-pd="${id}"]`).value || today();
  if (!(a > 0)) return toast("Entre le montant remboursé.");
  const p = { id: uid(), d, a };
  if (l.inCap) {
    const v = l.dir === "gave" ? a : -a;
    if (v < 0 && S.cap < a) return toast("Ton capital ne couvre pas ce remboursement.");
    S.cap += v; rec((l.dir === "gave" ? "Remboursement reçu de " : "Remboursement à ") + l.who, v, "Prêts", d, "l:" + l.id + ":pay:" + p.id);
  }
  l.pay.push(p); l.pay.sort((x, y) => x.d.localeCompare(y.d));
};
A.lunpay = (id, pid) => {
  const l = S.loans.find(x => x.id === id); l.pay = l.pay.filter(p => p.id !== pid);
  const k = S.log.findIndex(x => x.r === "l:" + id + ":pay:" + pid); if (k >= 0) { S.cap -= S.log[k].v; S.log.splice(k, 1); }
};
A.ldel = id => {
  if (!confirm("Supprimer ce prêt et ses remboursements ? Les mouvements liés à ton capital sont annulés.")) return;
  S.log.filter(x => String(x.r || "").startsWith("l:" + id + ":")).forEach(x => { S.cap -= x.v; });
  S.log = S.log.filter(x => !String(x.r || "").startsWith("l:" + id + ":")); S.loans = S.loans.filter(l => l.id !== id);
};
A.lnote = id => {
  const inp = document.querySelector(`[data-nt="${id}"]`), t = inp.value.trim();
  if (!t) return toast("Écris la note, par exemple : n’a pas payé, relancé par SMS.");
  S.loans.find(x => x.id === id).notes.push({ id: uid(), d: today(), t });
};
A.lunote = (id, nid) => { const l = S.loans.find(x => x.id === id); l.notes = l.notes.filter(n => n.id !== nid); };
A.lreport = id => {
  const l = S.loans.find(x => x.id === id), d = dlg("lr"), nd = addMonths(l.due, 1), canInt = l.rate > 0 && l.per !== "u";
  const extra = lint({ ...l, months: l.months + 1 }) - lint(l);
  d.innerHTML = `<h3>Reporter l’échéance</h3><p>${esc(l.who)} n’a pas payé à temps ? Tu peux attendre un mois de plus : la nouvelle échéance sera le <b>${fdate(nd, 1)}</b>.</p>${canInt ? `<p>Avec un mois d’intérêt en plus, ce qui est dû augmente de <b>${fmt(extra)}</b>.</p>` : ""}${nd < today() ? "<p>Cette date est déjà dépassée : tu peux reporter encore, ou fixer la date exacte avec « Modifier ».</p>" : ""}<div style="display:flex;gap:8px;flex-wrap:wrap">${canInt ? '<button class="btn" id="r1">Avec un mois d’intérêt en plus</button><button class="btn ghost" id="r2">Sans intérêt en plus</button>' : '<button class="btn" id="r2">Reporter d’un mois</button>'}<button class="btn ghost" id="rx">Annuler</button></div>`;
  const go2 = withInt => {
    if (withInt) l.months += 1;
    l.due = nd; l.rep = (l.rep || 0) + 1;
    l.notes.push({ id: uid(), d: today(), t: "Échéance reportée au " + fdate(nd, 1) + (withInt ? " (avec un mois d’intérêt en plus)" : canInt ? " (sans intérêt en plus)" : "") });
    d.close(); save(); render(); toast("Échéance reportée au " + fdate(nd, 1) + ".");
  };
  d.querySelector("#rx").onclick = () => d.close();
  d.querySelector("#r2").onclick = () => go2(false);
  if (canInt) d.querySelector("#r1").onclick = () => go2(true);
  d.showModal(); return "none";
};
A.ledit = id => {
  const l = S.loans.find(x => x.id === id), d = dlg("le"), sel = v => l.per === v ? " selected" : "";
  d.innerHTML = `<h3>Modifier le prêt</h3><form class="nform"><label class="full">Personne<input name="who" required maxlength="60" value="${esc(l.who)}"></label><label>Intérêt (%)<input name="rate" type="number" min="0" step="any" value="${l.rate}" inputmode="decimal"></label><label>Cet intérêt est…<select name="per"><option value="m"${sel("m")}>par mois</option><option value="a"${sel("a")}>par an</option><option value="u"${sel("u")}>à payer une seule fois</option></select></label><label>Durée (mois)<input name="months" type="number" min="1" max="600" required value="${l.months}"></label><label>Échéance<input name="due" type="date" required value="${l.due}"></label><label class="full">Note<input name="note" maxlength="80" value="${esc(l.note || "")}"></label><p class="note full">Pour corriger le montant, supprime le prêt et recrée-le.</p><button class="btn">Enregistrer</button><button type="button" class="btn ghost" id="lex">Annuler</button></form>`;
  d.querySelector("#lex").onclick = () => d.close();
  d.querySelector("form").onsubmit = ev => {
    const f = fd(ev), months = Math.max(1, Math.round(+f.months) || 1);
    l.who = f.who.trim(); l.rate = Math.max(0, +f.rate || 0); l.per = f.per; l.note = (f.note || "").trim();
    if (f.due !== l.due) l.due = f.due; else if (months !== l.months) l.due = addMonths(l.date, months);
    l.months = months; l.notes.push({ id: uid(), d: today(), t: "Conditions modifiées" });
    d.close(); save(); render(); toast("Prêt modifié.");
  };
  d.showModal(); return "none";
};
A["exp-loans"] = () => {
  if (!S.loans.length) { toast("Ajoute d’abord un prêt."); return "none"; }
  const g = S.loans.filter(l => l.dir === "gave"), t = S.loans.filter(l => l.dir === "took"), sum = (L, f) => L.reduce((a, l) => a + f(l), 0);
  const rows = [["Sens", "Personne", "Date du prêt", "Montant (FCFA)", "Taux (%)", "Période du taux", "Durée (mois)", "Échéance", "Intérêt prévu (FCFA)", "Total à rembourser (FCFA)", "Déjà remboursé (FCFA)", "Reste à rembourser (FCFA)", "État", "Note", "Nombre de reports"].map(XL.h)];
  S.loans.forEach((l, i) => {
    const r = i + 2, fx = l.per === "u" ? `ROUND(D${r}*E${r}/100,0)` : l.per === "a" ? `ROUND(D${r}*E${r}/100*G${r}/12,0)` : `ROUND(D${r}*E${r}/100*G${r},0)`;
    rows.push([XL.s(l.dir === "gave" ? "J’ai prêté" : "J’ai emprunté"), XL.s(l.who), XL.d(serial(l.date)), XL.n(l.amt), XL.g(l.rate), XL.s(l.rate ? PERS[l.per] : "sans intérêt"), XL.g(l.months), XL.d(serial(l.due)), XL.f(fx, lint(l)), XL.f(`D${r}+I${r}`, ltot(l)), XL.n(lpaid(l)), XL.f(`MAX(0,J${r}-K${r})`, lrest(l)), XL.s(lstate(l)), XL.s(l.note || ""), XL.g(l.rep || 0)]);
  });
  const pay = [["Sens", "Personne", "Date", "Montant (FCFA)"].map(XL.h)];
  S.loans.forEach(l => l.pay.forEach(p => pay.push([XL.s(l.dir === "gave" ? "Reçu de" : "Payé à"), XL.s(l.who), XL.d(serial(p.d)), XL.n(p.a)])));
  const suivi = [[XL.h("Personne"), XL.h("Date"), XL.h("Note")]];
  S.loans.forEach(l => l.notes.forEach(n => suivi.push([XL.s(l.who), XL.d(serial(n.d)), XL.s(n.t)])));
  const res = [[XL.h("Indicateur"), XL.h("Montant (FCFA)")],
    [XL.s("Total prêté"), XL.n(sum(g, l => l.amt))], [XL.s("Intérêts prévus sur mes prêts"), XL.n(sum(g, lint))], [XL.s("Déjà reçu"), XL.n(sum(g, lpaid))], [XL.s("Reste à recevoir"), XL.n(sum(g, lrest))], [XL.e(), XL.e()],
    [XL.s("Total emprunté"), XL.n(sum(t, l => l.amt))], [XL.s("Intérêts prévus sur mes emprunts"), XL.n(sum(t, lint))], [XL.s("Déjà remboursé"), XL.n(sum(t, lpaid))], [XL.s("Reste à payer"), XL.n(sum(t, lrest))]];
  const file = xlsxBlob([{ name: "Résumé", widths: [36, 20], rows: res }, { name: "Prêts", widths: [16, 22, 14, 16, 10, 18, 12, 14, 20, 24, 22, 24, 22, 30, 18], rows }, { name: "Remboursements", widths: [12, 22, 14, 18], rows: pay }, { name: "Suivi", widths: [22, 14, 60], rows: suivi }]);
  const a = document.createElement("a"); a.href = URL.createObjectURL(file); a.download = "agenda-budgetaire-prets.xlsx";
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  toast("Fichier Excel des prêts téléchargé."); return "none";
};

// ---------- Guide de démarrage ----------
const STEPS = [
  ["Bienvenue", "Ton agenda garde ton argent en ordre : ton capital, tes besoins, tes cotisations et tes objectifs, sur des pages que tu tournes comme dans un cahier."],
  ["1. Note ton argent", "Sur la page Capital, utilise le cadre vert quand tu reçois de l’argent et le cadre rouge quand tu en dépenses. Une erreur ? Tu peux la corriger dans l’Historique."],
  ["2. Classe tes besoins", "Dans Besoins, ajoute tout ce que tu dois payer ou acheter, projets compris, du plus urgent au moins urgent. L’appli répartit ton argent pour toi, et tu barres ce qui est réglé."],
  ["3. Laisse l’appli t’aider", "Le loyer ou le salaire peuvent s’ajouter tout seuls (page Automatique). Tu prêtes de l’argent ? La page Prêts calcule l’intérêt et suit les remboursements. L’Analyse te montre où tu dépenses trop."],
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
