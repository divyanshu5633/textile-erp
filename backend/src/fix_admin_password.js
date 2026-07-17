/**
 * fix_admin_password.js
 * Upserts the admin user with a freshly hashed password.
 * Run once: node src/fix_admin_password.js
 */
"use strict";
require("dotenv").config();
const bcrypt = require("bcryptjs");
const pool   = require("./db");

async function main() {
  const hash = await bcrypt.hash("Admin@1234", 10);
  console.log("Generated hash:", hash);

  // Upsert admin user
  const res = await pool.query(
    `INSERT INTO users (name, email, password_hash, role)
     VALUES ('Admin', 'admin@textile-erp.local', $1, 'admin')
     ON CONFLICT (LOWER(TRIM(email)))
     DO UPDATE SET password_hash = EXCLUDED.password_hash, role = 'admin', is_active = true
     RETURNING id, name, email, role`,
    [hash]
  );

  console.log("Admin user:", res.rows[0]);
  await pool.end();
}

main().catch(err => { console.error(err); process.exit(1); });
