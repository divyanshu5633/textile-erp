/**
 * ledger.js — Core double-entry ledger engine
 *
 * ─── Two public functions ────────────────────────────────────────────────────
 *
 *  postJournal(client, entry, lines)
 *    Inserts one journal_entry + N journal_lines inside the caller's
 *    transaction.  Enforces Σ debits = Σ credits before touching the DB.
 *    Throws if the equation doesn't balance.
 *
 *  getAccountBalance(client, accountId, asOfDate)
 *    Computes the real-time balance of an account up to and including
 *    `asOfDate` by summing journal_lines.  Never reads a cached column.
 *    Returns { balance: Decimal, side: 'Dr'|'Cr' }.
 *
 * ─── Design notes ───────────────────────────────────────────────────────────
 *
 *  - The opening_balance / opening_balance_type columns on `accounts` act as a
 *    virtual "day-0" transaction; getAccountBalance adds them to the running
 *    total so the ledger is correct from the first real entry.
 *
 *  - All arithmetic is done with plain JavaScript Numbers.  Amounts coming
 *    out of pg are strings; we parse them with parseFloat.  For a production
 *    system with very large amounts, swap in a Decimal library (e.g. decimal.js).
 *    The NUMERIC(18,4) column type in Postgres guarantees no floating-point
 *    rounding in storage.
 *
 *  - Normal balance convention (Indian accounting):
 *      Assets & Expenses  → Dr side increases balance
 *      Liabilities, Income & Equity → Cr side increases balance
 *    The balance sign is determined by the account's main_group via the
 *    account_groups table.
 */

"use strict";

// ─── Helpers ─────────────────────────────────────────────────────────────────

const ROUND = (n) => Math.round(n * 10000) / 10000; // 4 decimal places

/**
 * Determine the normal balance side for a main_group.
 * Dr-normal: Assets, Expense
 * Cr-normal: Liabilities, Income
 */
function normalSide(mainGroup) {
  if (mainGroup === "Assets" || mainGroup === "Expense") return "Dr";
  return "Cr";
}

// ─── postJournal ──────────────────────────────────────────────────────────────

/**
 * Post a balanced journal entry.
 *
 * @param {import('pg').PoolClient} client   — An active pg client (MUST be
 *        inside a BEGIN…COMMIT block managed by the caller so the whole
 *        transaction can be rolled back on failure).
 *
 * @param {Object} entry
 * @param {string} entry.entry_date    ISO date string  e.g. '2024-04-01'
 * @param {string} entry.voucher_type  e.g. 'Purchase', 'Sale', 'Payment'
 * @param {string} entry.voucher_no    e.g. 'PUR-001'
 * @param {string} [entry.narration]   Free text description
 * @param {string} [entry.created_by]  User/system identifier
 *
 * @param {Array<Object>} lines        Array of line objects:
 * @param {number} lines[].account_id
 * @param {number} lines[].debit_amount   Pass 0 if this is a credit line
 * @param {number} lines[].credit_amount  Pass 0 if this is a debit line
 *
 * @returns {Promise<{journalEntryId: number, lines: Array}>}
 *
 * @throws {Error} if Σ debits ≠ Σ credits, or lines array is empty/invalid
 */
async function postJournal(client, entry, lines) {
  // ── Validation ──────────────────────────────────────────────────────────

  if (!Array.isArray(lines) || lines.length < 2) {
    throw new Error("A journal entry requires at least two lines.");
  }

  const companyId = entry.company_id || 1;
  let totalDebits  = 0;
  let totalCredits = 0;

  for (const [i, line] of lines.entries()) {
    const dr = parseFloat(line.debit_amount  ?? 0);
    const cr = parseFloat(line.credit_amount ?? 0);

    if (isNaN(dr) || isNaN(cr) || dr < 0 || cr < 0) {
      throw new Error(`Line ${i + 1}: debit/credit amounts must be non-negative numbers.`);
    }
    if ((dr > 0 && cr > 0) || (dr === 0 && cr === 0)) {
      throw new Error(
        `Line ${i + 1}: each line must have exactly one non-zero side (Dr or Cr).`
      );
    }
    if (!line.account_id) {
      throw new Error(`Line ${i + 1}: account_id is required.`);
    }

    totalDebits  = ROUND(totalDebits  + dr);
    totalCredits = ROUND(totalCredits + cr);
  }

  // Core double-entry invariant
  if (ROUND(totalDebits - totalCredits) !== 0) {
    throw new Error(
      `Transaction is unbalanced: Σ Debits = ${totalDebits.toFixed(4)}, ` +
      `Σ Credits = ${totalCredits.toFixed(4)}. ` +
      `Difference = ${Math.abs(totalDebits - totalCredits).toFixed(4)}`
    );
  }

  // ── Insert journal_entry ─────────────────────────────────────────────────

  const entryRes = await client.query(
    `INSERT INTO journal_entries
       (entry_date, voucher_type, voucher_no, narration, created_by, created_by_user_id,
        agent_id, sale_order_id, purchase_order_id,
        transporter_id, vehicle_number, lr_number, bill_type,
        payment_mode, ref_no, bank_name, cheque_date, cheque_status, card_last4, card_approval_code,
        original_invoice_id, note_type,
        company_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23)
     RETURNING id`,
    [
      entry.entry_date,
      entry.voucher_type,
      entry.voucher_no,
      entry.narration ?? null,
      entry.created_by ?? "system",
      entry.created_by_user_id ?? null,
      entry.agent_id ?? null,
      entry.sale_order_id ?? null,
      entry.purchase_order_id ?? null,
      entry.transporter_id ?? null,
      entry.vehicle_number ?? null,
      entry.lr_number ?? null,
      entry.bill_type ?? null,
      entry.payment_mode ?? null,
      entry.ref_no ?? null,
      entry.bank_name ?? null,
      entry.cheque_date ?? null,
      entry.cheque_status ?? null,
      entry.card_last4 ?? null,
      entry.card_approval_code ?? null,
      entry.original_invoice_id ?? null,
      entry.note_type ?? null,
      companyId,
    ]
  );

  const journalEntryId = entryRes.rows[0].id;

  // ── Insert journal_lines ─────────────────────────────────────────────────

  const insertedLines = [];
  for (const line of lines) {
    const dr = parseFloat(line.debit_amount  ?? 0);
    const cr = parseFloat(line.credit_amount ?? 0);

    const lineRes = await client.query(
      `INSERT INTO journal_lines
         (journal_entry_id, account_id, debit_amount, credit_amount, company_id)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id`,
      [journalEntryId, line.account_id, dr, cr, companyId]
    );

    insertedLines.push({
      id:             lineRes.rows[0].id,
      journal_entry_id: journalEntryId,
      account_id:     line.account_id,
      debit_amount:   dr,
      credit_amount:  cr,
      company_id:     companyId,
    });
  }

  return { journalEntryId, lines: insertedLines };
}

