/**
 * routes/reports.js
 *
 * Phase 3 — Financial Reports API
 *
 * GET /api/reports/trial-balance       — Every account with live balance, Dr & Cr totals
 * GET /api/reports/profit-loss          — Income & Expense accounts, Net Profit calculation
 * GET /api/reports/balance-sheet        — Assets, Liabilities & Capital (incl Net Profit)
 * GET /api/reports/outstanding           — Sundry Debtors & Creditors balances
 * GET /api/reports/outstanding-bills     — Bill-wise outstanding for a specific party
 */

"use strict";

const express         = require("express");
const pool            = require("../db");
const { requireAuth } = require("../auth");
const { getAccountBalance } = require("../ledger");

const router = express.Router();

const ROUND = (n) => Math.round(n * 10000) / 10000;

// ── GET /api/reports/trial-balance ───────────────────────────────────────────
router.get("/trial-balance", requireAuth(), async (req, res, next) => {
  try {
    const { from_date, to_date, as_of_date } = req.query;
    const effectiveToDate = to_date || as_of_date || new Date().toISOString().slice(0, 10);

    // Fetch all active accounts with group info
    const { rows: accounts } = await pool.query(
      `SELECT a.id, a.name, a.group_id, ag.name AS group_name, ag.main_group
       FROM   accounts a
       JOIN   account_groups ag ON ag.id = a.group_id
       WHERE  a.is_active = TRUE
       ORDER  BY ag.main_group, ag.name, a.name`
    );

    let totalDebit  = 0;
    let totalCredit = 0;

    const accountRows = await Promise.all(
      accounts.map(async (acc) => {
        let bal;
        if (from_date) {
          // Calculate movement between from_date and effectiveToDate + opening
          // But getAccountBalance calculates net up to effectiveToDate.
          // For period filtering: get balance as of effectiveToDate
          bal = await getAccountBalance(pool, acc.id, effectiveToDate);
        } else {
          bal = await getAccountBalance(pool, acc.id, effectiveToDate);
        }

        let debit_amount = 0;
        let credit_amount = 0;

        if (bal.side === "Dr") {
          debit_amount = bal.balance;
        } else if (bal.side === "Cr") {
          credit_amount = bal.balance;
        }

        totalDebit  = ROUND(totalDebit  + debit_amount);
        totalCredit = ROUND(totalCredit + credit_amount);

        return {
          id:            acc.id,
          name:          acc.name,
          group_id:      acc.group_id,
          group_name:    acc.group_name,
          main_group:    acc.main_group,
          balance:       bal.balance,
          side:          bal.side,
          debit_amount:  debit_amount,
          credit_amount: credit_amount,
        };
      })
    );

    const difference  = ROUND(Math.abs(totalDebit - totalCredit));
    const is_balanced = difference < 0.001;

    res.json({
      from_date:   from_date || null,
      to_date:     effectiveToDate,
      as_of_date:  effectiveToDate,
      total_debit: totalDebit,
      total_credit: totalCredit,
      difference,
      is_balanced,
      accounts:    accountRows,
    });
  } catch (err) { next(err); }
});

