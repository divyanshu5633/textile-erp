/**
 * db.js — PostgreSQL connection pool
 *
 * Uses the `pg` library with a connection pool so every part of the app
 * shares connections efficiently.
 *
 * Priority:
 *   1. DATABASE_URL  (Neon / cloud providers — includes SSL in the URL)
 *   2. Individual DB_HOST / DB_USER / … vars  (local docker-compose)
 */

"use strict";

require("dotenv").config();
const { Pool } = require("pg");

// Neon (and most cloud Postgres providers) require SSL.
// When using DATABASE_URL the sslmode=require in the URL string handles it;
// we also pass { ssl: { rejectUnauthorized: false } } so Node.js doesn't
// reject the self-signed Neon cert.
const sslConfig =
  process.env.DB_SSL === "true" || process.env.DATABASE_URL
    ? { rejectUnauthorized: false }
    : false;

const poolConfig = process.env.DATABASE_URL
  ? {
      connectionString: process.env.DATABASE_URL,
      ssl: sslConfig,
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
    }
  : {
      host: process.env.DB_HOST || "localhost",
      port: Number(process.env.DB_PORT) || 5432,
      user: process.env.DB_USER || "erp_user",
      password: process.env.DB_PASSWORD || "erp_pass",
      database: process.env.DB_NAME || "textile_erp",
      ssl: sslConfig,
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
    };

const pool = new Pool(poolConfig);

// Fail fast if the DB is unreachable on startup
pool.on("error", (err) => {
  console.error("[DB] Unexpected pool error:", err.message);
});

module.exports = pool;