// ─── getAccountBalance ────────────────────────────────────────────────────────

/**
 * Compute an account's balance as of a given date.
 *
 * @param {import('pg').PoolClient|import('pg').Pool} client
 * @param {number} accountId
 * @param {string} [asOfDate]  ISO date string; defaults to today
 * @param {number} [companyId] Company ID filter
 */
async function getAccountBalance(client, accountId, asOfDate, companyId) {
  const asOf = asOfDate ?? new Date().toISOString().slice(0, 10);

  // Fetch account + its main_group in one join
  const accQuery = companyId
    ? `SELECT a.id, a.name, a.opening_balance::float AS opening_balance, a.opening_balance_type, ag.main_group
       FROM accounts a JOIN account_groups ag ON ag.id = a.group_id
       WHERE a.id = $1 AND a.company_id = $2`
    : `SELECT a.id, a.name, a.opening_balance::float AS opening_balance, a.opening_balance_type, ag.main_group
       FROM accounts a JOIN account_groups ag ON ag.id = a.group_id
       WHERE a.id = $1`;
  const accParams = companyId ? [accountId, companyId] : [accountId];
  const accRes = await client.query(accQuery, accParams);

  if (accRes.rows.length === 0) {
    throw new Error(`Account with id=${accountId} not found.`);
  }

  const acc = accRes.rows[0];

  // Opening balance → signed (Dr positive, Cr negative)
  let openingNet =
    acc.opening_balance_type === "Dr"
      ? acc.opening_balance
      : -acc.opening_balance;

  // Sum all journal lines up to asOfDate
  const sumQuery = companyId
    ? `SELECT COALESCE(SUM(jl.debit_amount),  0)::float AS total_dr,
              COALESCE(SUM(jl.credit_amount), 0)::float AS total_cr
       FROM journal_lines jl
       JOIN journal_entries je ON je.id = jl.journal_entry_id
       WHERE jl.account_id = $1 AND je.entry_date <= $2 AND jl.company_id = $3`
    : `SELECT COALESCE(SUM(jl.debit_amount),  0)::float AS total_dr,
              COALESCE(SUM(jl.credit_amount), 0)::float AS total_cr
       FROM journal_lines jl
       JOIN journal_entries je ON je.id = jl.journal_entry_id
       WHERE jl.account_id = $1 AND je.entry_date <= $2`;
  const sumParams = companyId ? [accountId, asOf, companyId] : [accountId, asOf];
  const sumRes = await client.query(sumQuery, sumParams);

  const totalDr = parseFloat(sumRes.rows[0].total_dr);
  const totalCr = parseFloat(sumRes.rows[0].total_cr);

  // Net balance: Dr − Cr  (positive = Dr side, negative = Cr side)
  const drBalance = ROUND(openingNet + totalDr - totalCr);

  const side    = drBalance >= 0 ? "Dr" : "Cr";
  const balance = Math.abs(drBalance);
  const ns      = normalSide(acc.main_group);

  return {
    accountId:   acc.id,
    accountName: acc.name,
    mainGroup:   acc.main_group,
    normalSide:  ns,
    drBalance,          // signed; useful for Trial Balance aggregation
    balance,            // absolute value
    side,               // which side the balance is on
  };
}

// ─── Exports ─────────────────────────────────────────────────────────────────

module.exports = { postJournal, getAccountBalance };