// ── GET /api/reports/profit-loss ─────────────────────────────────────────────
router.get("/profit-loss", requireAuth(), async (req, res, next) => {
  try {
    const { from_date, to_date, as_of_date } = req.query;
    const effectiveToDate   = to_date || as_of_date || new Date().toISOString().slice(0, 10);

    // Fetch all accounts in Income or Expense main groups
    const { rows: accounts } = await pool.query(
      `SELECT a.id, a.name, a.group_id, ag.name AS group_name, ag.main_group
       FROM   accounts a
       JOIN   account_groups ag ON ag.id = a.group_id
       WHERE  a.is_active = TRUE
         AND  ag.main_group IN ('Income', 'Expense')
       ORDER  BY ag.main_group DESC, ag.name, a.name`
    );

    const incomeAccounts  = [];
    const expenseAccounts = [];

    let totalIncome  = 0;
    let totalExpense = 0;

    await Promise.all(
      accounts.map(async (acc) => {
        let balAmount = 0;

        if (from_date) {
          // Calculate movement specifically within date range for P&L
          const sumRes = await pool.query(
            `SELECT COALESCE(SUM(jl.debit_amount), 0)::float AS dr,
                    COALESCE(SUM(jl.credit_amount), 0)::float AS cr
             FROM   journal_lines jl
             JOIN   journal_entries je ON je.id = jl.journal_entry_id
             WHERE  jl.account_id = $1
               AND  je.entry_date >= $2
               AND  je.entry_date <= $3`,
            [acc.id, from_date, effectiveToDate]
          );
          const dr = parseFloat(sumRes.rows[0].dr);
          const cr = parseFloat(sumRes.rows[0].cr);

          if (acc.main_group === "Income") {
            balAmount = ROUND(cr - dr);
          } else {
            balAmount = ROUND(dr - cr);
          }
        } else {
          const bal = await getAccountBalance(pool, acc.id, effectiveToDate);
          balAmount = bal.balance;
          // If side is opposite of normal side, represent as negative
          if (bal.side !== bal.normalSide) {
            balAmount = -balAmount;
          }
        }

        const item = {
          id:         acc.id,
          name:       acc.name,
          group_name: acc.group_name,
          main_group: acc.main_group,
          amount:     Math.abs(balAmount),
          side:       balAmount >= 0 ? (acc.main_group === "Income" ? "Cr" : "Dr") : (acc.main_group === "Income" ? "Dr" : "Cr"),
        };

        if (acc.main_group === "Income") {
          incomeAccounts.push(item);
          totalIncome = ROUND(totalIncome + balAmount);
        } else {
          expenseAccounts.push(item);
          totalExpense = ROUND(totalExpense + balAmount);
        }
      })
    );

    const netProfit = ROUND(totalIncome - totalExpense);

    res.json({
      from_date:        from_date || null,
      to_date:          effectiveToDate,
      as_of_date:       effectiveToDate,
      total_income:     totalIncome,
      total_expense:    totalExpense,
      net_profit:       netProfit,
      is_profit:        netProfit >= 0,
      income_accounts:  incomeAccounts.sort((a,b) => b.amount - a.amount),
      expense_accounts: expenseAccounts.sort((a,b) => b.amount - a.amount),
    });
  } catch (err) { next(err); }
});

// ── GET /api/reports/balance-sheet ───────────────────────────────────────────
router.get("/balance-sheet", requireAuth(), async (req, res, next) => {
  try {
    const { from_date, to_date, as_of_date } = req.query;
    const effectiveToDate = to_date || as_of_date || new Date().toISOString().slice(0, 10);

    // 1. Fetch Assets and Liabilities accounts
    const { rows: accounts } = await pool.query(
      `SELECT a.id, a.name, a.group_id, ag.name AS group_name, ag.main_group
       FROM   accounts a
       JOIN   account_groups ag ON ag.id = a.group_id
       WHERE  a.is_active = TRUE
         AND  ag.main_group IN ('Assets', 'Liabilities')
       ORDER  BY ag.main_group, ag.name, a.name`
    );

    const assetAccounts     = [];
    const liabilityAccounts = [];

    let totalAssets      = 0;
    let totalLiabilities = 0;

    await Promise.all(
      accounts.map(async (acc) => {
        const bal = await getAccountBalance(pool, acc.id, effectiveToDate);
        if (bal.balance === 0) return;

        const item = {
          id:         acc.id,
          name:       acc.name,
          group_name: acc.group_name,
          main_group: acc.main_group,
          balance:    bal.balance,
          side:       bal.side,
        };

        // If an account has Dr balance (whether Asset or Liability group), it is a net Asset/Receivable
        if (bal.side === "Dr") {
          assetAccounts.push(item);
          totalAssets = ROUND(totalAssets + bal.balance);
        } else {
          // Cr balance (whether Liability or Asset group) is a net Liability/Payable
          liabilityAccounts.push(item);
          totalLiabilities = ROUND(totalLiabilities + bal.balance);
        }
      })
    );

    // 2. Compute Net Profit from P&L up to effectiveToDate
    const { rows: plAccounts } = await pool.query(
      `SELECT a.id, ag.main_group
       FROM   accounts a
       JOIN   account_groups ag ON ag.id = a.group_id
       WHERE  a.is_active = TRUE
         AND  ag.main_group IN ('Income', 'Expense')`
    );

    let plIncome  = 0;
    let plExpense = 0;

    await Promise.all(
      plAccounts.map(async (acc) => {
        let balAmount = 0;
        if (from_date) {
          const sumRes = await pool.query(
            `SELECT COALESCE(SUM(jl.debit_amount), 0)::float AS dr,
                    COALESCE(SUM(jl.credit_amount), 0)::float AS cr
             FROM   journal_lines jl
             JOIN   journal_entries je ON je.id = jl.journal_entry_id
             WHERE  jl.account_id = $1
               AND  je.entry_date >= $2
               AND  je.entry_date <= $3`,
            [acc.id, from_date, effectiveToDate]
          );
          const dr = parseFloat(sumRes.rows[0].dr);
          const cr = parseFloat(sumRes.rows[0].cr);

          if (acc.main_group === "Income") balAmount = cr - dr;
          else balAmount = dr - cr;
        } else {
          const bal = await getAccountBalance(pool, acc.id, effectiveToDate);
          balAmount = bal.side === bal.normalSide ? bal.balance : -bal.balance;
        }

        if (acc.main_group === "Income") plIncome = ROUND(plIncome + balAmount);
        else plExpense = ROUND(plExpense + balAmount);
      })
    );

    const netProfit = ROUND(plIncome - plExpense);

    const totalLiabilitiesAndCapital = ROUND(totalLiabilities + netProfit);
    const difference = ROUND(Math.abs(totalAssets - totalLiabilitiesAndCapital));
    const is_balanced = difference < 0.001;

    res.json({
      from_date:                    from_date || null,
      to_date:                      effectiveToDate,
      as_of_date:                   effectiveToDate,
      total_assets:                 totalAssets,
      total_liabilities:            totalLiabilities,
      net_profit:                   netProfit,
      total_liabilities_and_capital: totalLiabilitiesAndCapital,
      difference,
      is_balanced,
      asset_accounts:               assetAccounts.sort((a,b) => b.balance - a.balance),
      liability_accounts:           liabilityAccounts.sort((a,b) => b.balance - a.balance),
    });
  } catch (err) { next(err); }
});

