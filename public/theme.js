// Trois palettes au choix de l’utilisateur (enregistrées dans son compte)
const THEMES = [
  { id: "rose", nom: "Rose", c: ["#ff6fae", "#b98cff"] },
  { id: "bleu", nom: "Bleu", c: ["#35d0e8", "#5b8cff"] },
  { id: "vert", nom: "Vert", c: ["#6ee7a0", "#d9f99d"] }
];
function themeOk(id) {
  for (const t of THEMES) {
    if (t.id === id) return id;
  }
  return "bleu";
}
