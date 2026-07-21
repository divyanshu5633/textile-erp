/**
 * routes/advances.js
 *
 * Upar Entry — Advances received from a customer before final invoice.
 *
 * POST /api/advances              — Record advance (posts journal: Dr Cash/Bank, Cr Party)
 * GET  /api/advances              — List advances (filter: party_id, sale_order_id)
 * GET  /api/advances/outstanding  — Advances with available (unadjusted) balance for a party
 */

"use strict";

const express         = require("express");
const pool            = require("../db");
const { requireAuth } = require("../auth");
const { postJournal } = require("../ledger");

const router = express.Router();

// ── GET /api/advances/outstanding ─────────────────────────────────────────────
/**
 * Returns advances for a party that still have unadjusted balance.
 * Used by the Sale Entry UI to display the available advance before finalising invoice.
 */
router.get("/outstanding", requireAuth(), async (req, res, next) => {
  try {
    const { party_id, sale_order_id } = req.query;
    if (!party_id) return res.status(400).json({ error: "party_id is required." });

    const conditions = ["adv.account_id = $1", "adv.adjusted_amount < adv.amount"];
    const params     = [Number(party_id)];

    if (sale_order_id) {
      params.push(Number(sale_order_id));
      conditions.push(`adv.sale_order_id = $${params.length}`);
    }

    const { rows } = await pool.query(
      `SELECT adv.id, adv.account_id, adv.sale_order_id, adv.amount::float,
              adv.adjusted_amount::float,
              (adv.amount - adv.adjusted_amount)::float AS available,
              adv.entry_date, adv.remarks,
              je.voucher_no,
              so.order_no
       FROM   advances adv
       LEFT   JOIN journal_entries je ON je.id = adv.journal_entry_id
       LEFT   JOIN sale_orders     so ON so.id = adv.sale_order_id
       WHERE  ${conditions.join(" AND ")}
       ORDER  BY adv.entry_date, adv.id`,
      params
    );
    res.json(rows);
  } catch (err) { next(err); }
});

// ── GET /api/advances ─────────────────────────────────────────────────────────
router.get("/", requireAuth(), async (req, res, next) => {
  try {
    const { party_id, sale_order_id, limit = 50, offset = 0 } = req.query;
    const conditions = ["1=1"];
    const params     = [];

    if (party_id)      { params.push(Number(party_id));      conditions.push(`adv.account_id    = $${params.length}`); }
    if (sale_order_id) { params.push(Number(sale_order_id)); conditions.push(`adv.sale_order_id = $${params.length}`); }

    params.push(Number(limit), Number(offset));

    const { rows } = await pool.query(
      `SELECT adv.id, adv.account_id, a.name AS party_name,
              adv.sale_order_id, so.order_no,
              adv.amount::float, adv.adjusted_amount::float,
              (adv.amount - adv.adjusted_amount)::float AS available,
              adv.entry_date, adv.remarks,
              je.voucher_no
       FROM   advances adv
       JOIN   accounts a        ON a.id  = adv.account_id
       LEFT   JOIN sale_orders  so ON so.id = adv.sale_order_id
       LEFT   JOIN journal_entries je ON je.id = adv.journal_entry_id
       WHERE  ${conditions.join(" AND ")}
       ORDER  BY adv.entry_date DESC, adv.id DESC
       LIMIT  $${params.length - 1} OFFSET $${params.length}`,
      params
    );
    res.json(rows);
  } catch (err) { next(err); }
});

// ── POST /api/advances ────────────────────────────────────────────────────────
/**
 * Body:
 * {
 *   party_id:            <account_id of customer>,
 *   cash_bank_account_id:<account_id of Cash/Bank>,
 *   sale_order_id:       <optional sale order id>,
 *   amount:              <advance amount>,
 *   entry_date:          "YYYY-MM-DD",
 *   voucher_no:          "ADV-001",   (optional — auto-generated if omitted)
 *   remarks:             "Advance for SO-0001"
 * }
 *
 * Journal: Dr. Cash/Bank, Cr. Party (advance received = liability until delivery)
 */
router.post("/", requireAuth("admin", "office", "billing"), async (req, res, next) => {
  const client = await pool.connect();
  try {
    const {
      party_id,
      cash_bank_account_id,
      sale_order_id,
      amount,
      entry_date,
      remarks,
    } = req.body;

    if (!party_id || !cash_bank_account_id || !amount || !entry_date) {
      return res.status(400).json({
        error: "party_id, cash_bank_account_id, amount, and entry_date are required.",
      });
    }

    const advAmt = parseFloat(amount);
    if (isNaN(advAmt) || advAmt <= 0) {
      return res.status(400).json({ error: "amount must be a positive number." });
    }

    await client.query("BEGIN");

    // Auto-generate voucher number
    const { rows: prev } = await client.query(
      "SELECT voucher_no FROM journal_entries WHERE voucher_type = 'Advance' ORDER BY id DESC LIMIT 1"
    );
    let nextNo = 1;
    if (prev.length) {
      const m = (prev[0].voucher_no || "").match(/ADV-(\d+)$/);
      if (m) nextNo = parseInt(m[1], 10) + 1;
    }
    const voucherNo = `ADV-${String(nextNo).padStart(4, "0")}`;

    // Post journal: Dr Cash/Bank, Cr Party
    const journalResult = await postJournal(
      client,
      {
        entry_date,
        voucher_type:        "Advance",
        voucher_no:          voucherNo,
        narration:           remarks || `Advance received — ${voucherNo}`,
        created_by:          req.user?.name || "system",
        created_by_user_id:  req.user?.sub  || null,
        sale_order_id:       sale_order_id || null,
      },
      [
        { account_id: cash_bank_account_id, debit_amount: advAmt,  credit_amount: 0 },
        { account_id: party_id,             debit_amount: 0,        credit_amount: advAmt },
      ]
    );

    // Insert advance record
    const { rows: advRows } = await client.query(
      `INSERT INTO advances
         (account_id, sale_order_id, cash_bank_account_id, amount, adjusted_amount,
          entry_date, journal_entry_id, remarks)
       VALUES ($1, $2, $3, $4, 0, $5, $6, $7)
       RETURNING *`,
      [
        party_id,
        sale_order_id || null,
        cash_bank_account_id,
        advAmt,
        entry_date,
        journalResult.journalEntryId,
        remarks || null,
      ]
    );

    await client.query("COMMIT");

    res.status(201).json({
      advance:          advRows[0],
      journal_entry_id: journalResult.journalEntryId,
      voucher_no:       voucherNo,
      amount:           advAmt,
    });
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    next(err);
  } finally { client.release(); }
});

module.exports = router;