// ── GET /api/reports/outstanding ─────────────────────────────────────────────
router.get("/outstanding", requireAuth(), async (req, res, next) => {
  try {
    const { from_date, to_date, as_of_date, type } = req.query; // type: 'all' | 'debtors' | 'creditors'
    const effectiveToDate = to_date || as_of_date || new Date().toISOString().slice(0, 10);

    // Query party accounts or accounts under Sundry Debtors / Creditors
    const { rows: accounts } = await pool.query(
      `SELECT a.id, a.name, a.group_id, ag.name AS group_name, ag.main_group,
              a.phone, a.address, a.credit_limit, a.gst_number
       FROM   accounts a
       JOIN   account_groups ag ON ag.id = a.group_id
       WHERE  a.is_active = TRUE
         AND  (a.is_party = TRUE OR ag.name IN ('Sundry Debtors', 'Sundry Creditors'))
       ORDER  BY a.name`
    );

    const debtors   = []; // Receivables (Dr balance)
    const creditors = []; // Payables (Cr balance)

    let totalReceivable = 0;
    let totalPayable    = 0;

    await Promise.all(
      accounts.map(async (acc) => {
        const bal = await getAccountBalance(pool, acc.id, effectiveToDate);
        if (bal.balance === 0) return;

        const partyObj = {
          id:           acc.id,
          name:         acc.name,
          group_name:   acc.group_name,
          phone:        acc.phone,
          address:      acc.address,
          credit_limit: acc.credit_limit ? parseFloat(acc.credit_limit) : null,
          gst_number:   acc.gst_number,
          balance:      bal.balance,
          side:         bal.side,
        };

        if (bal.side === "Dr") {
          // Owes us money (Receivable)
          debtors.push(partyObj);
          totalReceivable = ROUND(totalReceivable + bal.balance);
        } else if (bal.side === "Cr") {
          // We owe money (Payable)
          creditors.push(partyObj);
          totalPayable = ROUND(totalPayable + bal.balance);
        }
      })
    );

    let filteredDebtors   = debtors.sort((a,b) => b.balance - a.balance);
    let filteredCreditors = creditors.sort((a,b) => b.balance - a.balance);

    if (type === "debtors") filteredCreditors = [];
    if (type === "creditors") filteredDebtors = [];

    res.json({
      as_of_date:       effectiveToDate,
      from_date:        from_date || null,
      to_date:          effectiveToDate,
      total_receivable: totalReceivable,
      total_payable:    totalPayable,
      net_outstanding:  ROUND(totalReceivable - totalPayable),
      debtors:          filteredDebtors,
      creditors:        filteredCreditors,
    });
  } catch (err) { next(err); }
});

