/**
 * routes/transactions.js
 *
 * POST /api/transactions/purchase   — Credit Purchase entry
 * POST /api/transactions/sale       — Credit Sale entry
 * GET  /api/transactions            — list journal entries (with filters)
 * GET  /api/transactions/:id        — get journal entry + lines
 *
 * Posting logic:
 *   Credit Purchase: Dr. Purchase Account, Cr. Party (Sundry Creditor)
 *   Credit Sale:     Dr. Party (Sundry Debtor),  Cr. Sales Account
 *
 *   GST lines are also posted when gst_amount > 0:
 *   Purchase: additional Dr. Input GST A/c
 *   Sale:     additional Cr. Output GST A/c
 *
 * All journal posting is delegated to Phase 1's postJournal().
 */

"use strict";

const express           = require("express");
const pool              = require("../db");
const { requireAuth }   = require("../auth");
const { postJournal, getAccountBalance } = require("../ledger");

const router = express.Router();

// ── GET /api/transactions/next-voucher-no ──────────────────────────────────────
router.get("/next-voucher-no", requireAuth(), async (req, res, next) => {
  try {
    const type = req.query.voucher_type || "Purchase";
    const prefix = type === "Purchase" ? "PUR-" : type === "Sale" ? "SAL-" : `${type.slice(0, 3).toUpperCase()}-`;

    const { rows } = await pool.query(
      `SELECT voucher_no FROM journal_entries WHERE voucher_type = $1`,
      [type]
    );

    let maxNum = 0;
    for (const r of rows) {
      const v = r.voucher_no || "";
      if (v.startsWith(prefix)) {
        const numStr = v.slice(prefix.length);
        const num = parseInt(numStr, 10);
        if (!isNaN(num) && num > maxNum) {
          maxNum = num;
        }
      }
    }

    const nextNum = maxNum + 1;
    const nextVoucherNo = `${prefix}${String(nextNum).padStart(4, "0")}`;

    res.json({ voucher_type: type, prefix, next_num: nextNum, next_voucher_no: nextVoucherNo });
  } catch (err) { next(err); }
});

// ── Helper: resolve a "well-known" account by group name ─────────────────────
// For purchase/sale ledgers we look up accounts by their group name
// rather than hard-coding IDs, so the system works regardless of insert order.
async function findOrCreateSystemAccount(client, name, groupName) {
  const existing = await client.query(
    "SELECT id FROM accounts WHERE LOWER(TRIM(name)) = LOWER($1)",
    [name]
  );
  if (existing.rows.length) return existing.rows[0].id;

  // Auto-create the system ledger account (Admin can rename/reassign later)
  const grpRes = await client.query(
    "SELECT id FROM account_groups WHERE name = $1",
    [groupName]
  );
  if (!grpRes.rows.length) throw new Error(`Account group '${groupName}' not found.`);

  const accRes = await client.query(
    `INSERT INTO accounts (name, group_id, opening_balance_type)
     VALUES ($1, $2, 'Dr') RETURNING id`,
    [name, grpRes.rows[0].id]
  );
  return accRes.rows[0].id;
}

// ─── POST /api/transactions/purchase ─────────────────────────────────────────
/**
 * Body:
 * {
 *   entry_date:    "YYYY-MM-DD",
 *   voucher_no:    "PUR-001",
 *   narration:     "...",
 *   party_id:      <account_id of supplier>,
 *   lines: [
 *     { item_id, qty, rate, sgst_rate, cgst_rate, igst_rate }
 *   ]
 * }
 *
 * Totals are calculated server-side to prevent tampering.
 */
