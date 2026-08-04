/**
 * index.js — Express server (Phase 2)
 *
 * Mounts all route modules:
 *   /api/auth          — login, me
 *   /api/accounts      — account master
 *   /api/account-groups — group list
 *   /api/items         — item master
 *   /api/item-groups   — item group list
 *   /api/transactions  — purchase + sale + list
 */

"use strict";

require("dotenv").config();
const express    = require("express");
const cors       = require("cors");
const pool       = require("./db");

const { extractCompanyId } = require("./middleware/company");

// Route modules
const authRoutes         = require("./routes/auth");
const companyRoutes      = require("./routes/companies");
const accountRoutes      = require("./routes/accounts");
const itemRoutes         = require("./routes/items");
const transactionRoutes  = require("./routes/transactions");
const reportRoutes       = require("./routes/reports");
const dashboardRoutes    = require("./routes/dashboard");
const inventoryRoutes    = require("./routes/inventory");
const ordersRoutes       = require("./routes/orders");
const advancesRoutes     = require("./routes/advances");
const agentsRoutes       = require("./routes/agents");
const partyRatesRoutes   = require("./routes/party_rates");
const transporterRoutes  = require("./routes/transporters");

const app  = express();
const PORT = process.env.PORT || 3000;

// ── Global middleware ─────────────────────────────────────────────────────────
app.use(cors({
  origin: (origin, callback) => {
    // Allow any localhost port in development
    if (!origin || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
      return callback(null, true);
    }
    return callback(null, true);
  },
  credentials: true,
}));
app.use(express.json());
app.use(extractCompanyId);

// ── Routes ────────────────────────────────────────────────────────────────────
app.use("/api/auth",         authRoutes);
app.use("/api/companies",    companyRoutes);
app.use("/api/accounts",     accountRoutes);
app.use("/api/items",        itemRoutes);
app.use("/api/transactions", transactionRoutes);
app.use("/api/reports",      reportRoutes);
app.use("/api/dashboard",    dashboardRoutes);
app.use("/api/inventory",    inventoryRoutes);
app.use("/api/orders",       ordersRoutes);
app.use("/api/advances",     advancesRoutes);
app.use("/api/agents",        agentsRoutes);
app.use("/api/party-rates",   partyRatesRoutes);
app.use("/api/transporters",  transporterRoutes);

// Top-level aliases for groups
app.use("/api/account-groups", (req, res, next) => { req.url = "/account-groups" + (req.url === "/" ? "" : req.url); accountRoutes(req, res, next); });
app.use("/api/item-groups",    (req, res, next) => { req.url = "/item-groups"    + (req.url === "/" ? "" : req.url); itemRoutes(req, res, next); });

// ── Health check ──────────────────────────────────────────────────────────────
app.get("/health", async (_req, res) => {
  try {
    await pool.query("SELECT 1");
    res.json({ status: "ok", db: "connected" });
  } catch (err) {
    res.status(503).json({ status: "error", message: err.message });
  }
});

// ── 404 ───────────────────────────────────────────────────────────────────────
app.use((_req, res) => {
  res.status(404).json({ error: "Route not found." });
});

// ── Global error handler ──────────────────────────────────────────────────────
// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  console.error("[ERROR]", err.message);
  res.status(500).json({ error: "Internal server error.", detail: err.message });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`[server] Textile ERP backend  →  http://localhost:${PORT}`);
  console.log(`[server] Network access       →  http://192.168.29.107:${PORT}`);
  console.log(`[server] Health check         →  GET /health`);
});

module.exports = app;