// ── GET /api/reports/outstanding-bills ───────────────────────────────────────
/**
 * Returns bill-wise outstanding (each invoice's amount_due) for ALL parties
 * (for the expanded Outstanding report) or for a specific party_id.
 *
 * Query params:
 *   party_id    (optional) — filter to a single party
 *   as_of_date  (optional) — defaults to today
 *   type        (optional) — 'debtor' | 'creditor' | 'all'
 */
router.get("/outstanding-bills", requireAuth(), async (req, res, next) => {
  try {
    const { party_id, as_of_date, type = "all", include_settled } = req.query;
    const asOf = as_of_date || new Date().toISOString().slice(0, 10);

    const params   = [asOf];
    const clauses  = ["je.entry_date <= $1"];

    // Filter by voucher type (debtor = Sale, creditor = Purchase, all = both)
    if (type === "debtor") {
      clauses.push("je.voucher_type = 'Sale'");
    } else if (type === "creditor") {
      clauses.push("je.voucher_type = 'Purchase'");
    } else {
      clauses.push("je.voucher_type IN ('Sale', 'Purchase')");
    }

    if (party_id) {
      params.push(Number(party_id));
      clauses.push(`party_lines.account_id = $${params.length}`);
    }

    const showSettled = include_settled === "true" || include_settled === "1" || include_settled === true;

    const havingClause = showSettled
      ? ""
      : `HAVING
         ABS(SUM(
           CASE WHEN party_lines.account_id = a.id
                THEN party_lines.debit_amount - party_lines.credit_amount
                ELSE 0 END
         )) - COALESCE(SUM(pa.allocated_amount), 0) > 0.001`;

    // This query joins invoices with their payment allocations to get amount_due per bill
    const { rows } = await pool.query(
      `SELECT
         je.id                          AS invoice_entry_id,
         je.entry_date,
         je.voucher_type,
         je.voucher_no,
         je.narration,
         a.id                           AS party_id,
         a.name                         AS party_name,
         ABS(SUM(
           CASE WHEN party_lines.account_id = a.id
                THEN party_lines.debit_amount - party_lines.credit_amount
                ELSE 0 END
         ))::float                      AS invoice_amount,
         COALESCE(SUM(pa.allocated_amount)::float, 0)
                                        AS paid_amount
       FROM journal_entries  je
       -- self-join to find the party line(s) in each invoice
       JOIN journal_lines    party_lines ON party_lines.journal_entry_id = je.id
       JOIN accounts         a           ON a.id = party_lines.account_id
       JOIN account_groups   ag          ON ag.id = a.group_id
       LEFT JOIN payment_allocations pa  ON pa.invoice_entry_id = je.id
                                        AND pa.party_id = a.id
       WHERE ${clauses.join(" AND ")}
         AND (a.is_party = TRUE OR ag.name IN ('Sundry Debtors', 'Sundry Creditors'))
         -- Only pick lines that represent the party's side of the posting
         AND (
           (je.voucher_type = 'Sale'     AND party_lines.debit_amount  > 0) OR
           (je.voucher_type = 'Purchase' AND party_lines.credit_amount > 0)
         )
       GROUP BY je.id, a.id, a.name
       ${havingClause}
       ORDER BY a.name, je.entry_date ASC`,
      params
    );

    const bills = rows.map((r) => {
      const invAmt  = ROUND(r.invoice_amount);
      let paidAmt   = ROUND(r.paid_amount);
      let dueAmt    = ROUND(r.invoice_amount - r.paid_amount);
      const isSettled = dueAmt <= 0.001;

      if (isSettled) {
        dueAmt = 0;
        paidAmt = invAmt; // Paid amount matching Bill Amount
      }

      return {
        invoice_entry_id : r.invoice_entry_id,
        entry_date       : r.entry_date,
        voucher_type     : r.voucher_type,
        voucher_no       : r.voucher_no,
        narration        : r.narration,
        party_id         : r.party_id,
        party_name       : r.party_name,
        invoice_amount   : invAmt,
        paid_amount      : paidAmt,
        amount_due       : dueAmt,
        is_settled       : isSettled,
      };
    });

    res.json(bills);
  } catch (err) { next(err); }
});