router.post("/purchase", requireAuth("admin", "office", "billing"), async (req, res, next) => {
  const client = await pool.connect();
  try {
    const { entry_date, voucher_no, narration, party_id, lines } = req.body;

    if (!entry_date || !voucher_no || !party_id || !Array.isArray(lines) || !lines.length) {
      return res.status(400).json({ error: "entry_date, voucher_no, party_id, and lines[] are required." });
    }

    // ── Compute totals ──────────────────────────────────────────────────────
    let subtotal   = 0;
    let totalSGST  = 0;
    let totalCGST  = 0;
    let totalIGST  = 0;

    for (const line of lines) {
      const lineAmt  = parseFloat(line.qty || 0) * parseFloat(line.rate || 0);
      const sgstAmt  = lineAmt * (parseFloat(line.sgst_rate || 0) / 100);
      const cgstAmt  = lineAmt * (parseFloat(line.cgst_rate || 0) / 100);
      const igstAmt  = lineAmt * (parseFloat(line.igst_rate || 0) / 100);

      subtotal  += lineAmt;
      totalSGST += sgstAmt;
      totalCGST += cgstAmt;
      totalIGST += igstAmt;
    }

    const round4 = (n) => Math.round(n * 10000) / 10000;
    subtotal  = round4(subtotal);
    totalSGST = round4(totalSGST);
    totalCGST = round4(totalCGST);
    totalIGST = round4(totalIGST);
    const grandTotal = round4(subtotal + totalSGST + totalCGST + totalIGST);

    // ── Resolve ledger accounts ─────────────────────────────────────────────
    await client.query("BEGIN");

    const purchaseAccId = await findOrCreateSystemAccount(
      client, "Purchase Account", "Purchase Accounts"
    );

    // Build journal lines
    const journalLines = [
      { account_id: purchaseAccId, debit_amount: subtotal, credit_amount: 0 },
    ];

    // GST input tax lines
    if (totalSGST > 0) {
      const sgstAccId = await findOrCreateSystemAccount(client, "Input SGST", "Current Assets");
      journalLines.push({ account_id: sgstAccId, debit_amount: totalSGST, credit_amount: 0 });
    }
    if (totalCGST > 0) {
      const cgstAccId = await findOrCreateSystemAccount(client, "Input CGST", "Current Assets");
      journalLines.push({ account_id: cgstAccId, debit_amount: totalCGST, credit_amount: 0 });
    }
    if (totalIGST > 0) {
      const igstAccId = await findOrCreateSystemAccount(client, "Input IGST", "Current Assets");
      journalLines.push({ account_id: igstAccId, debit_amount: totalIGST, credit_amount: 0 });
    }

    // Cr. Party (Sundry Creditor)
    journalLines.push({ account_id: party_id, debit_amount: 0, credit_amount: grandTotal });

    const result = await postJournal(
      client,
      {
        entry_date,
        voucher_type:      "Purchase",
        voucher_no,
        narration:         narration || `Credit purchase — ${voucher_no}`,
        created_by:        req.user?.name || "system",
        created_by_user_id: req.user?.sub || null,
      },
      journalLines
    );

    // Write stock_movements (purchase = stock in)
    for (const line of lines) {
      if (line.item_id && parseFloat(line.qty || 0) > 0) {
        await client.query(
          `INSERT INTO stock_movements
             (item_id, movement_type, qty, reference_voucher_id, department_id, entry_date, narration, created_by)
           VALUES ($1, 'purchase', $2, $3, $4, $5, $6, $7)`,
          [
            line.item_id,
            parseFloat(line.qty),
            result.journalEntryId,
            req.body.department_id || null,
            entry_date,
            narration || `Credit purchase — ${voucher_no}`,
            req.user?.name || "system",
          ]
        );
      }
    }

    await client.query("COMMIT");

    res.status(201).json({
      journal_entry_id: result.journalEntryId,
      subtotal,
      gst: { sgst: totalSGST, cgst: totalCGST, igst: totalIGST },
      grand_total: grandTotal,
      lines: result.lines,
    });
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    if (err.message.includes("unbalanced")) {
      return res.status(422).json({ error: err.message });
    }
    next(err);
  } finally {
    client.release();
  }
});

// ─── POST /api/transactions/sale ─────────────────────────────────────────────
/**
 * Credit Sale: Dr. Party (Sundry Debtor), Cr. Sales + GST Payable
 */
