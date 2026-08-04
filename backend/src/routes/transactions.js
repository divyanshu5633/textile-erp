/**
 * routes/transactions.js
 *
 * POST /api/transactions/purchase   — Credit Purchase entry
 * POST /api/transactions/sale       — Credit Sale entry
 * POST /api/transactions/receipt    — Cash/Bank Receipt (money received from party)
 * POST /api/transactions/payment    — Cash/Bank Payment (money paid to party)
 * GET  /api/transactions/open-bills — Per-invoice outstanding for a party
 * GET  /api/transactions            — list journal entries (with filters)
 * GET  /api/transactions/:id        — get journal entry + lines
 *
 * Posting logic:
 *   Credit Purchase: Dr. Purchase Account, Cr. Party (Sundry Creditor)
 *   Credit Sale:     Dr. Party (Sundry Debtor),  Cr. Sales Account
 *   Receipt:         Dr. Cash/Bank,              Cr. Party
 *   Payment:         Dr. Party,                  Cr. Cash/Bank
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
const gstApiService                      = require("../services/gstApiService");

const router = express.Router();

// ── GET /api/transactions/next-voucher-no ──────────────────────────────────────
router.get("/next-voucher-no", requireAuth(), async (req, res, next) => {
  try {
    const type = req.query.voucher_type || "Purchase";
    const prefixMap = {
      Purchase      : "PUR-",
      Sale          : "SAL-",
      Receipt       : "RCT-",
      Payment       : "PMT-",
      "Credit Note" : "CN-",
      "Debit Note"  : "DN-",
      Cancellation  : "CANC-",
    };
    const prefix = prefixMap[type] || `${type.slice(0, 3).toUpperCase()}-`;

    const { rows } = await pool.query(
      `SELECT voucher_no FROM journal_entries WHERE voucher_type = $1 AND company_id = $2`,
      [type, req.companyId]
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

// ── GET /api/transactions/open-bills ───────────────────────────────────────────────────────
/**
 * Returns all invoice journal entries for a party with their bill-wise
 * outstanding amount (original amount minus any previous allocations).
 *
 * Query params:
 *   party_id (required)
 *   type: 'debtor' | 'creditor'  (debtor = Sale invoices, creditor = Purchase)
 *   as_of_date (optional, defaults to today)
 */
router.get("/open-bills", requireAuth(), async (req, res, next) => {
  try {
    const { party_id, type = "debtor", as_of_date } = req.query;
    if (!party_id) return res.status(400).json({ error: "party_id is required." });

    const asOf  = as_of_date || new Date().toISOString().slice(0, 10);
    // Debtors = Sale invoices (party was Dr'd); Creditors = Purchase invoices (party was Cr'd)
    const voucherType = type === "creditor" ? "Purchase" : "Sale";

    // Fetch invoice journal entries that have a line for this party
    const { rows: invoices } = await pool.query(
      `SELECT
         je.id,
         je.entry_date,
         je.voucher_type,
         je.voucher_no,
         je.narration,
         -- Original invoice amount = the party's side of the posting
         ABS(SUM(
           CASE WHEN jl.account_id = $1
                THEN jl.debit_amount - jl.credit_amount
                ELSE 0 END
         ))::float  AS invoice_amount,
         -- Total already allocated (paid) against this invoice
         COALESCE((SELECT SUM(pa.allocated_amount)
                   FROM   payment_allocations pa
                   WHERE  pa.invoice_entry_id = je.id
                     AND  pa.party_id = $1
                     AND  pa.company_id = $4)::float, 0) AS paid_amount
       FROM journal_entries je
       JOIN journal_lines   jl ON jl.journal_entry_id = je.id
       WHERE je.voucher_type = $2
         AND je.entry_date  <= $3
         AND je.company_id  = $4
         AND jl.account_id  = $1
       GROUP BY je.id
       HAVING ABS(SUM(
                CASE WHEN jl.account_id = $1
                     THEN jl.debit_amount - jl.credit_amount
                     ELSE 0 END
              )) > 0
       ORDER BY je.entry_date ASC, je.id ASC`,
      [party_id, voucherType, asOf, req.companyId]
    );

    const ROUND4 = (n) => Math.round(n * 10000) / 10000;

    const bills = invoices.map((inv) => ({
      id              : inv.id,
      entry_date      : inv.entry_date,
      voucher_type    : inv.voucher_type,
      voucher_no      : inv.voucher_no,
      narration       : inv.narration,
      invoice_amount  : ROUND4(inv.invoice_amount),
      paid_amount     : ROUND4(inv.paid_amount),
      amount_due      : ROUND4(inv.invoice_amount - inv.paid_amount),
    })).filter((b) => b.amount_due > 0.001); // exclude fully settled bills

    res.json(bills);
  } catch (err) { next(err); }
});

// ── Helper: resolve a "well-known" account by group name ─────────────────────
// For purchase/sale ledgers we look up accounts by their group name
// rather than hard-coding IDs, so the system works regardless of insert order.
async function findOrCreateSystemAccount(client, name, groupName, companyId) {
  const existing = await client.query(
    "SELECT id FROM accounts WHERE LOWER(TRIM(name)) = LOWER($1) AND company_id = $2",
    [name, companyId]
  );
  if (existing.rows.length) return existing.rows[0].id;

  // Auto-create the system ledger account (Admin can rename/reassign later)
  const grpRes = await client.query(
    "SELECT id FROM account_groups WHERE name = $1 AND company_id = $2",
    [groupName, companyId]
  );
  if (!grpRes.rows.length) throw new Error(`Account group '${groupName}' not found for company ${companyId}.`);

  const accRes = await client.query(
    `INSERT INTO accounts (name, group_id, opening_balance_type, company_id)
     VALUES ($1, $2, 'Dr', $3) RETURNING id`,
    [name, grpRes.rows[0].id, companyId]
  );
  return accRes.rows[0].id;
}

async function updateSaleOrderStatus(client, saleOrderId) {
  if (!saleOrderId) return;
  const { rows: orderRows } = await client.query(
    "SELECT status FROM sale_orders WHERE id = $1",
    [saleOrderId]
  );
  if (!orderRows.length || orderRows[0].status === "cancelled") return;

  const { rows: lineTotals } = await client.query(
    `SELECT sol.item_id, sol.qty AS ordered_qty,
            COALESCE(SUM(sm.qty), 0)::float AS delivered_qty
     FROM   sale_order_lines sol
     LEFT JOIN journal_entries je ON je.sale_order_id = sol.sale_order_id
     LEFT JOIN stock_movements sm ON sm.reference_voucher_id = je.id
                                 AND sm.item_id = sol.item_id
                                 AND sm.movement_type = 'sale'
     WHERE  sol.sale_order_id = $1
     GROUP BY sol.id, sol.item_id, sol.qty`,
    [saleOrderId]
  );

  let totalOrdered   = 0;
  let totalDelivered = 0;
  for (const row of lineTotals) {
    totalOrdered   += parseFloat(row.ordered_qty || 0);
    totalDelivered += parseFloat(row.delivered_qty || 0);
  }

  let newStatus = "open";
  if (totalDelivered >= totalOrdered && totalOrdered > 0) {
    newStatus = "fulfilled";
  } else if (totalDelivered > 0) {
    newStatus = "partial";
  }

  await client.query(
    "UPDATE sale_orders SET status = $1 WHERE id = $2",
    [newStatus, saleOrderId]
  );
}

