/**
 * index.js — Express server entry point (Phase 1 skeleton)
 *
 * Phase 1 only exposes a health-check endpoint.
 * API routes will be added in Phase 2 (masters + transaction screens).
 */

"use strict";

require("dotenv").config();
const express = require("express");
const pool    = require("./db");

const app  = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());

// ── Health check ──────────────────────────────────────────────────────────────
app.get("/health", async (_req, res) => {
  try {
    await pool.query("SELECT 1");
    res.json({ status: "ok", db: "connected" });
  } catch (err) {
    res.status(503).json({ status: "error", message: err.message });
  }
});

// ── Default 404 ───────────────────────────────────────────────────────────────
app.use((_req, res) => {
  res.status(404).json({ error: "Route not found" });
});

app.listen(PORT, () => {
  console.log(`[server] Textile ERP backend running on http://localhost:${PORT}`);
  console.log(`[server] Health: GET http://localhost:${PORT}/health`);
});

module.exports = app;
