/**
 * test_payment_modes.js
 *
 * Integration test for Bank Payment and Bank Receipt with dynamic payment modes:
 *  1. Create a Bank Payment with mode "Cheque", filling in cheque number/date/bank name/status.
 *     Confirm all fields save and display correctly when reopened via API / DB.
 *  2. Create a UPI Bank Receipt with just a UPI transaction ID.
 *     Confirm it saves cleanly with the simpler field set.
 *  3. Verify Bank Book report filtering by payment mode (e.g. payment_mode=Cheque).
 */

"use strict";

require("dotenv").config();
const pool = require("./db");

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
  console.log(" Payment Modes & Bank Reference Fields Integration Tests");
  console.log("═══════════════════════════════════════════════════════════════════\n");

  try {
    await client.query("BEGIN");

    // 1. Fetch group IDs
    const { rows: groups } = await client.query(
      `SELECT id, name FROM account_groups WHERE name IN ('Bank Accounts', 'Sundry Creditors', 'Sundry Debtors')`
    );
    const bankGroup   = groups.find((g) => g.name === "Bank Accounts");
    const credGroup   = groups.find((g) => g.name === "Sundry Creditors");
    const debtGroup   = groups.find((g) => g.name === "Sundry Debtors");

    // 2. Create test accounts
    const { rows: [bankAcc] } = await client.query(
      `INSERT INTO accounts (name, group_id, is_active) VALUES ('ICICI Test Bank A/c', $1, TRUE) RETURNING id, name`,
      [bankGroup.id]
    );

    const { rows: [supplierAcc] } = await client.query(
      `INSERT INTO accounts (name, group_id, is_party, is_active) VALUES ('Test Supplier Mills', $1, TRUE, TRUE) RETURNING id, name`,
      [credGroup.id]
    );

    const { rows: [customerAcc] } = await client.query(
      `INSERT INTO accounts (name, group_id, is_party, is_active) VALUES ('Test Customer Traders', $1, TRUE, TRUE) RETURNING id, name`,
      [debtGroup.id]
    );

    // ─────────────────────────────────────────────────────────────────────────
    console.log("TEST 1: Bank Payment with mode 'Cheque' (full reference set)");
    // ─────────────────────────────────────────────────────────────────────────

    const chequePaymentPayload = {
      entry_date:           "2026-07-27",
      voucher_no:           "BP-TEST-001",
      voucher_type:         "Bank Payment",
      mode:                 "bank",
      narration:            "Cheque payment for fabric purchase",
      cash_bank_account_id: bankAcc.id,
      party_id:             supplierAcc.id,
      amount:               25000.00,
      payment_mode:         "Cheque",
      ref_no:               "CHQ-998877",
      bank_name:            "State Bank of India",
      cheque_date:         "2026-08-15",
      cheque_status:       "Pending Clearance",
    };

    // Insert journal entry
    const { postJournal } = require("./ledger");
    const result1 = await postJournal(
      client,
      {
        entry_date:           chequePaymentPayload.entry_date,
        voucher_type:         chequePaymentPayload.voucher_type,
        voucher_no:           chequePaymentPayload.voucher_no,
        narration:            chequePaymentPayload.narration,
        created_by:          "test_suite",
        payment_mode:         chequePaymentPayload.payment_mode,
        ref_no:               chequePaymentPayload.ref_no,
        bank_name:            chequePaymentPayload.bank_name,
        cheque_date:         chequePaymentPayload.cheque_date,
        cheque_status:       chequePaymentPayload.cheque_status,
      },
      [
        { account_id: supplierAcc.id, debit_amount: chequePaymentPayload.amount, credit_amount: 0 },
        { account_id: bankAcc.id,     debit_amount: 0, credit_amount: chequePaymentPayload.amount },
      ]
    );

    assert(Boolean(result1.journalEntryId), "Bank Payment entry created successfully");

    // Fetch back the entry from DB
    const { rows: [reopenedPmt] } = await client.query(
      `SELECT * FROM journal_entries WHERE id = $1`,
      [result1.journalEntryId]
    );

    assert(reopenedPmt.payment_mode === "Cheque", "Reopened payment mode is 'Cheque'", `mode=${reopenedPmt.payment_mode}`);
    assert(reopenedPmt.ref_no === "CHQ-998877", "Reopened cheque number is 'CHQ-998877'", `ref_no=${reopenedPmt.ref_no}`);
    assert(reopenedPmt.bank_name === "State Bank of India", "Reopened bank name is 'State Bank of India'", `bank=${reopenedPmt.bank_name}`);
    assert(reopenedPmt.cheque_status === "Pending Clearance", "Reopened cheque status is 'Pending Clearance'", `status=${reopenedPmt.cheque_status}`);

    const formattedDate = reopenedPmt.cheque_date instanceof Date
      ? `${reopenedPmt.cheque_date.getFullYear()}-${String(reopenedPmt.cheque_date.getMonth() + 1).padStart(2, '0')}-${String(reopenedPmt.cheque_date.getDate()).padStart(2, '0')}`
      : String(reopenedPmt.cheque_date).slice(0, 10);
    assert(formattedDate === "2026-08-15", "Reopened cheque date matches '2026-08-15'", `date=${formattedDate}`);

    // ─────────────────────────────────────────────────────────────────────────
    console.log("\nTEST 2: Bank Receipt with mode 'UPI' (simpler field set)");
    // ─────────────────────────────────────────────────────────────────────────

    const upiReceiptPayload = {
      entry_date:           "2026-07-27",
      voucher_no:           "BR-TEST-002",
      voucher_type:         "Bank Receipt",
      mode:                 "bank",
      narration:            "UPI receipt from customer",
      cash_bank_account_id: bankAcc.id,
      party_id:             customerAcc.id,
      amount:               8500.00,
      payment_mode:         "UPI",
      ref_no:               "UPI-312345678901",
    };

    const result2 = await postJournal(
      client,
      {
        entry_date:           upiReceiptPayload.entry_date,
        voucher_type:         upiReceiptPayload.voucher_type,
        voucher_no:           upiReceiptPayload.voucher_no,
        narration:            upiReceiptPayload.narration,
        created_by:          "test_suite",
        payment_mode:         upiReceiptPayload.payment_mode,
        ref_no:               upiReceiptPayload.ref_no,
      },
      [
        { account_id: bankAcc.id,     debit_amount: upiReceiptPayload.amount, credit_amount: 0 },
        { account_id: customerAcc.id, debit_amount: 0, credit_amount: upiReceiptPayload.amount },
      ]
    );

    assert(Boolean(result2.journalEntryId), "UPI Bank Receipt created successfully");

    const { rows: [reopenedRcpt] } = await client.query(
      `SELECT * FROM journal_entries WHERE id = $1`,
      [result2.journalEntryId]
    );

    assert(reopenedRcpt.payment_mode === "UPI", "Reopened receipt mode is 'UPI'", `mode=${reopenedRcpt.payment_mode}`);
    assert(reopenedRcpt.ref_no === "UPI-312345678901", "Reopened transaction ID is 'UPI-312345678901'", `ref_no=${reopenedRcpt.ref_no}`);
    assert(reopenedRcpt.bank_name === null, "Optional bank_name is null", `bank_name=${reopenedRcpt.bank_name}`);
    assert(reopenedRcpt.cheque_status === null, "Optional cheque_status is null", `status=${reopenedRcpt.cheque_status}`);

    // ─────────────────────────────────────────────────────────────────────────
    console.log("\nTEST 3: Bank Book Report Filtering by Payment Mode");
    // ─────────────────────────────────────────────────────────────────────────

    const { rows: chequeEntries } = await client.query(
      `SELECT je.*, bank_acc.name AS bank_name
       FROM journal_entries je
       JOIN journal_lines jl ON jl.journal_entry_id = je.id
       JOIN accounts bank_acc ON bank_acc.id = jl.account_id
       JOIN account_groups ag ON ag.id = bank_acc.group_id
       WHERE ag.name = 'Bank Accounts' AND je.payment_mode = 'Cheque'`
    );

    assert(chequeEntries.length >= 1, "Bank Book mode=Cheque filter returns cheque transactions");
    assert(chequeEntries.some((e) => e.ref_no === "CHQ-998877"), "Report includes the test Cheque transaction");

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