async function updatePurchaseOrderStatus(client, purchaseOrderId) {
  if (!purchaseOrderId) return;

  const { rows: orderRows } = await client.query(
    "SELECT status FROM purchase_orders WHERE id = $1",
    [purchaseOrderId]
  );
  if (!orderRows.length || orderRows[0].status === "cancelled") return;

  const { rows: lineTotals } = await client.query(
    `SELECT pol.item_id, pol.qty AS ordered_qty,
            COALESCE(SUM(sm.qty), 0)::float AS received_qty
     FROM   purchase_order_lines pol
     LEFT JOIN journal_entries je ON je.purchase_order_id = pol.purchase_order_id
     LEFT JOIN stock_movements sm ON sm.reference_voucher_id = je.id
                                 AND sm.item_id = pol.item_id
                                 AND sm.movement_type = 'purchase'
     WHERE  pol.purchase_order_id = $1
     GROUP BY pol.id, pol.item_id, pol.qty`,
    [purchaseOrderId]
  );

  let totalOrdered  = 0;
  let totalReceived = 0;
  for (const row of lineTotals) {
    totalOrdered  += parseFloat(row.ordered_qty || 0);
    totalReceived += parseFloat(row.received_qty || 0);
  }

  let newStatus = "open";
  if (totalReceived >= totalOrdered && totalOrdered > 0) {
    newStatus = "fulfilled";
  } else if (totalReceived > 0) {
    newStatus = "partial";
  }

  await client.query(
    "UPDATE purchase_orders SET status = $1 WHERE id = $2",
    [newStatus, purchaseOrderId]
  );
}

// ─── POST /api/transactions/purchase ─────────────────────────────────────────
/**
 * Body:
 * {
 *   entry_date:        "YYYY-MM-DD",
 *   voucher_no:        "PUR-001",
 *   narration:         "...",
 *   party_id:          <account_id of supplier>,
 *   purchase_order_id: <optional PO ID>,
 *   lines: [
 *     { item_id, qty, rate,
 *       discount_pct, discount_amt, freight,   // NEW
 *       tcs_rate,                              // NEW
 *       sgst_rate, cgst_rate, igst_rate }
 *   ]
 * }
 *
 * Line amount formula:
 *   taxable = (qty × rate) × (1 - disc_pct/100) - disc_amt + freight
 *   gst     = taxable × (sgst + cgst + igst) / 100
 *   tcs     = (taxable + gst) × tcs_rate / 100
 *   total   = taxable + gst + tcs
 */
