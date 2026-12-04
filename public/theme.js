// Tranches d’âge -> ambiance de couleurs et de lisibilité (on parcourt la liste dans l’ordre)
const TRANCHES = [
  { max: 25, id: "jeune" },
  { max: 59, id: "adulte" },
  { max: Infinity, id: "senior" }
];
function themeFor(age) {
  for (const t of TRANCHES) {
    if (age <= t.max) return t.id;
  }
  return "adulte";
}