router.post("/sale", requireAuth("admin", "office", "billing"), async (req, res, next) => {
  const client = await pool.connect();
  try {
    const { entry_date, voucher_no, narration, party_id, lines } = req.body;

    if (!entry_date || !voucher_no || !party_id || !Array.isArray(lines) || !lines.length) {
      return res.status(400).json({ error: "entry_date, voucher_no, party_id, and lines[] are required." });
    }

    // ── Compute totals ──────────────────────────────────────────────────────
    let subtotal  = 0, totalSGST = 0, totalCGST = 0, totalIGST = 0;

    for (const line of lines) {
      const lineAmt = parseFloat(line.qty || 0) * parseFloat(line.rate || 0);
      subtotal  += lineAmt;
      totalSGST += lineAmt * (parseFloat(line.sgst_rate || 0) / 100);
      totalCGST += lineAmt * (parseFloat(line.cgst_rate || 0) / 100);
      totalIGST += lineAmt * (parseFloat(line.igst_rate || 0) / 100);
    }

    const round4 = (n) => Math.round(n * 10000) / 10000;
    subtotal  = round4(subtotal);
    totalSGST = round4(totalSGST);
    totalCGST = round4(totalCGST);
    totalIGST = round4(totalIGST);
    const grandTotal = round4(subtotal + totalSGST + totalCGST + totalIGST);

    // ── Build journal lines ─────────────────────────────────────────────────
    await client.query("BEGIN");

    const salesAccId = await findOrCreateSystemAccount(
      client, "Sales Account", "Sales Accounts"
    );

    // Dr. Party (full amount incl. GST)
    const journalLines = [
      { account_id: party_id, debit_amount: grandTotal, credit_amount: 0 },
      // Cr. Sales (net amount)
      { account_id: salesAccId, debit_amount: 0, credit_amount: subtotal },
    ];

    // Cr. GST payable accounts
    if (totalSGST > 0) {
      const sgstAccId = await findOrCreateSystemAccount(client, "Output SGST Payable", "Current Liabilities");
      journalLines.push({ account_id: sgstAccId, debit_amount: 0, credit_amount: totalSGST });
    }
    if (totalCGST > 0) {
      const cgstAccId = await findOrCreateSystemAccount(client, "Output CGST Payable", "Current Liabilities");
      journalLines.push({ account_id: cgstAccId, debit_amount: 0, credit_amount: totalCGST });
    }
    if (totalIGST > 0) {
      const igstAccId = await findOrCreateSystemAccount(client, "Output IGST Payable", "Current Liabilities");
      journalLines.push({ account_id: igstAccId, debit_amount: 0, credit_amount: totalIGST });
    }

    const result = await postJournal(
      client,
      {
        entry_date,
        voucher_type:       "Sale",
        voucher_no,
        narration:          narration || `Credit sale — ${voucher_no}`,
        created_by:         req.user?.name || "system",
        created_by_user_id: req.user?.sub || null,
      },
      journalLines
    );

    // Write stock_movements (sale = stock out)
    for (const line of lines) {
      if (line.item_id && parseFloat(line.qty || 0) > 0) {
        await client.query(
          `INSERT INTO stock_movements
             (item_id, movement_type, qty, reference_voucher_id, department_id, entry_date, narration, created_by)
           VALUES ($1, 'sale', $2, $3, $4, $5, $6, $7)`,
          [
            line.item_id,
            parseFloat(line.qty),
            result.journalEntryId,
            req.body.department_id || null,
            entry_date,
            narration || `Credit sale — ${voucher_no}`,
            req.user?.name || "system",
          ]
        );
      }
    }

    await client.query("COMMIT");

    res.status(201).json({
      journal_entry_id: result.journalEntryId,
      subtotal,
      gst: { sgst: totalSGST, cgst: totalCGST, igst: totalIGST },
      grand_total: grandTotal,
      lines: result.lines,
    });
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    if (err.message.includes("unbalanced")) {
      return res.status(422).json({ error: err.message });
    }
    next(err);
  } finally {
    client.release();
  }
});

// ─── GET /api/transactions ────────────────────────────────────────────────────
router.get("/", requireAuth(), async (req, res, next) => {
  try {
    const { voucher_type, from_date, to_date, limit = 50, offset = 0 } = req.query;
    const conditions = ["1=1"];
    const params     = [];

    if (voucher_type) {
      params.push(voucher_type);
      conditions.push(`je.voucher_type = $${params.length}`);
    }
    if (from_date) {
      params.push(from_date);
      conditions.push(`je.entry_date >= $${params.length}`);
    }
    if (to_date) {
      params.push(to_date);
      conditions.push(`je.entry_date <= $${params.length}`);
    }

    params.push(Number(limit), Number(offset));

    const { rows } = await pool.query(
      `SELECT je.id, je.entry_date, je.voucher_type, je.voucher_no,
              je.narration, je.created_by, je.created_at,
              COALESCE(SUM(jl.debit_amount), 0) AS total_amount
       FROM   journal_entries je
       LEFT   JOIN journal_lines jl ON jl.journal_entry_id = je.id
       WHERE  ${conditions.join(" AND ")}
       GROUP  BY je.id
       ORDER  BY je.entry_date DESC, je.id DESC
       LIMIT  $${params.length - 1} OFFSET $${params.length}`,
      params
    );

    res.json(rows);
  } catch (err) { next(err); }
});

// ─── GET /api/transactions/:id ────────────────────────────────────────────────
router.get("/:id", requireAuth(), async (req, res, next) => {
  try {
    const entryRes = await pool.query(
      "SELECT * FROM journal_entries WHERE id = $1",
      [req.params.id]
    );
    if (!entryRes.rows.length) return res.status(404).json({ error: "Transaction not found." });

    const linesRes = await pool.query(
      `SELECT jl.*, a.name AS account_name
       FROM   journal_lines jl
       JOIN   accounts a ON a.id = jl.account_id
       WHERE  jl.journal_entry_id = $1
       ORDER  BY jl.id`,
      [req.params.id]
    );

    res.json({ entry: entryRes.rows[0], lines: linesRes.rows });
  } catch (err) { next(err); }
});

module.exports = router;
