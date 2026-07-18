/**
 * routes/reports.js
 *
 * Phase 3 — Financial Reports API
 *
 * GET /api/reports/trial-balance  — Every account with live balance, Dr & Cr totals
 * GET /api/reports/profit-loss     — Income & Expense accounts, Net Profit calculation
 * GET /api/reports/balance-sheet   — Assets, Liabilities & Capital (incl Net Profit)
 * GET /api/reports/outstanding      — Sundry Debtors & Creditors balances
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

module.exports = router;
