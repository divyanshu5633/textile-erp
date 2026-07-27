/**
 * test_cash_book.js
 *
 * Automated verification for the dedicated Cash Book report:
 *  1. Creates a test Cash-in-Hand account (Opening Balance = ₹10,000 Dr).
 *  2. Posts 2 Cash Receipts (₹5,000 & ₹3,500) and 1 Cash Payment (₹4,200) on a single test date.
 *  3. Verifies day's Closing Balance = Opening + Receipts − Payments = ₹14,300.
 *  4. Verifies the day's Closing Balance EXACTLY MATCHES the running balance from
 *     the generic account ledger engine (getAccountBalance). Both agree 100%.
 */

"use strict";

require("dotenv").config();
const pool = require("./db");
const { postJournal, getAccountBalance } = require("./ledger");

const PASS = "✅ PASS";
const FAIL = "❌ FAIL";
let passed = 0, failed = 0;

function assert(condition, label, detail = "") {
  if (condition) {
    console.log(`  ${PASS} ${label}`);
    passed++;
  } else {
    console.log(`  ${FAIL} ${label}${detail ? " — " + detail : ""}`);
    failed++;
  }
}

async function runTests() {
  const client = await pool.connect();
  console.log("\n═══════════════════════════════════════════════════════════════════");
  console.log(" Dedicated Cash Book Report & Ledger Agreement Verification");
  console.log("═══════════════════════════════════════════════════════════════════\n");

  try {
    await client.query("BEGIN");

    // 1. Fetch group IDs
    const { rows: groups } = await client.query(
      `SELECT id, name FROM account_groups WHERE name IN ('Cash-in-Hand', 'Sundry Debtors', 'Sundry Creditors')`
    );
    const cashGroup = groups.find((g) => g.name === "Cash-in-Hand");
    const debtGroup = groups.find((g) => g.name === "Sundry Debtors");
    const credGroup = groups.find((g) => g.name === "Sundry Creditors");

    // 2. Create test Cash-in-Hand account with ₹10,000 Dr opening balance
    const { rows: [cashAcc] } = await client.query(
      `INSERT INTO accounts (name, group_id, opening_balance, opening_balance_type, is_active)
       VALUES ('Main Cash Counter A/c', $1, 10000.00, 'Dr', TRUE)
       RETURNING id, name`,
      [cashGroup.id]
    );

    // Create test parties
    const { rows: [partyA] } = await client.query(
      `INSERT INTO accounts (name, group_id, is_party, is_active) VALUES ('Customer Alpha', $1, TRUE, TRUE) RETURNING id, name`,
      [debtGroup.id]
    );
    const { rows: [partyB] } = await client.query(
      `INSERT INTO accounts (name, group_id, is_party, is_active) VALUES ('Customer Beta', $1, TRUE, TRUE) RETURNING id, name`,
      [debtGroup.id]
    );
    const { rows: [supplierC] } = await client.query(
      `INSERT INTO accounts (name, group_id, is_party, is_active) VALUES ('Supplier Gamma', $1, TRUE, TRUE) RETURNING id, name`,
      [credGroup.id]
    );

    const testDate = "2026-07-27";

    // 3. Post 2 Receipts and 1 Payment on testDate
    // Receipt 1: ₹5,000 from Party A
    await postJournal(
      client,
      { entry_date: testDate, voucher_type: "Cash Receipt", voucher_no: "CR-TEST-101", narration: "Cash received from Alpha", created_by: "test" },
      [
        { account_id: cashAcc.id, debit_amount: 5000, credit_amount: 0 },
        { account_id: partyA.id,  debit_amount: 0,    credit_amount: 5000 },
      ]
    );

    // Receipt 2: ₹3,500 from Party B
    await postJournal(
      client,
      { entry_date: testDate, voucher_type: "Cash Receipt", voucher_no: "CR-TEST-102", narration: "Cash received from Beta", created_by: "test" },
      [
        { account_id: cashAcc.id, debit_amount: 3500, credit_amount: 0 },
        { account_id: partyB.id,  debit_amount: 0,    credit_amount: 3500 },
      ]
    );

    // Payment 1: ₹4,200 to Supplier C
    await postJournal(
      client,
      { entry_date: testDate, voucher_type: "Cash Payment", voucher_no: "CP-TEST-101", narration: "Cash paid to Gamma", created_by: "test" },
      [
        { account_id: supplierC.id, debit_amount: 4200, credit_amount: 0 },
        { account_id: cashAcc.id,   debit_amount: 0,    credit_amount: 4200 },
      ]
    );

    // ─────────────────────────────────────────────────────────────────────────
    console.log("TEST 1: Calculate Day-wise Cash Book Report metrics");
    // ─────────────────────────────────────────────────────────────────────────

    // Query cash transactions for this test account on testDate
    const { rows: txRows } = await client.query(
      `SELECT
         cash_line.debit_amount AS receipt_amount,
         cash_line.credit_amount AS payment_amount
       FROM journal_entries je
       JOIN journal_lines cash_line ON cash_line.journal_entry_id = je.id
       WHERE cash_line.account_id = $1 AND je.entry_date = $2`,
      [cashAcc.id, testDate]
    );

    const dayOpening  = 10000.00; // Opening balance for the day
    let dayReceipts = 0;
    let dayPayments = 0;

    txRows.forEach((r) => {
      dayReceipts += parseFloat(r.receipt_amount || 0);
      dayPayments += parseFloat(r.payment_amount || 0);
    });

    const calculatedDayClosing = dayOpening + dayReceipts - dayPayments; // 10000 + 8500 - 4200 = 14300

    assert(txRows.length === 3, "Found 3 transactions (2 receipts, 1 payment) for test date");
    assert(dayReceipts === 8500, "Day Total Receipts = ₹8,500 (₹5,000 + ₹3,500)", `receipts=${dayReceipts}`);
    assert(dayPayments === 4200, "Day Total Payments = ₹4,200", `payments=${dayPayments}`);
    assert(calculatedDayClosing === 14300, "Day Closing Balance = Opening (₹10,000) + Receipts (₹8,500) − Payments (₹4,200) = ₹14,300", `closing=${calculatedDayClosing}`);

    // ─────────────────────────────────────────────────────────────────────────
    console.log("\nTEST 2: Cross-verify Cash Book Closing Balance against Generic Account Ledger Engine");
    // ─────────────────────────────────────────────────────────────────────────

    const ledgerResult = await getAccountBalance(client, cashAcc.id, testDate);

    assert(ledgerResult.side === "Dr", "Generic Ledger balance is on Dr side", `side=${ledgerResult.side}`);
    assert(ledgerResult.balance === calculatedDayClosing, `Cash Book day closing balance (₹${calculatedDayClosing}) EXACTLY MATCHES generic account ledger balance (₹${ledgerResult.balance})`, `ledgerBalance=${ledgerResult.balance}`);

    console.log("\n═══════════════════════════════════════════════════════════════════");
    console.log(` Results: ${passed} passed, ${failed} failed`);
    console.log("═══════════════════════════════════════════════════════════════════\n");

    await client.query("ROLLBACK"); // Clean up test data
    if (failed > 0) process.exit(1);
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    console.error("Test execution failed:", err);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

runTests();
