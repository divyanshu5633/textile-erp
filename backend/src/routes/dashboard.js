/**
 * routes/dashboard.js
 *
 * GET /api/dashboard/stats — Live counts & financial overview from shared database
 */

"use strict";

const express         = require("express");
const pool            = require("../db");
const { requireAuth } = require("../auth");
const { getAccountBalance } = require("../ledger");

const router = express.Router();

const ROUND = (n) => Math.round(n * 10000) / 10000;

router.get("/stats", requireAuth(), async (req, res, next) => {
  try {
    const today = new Date().toISOString().slice(0, 10);

    // 1. Total Parties Count
    const partiesCountRes = await pool.query(
      `SELECT COUNT(*)::int AS count FROM accounts WHERE is_party = TRUE AND is_active = TRUE`
    );

    // 2. Total Active Items Count
    const itemsCountRes = await pool.query(
      `SELECT COUNT(*)::int AS count FROM items WHERE is_active = TRUE`
    );

    // 3. Total Vouchers Count
    const vouchersCountRes = await pool.query(
      `SELECT COUNT(*)::int AS count FROM journal_entries`
    );

    // 4. Receivables & Payables from Party accounts
    const { rows: partyAccounts } = await pool.query(
      `SELECT a.id, a.name, a.group_id, ag.name AS group_name
       FROM   accounts a
       JOIN   account_groups ag ON ag.id = a.group_id
       WHERE  a.is_active = TRUE
         AND  (a.is_party = TRUE OR ag.name IN ('Sundry Debtors', 'Sundry Creditors'))`
    );

    let totalReceivables = 0;
    let totalPayables    = 0;

    await Promise.all(
      partyAccounts.map(async (acc) => {
        const bal = await getAccountBalance(pool, acc.id, today);
        if (bal.side === "Dr") totalReceivables = ROUND(totalReceivables + bal.balance);
        else if (bal.side === "Cr") totalPayables = ROUND(totalPayables + bal.balance);
      })
    );

    // 5. Recent 5 Journal Entries
    const { rows: recentVouchers } = await pool.query(
      `SELECT je.id, je.entry_date, je.voucher_type, je.voucher_no,
              je.narration, je.created_by, je.created_at,
              COALESCE(SUM(jl.debit_amount), 0)::float AS total_amount
       FROM   journal_entries je
       LEFT   JOIN journal_lines jl ON jl.journal_entry_id = je.id
       GROUP  BY je.id
       ORDER  BY je.entry_date DESC, je.id DESC
       LIMIT  5`
    );

    res.json({
      total_parties:      partiesCountRes.rows[0].count,
      total_items:        itemsCountRes.rows[0].count,
      total_vouchers:     vouchersCountRes.rows[0].count,
      total_receivables:  totalReceivables,
      total_payables:     totalPayables,
      recent_vouchers:    recentVouchers,
    });
  } catch (err) { next(err); }
});

module.exports = router;
