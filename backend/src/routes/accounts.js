/**
 * routes/accounts.js
 *
 * GET  /api/accounts           — list (supports ?search=, ?is_party=true/false, ?group_id=)
 * POST /api/accounts           — create
 * GET  /api/accounts/:id       — get single
 * PUT  /api/accounts/:id       — update
 *
 * GET  /api/account-groups     — list all groups (for the group dropdown)
 * GET  /api/accounts/cash-bank — list cash & bank accounts (Cash-in-Hand + Bank Accounts groups)
 */

"use strict";

const express       = require("express");
const pool          = require("../db");
const { requireAuth } = require("../auth");

const router = express.Router();

// ── GET /api/accounts/cash-bank ──────────────────────────────────────────────
router.get("/cash-bank", requireAuth(), async (req, res, next) => {
  try {
    const { search = "", type } = req.query;
    const companyId = req.companyId;
    const params = [companyId];
    let searchClause = "";
    if (search) {
      params.push(`%${search}%`);
      searchClause = `AND a.name ILIKE $${params.length}`;
    }

    let groupCondition = "ag.name IN ('Cash-in-Hand', 'Bank Accounts')";
    if (type === 'cash') {
      groupCondition = "ag.name = 'Cash-in-Hand'";
    } else if (type === 'bank') {
      groupCondition = "ag.name = 'Bank Accounts'";
    }

    const { rows } = await pool.query(
      `SELECT a.id, a.name, ag.name AS group_name, ag.main_group,
              a.opening_balance::float, a.opening_balance_type, a.is_active
       FROM   accounts a
       JOIN   account_groups ag ON ag.id = a.group_id
       WHERE  a.company_id = $1
         AND  ${groupCondition}
         AND  a.is_active = TRUE
         ${searchClause}
       ORDER  BY ag.name, a.name`,
      params
    );
    res.json(rows);
  } catch (err) { next(err); }
});

// ── GET /api/account-groups ───────────────────────────────────────────────────
router.get("/account-groups", requireAuth(), async (req, res, next) => {
  try {
    const companyId = req.companyId;
    const { rows } = await pool.query(
      `SELECT id, name, main_group, parent_group_id
       FROM   account_groups
       WHERE  company_id = $1
       ORDER  BY main_group, name`,
      [companyId]
    );
    res.json(rows);
  } catch (err) { next(err); }
});

// ── GET /api/accounts ─────────────────────────────────────────────────────────
router.get("/", requireAuth(), async (req, res, next) => {
  try {
    const { search = "", is_party, group_id, limit = 50, offset = 0 } = req.query;
    const companyId = req.companyId;

    const conditions = ["a.company_id = $1"];
    const params     = [companyId];

    if (search) {
      params.push(`%${search}%`);
      conditions.push(`(a.name ILIKE $${params.length} OR COALESCE(a.phone, '') ILIKE $${params.length} OR COALESCE(a.gst_number, '') ILIKE $${params.length} OR COALESCE(a.address, '') ILIKE $${params.length} OR ag.name ILIKE $${params.length})`);
    }
    if (is_party !== undefined) {
      params.push(is_party === "true");
      conditions.push(`a.is_party = $${params.length}`);
    }
    if (group_id) {
      params.push(Number(group_id));
      conditions.push(`a.group_id = $${params.length}`);
    }

    params.push(Number(limit), Number(offset));

    const { rows } = await pool.query(
      `SELECT a.id, a.name, a.group_id, ag.name AS group_name, ag.main_group,
              a.opening_balance, a.opening_balance_type,
              a.is_party, a.gst_number, a.credit_limit,
              a.address, a.phone, a.is_active
       FROM   accounts a
       JOIN   account_groups ag ON ag.id = a.group_id
       WHERE  ${conditions.join(" AND ")}
       ORDER  BY a.name
       LIMIT  $${params.length - 1} OFFSET $${params.length}`,
      params
    );

    res.json(rows);
  } catch (err) { next(err); }
});

// ── GET /api/accounts/:id/credit-status ──────────────────────────────────────
router.get("/:id/credit-status", requireAuth(), async (req, res, next) => {
  try {
    const partyId = req.params.id;
    const companyId = req.companyId;

    const accRes = await pool.query(
      `SELECT a.id, a.name,
              a.credit_limit::float,
              a.opening_balance::float,
              a.opening_balance_type
       FROM   accounts a WHERE a.id = $1 AND a.company_id = $2`,
      [partyId, companyId]
    );
    if (!accRes.rows.length) return res.status(404).json({ error: "Account not found." });

    const acc = accRes.rows[0];

    const sumRes = await pool.query(
      `SELECT COALESCE(SUM(jl.debit_amount),  0)::float AS total_dr,
              COALESCE(SUM(jl.credit_amount), 0)::float AS total_cr
       FROM   journal_lines  jl
       JOIN   journal_entries je ON je.id = jl.journal_entry_id
       WHERE  jl.account_id = $1 AND jl.company_id = $2`,
      [partyId, companyId]
    );

    const openingSigned = acc.opening_balance_type === "Dr"
      ? acc.opening_balance : -acc.opening_balance;
    const outstanding = Math.round(
      (openingSigned + sumRes.rows[0].total_dr - sumRes.rows[0].total_cr) * 100
    ) / 100;

    const creditLimit = acc.credit_limit || 0;

    res.json({
      party_id:            acc.id,
      party_name:          acc.name,
      credit_limit:        creditLimit,
      has_limit:           creditLimit > 0,
      outstanding_balance: outstanding,
      available_credit:    creditLimit > 0 ? Math.max(0, creditLimit - outstanding) : null,
    });
  } catch (err) { next(err); }
});

