/**
 * routes/party_rates.js
 *
 * Party-wise Item Rate Master
 *
 * GET  /api/party-rates               — list rates (filter by account_id, item_id)
 * GET  /api/party-rates/lookup        — quick rate lookup for account+item combo
 * POST /api/party-rates               — create or update (upsert) a rate
 * DELETE /api/party-rates/:id         — remove a rate override
 */

"use strict";

const express         = require("express");
const pool            = require("../db");
const { requireAuth } = require("../auth");

const router = express.Router();

// ── GET /api/party-rates/lookup?account_id=&item_id= ─────────────────────────
router.get("/lookup", requireAuth(), async (req, res, next) => {
  try {
    const { account_id, item_id } = req.query;
    const companyId = req.companyId;
    if (!account_id || !item_id) {
      return res.status(400).json({ error: "account_id and item_id are required." });
    }

    const { rows } = await pool.query(
      `SELECT pir.id, pir.account_id, pir.item_id, pir.rate::float,
              a.name AS party_name, i.name AS item_name, i.unit
       FROM   party_item_rates pir
       JOIN   accounts a ON a.id = pir.account_id
       JOIN   items    i ON i.id = pir.item_id
       WHERE  pir.account_id = $1 AND pir.item_id = $2 AND pir.company_id = $3`,
      [account_id, item_id, companyId]
    );

    if (!rows.length) {
      return res.json({ found: false, rate: null });
    }
    return res.json({ found: true, ...rows[0] });
  } catch (err) { next(err); }
});

// ── GET /api/party-rates?account_id= ─────────────────────────────────────────
router.get("/", requireAuth(), async (req, res, next) => {
  try {
    const { account_id, item_id } = req.query;
    const companyId  = req.companyId;
    const conditions = ["pir.company_id = $1"];
    const params     = [companyId];

    if (account_id) {
      params.push(account_id);
      conditions.push(`pir.account_id = $${params.length}`);
    }
    if (item_id) {
      params.push(item_id);
      conditions.push(`pir.item_id = $${params.length}`);
    }

    const { rows } = await pool.query(
      `SELECT pir.id,
              pir.account_id,  a.name AS party_name,
              pir.item_id,     i.name AS item_name, i.unit,
              pir.rate::float,
              pir.created_at,  pir.updated_at
       FROM   party_item_rates pir
       JOIN   accounts a ON a.id = pir.account_id
       JOIN   items    i ON i.id = pir.item_id
       WHERE  ${conditions.join(" AND ")}
       ORDER  BY a.name, i.name`,
      params
    );

    res.json(rows);
  } catch (err) { next(err); }
});

// ── POST /api/party-rates ─────────────────────────────────────────────────────
router.post("/", requireAuth("admin", "office", "billing"), async (req, res, next) => {
  try {
    const { account_id, item_id, rate } = req.body;
    const companyId = req.companyId;
    if (!account_id || !item_id || rate === undefined || rate === null) {
      return res.status(400).json({ error: "account_id, item_id, and rate are required." });
    }

    const rateVal = parseFloat(rate);
    if (isNaN(rateVal) || rateVal < 0) {
      return res.status(400).json({ error: "rate must be a non-negative number." });
    }

    const [acctCheck, itemCheck] = await Promise.all([
      pool.query("SELECT id, name FROM accounts WHERE id = $1 AND company_id = $2", [account_id, companyId]),
      pool.query("SELECT id, name, unit FROM items WHERE id = $1 AND company_id = $2", [item_id, companyId]),
    ]);
    if (!acctCheck.rows.length) return res.status(404).json({ error: "Party (account) not found." });
    if (!itemCheck.rows.length) return res.status(404).json({ error: "Item not found." });

    const { rows } = await pool.query(
      `INSERT INTO party_item_rates (account_id, item_id, rate, updated_at, company_id)
       VALUES ($1, $2, $3, NOW(), $4)
       ON CONFLICT (account_id, item_id)
       DO UPDATE SET rate = EXCLUDED.rate, updated_at = NOW()
       RETURNING id, account_id, item_id, rate::float, created_at, updated_at`,
      [account_id, item_id, rateVal, companyId]
    );

    res.status(201).json({
      ...rows[0],
      party_name: acctCheck.rows[0].name,
      item_name:  itemCheck.rows[0].name,
      unit:       itemCheck.rows[0].unit,
    });
  } catch (err) { next(err); }
});

// ── DELETE /api/party-rates/:id ───────────────────────────────────────────────
router.delete("/:id", requireAuth("admin", "office"), async (req, res, next) => {
  try {
    const companyId = req.companyId;
    const { rows } = await pool.query(
      "DELETE FROM party_item_rates WHERE id = $1 AND company_id = $2 RETURNING id",
      [req.params.id, companyId]
    );
    if (!rows.length) return res.status(404).json({ error: "Rate override not found." });
    res.json({ success: true, deleted_id: rows[0].id });
  } catch (err) { next(err); }
});

module.exports = router;
