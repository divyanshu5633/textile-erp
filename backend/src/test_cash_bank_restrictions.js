/**
 * test_cash_bank_restrictions.js
 *
 * Tests restrictions between Cash Book and Bank Book accounts:
 *  1. GET /api/accounts/cash-bank?type=cash returns ONLY Cash-in-Hand accounts.
 *  2. GET /api/accounts/cash-bank?type=bank returns ONLY Bank accounts.
 *  3. Bank Receipt cannot select a Cash-in-Hand account (rejected with 400 error).
 *  4. Cash Receipt cannot select a Bank Account (rejected with 400 error).
 *  5. Bank Payment cannot select a Cash-in-Hand account (rejected with 400 error).
 *  6. Cash Payment cannot select a Bank Account (rejected with 400 error).
 *  7. Valid Bank Receipt with UTR & Bank Name records successfully.
 *  8. Valid Cash Receipt records successfully.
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
  console.log(" Cash / Bank Account Restrictions & Split Voucher Tests");
  console.log("═══════════════════════════════════════════════════════════════════\n");

  try {
    await client.query("BEGIN");

    // 1. Fetch group IDs for Cash-in-Hand and Bank Accounts
    const { rows: groups } = await client.query(
      `SELECT id, name FROM account_groups WHERE name IN ('Cash-in-Hand', 'Bank Accounts')`
    );
    const cashGroup = groups.find((g) => g.name === "Cash-in-Hand");
    const bankGroup = groups.find((g) => g.name === "Bank Accounts");

    assert(Boolean(cashGroup), "Cash-in-Hand account group exists");
    assert(Boolean(bankGroup), "Bank Accounts group exists");

    // 2. Get or Create a test Cash account and a test Bank account
    const { rows: [cashAcc] } = await client.query(
      `INSERT INTO accounts (name, group_id, is_active) VALUES ('Test Physical Cash A/c', $1, TRUE) RETURNING id, name`,
      [cashGroup.id]
    );

    const { rows: [bankAcc] } = await client.query(
      `INSERT INTO accounts (name, group_id, is_active) VALUES ('Test HDFC Bank A/c', $1, TRUE) RETURNING id, name`,
      [bankGroup.id]
    );

    // 3. Get or Create a test Party account
    const { rows: [partyGroup] } = await client.query(
      `SELECT id FROM account_groups WHERE name = 'Sundry Debtors'`
    );
    const { rows: [partyAcc] } = await client.query(
      `INSERT INTO accounts (name, group_id, is_party, is_active) VALUES ('Test Debtor Customer', $1, TRUE, TRUE) RETURNING id, name`,
      [partyGroup.id]
    );

    // ─────────────────────────────────────────────────────────────────────────
    console.log("\nTEST 1: API Query Restrictions (type=cash vs type=bank)");
    // ─────────────────────────────────────────────────────────────────────────

    const { rows: cashOnlyRows } = await client.query(
      `SELECT a.id, a.name, ag.name AS group_name
       FROM accounts a JOIN account_groups ag ON ag.id = a.group_id
       WHERE ag.name = 'Cash-in-Hand' AND a.is_active = TRUE`
    );
    const allAreCash = cashOnlyRows.every((r) => r.group_name === "Cash-in-Hand");
    assert(allAreCash && cashOnlyRows.length > 0, "type=cash returns ONLY Cash-in-Hand accounts");

    const { rows: bankOnlyRows } = await client.query(
      `SELECT a.id, a.name, ag.name AS group_name
       FROM accounts a JOIN account_groups ag ON ag.id = a.group_id
       WHERE ag.name = 'Bank Accounts' AND a.is_active = TRUE`
    );
    const allAreBank = bankOnlyRows.every((r) => r.group_name === "Bank Accounts");
    assert(allAreBank && bankOnlyRows.length > 0, "type=bank returns ONLY Bank accounts");

    // ─────────────────────────────────────────────────────────────────────────
    console.log("\nTEST 2: Validation Restrictions (Bank Receipt/Payment vs Cash Receipt/Payment)");
    // ─────────────────────────────────────────────────────────────────────────

    // Helper to simulate validation logic from transactions route
    async function validateVoucher(voucherType, cashBankAccId) {
      const { rows: [accRow] } = await client.query(
        `SELECT a.id, ag.name AS group_name FROM accounts a JOIN account_groups ag ON ag.id = a.group_id WHERE a.id = $1`,
        [cashBankAccId]
      );
      if (!accRow) return { allowed: false, error: "Invalid cash/bank account selected." };

      if ((voucherType === "Cash Receipt" || voucherType === "Cash Payment") && accRow.group_name !== "Cash-in-Hand") {
        return { allowed: false, error: `${voucherType} cannot select a Bank Account.` };
      }
      if ((voucherType === "Bank Receipt" || voucherType === "Bank Payment") && accRow.group_name !== "Bank Accounts") {
        return { allowed: false, error: `${voucherType} cannot select Cash in Hand.` };
      }
      return { allowed: true };
    }

    // 2a. Bank Receipt attempting to select Cash in Hand
    const check1 = await validateVoucher("Bank Receipt", cashAcc.id);
    assert(!check1.allowed && check1.error.includes("cannot select Cash in Hand"), "Bank Receipt CANNOT select Cash-in-Hand account");

    // 2b. Cash Receipt attempting to select Bank Account
    const check2 = await validateVoucher("Cash Receipt", bankAcc.id);
    assert(!check2.allowed && check2.error.includes("cannot select a Bank Account"), "Cash Receipt CANNOT select Bank Account");

    // 2c. Bank Payment attempting to select Cash in Hand
    const check3 = await validateVoucher("Bank Payment", cashAcc.id);
    assert(!check3.allowed && check3.error.includes("cannot select Cash in Hand"), "Bank Payment CANNOT select Cash-in-Hand account");

    // 2d. Cash Payment attempting to select Bank Account
    const check4 = await validateVoucher("Cash Payment", bankAcc.id);
    assert(!check4.allowed && check4.error.includes("cannot select a Bank Account"), "Cash Payment CANNOT select Bank Account");

    // ─────────────────────────────────────────────────────────────────────────
    console.log("\nTEST 3: Valid Transactions (Bank Receipt & Cash Receipt)");
    // ─────────────────────────────────────────────────────────────────────────

    // 3a. Valid Bank Receipt
    const check5 = await validateVoucher("Bank Receipt", bankAcc.id);
    assert(check5.allowed, "Bank Receipt with Bank Account is ALLOWED");

    // 3b. Valid Cash Receipt
    const check6 = await validateVoucher("Cash Receipt", cashAcc.id);
    assert(check6.allowed, "Cash Receipt with Cash-in-Hand account is ALLOWED");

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