// ── GET /api/accounts/:id/ledger ─────────────────────────────────────────────
router.get("/:id/ledger", requireAuth(), async (req, res, next) => {
  try {
    const { getAccountBalance } = require("../ledger");
    const accountId = req.params.id;
    const companyId = req.companyId;
    const { as_of_date } = req.query;

    const summary = await getAccountBalance(pool, accountId, as_of_date, companyId);

    const { rows: lines } = await pool.query(
      `SELECT jl.id, jl.debit_amount::float, jl.credit_amount::float,
              je.id AS journal_entry_id, je.entry_date, je.voucher_type, je.voucher_no, je.narration
       FROM   journal_lines jl
       JOIN   journal_entries je ON je.id = jl.journal_entry_id
       WHERE  jl.account_id = $1 AND jl.company_id = $2
       ORDER  BY je.entry_date ASC, je.id ASC, jl.id ASC`,
      [accountId, companyId]
    );

    const accRes = await pool.query(
      "SELECT opening_balance::float, opening_balance_type FROM accounts WHERE id = $1 AND company_id = $2",
      [accountId, companyId]
    );

    const openingBalance = accRes.rows[0]?.opening_balance || 0;
    const openingType = accRes.rows[0]?.opening_balance_type || 'Dr';

    let runningSigned = openingType === 'Dr' ? openingBalance : -openingBalance;

    const linesWithBalance = lines.map(line => {
      runningSigned += (line.debit_amount - line.credit_amount);
      const runningSide = runningSigned >= 0 ? 'Dr' : 'Cr';
      const runningAmount = Math.round(Math.abs(runningSigned) * 10000) / 10000;
      return {
        ...line,
        running_balance: runningAmount,
        running_side: runningSide,
      };
    });

    res.json({
      summary,
      opening_balance: openingBalance,
      opening_balance_type: openingType,
      lines: linesWithBalance,
    });
  } catch (err) { next(err); }
});

// ── GET /api/accounts/:id ─────────────────────────────────────────────────────
router.get("/:id", requireAuth(), async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT a.*, ag.name AS group_name, ag.main_group
       FROM   accounts a
       JOIN   account_groups ag ON ag.id = a.group_id
       WHERE  a.id = $1 AND a.company_id = $2`,
      [req.params.id, req.companyId]
    );
    if (!rows.length) return res.status(404).json({ error: "Account not found." });
    res.json(rows[0]);
  } catch (err) { next(err); }
});

// ── POST /api/accounts ────────────────────────────────────────────────────────
router.post("/", requireAuth("admin", "office", "billing"), async (req, res, next) => {
  try {
    const {
      name, group_id, opening_balance = 0, opening_balance_type = "Dr",
      is_party = false, gst_number, credit_limit, address, phone,
    } = req.body;
    const companyId = req.companyId;

    if (!name || !group_id) {
      return res.status(400).json({ error: "name and group_id are required." });
    }

    const { rows } = await pool.query(
      `INSERT INTO accounts
         (name, group_id, opening_balance, opening_balance_type,
          is_party, gst_number, credit_limit, address, phone, company_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
       RETURNING *`,
      [
        name.trim(), group_id, opening_balance, opening_balance_type,
        Boolean(is_party), gst_number || null, credit_limit || null,
        address || null, phone || null, companyId,
      ]
    );

    res.status(201).json(rows[0]);
  } catch (err) {
    if (err.code === "23505") {
      return res.status(409).json({ error: "An account with this name already exists." });
    }
    next(err);
  }
});

// ── PUT /api/accounts/:id ─────────────────────────────────────────────────────
router.put("/:id", requireAuth("admin", "office", "billing"), async (req, res, next) => {
  try {
    const {
      name, group_id, opening_balance, opening_balance_type,
      is_party, gst_number, credit_limit, address, phone, is_active,
    } = req.body;
    const companyId = req.companyId;

    const { rows } = await pool.query(
      `UPDATE accounts SET
         name                 = COALESCE($1, name),
         group_id             = COALESCE($2, group_id),
         opening_balance      = COALESCE($3, opening_balance),
         opening_balance_type = COALESCE($4, opening_balance_type),
         is_party             = COALESCE($5, is_party),
         gst_number           = COALESCE($6, gst_number),
         credit_limit         = COALESCE($7, credit_limit),
         address              = COALESCE($8, address),
         phone                = COALESCE($9, phone),
         is_active            = COALESCE($10, is_active)
       WHERE id = $11 AND company_id = $12
       RETURNING *`,
      [
        name?.trim(), group_id, opening_balance, opening_balance_type,
        is_party !== undefined ? Boolean(is_party) : undefined,
        gst_number, credit_limit, address, phone, is_active,
        req.params.id, companyId,
      ]
    );

    if (!rows.length) return res.status(404).json({ error: "Account not found." });
    res.json(rows[0]);
  } catch (err) {
    if (err.code === "23505") {
      return res.status(409).json({ error: "An account with this name already exists." });
    }
    next(err);
  }
});

module.exports = router;