router.post("/purchase", requireAuth("admin", "office", "billing"), async (req, res, next) => {
  const client = await pool.connect();
  try {
    const { entry_date, voucher_no, narration, party_id, lines, purchase_order_id, bill_type } = req.body;

    if (!entry_date || !voucher_no || !party_id || !Array.isArray(lines) || !lines.length) {
      return res.status(400).json({ error: "entry_date, voucher_no, party_id, and lines[] are required." });
    }

    // ── Compute totals ──────────────────────────────────────────────────────
    const round4 = (n) => Math.round(n * 10000) / 10000;
    let subtotal   = 0;  // sum of taxable amounts
    let totalSGST  = 0;
    let totalCGST  = 0;
    let totalIGST  = 0;
    let totalTCS   = 0;

    const computedLines = lines.map(line => {
      const qty         = parseFloat(line.qty          || 0);
      const rate        = parseFloat(line.rate         || 0);
      const disc_pct    = parseFloat(line.discount_pct || 0);
      const disc_amt    = parseFloat(line.discount_amt || 0);
      const freight     = parseFloat(line.freight      || 0);
      const tcs_rate    = parseFloat(line.tcs_rate     || 0);
      const sgst_rate   = parseFloat(line.sgst_rate    || 0);
      const cgst_rate   = parseFloat(line.cgst_rate    || 0);
      const igst_rate   = parseFloat(line.igst_rate    || 0);

      const base        = qty * rate;
      const taxable     = round4(base * (1 - disc_pct / 100) - disc_amt + freight);
      const sgst_amt    = round4(taxable * sgst_rate  / 100);
      const cgst_amt    = round4(taxable * cgst_rate  / 100);
      const igst_amt    = round4(taxable * igst_rate  / 100);
      const gstAmt      = sgst_amt + cgst_amt + igst_amt;
      const tcs_amt     = round4((taxable + gstAmt) * tcs_rate / 100);
      const line_total  = round4(taxable + gstAmt + tcs_amt);

      subtotal   += taxable;
      totalSGST  += sgst_amt;
      totalCGST  += cgst_amt;
      totalIGST  += igst_amt;
      totalTCS   += tcs_amt;

      return { ...line, qty, rate, disc_pct, disc_amt, freight, tcs_rate,
                        sgst_rate, cgst_rate, igst_rate,
                        taxable, sgst_amt, cgst_amt, igst_amt, tcs_amt, line_total };
    });

    subtotal   = round4(subtotal);
    totalSGST  = round4(totalSGST);
    totalCGST  = round4(totalCGST);
    totalIGST  = round4(totalIGST);
    totalTCS   = round4(totalTCS);
    const grandTotal = round4(subtotal + totalSGST + totalCGST + totalIGST + totalTCS);

    // ── Resolve ledger accounts ─────────────────────────────────────────────
    await client.query("BEGIN");

    const cid = req.companyId;
    const purchaseAccId = await findOrCreateSystemAccount(
      client, "Purchase Account", "Purchase Accounts", cid
    );

    // Build journal lines
    const journalLines = [
      { account_id: purchaseAccId, debit_amount: subtotal, credit_amount: 0 },
    ];

    // GST input tax lines
    if (totalSGST > 0) {
      const sgstAccId = await findOrCreateSystemAccount(client, "Input SGST", "Current Assets", cid);
      journalLines.push({ account_id: sgstAccId, debit_amount: totalSGST, credit_amount: 0 });
    }
    if (totalCGST > 0) {
      const cgstAccId = await findOrCreateSystemAccount(client, "Input CGST", "Current Assets", cid);
      journalLines.push({ account_id: cgstAccId, debit_amount: totalCGST, credit_amount: 0 });
    }
    if (totalIGST > 0) {
      const igstAccId = await findOrCreateSystemAccount(client, "Input IGST", "Current Assets", cid);
      journalLines.push({ account_id: igstAccId, debit_amount: totalIGST, credit_amount: 0 });
    }
    // TCS: Dr. TCS Receivable (we collected it from supplier? — actually on Purchase
    // the supplier collects TCS from us; Dr. TCS Receivable, Cr. Party is handled via grandTotal)
    if (totalTCS > 0) {
      const tcsAccId = await findOrCreateSystemAccount(client, "TCS Receivable", "Current Assets", cid);
      journalLines.push({ account_id: tcsAccId, debit_amount: totalTCS, credit_amount: 0 });
    }

    // Cr. Party (Sundry Creditor) — full amount incl. GST + TCS
    journalLines.push({ account_id: party_id, debit_amount: 0, credit_amount: grandTotal });

    const result = await postJournal(
      client,
      {
        entry_date,
        voucher_type:       "Purchase",
        voucher_no,
        narration:          narration || `Credit purchase — ${voucher_no}`,
        created_by:         req.user?.name || "system",
        created_by_user_id: req.user?.sub || null,
        purchase_order_id:  purchase_order_id || null,
        bill_type:          bill_type || "Input Goods",
        company_id:         cid,
      },
      journalLines
    );

    // Write purchase_invoice_lines
    for (const line of computedLines) {
      await client.query(
        `INSERT INTO purchase_invoice_lines
           (journal_entry_id, item_id, qty, rate,
            discount_pct, discount_amt, freight, tcs_rate,
            sgst_rate, cgst_rate, igst_rate,
            taxable_amt, sgst_amt, cgst_amt, igst_amt, tcs_amt, line_total, company_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)`,
        [
          result.journalEntryId,
          line.item_id,
          line.qty, line.rate,
          line.disc_pct, line.disc_amt, line.freight, line.tcs_rate,
          line.sgst_rate, line.cgst_rate, line.igst_rate,
          line.taxable, line.sgst_amt, line.cgst_amt, line.igst_amt, line.tcs_amt, line.line_total,
          cid,
        ]
      );
    }

    // Write stock_movements (purchase = stock in)
    for (const line of computedLines) {
      if (line.item_id && line.qty > 0) {
        await client.query(
          `INSERT INTO stock_movements
             (item_id, movement_type, qty, reference_voucher_id, department_id, entry_date, narration, created_by, company_id)
           VALUES ($1, 'purchase', $2, $3, $4, $5, $6, $7, $8)`,
          [
            line.item_id,
            line.qty,
            result.journalEntryId,
            req.body.department_id || null,
            entry_date,
            narration || `Credit purchase — ${voucher_no}`,
            req.user?.name || "system",
            cid,
          ]
        );
      }
    }

    if (purchase_order_id) {
      await updatePurchaseOrderStatus(client, purchase_order_id);
    }

    await client.query("COMMIT");

    res.status(201).json({
      journal_entry_id: result.journalEntryId,
      subtotal,
      gst: { sgst: totalSGST, cgst: totalCGST, igst: totalIGST },
      tcs: totalTCS,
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
 * Credit Sale: Dr. Party (Sundry Debtor), Cr. Sales + GST Payable [+ Cr. TCS Payable]
 * Optionally accepts:
 *   agent_id:      link to agent for commission tracking
 *   sale_order_id: link to sale order; triggers auto-adjustment of outstanding advances
 *
 * Line amount formula:
 *   taxable = (qty × rate) × (1 - disc_pct/100) - disc_amt + freight
 *   gst     = taxable × (sgst + cgst + igst) / 100
 *   tcs     = (taxable + gst) × tcs_rate / 100   [collected from buyer, added to their Dr.]
 */
router.post("/sale", requireAuth("admin", "office", "billing"), async (req, res, next) => {
  const client = await pool.connect();
  try {
    const { entry_date, voucher_no, narration, party_id, lines,
            agent_id, sale_order_id,
            transporter_id, vehicle_number, lr_number } = req.body;

    if (!entry_date || !voucher_no || !party_id || !Array.isArray(lines) || !lines.length) {
      return res.status(400).json({ error: "entry_date, voucher_no, party_id, and lines[] are required." });
    }

    // ── Compute totals ──────────────────────────────────────────────────────
    const round4 = (n) => Math.round(n * 10000) / 10000;
    let subtotal  = 0, totalSGST = 0, totalCGST = 0, totalIGST = 0, totalTCS = 0;

    const computedLines = lines.map(line => {
      const qty         = parseFloat(line.qty          || 0);
      const rate        = parseFloat(line.rate         || 0);
      const disc_pct    = parseFloat(line.discount_pct || 0);
      const disc_amt    = parseFloat(line.discount_amt || 0);
      const freight     = parseFloat(line.freight      || 0);
      const tcs_rate    = parseFloat(line.tcs_rate     || 0);
      const sgst_rate   = parseFloat(line.sgst_rate    || 0);
      const cgst_rate   = parseFloat(line.cgst_rate    || 0);
      const igst_rate   = parseFloat(line.igst_rate    || 0);

      const base        = qty * rate;
      const taxable     = round4(base * (1 - disc_pct / 100) - disc_amt + freight);
      const sgst_amt    = round4(taxable * sgst_rate  / 100);
      const cgst_amt    = round4(taxable * cgst_rate  / 100);
      const igst_amt    = round4(taxable * igst_rate  / 100);
      const gstAmt      = sgst_amt + cgst_amt + igst_amt;
      const tcs_amt     = round4((taxable + gstAmt) * tcs_rate / 100);
      const line_total  = round4(taxable + gstAmt + tcs_amt);

      subtotal  += taxable;
      totalSGST += sgst_amt;
      totalCGST += cgst_amt;
      totalIGST += igst_amt;
      totalTCS  += tcs_amt;

      return { ...line, qty, rate, disc_pct, disc_amt, freight, tcs_rate,
                        sgst_rate, cgst_rate, igst_rate,
                        taxable, sgst_amt, cgst_amt, igst_amt, tcs_amt, line_total };
    });

    subtotal   = round4(subtotal);
    totalSGST  = round4(totalSGST);
    totalCGST  = round4(totalCGST);
    totalIGST  = round4(totalIGST);
    totalTCS   = round4(totalTCS);
    const grandTotal = round4(subtotal + totalSGST + totalCGST + totalIGST + totalTCS);

    // ── Build journal lines ─────────────────────────────────────────────────
    await client.query("BEGIN");

    const cid = req.companyId;
    const salesAccId = await findOrCreateSystemAccount(
      client, "Sales Account", "Sales Accounts", cid
    );

    // Dr. Party (full amount incl. GST + TCS)
    const journalLines = [
      { account_id: party_id, debit_amount: grandTotal, credit_amount: 0 },
      // Cr. Sales (net taxable amount)
      { account_id: salesAccId, debit_amount: 0, credit_amount: subtotal },
    ];

    // Cr. GST payable accounts
    if (totalSGST > 0) {
      const sgstAccId = await findOrCreateSystemAccount(client, "Output SGST Payable", "Current Liabilities", cid);
      journalLines.push({ account_id: sgstAccId, debit_amount: 0, credit_amount: totalSGST });
    }
    if (totalCGST > 0) {
      const cgstAccId = await findOrCreateSystemAccount(client, "Output CGST Payable", "Current Liabilities", cid);
      journalLines.push({ account_id: cgstAccId, debit_amount: 0, credit_amount: totalCGST });
    }
    if (totalIGST > 0) {
      const igstAccId = await findOrCreateSystemAccount(client, "Output IGST Payable", "Current Liabilities", cid);
      journalLines.push({ account_id: igstAccId, debit_amount: 0, credit_amount: totalIGST });
    }
    // Cr. TCS Payable (collected from buyer, to be remitted to govt)
    if (totalTCS > 0) {
      const tcsAccId = await findOrCreateSystemAccount(client, "TCS Payable", "Current Liabilities", cid);
      journalLines.push({ account_id: tcsAccId, debit_amount: 0, credit_amount: totalTCS });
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
        agent_id:           agent_id      || null,
        sale_order_id:      sale_order_id || null,
        transporter_id:     transporter_id || null,
        vehicle_number:     vehicle_number || null,
        lr_number:          lr_number      || null,
        company_id:         cid,
      },
      journalLines
    );

    // Write sales_invoice_lines
    for (const line of computedLines) {
      await client.query(
        `INSERT INTO sales_invoice_lines
           (journal_entry_id, item_id, qty, rate,
            discount_pct, discount_amt, freight, tcs_rate,
            sgst_rate, cgst_rate, igst_rate,
            taxable_amt, sgst_amt, cgst_amt, igst_amt, tcs_amt, line_total, company_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)`,
        [
          result.journalEntryId,
          line.item_id,
          line.qty, line.rate,
          line.disc_pct, line.disc_amt, line.freight, line.tcs_rate,
          line.sgst_rate, line.cgst_rate, line.igst_rate,
          line.taxable, line.sgst_amt, line.cgst_amt, line.igst_amt, line.tcs_amt, line.line_total,
          cid,
        ]
      );
    }

    // Write stock_movements (sale = stock out)
    for (const line of computedLines) {
      if (line.item_id && line.qty > 0) {
        await client.query(
          `INSERT INTO stock_movements
             (item_id, movement_type, qty, reference_voucher_id, department_id, entry_date, narration, created_by, company_id)
           VALUES ($1, 'sale', $2, $3, $4, $5, $6, $7, $8)`,
          [
            line.item_id,
            line.qty,
            result.journalEntryId,
            req.body.department_id || null,
            entry_date,
            narration || `Credit sale — ${voucher_no}`,
            req.user?.name || "system",
            cid,
          ]
        );
      }
    }

    // ── Auto-adjust outstanding advances for this order (FIFO) ──────────────
    let totalAdvanceApplied = 0;
    if (sale_order_id) {
      const { rows: outstandingAdvances } = await client.query(
        `SELECT id, amount::float, adjusted_amount::float, journal_entry_id
         FROM   advances
         WHERE  sale_order_id = $1
           AND  account_id   = $2
           AND  company_id   = $3
           AND  adjusted_amount < amount
         ORDER  BY entry_date, id`,
        [sale_order_id, party_id, cid]
      );

      let remainingInvoice = grandTotal;

      for (const adv of outstandingAdvances) {
        if (remainingInvoice <= 0) break;
        const available = adv.amount - adv.adjusted_amount;
        const toApply   = Math.min(available, remainingInvoice);
        if (toApply <= 0) continue;

        await client.query(
          `INSERT INTO payment_allocations
             (payment_entry_id, invoice_entry_id, party_id, allocated_amount, company_id)
           VALUES ($1, $2, $3, $4, $5)`,
          [adv.journal_entry_id, result.journalEntryId, party_id, toApply, cid]
        );

        await client.query(
          `UPDATE advances SET adjusted_amount = adjusted_amount + $1 WHERE id = $2`,
          [toApply, adv.id]
        );

        remainingInvoice    -= toApply;
        totalAdvanceApplied += toApply;
      }

      await updateSaleOrderStatus(client, sale_order_id);
    }

    await client.query("COMMIT");

    const _r4 = (n) => Math.round(n * 10000) / 10000;
    res.status(201).json({
      journal_entry_id: result.journalEntryId,
      subtotal,
      gst: { sgst: totalSGST, cgst: totalCGST, igst: totalIGST },
      tcs:              totalTCS,
      grand_total:      grandTotal,
      advance_applied:  _r4(totalAdvanceApplied),
      net_receivable:   _r4(grandTotal - totalAdvanceApplied),
      lines:            result.lines,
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
    const params     = [req.companyId];
    const conditions = ["je.company_id = $1"];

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
      `SELECT je.*, t.name AS transporter_name, t.gstin AS transporter_gstin
       FROM   journal_entries je
       LEFT   JOIN transporters t ON t.id = je.transporter_id
       WHERE  je.id = $1 AND je.company_id = $2`,
      [req.params.id, req.companyId]
    );
    if (!entryRes.rows.length) return res.status(404).json({ error: "Transaction not found." });

    const entry = entryRes.rows[0];

    const linesRes = await pool.query(
      `SELECT jl.*, a.name AS account_name, a.is_party, a.gst_number, a.address, a.phone
       FROM   journal_lines jl
       JOIN   accounts a ON a.id = jl.account_id
       WHERE  jl.journal_entry_id = $1 AND jl.company_id = $2
       ORDER  BY jl.id`,
      [req.params.id, req.companyId]
    );

    // Find party account line
    const partyLine = linesRes.rows.find(l => l.is_party);

    let invoiceLines = [];
    if (entry.voucher_type === "Sale") {
      const invLinesRes = await pool.query(
        `SELECT sil.*, i.name AS item_name, i.unit, i.hsn_code
         FROM   sales_invoice_lines sil
         JOIN   items i ON i.id = sil.item_id
         WHERE  sil.journal_entry_id = $1 AND sil.company_id = $2
         ORDER  BY sil.id`,
        [req.params.id, req.companyId]
      );
      invoiceLines = invLinesRes.rows;
    } else if (entry.voucher_type === "Purchase") {
      const invLinesRes = await pool.query(
        `SELECT pil.*, i.name AS item_name, i.unit, i.hsn_code
         FROM   purchase_invoice_lines pil
         JOIN   items i ON i.id = pil.item_id
         WHERE  pil.journal_entry_id = $1 AND pil.company_id = $2
         ORDER  BY pil.id`,
        [req.params.id, req.companyId]
      );
      invoiceLines = invLinesRes.rows;
    }

    res.json({
      entry,
      lines: linesRes.rows,
      invoice_lines: invoiceLines,
      party: partyLine ? {
        id: partyLine.account_id,
        name: partyLine.account_name,
        gst_number: partyLine.gst_number,
        address: partyLine.address,
        phone: partyLine.phone,
      } : null,
    });
  } catch (err) { next(err); }
});

// ─── PUT /api/transactions/sale/:id/transporter ──────────────────────────────
// Allows attaching or updating transporter / vehicle details on a saved sale
router.put("/sale/:id/transporter", requireAuth("admin", "office", "billing"), async (req, res, next) => {
  try {
    const { transporter_id, vehicle_number, lr_number } = req.body;
    const { rows } = await pool.query(
      `UPDATE journal_entries SET
         transporter_id = COALESCE($1, transporter_id),
         vehicle_number = COALESCE($2, vehicle_number),
         lr_number      = COALESCE($3, lr_number)
       WHERE id = $4 AND voucher_type = 'Sale'
       RETURNING id, transporter_id, vehicle_number, lr_number`,
      [transporter_id || null, vehicle_number || null, lr_number || null, req.params.id]
    );

    if (!rows.length) return res.status(404).json({ error: "Sale invoice not found." });
    res.json(rows[0]);
  } catch (err) { next(err); }
});

// ─── POST /api/transactions/sale/:id/einvoice ────────────────────────────────
// Generates E-Invoice (IRN) for a saved sale invoice
router.post("/sale/:id/einvoice", requireAuth("admin", "office", "billing"), async (req, res, next) => {
  try {
    const entryRes = await pool.query(
      "SELECT * FROM journal_entries WHERE id = $1 AND voucher_type = 'Sale'",
      [req.params.id]
    );
    if (!entryRes.rows.length) {
      return res.status(404).json({ error: "Sale invoice not found." });
    }

    const invoice = entryRes.rows[0];

    if (invoice.irn && invoice.irn_status === "GENERATED") {
      return res.json({
        message: "E-Invoice (IRN) already generated for this invoice.",
        irn: invoice.irn,
        ack_no: invoice.ack_no,
        ack_date: invoice.ack_date,
        irn_status: invoice.irn_status,
        irn_generated_at: invoice.irn_generated_at,
      });
    }

    // Call GST API service (mock or live)
    const irnResult = await gstApiService.generateEInvoice(invoice);

    // Save returned IRN details to database
    const updateRes = await pool.query(
      `UPDATE journal_entries SET
         irn              = $1,
         ack_no           = $2,
         ack_date         = $3,
         irn_status       = $4,
         irn_generated_at = $5
       WHERE id = $6
       RETURNING id, irn, ack_no, ack_date, irn_status, irn_generated_at`,
      [
        irnResult.irn,
        irnResult.ack_no,
        irnResult.ack_date,
        irnResult.status || "GENERATED",
        irnResult.ack_date,
        invoice.id,
      ]
    );

    res.json({
      success: true,
      message: "E-Invoice (IRN) generated successfully.",
      ...updateRes.rows[0],
    });
  } catch (err) {
    res.status(400).json({ error: err.message || "Failed to generate E-Invoice." });
  }
});

// ─── POST /api/transactions/sale/:id/ewaybill ────────────────────────────────
// Generates E-Way Bill for a saved sale invoice
router.post("/sale/:id/ewaybill", requireAuth("admin", "office", "billing"), async (req, res, next) => {
  try {
    const entryRes = await pool.query(
      `SELECT je.*, t.name AS transporter_name, t.vehicle_number AS transporter_default_vehicle
       FROM   journal_entries je
       LEFT   JOIN transporters t ON t.id = je.transporter_id
       WHERE  je.id = $1 AND je.voucher_type = 'Sale'`,
      [req.params.id]
    );

    if (!entryRes.rows.length) {
      return res.status(404).json({ error: "Sale invoice not found." });
    }

    const invoice = entryRes.rows[0];

    // Determine vehicle number: entry vehicle_number takes precedence, fallback to transporter default
    const vehicleNumber = (invoice.vehicle_number || invoice.transporter_default_vehicle || "").trim();

    // Mandatory Transporter Vehicle Number check (Business rule validation)
    if (!vehicleNumber) {
      return res.status(400).json({
        error: "Vehicle number is required to generate E-Way Bill. Please update transporter details.",
      });
    }

    if (invoice.eway_bill_no && invoice.eway_bill_status === "GENERATED") {
      return res.json({
        message: "E-Way Bill already generated for this invoice.",
        eway_bill_no: invoice.eway_bill_no,
        eway_bill_status: invoice.eway_bill_status,
        eway_bill_generated_at: invoice.eway_bill_generated_at,
        eway_bill_valid_until: invoice.eway_bill_valid_until,
      });
    }

    // Call GST API service (mock or live)
    const ewayResult = await gstApiService.generateEWayBill({
      ...invoice,
      vehicle_number: vehicleNumber,
    });

    // Save returned E-Way Bill details to database
    const updateRes = await pool.query(
      `UPDATE journal_entries SET
         eway_bill_no           = $1,
         eway_bill_status        = $2,
         eway_bill_generated_at = $3,
         eway_bill_valid_until  = $4,
         vehicle_number         = COALESCE(vehicle_number, $5)
       WHERE id = $6
       RETURNING id, eway_bill_no, eway_bill_status, eway_bill_generated_at, eway_bill_valid_until, vehicle_number`,
      [
        ewayResult.eway_bill_no,
        ewayResult.status || "GENERATED",
        ewayResult.eway_bill_generated_at,
        ewayResult.eway_bill_valid_until,
        vehicleNumber,
        invoice.id,
      ]
    );

    res.json({
      success: true,
      message: "E-Way Bill generated successfully.",
      ...updateRes.rows[0],
    });
  } catch (err) {
    res.status(400).json({ error: err.message || "Failed to generate E-Way Bill." });
  }
});


// ─── POST /api/transactions/receipt ───────────────────────────────────────────────────────────────
/**
 * Cash/Bank Receipt — money received FROM a party (they pay us).
 *
 * Body:
 * {
 *   entry_date:           "YYYY-MM-DD",
 *   voucher_no:           "RCT-0001",
 *   narration:            "...",
 *   cash_bank_account_id: <account id under Cash-in-Hand or Bank Accounts>,
 *   party_id:             <Sundry Debtor account id>,
 *   amount:               <total amount received>,
 *   allocations: [
 *     { invoice_entry_id: <id>, amount: <allocated amount> }  // optional bill-wise
 *   ]
 * }
 *
 * Journal: Dr. Cash/Bank,  Cr. Party
 */
router.post("/receipt", requireAuth("admin", "office", "billing"), async (req, res, next) => {
  const client = await pool.connect();
  try {
    const {
      entry_date,
      voucher_no,
      narration,
      cash_bank_account_id,
      party_id,
      amount,
      allocations = [],
      voucher_type,
      mode,
      payment_mode,
      ref_no,
      cheque_no,
      bank_name,
      cheque_date,
      cheque_status,
      card_last4,
      card_approval_code,
    } = req.body;

    if (!entry_date || !voucher_no || !cash_bank_account_id || !party_id || !amount) {
      return res.status(400).json({
        error: "entry_date, voucher_no, cash_bank_account_id, party_id, and amount are required.",
      });
    }

    const totalAmount = parseFloat(amount);
    if (isNaN(totalAmount) || totalAmount <= 0) {
      return res.status(400).json({ error: "amount must be a positive number." });
    }

    // Validate account group
    const { rows: [accRow] } = await client.query(
      `SELECT a.id, ag.name AS group_name FROM accounts a JOIN account_groups ag ON ag.id = a.group_id WHERE a.id = $1`,
      [cash_bank_account_id]
    );
    if (!accRow) {
      return res.status(400).json({ error: "Invalid cash/bank account selected." });
    }

    const reqType = voucher_type || (mode === 'bank' ? 'Bank Receipt' : mode === 'cash' ? 'Cash Receipt' : 'Receipt');

    if ((reqType === 'Cash Receipt' || reqType === 'Cash Payment') && accRow.group_name !== 'Cash-in-Hand') {
      return res.status(400).json({ error: "Cash Receipt cannot select a Bank Account." });
    }
    if ((reqType === 'Bank Receipt' || reqType === 'Bank Payment') && accRow.group_name !== 'Bank Accounts') {
      return res.status(400).json({ error: "Bank Receipt cannot select Cash in Hand." });
    }

    // Validate allocations don't exceed payment amount
    const allocTotal = allocations.reduce((s, a) => s + parseFloat(a.amount || 0), 0);
    if (allocTotal > totalAmount + 0.001) {
      return res.status(400).json({
        error: `Allocations total (${allocTotal}) exceeds amount received (${totalAmount}).`,
      });
    }

    let finalNarration = narration || `Receipt from party — ${voucher_no}`;
    const primaryRef = ref_no || cheque_no || '';
    if (primaryRef || bank_name || payment_mode) {
      const details = [payment_mode && `Mode: ${payment_mode}`, primaryRef && `Ref: ${primaryRef}`, bank_name && `Bank: ${bank_name}`].filter(Boolean).join(', ');
      if (details && !finalNarration.includes(details)) finalNarration += ` (${details})`;
    }

    await client.query("BEGIN");

    // Journal: Dr. Cash/Bank, Cr. Party
    const result = await postJournal(
      client,
      {
        entry_date,
        voucher_type:        reqType || "Receipt",
        voucher_no,
        narration:           finalNarration,
        created_by:          req.user?.name || "system",
        created_by_user_id:  req.user?.sub  || null,
        payment_mode:        payment_mode || null,
        ref_no:              primaryRef || null,
        bank_name:           bank_name || null,
        cheque_date:         cheque_date || null,
        cheque_status:       cheque_status || null,
        card_last4:          card_last4 || null,
        card_approval_code:  card_approval_code || null,
        company_id:          req.companyId,
      },
      [
        { account_id: cash_bank_account_id, debit_amount: totalAmount, credit_amount: 0 },
        { account_id: party_id,             debit_amount: 0, credit_amount: totalAmount },
      ]
    );

    const paymentEntryId = result.journalEntryId;

    // Write bill-wise allocations
    for (const alloc of allocations) {
      const allocAmt = parseFloat(alloc.amount || 0);
      if (allocAmt <= 0 || !alloc.invoice_entry_id) continue;

      await client.query(
        `INSERT INTO payment_allocations
           (payment_entry_id, invoice_entry_id, party_id, allocated_amount, company_id)
         VALUES ($1, $2, $3, $4, $5)`,
        [paymentEntryId, alloc.invoice_entry_id, party_id, allocAmt, req.companyId]
      );
    }

    await client.query("COMMIT");

    res.status(201).json({
      journal_entry_id:  paymentEntryId,
      voucher_type:      reqType || "Receipt",
      voucher_no,
      amount:            totalAmount,
      allocations_count: allocations.filter((a) => parseFloat(a.amount || 0) > 0).length,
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

// ─── POST /api/transactions/payment ───────────────────────────────────────────────────────────────
/**
 * Cash/Bank Payment — money paid TO a party (we pay them).
 *
 * Body:
 * {
 *   entry_date:           "YYYY-MM-DD",
 *   voucher_no:           "PMT-0001",
 *   narration:            "...",
 *   cash_bank_account_id: <account id under Cash-in-Hand or Bank Accounts>,
 *   party_id:             <Sundry Creditor account id>,
 *   amount:               <total amount paid>,
 *   allocations: [
 *     { invoice_entry_id: <id>, amount: <allocated amount> }  // optional bill-wise
 *   ]
 * }
 *
 * Journal: Dr. Party, Cr. Cash/Bank
 */
router.post("/payment", requireAuth("admin", "office", "billing"), async (req, res, next) => {
  const client = await pool.connect();
  try {
    const {
      entry_date,
      voucher_no,
      narration,
      cash_bank_account_id,
      party_id,
      amount,
      allocations = [],
      voucher_type,
      mode,
      payment_mode,
      ref_no,
      cheque_no,
      bank_name,
      cheque_date,
      cheque_status,
      card_last4,
      card_approval_code,
    } = req.body;

    if (!entry_date || !voucher_no || !cash_bank_account_id || !party_id || !amount) {
      return res.status(400).json({
        error: "entry_date, voucher_no, cash_bank_account_id, party_id, and amount are required.",
      });
    }

    const totalAmount = parseFloat(amount);
    if (isNaN(totalAmount) || totalAmount <= 0) {
      return res.status(400).json({ error: "amount must be a positive number." });
    }

    // Validate account group
    const { rows: [accRow] } = await client.query(
      `SELECT a.id, ag.name AS group_name FROM accounts a JOIN account_groups ag ON ag.id = a.group_id WHERE a.id = $1`,
      [cash_bank_account_id]
    );
    if (!accRow) {
      return res.status(400).json({ error: "Invalid cash/bank account selected." });
    }

    const reqType = voucher_type || (mode === 'bank' ? 'Bank Payment' : mode === 'cash' ? 'Cash Payment' : 'Payment');

    if ((reqType === 'Cash Receipt' || reqType === 'Cash Payment') && accRow.group_name !== 'Cash-in-Hand') {
      return res.status(400).json({ error: "Cash Payment cannot select a Bank Account." });
    }
    if ((reqType === 'Bank Receipt' || reqType === 'Bank Payment') && accRow.group_name !== 'Bank Accounts') {
      return res.status(400).json({ error: "Bank Payment cannot select Cash in Hand." });
    }

    // Validate allocations don't exceed payment amount
    const allocTotal = allocations.reduce((s, a) => s + parseFloat(a.amount || 0), 0);
    if (allocTotal > totalAmount + 0.001) {
      return res.status(400).json({
        error: `Allocations total (${allocTotal}) exceeds amount paid (${totalAmount}).`,
      });
    }

    let finalNarration = narration || `Payment to party — ${voucher_no}`;
    const primaryRef = ref_no || cheque_no || '';
    if (primaryRef || bank_name || payment_mode) {
      const details = [payment_mode && `Mode: ${payment_mode}`, primaryRef && `Ref: ${primaryRef}`, bank_name && `Bank: ${bank_name}`].filter(Boolean).join(', ');
      if (details && !finalNarration.includes(details)) finalNarration += ` (${details})`;
    }

    await client.query("BEGIN");

    // Journal: Dr. Party, Cr. Cash/Bank
    const result = await postJournal(
      client,
      {
        entry_date,
        voucher_type:        reqType || "Payment",
        voucher_no,
        narration:           finalNarration,
        created_by:          req.user?.name || "system",
        created_by_user_id:  req.user?.sub  || null,
        payment_mode:        payment_mode || null,
        ref_no:              primaryRef || null,
        bank_name:           bank_name || null,
        cheque_date:         cheque_date || null,
        cheque_status:       cheque_status || null,
        card_last4:          card_last4 || null,
        card_approval_code:  card_approval_code || null,
        company_id:          req.companyId,
      },
      [
        { account_id: party_id,             debit_amount: totalAmount, credit_amount: 0 },
        { account_id: cash_bank_account_id, debit_amount: 0, credit_amount: totalAmount },
      ]
    );

    const paymentEntryId = result.journalEntryId;

    // Write bill-wise allocations
    for (const alloc of allocations) {
      const allocAmt = parseFloat(alloc.amount || 0);
      if (allocAmt <= 0 || !alloc.invoice_entry_id) continue;

      await client.query(
        `INSERT INTO payment_allocations
           (payment_entry_id, invoice_entry_id, party_id, allocated_amount, company_id)
         VALUES ($1, $2, $3, $4, $5)`,
        [paymentEntryId, alloc.invoice_entry_id, party_id, allocAmt, req.companyId]
      );
    }

    await client.query("COMMIT");

    res.status(201).json({
      journal_entry_id:  paymentEntryId,
      voucher_type:      "Payment",
      voucher_no,
      amount:            totalAmount,
      allocations_count: allocations.filter((a) => parseFloat(a.amount || 0) > 0).length,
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

// ─── GET /api/transactions/sale/:id/cancel-eligibility ───────────────────────
/**
 * Returns whether a sale invoice can be cancelled at the IRP, and if not,
 * what the user should do instead (issue a credit note).
 *
 * Response shape:
 *   { can_cancel, reason, directive, irn, irn_generated_at,
 *     cancel_deadline, has_eway_bill, time_remaining_ms }
 */
router.get("/sale/:id/cancel-eligibility", requireAuth(), async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT id, voucher_type, voucher_no, entry_date,
              irn, irn_status, irn_generated_at,
              eway_bill_no, eway_bill_status,
              cancelled_at
       FROM journal_entries
       WHERE id = $1 AND company_id = $2`,
      [req.params.id, req.companyId]
    );
    if (!rows.length) return res.status(404).json({ error: "Invoice not found." });

    const inv = rows[0];

    // Already cancelled
    if (inv.cancelled_at) {
      return res.json({
        can_cancel:       false,
        reason:           "already_cancelled",
        directive:        null,
        irn:              inv.irn,
        irn_generated_at: inv.irn_generated_at,
        cancel_deadline:  null,
        has_eway_bill:    Boolean(inv.eway_bill_no),
        time_remaining_ms:0,
      });
    }

    // No IRN — simple cancel always allowed
    if (!inv.irn) {
      return res.json({
        can_cancel:       true,
        reason:           "no_irn",
        directive:        "cancel",
        irn:              null,
        irn_generated_at: null,
        cancel_deadline:  null,
        has_eway_bill:    false,
        time_remaining_ms:null,
      });
    }

    const hasEway    = Boolean(inv.eway_bill_no && inv.eway_bill_status === "GENERATED");
    const generatedAt = new Date(inv.irn_generated_at);
    const deadline    = new Date(generatedAt.getTime() + 24 * 60 * 60 * 1000);
    const now         = new Date();
    const remaining   = deadline - now;
    const withinWindow = remaining > 0;

    if (hasEway) {
      return res.json({
        can_cancel:       false,
        reason:           "eway_bill_exists",
        directive:        "credit_note",
        irn:              inv.irn,
        irn_generated_at: inv.irn_generated_at,
        cancel_deadline:  deadline.toISOString(),
        has_eway_bill:    true,
        time_remaining_ms:Math.max(0, remaining),
      });
    }

    if (!withinWindow) {
      return res.json({
        can_cancel:       false,
        reason:           "irn_window_expired",
        directive:        "credit_note",
        irn:              inv.irn,
        irn_generated_at: inv.irn_generated_at,
        cancel_deadline:  deadline.toISOString(),
        has_eway_bill:    false,
        time_remaining_ms:0,
      });
    }

    // IRN within 24h, no e-way bill — cancel is allowed
    return res.json({
      can_cancel:       true,
      reason:           "irn_within_window",
      directive:        "cancel",
      irn:              inv.irn,
      irn_generated_at: inv.irn_generated_at,
      cancel_deadline:  deadline.toISOString(),
      has_eway_bill:    false,
      time_remaining_ms:Math.max(0, remaining),
    });
  } catch (err) { next(err); }
});

// ─── POST /api/transactions/sale/:id/cancel ───────────────────────────────────
/**
 * Cancel a Sale invoice.
 * Body: { reason_code: 'DUPLICATE'|'GSTIN_ERROR'|'ORDER_CANCELLED'|'OTHER' }
 *
 * Rules (enforced in order):
 *  1. Already cancelled → 409
 *  2. Has e-way bill    → 403 (use credit note)
 *  3. Has IRN and window expired → 403 (use credit note)
 *  4. Has IRN and within 24h → mock IRP cancel, then reversal
 *  5. No IRN → straight reversal
 */
router.post("/sale/:id/cancel", requireAuth("admin", "office", "billing"), async (req, res, next) => {
  const client = await pool.connect();
  try {
    const { reason_code } = req.body;

    // Fetch the invoice
    const { rows } = await client.query(
      `SELECT je.*,
              COALESCE(json_agg(json_build_object(
                'account_id',    jl.account_id,
                'debit_amount',  jl.debit_amount,
                'credit_amount', jl.credit_amount
              )) FILTER (WHERE jl.id IS NOT NULL), '[]') AS journal_lines
       FROM journal_entries je
       LEFT JOIN journal_lines jl ON jl.journal_entry_id = je.id
       WHERE je.id = $1 AND je.company_id = $2 AND je.voucher_type = 'Sale'
       GROUP BY je.id`,
      [req.params.id, req.companyId]
    );
    if (!rows.length) return res.status(404).json({ error: "Sale invoice not found." });

    const inv = rows[0];

    // 1. Already cancelled
    if (inv.cancelled_at) {
      return res.status(409).json({ error: "Invoice is already cancelled.", cancelled_at: inv.cancelled_at });
    }

    const hasEway    = Boolean(inv.eway_bill_no && inv.eway_bill_status === "GENERATED");
    const hasIrn     = Boolean(inv.irn);
    const generatedAt = hasIrn ? new Date(inv.irn_generated_at) : null;
    const deadline    = generatedAt ? new Date(generatedAt.getTime() + 24 * 60 * 60 * 1000) : null;
    const withinWindow = deadline ? (new Date() < deadline) : true;

    // 2. E-way bill blocks cancel
    if (hasEway) {
      return res.status(403).json({
        error:     "Cannot cancel: an E-Way Bill has already been generated for this invoice.",
        directive: "credit_note",
        code:      "EWB_BLOCKS_CANCEL",
      });
    }

    // 3. IRN window expired
    if (hasIrn && !withinWindow) {
      return res.status(403).json({
        error:           `Cannot cancel: the 24-hour IRN cancellation window closed on ${deadline.toISOString()}.`,
        directive:       "credit_note",
        code:            "IRN_WINDOW_EXPIRED",
        cancel_deadline: deadline.toISOString(),
      });
    }

    // 4. IRN within 24h — require reason_code, call mock IRP
    if (hasIrn && withinWindow) {
      if (!reason_code) {
        return res.status(400).json({
          error:        "reason_code is required for cancelling an invoice with an IRN.",
          valid_reasons: Object.keys(gstApiService.constructor.CANCEL_REASONS || {
            DUPLICATE: 1, GSTIN_ERROR: 2, ORDER_CANCELLED: 3, OTHER: 4,
          }),
        });
      }
      // Mock IRP call (validates reason_code internally)
      await gstApiService.cancelEInvoice(inv, reason_code);
    }

    // ── Post the reversing journal entry ──────────────────────────────────────
    await client.query("BEGIN");

    const revLines = inv.journal_lines.map((l) => ({
      account_id:    l.account_id,
      debit_amount:  parseFloat(l.credit_amount),  // swap Dr ↔ Cr
      credit_amount: parseFloat(l.debit_amount),
    }));

    // Generate a cancellation voucher number
    const { rows: vnoRows } = await client.query(
      `SELECT voucher_no FROM journal_entries WHERE voucher_type = 'Cancellation' AND company_id = $1`,
      [req.companyId]
    );
    let maxCancNum = 0;
    for (const r of vnoRows) {
      const n = parseInt((r.voucher_no || "").replace("CANC-", ""), 10);
      if (!isNaN(n) && n > maxCancNum) maxCancNum = n;
    }
    const cancVoucherNo = `CANC-${String(maxCancNum + 1).padStart(4, "0")}`;

    const { postJournal } = require("../ledger");
    const revResult = await postJournal(
      client,
      {
        entry_date:         inv.entry_date,
        voucher_type:       "Cancellation",
        voucher_no:         cancVoucherNo,
        narration:          `Cancellation of ${inv.voucher_no}${
          reason_code ? ` — ${reason_code.replace(/_/g, ' ')}` : ''
        }`,
        created_by:         req.user?.name  || "system",
        created_by_user_id: req.user?.sub   || null,
        company_id:         req.companyId,
      },
      revLines
    );

    // Mark the original invoice as cancelled
    await client.query(
      `UPDATE journal_entries SET
         cancelled_at        = NOW(),
         cancelled_by        = $1,
         cancellation_reason = $2,
         reversal_entry_id   = $3,
         irn_status          = CASE WHEN irn IS NOT NULL THEN 'CANCELLED' ELSE irn_status END
       WHERE id = $4`,
      [
        req.user?.name || "system",
        reason_code || null,
        revResult.journalEntryId,
        inv.id,
      ]
    );

    // Back-link the reversal entry to the original
    await client.query(
      `UPDATE journal_entries SET original_invoice_id = $1 WHERE id = $2`,
      [inv.id, revResult.journalEntryId]
    );

    await client.query("COMMIT");

    res.status(201).json({
      success:           true,
      cancelled_invoice: inv.voucher_no,
      reversal_entry_id: revResult.journalEntryId,
      reversal_voucher:  cancVoucherNo,
      irn_cancelled:     hasIrn,
      message:           `Invoice ${inv.voucher_no} cancelled. Reversal journal ${cancVoucherNo} posted.`,
    });
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    if (err.message?.includes("unbalanced")) {
      return res.status(422).json({ error: err.message });
    }
    next(err);
  } finally {
    client.release();
  }
});

// ─── POST /api/transactions/credit-note ───────────────────────────────────────
/**
 * Issue a Credit Note or Debit Note against an original sale invoice.
 *
 * Body:
 * {
 *   entry_date:           'YYYY-MM-DD',
 *   voucher_no:           'CN-0001',
 *   narration:            '...',
 *   original_invoice_id:  <journal_entry_id of original Sale>,
 *   party_id:             <account_id of party>,
 *   note_type:            'Credit Note' | 'Debit Note',
 *   lines: [
 *     { item_id, qty, rate, discount_pct, discount_amt, freight,
 *       tcs_rate, sgst_rate, cgst_rate, igst_rate }
 *   ]
 * }
 *
 * Journal posting:
 *   Credit Note (reduces party receivable):
 *     Dr. Sales Account   (credit amount)
 *     Dr. Output SGST/CGST/IGST Payable
 *     Cr. Party (Sundry Debtor)
 *
 *   Debit Note (increases party receivable — e.g. rate revision upward):
 *     Dr. Party (Sundry Debtor)
 *     Cr. Sales Account
 *     Cr. Output SGST/CGST/IGST Payable
 */
router.post("/credit-note", requireAuth("admin", "office", "billing"), async (req, res, next) => {
  const client = await pool.connect();
  try {
    const {
      entry_date, voucher_no, narration,
      original_invoice_id, party_id,
      note_type = "Credit Note",
      lines,
    } = req.body;

    if (!entry_date || !voucher_no || !original_invoice_id || !party_id ||
        !Array.isArray(lines) || !lines.length) {
      return res.status(400).json({
        error: "entry_date, voucher_no, original_invoice_id, party_id, and lines[] are required.",
      });
    }

    if (note_type !== "Credit Note" && note_type !== "Debit Note") {
      return res.status(400).json({ error: "note_type must be 'Credit Note' or 'Debit Note'." });
    }

    // Validate original invoice belongs to same company
    const { rows: origRows } = await pool.query(
      `SELECT id, voucher_no, voucher_type FROM journal_entries
       WHERE id = $1 AND company_id = $2`,
      [original_invoice_id, req.companyId]
    );
    if (!origRows.length) {
      return res.status(400).json({ error: "Original invoice not found or belongs to a different company." });
    }

    // ── Compute totals ──────────────────────────────────────────────────────
    const round4 = (n) => Math.round(n * 10000) / 10000;
    let subtotal = 0, totalSGST = 0, totalCGST = 0, totalIGST = 0, totalTCS = 0;

    const computedLines = lines.map((line) => {
      const qty       = parseFloat(line.qty          || 0);
      const rate      = parseFloat(line.rate         || 0);
      const discPct   = parseFloat(line.discount_pct || 0);
      const discAmt   = parseFloat(line.discount_amt || 0);
      const freight   = parseFloat(line.freight      || 0);
      const tcsRate   = parseFloat(line.tcs_rate     || 0);
      const sgstRate  = parseFloat(line.sgst_rate    || 0);
      const cgstRate  = parseFloat(line.cgst_rate    || 0);
      const igstRate  = parseFloat(line.igst_rate    || 0);

      const base      = qty * rate;
      const taxable   = round4(base * (1 - discPct / 100) - discAmt + freight);
      const sgstAmt   = round4(taxable * sgstRate  / 100);
      const cgstAmt   = round4(taxable * cgstRate  / 100);
      const igstAmt   = round4(taxable * igstRate  / 100);
      const gstAmt    = sgstAmt + cgstAmt + igstAmt;
      const tcsAmt    = round4((taxable + gstAmt) * tcsRate / 100);
      const lineTotal = round4(taxable + gstAmt + tcsAmt);

      subtotal  += taxable; totalSGST += sgstAmt;
      totalCGST += cgstAmt; totalIGST += igstAmt; totalTCS += tcsAmt;

      return {
        ...line, qty, rate, discPct, discAmt, freight, tcsRate,
        sgstRate, cgstRate, igstRate,
        taxable, sgstAmt, cgstAmt, igstAmt, tcsAmt, lineTotal,
      };
    });

    subtotal  = round4(subtotal);
    totalSGST = round4(totalSGST); totalCGST = round4(totalCGST);
    totalIGST = round4(totalIGST); totalTCS  = round4(totalTCS);
    const grandTotal = round4(subtotal + totalSGST + totalCGST + totalIGST + totalTCS);

    await client.query("BEGIN");
    const cid = req.companyId;

    const salesAccId = await findOrCreateSystemAccount(
      client, "Sales Account", "Sales Accounts", cid
    );

    let journalLines;
    if (note_type === "Credit Note") {
      // Dr. Sales (reduce revenue), Dr. GST payables (reduce liability), Cr. Party
      journalLines = [
        { account_id: salesAccId, debit_amount: subtotal,   credit_amount: 0 },
      ];
      if (totalSGST > 0) {
        const sgstId = await findOrCreateSystemAccount(client, "Output SGST Payable", "Current Liabilities", cid);
        journalLines.push({ account_id: sgstId, debit_amount: totalSGST, credit_amount: 0 });
      }
      if (totalCGST > 0) {
        const cgstId = await findOrCreateSystemAccount(client, "Output CGST Payable", "Current Liabilities", cid);
        journalLines.push({ account_id: cgstId, debit_amount: totalCGST, credit_amount: 0 });
      }
      if (totalIGST > 0) {
        const igstId = await findOrCreateSystemAccount(client, "Output IGST Payable", "Current Liabilities", cid);
        journalLines.push({ account_id: igstId, debit_amount: totalIGST, credit_amount: 0 });
      }
      if (totalTCS > 0) {
        const tcsId = await findOrCreateSystemAccount(client, "TCS Payable", "Current Liabilities", cid);
        journalLines.push({ account_id: tcsId, debit_amount: totalTCS, credit_amount: 0 });
      }
      journalLines.push({ account_id: party_id, debit_amount: 0, credit_amount: grandTotal });
    } else {
      // Debit Note: Dr. Party, Cr. Sales + GST
      journalLines = [
        { account_id: party_id, debit_amount: grandTotal, credit_amount: 0 },
        { account_id: salesAccId, debit_amount: 0, credit_amount: subtotal },
      ];
      if (totalSGST > 0) {
        const sgstId = await findOrCreateSystemAccount(client, "Output SGST Payable", "Current Liabilities", cid);
        journalLines.push({ account_id: sgstId, debit_amount: 0, credit_amount: totalSGST });
      }
      if (totalCGST > 0) {
        const cgstId = await findOrCreateSystemAccount(client, "Output CGST Payable", "Current Liabilities", cid);
        journalLines.push({ account_id: cgstId, debit_amount: 0, credit_amount: totalCGST });
      }
      if (totalIGST > 0) {
        const igstId = await findOrCreateSystemAccount(client, "Output IGST Payable", "Current Liabilities", cid);
        journalLines.push({ account_id: igstId, debit_amount: 0, credit_amount: totalIGST });
      }
    }

    const { postJournal } = require("../ledger");
    const result = await postJournal(
      client,
      {
        entry_date,
        voucher_type:         note_type,
        voucher_no,
        narration:            narration || `${note_type} against ${origRows[0].voucher_no}`,
        created_by:           req.user?.name || "system",
        created_by_user_id:   req.user?.sub  || null,
        original_invoice_id,
        note_type,
        company_id:           cid,
      },
      journalLines
    );

    // Write sales_invoice_lines (reuse same table; linked via journal_entry_id)
    for (const line of computedLines) {
      await client.query(
        `INSERT INTO sales_invoice_lines
           (journal_entry_id, item_id, qty, rate,
            discount_pct, discount_amt, freight, tcs_rate,
            sgst_rate, cgst_rate, igst_rate,
            taxable_amt, sgst_amt, cgst_amt, igst_amt, tcs_amt, line_total, company_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)`,
        [
          result.journalEntryId, line.item_id,
          line.qty, line.rate,
          line.discPct, line.discAmt, line.freight, line.tcsRate,
          line.sgstRate, line.cgstRate, line.igstRate,
          line.taxable, line.sgstAmt, line.cgstAmt, line.igstAmt, line.tcsAmt, line.lineTotal,
          cid,
        ]
      );
    }

    await client.query("COMMIT");

    res.status(201).json({
      journal_entry_id:    result.journalEntryId,
      note_type,
      voucher_no,
      original_invoice:    origRows[0].voucher_no,
      original_invoice_id,
      subtotal,
      gst: { sgst: totalSGST, cgst: totalCGST, igst: totalIGST },
      tcs:         totalTCS,
      grand_total: grandTotal,
    });
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    if (err.message?.includes("unbalanced")) {
      return res.status(422).json({ error: err.message });
    }
    next(err);
  } finally {
    client.release();
  }
});

module.exports = router;