// ── GET /api/reports/gstr1-summary ───────────────────────────────────────────
/**
 * Internal GSTR-1 style summary — not government XML format.
 * Groups Sale invoices by month and sums:
 *   taxable_value = credits to "Sales Account"
 *   cgst          = credits to "Output CGST Payable"
 *   sgst          = credits to "Output SGST Payable"
 *   igst          = credits to "Output IGST Payable"
 *
 * Query params: from_date, to_date
 */
router.get("/gstr1-summary", requireAuth(), async (req, res, next) => {
  try {
    const { from_date, to_date } = req.query;
    const toDate   = to_date   || new Date().toISOString().slice(0, 10);
    const fromDate = from_date || new Date(new Date().getFullYear(), 3, 1).toISOString().slice(0, 10); // Apr 1 of current year

    // Pull all Sale journal lines with account name (to categorise)
    const { rows } = await pool.query(
      `SELECT
         TO_CHAR(je.entry_date, 'YYYY-MM')   AS month_key,
         TO_CHAR(je.entry_date, 'Mon YYYY')  AS month_label,
         a.name                              AS account_name,
         SUM(jl.credit_amount)::float        AS credit_total
       FROM   journal_entries je
       JOIN   journal_lines   jl ON jl.journal_entry_id = je.id
       JOIN   accounts        a  ON a.id = jl.account_id
       WHERE  je.voucher_type = 'Sale'
         AND  je.entry_date  >= $1
         AND  je.entry_date  <= $2
         AND  jl.credit_amount > 0
       GROUP  BY TO_CHAR(je.entry_date, 'YYYY-MM'),
                 TO_CHAR(je.entry_date, 'Mon YYYY'),
                 a.name
       ORDER  BY month_key`,
      [fromDate, toDate]
    );

    // Aggregate by month
    const monthMap = {};
    for (const r of rows) {
      if (!monthMap[r.month_key]) {
        monthMap[r.month_key] = {
          month_key:      r.month_key,
          month_label:    r.month_label,
          taxable_value:  0,
          cgst:           0,
          sgst:           0,
          igst:           0,
          total_gst:      0,
          invoice_total:  0,
        };
      }
      const m   = monthMap[r.month_key];
      const amt = parseFloat(r.credit_total) || 0;
      const nm  = (r.account_name || "").toLowerCase();

      if (nm.includes("output cgst"))    m.cgst          = ROUND(m.cgst  + amt);
      else if (nm.includes("output sgst")) m.sgst          = ROUND(m.sgst  + amt);
      else if (nm.includes("output igst")) m.igst          = ROUND(m.igst  + amt);
      else if (nm.includes("sales"))       m.taxable_value = ROUND(m.taxable_value + amt);
    }

    // Compute totals per month
    const months = Object.values(monthMap).map((m) => {
      m.total_gst     = ROUND(m.cgst + m.sgst + m.igst);
      m.invoice_total = ROUND(m.taxable_value + m.total_gst);
      return m;
    });

    // Grand totals
    const totals = months.reduce(
      (acc, m) => ({
        taxable_value:  ROUND(acc.taxable_value  + m.taxable_value),
        cgst:           ROUND(acc.cgst           + m.cgst),
        sgst:           ROUND(acc.sgst           + m.sgst),
        igst:           ROUND(acc.igst           + m.igst),
        total_gst:      ROUND(acc.total_gst      + m.total_gst),
        invoice_total:  ROUND(acc.invoice_total  + m.invoice_total),
      }),
      { taxable_value: 0, cgst: 0, sgst: 0, igst: 0, total_gst: 0, invoice_total: 0 }
    );

    res.json({ from_date: fromDate, to_date: toDate, months, totals });
  } catch (err) { next(err); }
});

