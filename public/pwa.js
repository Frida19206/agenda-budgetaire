if ("serviceWorker" in navigator) addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => {}));
let dp = null;
const $i = s => document.querySelector(s);
addEventListener("beforeinstallprompt", e => { e.preventDefault(); dp = e; if ($i("#install")) $i("#install").hidden = false; });
addEventListener("appinstalled", () => { if ($i("#install")) $i("#install").hidden = true; });
document.addEventListener("click", async e => {
  if (!e.target.closest("#install") || !dp) return;
  dp.prompt(); await dp.userChoice; dp = null; $i("#install").hidden = true;
});
// iPhone / iPad : pas de bouton possible, on affiche l’astuce
if (/iphone|ipad|ipod/i.test(navigator.userAgent) && !navigator.standalone && $i("#ios")) $i("#ios").hidden = false;
