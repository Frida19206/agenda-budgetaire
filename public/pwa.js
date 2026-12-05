if ("serviceWorker" in navigator) addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => {}));
const $i = s => document.querySelector(s);
let dp = null;
const installee = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone;
addEventListener("beforeinstallprompt", e => { e.preventDefault(); dp = e; });
addEventListener("appinstalled", () => { if ($i("#install")) $i("#install").hidden = true; });
addEventListener("DOMContentLoaded", () => { if (installee() && $i("#install")) $i("#install").hidden = true; });

const st = document.createElement("style");
st.textContent = "dialog{width:min(420px,92vw);max-height:88vh;max-height:88dvh;overflow:auto;border:1px solid rgba(255,255,255,.25);border-radius:18px;background:#1b2036;color:#f2f4fb;padding:20px}dialog::backdrop{background:rgba(0,0,0,.6)}dialog h3{font:700 1.2rem Georgia,serif}dialog p{margin:10px 0;line-height:1.5}";
document.head.appendChild(st);

function aide() {
  let d = $i("#aide");
  if (!d) {
    d = document.createElement("dialog");
    d.id = "aide";
    d.innerHTML = "<h3>Installer l’application</h3>" +
      "<p><b>Android (Chrome) :</b> touche le menu ⋮ en haut à droite, puis « Installer l’application » ou « Ajouter à l’écran d’accueil ».</p>" +
      "<p><b>iPhone (Safari) :</b> touche Partager, puis « Sur l’écran d’accueil ».</p>" +
      "<p><b>Ordinateur (Chrome, Edge) :</b> clique sur l’icône d’installation à droite de la barre d’adresse.</p>" +
      "<button class=\"btn\" id=\"aide-x\" style=\"margin-top:8px\">Fermer</button>";
    document.body.appendChild(d);
    d.querySelector("#aide-x").onclick = () => d.close();
  }
  d.showModal();
}
document.addEventListener("click", async e => {
  if (!e.target.closest("#install")) return;
  if (dp) { dp.prompt(); await dp.userChoice; dp = null; } else aide();
});
