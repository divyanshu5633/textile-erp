"use strict";
require("dotenv").config();
const pool = require("./db");

async function seed() {
  const groups = ["Yarn", "Chemicals", "Finished Fabric", "Sizing Material"];
  for (const name of groups) {
    await pool.query(
      "INSERT INTO item_groups (name) VALUES ($1) ON CONFLICT DO NOTHING",
      [name]
    );
  }
  const { rows } = await pool.query("SELECT * FROM item_groups ORDER BY id");
  console.log("Current Item Groups:", rows);
  await pool.end();
}

seed().catch(err => { console.error(err); process.exit(1); });
