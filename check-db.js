// Vérifie la base TiDB : connexion sécurisée, création de la table, lecture.
// Utilisation : DB_HOST=... DB_USER=... DB_PASSWORD=... npm run check-db
const fs = require("fs"), path = require("path");
let mysql;
try { mysql = require("mysql2/promise"); }
catch (e) { console.error("Le module « mysql2 » manque : lance d’abord « npm install »."); process.exit(1); }
const manque = ["DB_HOST", "DB_USER", "DB_PASSWORD"].filter(k => !process.env[k]);
if (manque.length) { console.error("Il manque : " + manque.join(", ") + "."); process.exit(1); }
(async () => {
  let c;
  try {
    c = await mysql.createConnection({
      host: process.env.DB_HOST, port: +process.env.DB_PORT || 4000,
      user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: process.env.DB_NAME || "test",
      ssl: process.env.DB_SSL === "off" ? undefined : { minVersion: "TLSv1.2", rejectUnauthorized: true }
    });
    const [[v]] = await c.query("SELECT VERSION() AS v");
    console.log("1/3 Connexion sécurisée réussie :", v.v);
    for (const st of fs.readFileSync(path.join(__dirname, "schema.sql"), "utf8").split(";").map(x => x.trim()).filter(Boolean)) await c.query(st);
    console.log("2/3 Tables « users » et « resets » prêtes.");
    const [[n]] = await c.query("SELECT COUNT(*) AS n FROM users");
    console.log("3/3 Lecture réussie. Utilisateurs enregistrés :", n.n);
    console.log("La base de données est prête.");
  } catch (e) {
    console.error("Échec :", e.message);
    process.exitCode = 1;
  } finally {
    if (c) await c.end();
  }
})();