// ── GET /api/reports/bank-book ───────────────────────────────────────────────
router.get("/bank-book", requireAuth(), async (req, res, next) => {
  try {
    const { bank_account_id, payment_mode, from_date, to_date, search } = req.query;

    const params = [];
    const conditions = ["ag.name = 'Bank Accounts'"];

    if (bank_account_id) {
      params.push(bank_account_id);
      conditions.push(`bank_acc.id = $${params.length}`);
    }

    if (payment_mode && payment_mode !== 'All') {
      params.push(payment_mode);
      conditions.push(`je.payment_mode = $${params.length}`);
    }

    if (from_date) {
      params.push(from_date);
      conditions.push(`je.entry_date >= $${params.length}`);
    }

    if (to_date) {
      params.push(to_date);
      conditions.push(`je.entry_date <= $${params.length}`);
    }

    if (search) {
      params.push(`%${search}%`);
      const searchIdx = params.length;
      conditions.push(`(je.voucher_no ILIKE $${searchIdx} OR party_acc.name ILIKE $${searchIdx} OR bank_acc.name ILIKE $${searchIdx} OR je.ref_no ILIKE $${searchIdx} OR je.bank_name ILIKE $${searchIdx})`);
    }

    const whereClause = conditions.join(" AND ");

    const { rows } = await pool.query(
      `SELECT
         je.id,
         je.entry_date,
         je.voucher_type,
         je.voucher_no,
         je.narration,
         je.payment_mode,
         je.ref_no,
         je.bank_name,
         je.cheque_date,
         je.cheque_status,
         je.card_last4,
         je.card_approval_code,
         bank_acc.id AS bank_account_id,
         bank_acc.name AS bank_account_name,
         party_acc.id AS party_id,
         party_acc.name AS party_name,
         bank_line.debit_amount AS receipt_amount,
         bank_line.credit_amount AS payment_amount
       FROM journal_entries je
       JOIN journal_lines bank_line ON bank_line.journal_entry_id = je.id
       JOIN accounts bank_acc ON bank_acc.id = bank_line.account_id
       JOIN account_groups ag ON ag.id = bank_acc.group_id
       LEFT JOIN journal_lines party_line ON party_line.journal_entry_id = je.id AND party_line.id != bank_line.id
       LEFT JOIN accounts party_acc ON party_acc.id = party_line.account_id
       WHERE ${whereClause}
       ORDER BY je.entry_date DESC, je.id DESC`,
      params
    );

    let totalReceipts = 0;
    let totalPayments = 0;
    rows.forEach(r => {
      totalReceipts += parseFloat(r.receipt_amount || 0);
      totalPayments += parseFloat(r.payment_amount || 0);
    });

    res.json({
      entries: rows,
      total_receipts: Math.round(totalReceipts * 100) / 100,
      total_payments: Math.round(totalPayments * 100) / 100,
      net_movement:   Math.round((totalReceipts - totalPayments) * 100) / 100,
    });
  } catch (err) { next(err); }
});

