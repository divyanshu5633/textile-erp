/**
 * routes/agents.js
 *
 * Agent / Broker Master + Commission Report
 *
 * GET  /api/agents               — list all agents
 * POST /api/agents               — create agent
 * PUT  /api/agents/:id           — update agent
 *
 * GET  /api/agents/commission-report  — agent-wise commission summary (date range)
 */

"use strict";

const express         = require("express");
const pool            = require("../db");
const { requireAuth } = require("../auth");

const router = express.Router();

const ROUND = (n) => Math.round(n * 10000) / 10000;

// ── GET /api/agents ───────────────────────────────────────────────────────────
router.get("/", requireAuth(), async (req, res, next) => {
  try {
    const { search, limit = 100, offset = 0 } = req.query;
    const conditions = ["1=1"];
    const params     = [];

    if (search) {
      params.push(`%${search}%`);
      conditions.push(`a.name ILIKE $${params.length}`);
    }

    params.push(Number(limit), Number(offset));

    const { rows } = await pool.query(
      `SELECT id, name, commission_pct::float, phone, is_active, created_at
       FROM   agents
       WHERE  ${conditions.join(" AND ")}
       ORDER  BY name
       LIMIT  $${params.length - 1} OFFSET $${params.length}`,
      params
    );
    res.json(rows);
  } catch (err) { next(err); }
});

// ── POST /api/agents ──────────────────────────────────────────────────────────
router.post("/", requireAuth("admin", "office", "billing"), async (req, res, next) => {
  try {
    const { name, commission_pct = 0, phone } = req.body;
    if (!name) return res.status(400).json({ error: "name is required." });

    const { rows } = await pool.query(
      `INSERT INTO agents (name, commission_pct, phone)
       VALUES ($1, $2, $3) RETURNING *, commission_pct::float`,
      [name.trim(), parseFloat(commission_pct), phone || null]
    );
    res.status(201).json(rows[0]);
  } catch (err) {
    if (err.code === "23505") return res.status(409).json({ error: "An agent with this name already exists." });
    next(err);
  }
});

// ── PUT /api/agents/:id ───────────────────────────────────────────────────────
router.put("/:id", requireAuth("admin", "office"), async (req, res, next) => {
  try {
    const { name, commission_pct, phone, is_active } = req.body;
    const { rows } = await pool.query(
      `UPDATE agents SET
         name           = COALESCE($1, name),
         commission_pct = COALESCE($2, commission_pct),
         phone          = COALESCE($3, phone),
         is_active      = COALESCE($4, is_active)
       WHERE id = $5
       RETURNING *, commission_pct::float`,
      [name?.trim(), commission_pct != null ? parseFloat(commission_pct) : null, phone, is_active, req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: "Agent not found." });
    res.json(rows[0]);
  } catch (err) { next(err); }
});

// ── GET /api/agents/commission-report ────────────────────────────────────────
/**
 * Agent Commission Report
 * Returns total taxable sales value and commission earned per agent for a date range.
 *
 * Commission = SUM(taxable_value) × agent.commission_pct / 100
 * Taxable value = SUM of credit lines on "Sales Account" for that agent (excluding GST)
 *
 * Query params: from_date, to_date
 */
router.get("/commission-report", requireAuth(), async (req, res, next) => {
  try {
    const { from_date, to_date } = req.query;
    const toDate   = to_date   || new Date().toISOString().slice(0, 10);
    const fromDate = from_date || "2000-01-01";

    // Sum the Sales Account credit lines (taxable_value before GST)
    // then multiply by the agent's commission_pct
    const { rows } = await pool.query(
      `SELECT
         ag.id                             AS agent_id,
         ag.name                           AS agent_name,
         ag.commission_pct::float          AS commission_pct,
         COUNT(DISTINCT je.id)             AS invoice_count,
         SUM(jl.credit_amount)::float      AS total_taxable_value,
         (SUM(jl.credit_amount) * ag.commission_pct / 100)::float AS commission_amount
       FROM   agents ag
       JOIN   journal_entries je ON je.agent_id = ag.id
       JOIN   journal_lines   jl ON jl.journal_entry_id = je.id
       JOIN   accounts        acc ON acc.id = jl.account_id
       JOIN   account_groups  acg ON acg.id = acc.group_id
       WHERE  je.voucher_type = 'Sale'
         AND  je.entry_date  >= $1
         AND  je.entry_date  <= $2
         AND  jl.credit_amount > 0
         AND  (acc.name = 'Sales Account' OR acg.name = 'Sales Accounts')
       GROUP  BY ag.id, ag.name, ag.commission_pct
       ORDER  BY commission_amount DESC`,
      [fromDate, toDate]
    );

    const report = rows.map((r) => ({
      agent_id:            r.agent_id,
      agent_name:          r.agent_name,
      commission_pct:      ROUND(r.commission_pct),
      invoice_count:       parseInt(r.invoice_count, 10),
      total_invoice_value: ROUND(r.total_taxable_value),
      total_taxable_value: ROUND(r.total_taxable_value),
      commission_amount:   ROUND(r.commission_amount),
    }));

    res.json({
      from_date:         fromDate,
      to_date:           toDate,
      total_commission:  ROUND(report.reduce((s, r) => s + r.commission_amount, 0)),
      agents:            report,
    });
  } catch (err) { next(err); }
});

module.exports = router;