// ── GET /api/reports/cash-book ───────────────────────────────────────────────
router.get("/cash-book", requireAuth(), async (req, res, next) => {
  try {
    const { cash_account_id, from_date, to_date, search } = req.query;

    const fromDate = from_date || "2000-01-01";
    const toDate   = to_date   || new Date().toISOString().slice(0, 10);

    // 1. Get target cash accounts
    let cashAccQuery = `
      SELECT a.id, a.name, a.opening_balance::float, a.opening_balance_type
      FROM accounts a
      JOIN account_groups ag ON ag.id = a.group_id
      WHERE ag.name = 'Cash-in-Hand' AND a.is_active = TRUE
    `;
    const cashAccParams = [];
    if (cash_account_id) {
      cashAccParams.push(cash_account_id);
      cashAccQuery += ` AND a.id = $1`;
    }

    const { rows: cashAccounts } = await pool.query(cashAccQuery, cashAccParams);
    if (cashAccounts.length === 0) {
      return res.json({
        cash_accounts: [],
        days: [],
        period_opening_balance: 0,
        total_receipts: 0,
        total_payments: 0,
        period_closing_balance: 0,
      });
    }

    const cashAccountIds = cashAccounts.map((a) => a.id);

    // 2. Compute opening balance prior to fromDate
    let initialOpeningDr = 0;
    for (const acc of cashAccounts) {
      const signedOpening = acc.opening_balance_type === 'Dr' ? acc.opening_balance : -acc.opening_balance;
      initialOpeningDr += signedOpening;
    }

    const priorSumRes = await pool.query(
      `SELECT COALESCE(SUM(jl.debit_amount),  0)::float AS total_dr,
              COALESCE(SUM(jl.credit_amount), 0)::float AS total_cr
       FROM journal_lines jl
       JOIN journal_entries je ON je.id = jl.journal_entry_id
       WHERE jl.account_id = ANY($1::int[])
         AND je.entry_date < $2`,
      [cashAccountIds, fromDate]
    );

    const priorDr = parseFloat(priorSumRes.rows[0].total_dr);
    const priorCr = parseFloat(priorSumRes.rows[0].total_cr);
    const periodOpeningBalance = ROUND(initialOpeningDr + priorDr - priorCr);

    // 3. Fetch all cash transactions within [fromDate, toDate]
    let searchClause = "";
    const txParams = [cashAccountIds, fromDate, toDate];
    if (search) {
      txParams.push(`%${search}%`);
      searchClause = `AND (je.voucher_no ILIKE $4 OR party_acc.name ILIKE $4 OR je.narration ILIKE $4)`;
    }

    const { rows: transactions } = await pool.query(
      `SELECT
         je.id AS journal_entry_id,
         je.entry_date,
         je.voucher_type,
         je.voucher_no,
         je.narration,
         cash_acc.id AS cash_account_id,
         cash_acc.name AS cash_account_name,
         party_acc.id AS party_id,
         party_acc.name AS party_name,
         cash_line.debit_amount AS receipt_amount,
         cash_line.credit_amount AS payment_amount
       FROM journal_entries je
       JOIN journal_lines cash_line ON cash_line.journal_entry_id = je.id
       JOIN accounts cash_acc ON cash_acc.id = cash_line.account_id
       JOIN account_groups ag ON ag.id = cash_acc.group_id
       LEFT JOIN journal_lines party_line ON party_line.journal_entry_id = je.id AND party_line.id != cash_line.id
       LEFT JOIN accounts party_acc ON party_acc.id = party_line.account_id
       WHERE cash_line.account_id = ANY($1::int[])
         AND je.entry_date >= $2
         AND je.entry_date <= $3
         ${searchClause}
       ORDER BY je.entry_date ASC, je.id ASC`,
      txParams
    );

    // 4. Group transactions day-wise and compute day opening & closing balances
    const datesMap = {};
    for (const tx of transactions) {
      const dStr = new Date(tx.entry_date).toISOString().slice(0, 10);
      if (!datesMap[dStr]) {
        datesMap[dStr] = [];
      }
      datesMap[dStr].push(tx);
    }

    const sortedDates = Object.keys(datesMap).sort();

    let currentRunningBalance = periodOpeningBalance;
    let grandTotalReceipts = 0;
    let grandTotalPayments = 0;

    const days = [];

    for (const dStr of sortedDates) {
      const txList = datesMap[dStr];
      const dayOpening = currentRunningBalance;

      let dayReceipts = 0;
      let dayPayments = 0;

      const entries = txList.map((tx) => {
        const rcpt = parseFloat(tx.receipt_amount || 0);
        const pmt  = parseFloat(tx.payment_amount || 0);
        dayReceipts += rcpt;
        dayPayments += pmt;
        return {
          id:                 tx.journal_entry_id,
          entry_date:         dStr,
          voucher_type:       tx.voucher_type,
          voucher_no:         tx.voucher_no,
          narration:          tx.narration,
          cash_account_name:  tx.cash_account_name,
          party_name:         tx.party_name || '—',
          receipt_amount:     rcpt,
          payment_amount:     pmt,
        };
      });

      const dayClosing = ROUND(dayOpening + dayReceipts - dayPayments);
      currentRunningBalance = dayClosing;
      grandTotalReceipts = ROUND(grandTotalReceipts + dayReceipts);
      grandTotalPayments = ROUND(grandTotalPayments + dayPayments);

      days.push({
        date:                dStr,
        day_opening_balance: dayOpening,
        day_receipts:        dayReceipts,
        day_payments:        dayPayments,
        day_closing_balance: dayClosing,
        entries,
      });
    }

    res.json({
      cash_accounts: cashAccounts,
      days,
      period_opening_balance: periodOpeningBalance,
      total_receipts:        grandTotalReceipts,
      total_payments:        grandTotalPayments,
      period_closing_balance: currentRunningBalance,
    });
  } catch (err) { next(err); }
});

module.exports = router;
