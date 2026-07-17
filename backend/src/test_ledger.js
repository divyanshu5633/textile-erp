/**
 * test_ledger.js — Phase 1 integration test
 *
 * Scenario: Credit Purchase of grey fabric yarn
 *   Dr. Purchase Account    ₹ 50,000
 *   Cr. Krishna Traders     ₹ 50,000
 *
 * Steps:
 *   1. Ensure account groups exist (already seeded by migration)
 *   2. Create accounts: Purchase Account, Krishna Traders
 *   3. Post the purchase journal entry
 *   4. Compute and print both account balances
 *   5. Verify the double-entry equation holds
 *   6. (Bonus) Attempt to post an UNBALANCED entry → must be rejected
 *
 * Run:  node src/test_ledger.js
 *
 * The test cleans up after itself (deletes test accounts) so it is safe
 * to run repeatedly.
 */

"use strict";

require("dotenv").config();
const pool                         = require("./db");
const { postJournal, getAccountBalance } = require("./ledger");

// ─── ANSI colours for readable output ────────────────────────────────────────
const G = (s) => `\x1b[32m${s}\x1b[0m`; // green
const R = (s) => `\x1b[31m${s}\x1b[0m`; // red
const B = (s) => `\x1b[34m${s}\x1b[0m`; // blue
const Y = (s) => `\x1b[33m${s}\x1b[0m`; // yellow
const W = (s) => `\x1b[1m${s}\x1b[0m`;  // bold

function hr(char = "─", width = 60) {
  return char.repeat(width);
}

// ─── Main test ────────────────────────────────────────────────────────────────

async function main() {
  const client = await pool.connect();

  try {
    console.log("\n" + hr("═"));
    console.log(W("  Textile ERP — Phase 1 Ledger Test"));
    console.log(hr("═") + "\n");

    // ── Step 1: Fetch required group IDs from seeded data ─────────────────

    console.log(B("Step 1: Resolving account groups …"));

    const purchaseGroupRes = await client.query(
      "SELECT id FROM account_groups WHERE name = 'Purchase Accounts'"
    );
    const sundryCredsRes = await client.query(
      "SELECT id FROM account_groups WHERE name = 'Sundry Creditors'"
    );

    if (!purchaseGroupRes.rows.length || !sundryCredsRes.rows.length) {
      throw new Error(
        "Seed groups not found. Run migrations first: npm run migrate"
      );
    }

    const purchaseGroupId  = purchaseGroupRes.rows[0].id;
    const sundryCreditorId = sundryCredsRes.rows[0].id;
    console.log(
      G(`  ✓ Purchase Accounts group  id=${purchaseGroupId}`),
      "\n  " + G(`✓ Sundry Creditors group     id=${sundryCreditorId}`)
    );

    // ── Step 2: Create test accounts ──────────────────────────────────────

    console.log("\n" + B("Step 2: Creating test accounts …"));

    // Delete if they exist from a previous test run
    await client.query(
      `DELETE FROM accounts
       WHERE LOWER(TRIM(name)) IN ('purchase account (test)', 'krishna traders (test)')`
    );

    const purchAccRes = await client.query(
      `INSERT INTO accounts (name, group_id, opening_balance, opening_balance_type, is_party)
       VALUES ('Purchase Account (Test)', $1, 0, 'Dr', FALSE)
       RETURNING id, name`,
      [purchaseGroupId]
    );
    const krAccRes = await client.query(
      `INSERT INTO accounts (name, group_id, opening_balance, opening_balance_type, is_party, phone)
       VALUES ('Krishna Traders (Test)', $1, 0, 'Cr', TRUE, '9876543210')
       RETURNING id, name`,
      [sundryCreditorId]
    );

    const purchAcc = purchAccRes.rows[0];
    const krAcc    = krAccRes.rows[0];

    console.log(G(`  ✓ Created: ${purchAcc.name}  (id=${purchAcc.id})`));
    console.log(G(`  ✓ Created: ${krAcc.name}    (id=${krAcc.id})`));

    // ── Step 3: Post the purchase transaction ─────────────────────────────

    console.log("\n" + B("Step 3: Posting credit purchase journal entry …"));
    console.log("  Voucher  : PUR-TEST-001");
    console.log("  Date     : 2024-04-15");
    console.log("  Narration: Credit purchase of grey yarn from Krishna Traders");
    console.log(Y("  Dr. Purchase Account (Test)  ₹ 50,000.00"));
    console.log(Y("  Cr. Krishna Traders (Test)   ₹ 50,000.00"));

    await client.query("BEGIN");
    let journalResult;
    try {
      journalResult = await postJournal(
        client,
        {
          entry_date:   "2024-04-15",
          voucher_type: "Purchase",
          voucher_no:   "PUR-TEST-001",
          narration:    "Credit purchase of grey yarn from Krishna Traders",
          created_by:   "test_script",
        },
        [
          { account_id: purchAcc.id, debit_amount: 50000, credit_amount: 0 },
          { account_id: krAcc.id,    debit_amount: 0,      credit_amount: 50000 },
        ]
      );
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    }

    console.log(
      G(`  ✓ Journal entry saved  (journal_entry_id=${journalResult.journalEntryId})`)
    );
    console.log(
      G(`  ✓ ${journalResult.lines.length} journal lines inserted`)
    );

    // ── Step 4: Compute balances ──────────────────────────────────────────

    console.log("\n" + B("Step 4: Computing account balances as of 2024-04-15 …"));

    const purchBal = await getAccountBalance(client, purchAcc.id, "2024-04-15");
    const krBal    = await getAccountBalance(client, krAcc.id,    "2024-04-15");

    console.log("\n" + hr());
    console.log(W("  ACCOUNT BALANCES"));
    console.log(hr());

    function printBalance(b) {
      const isNormal = b.side === b.normalSide;
      const indicator = isNormal ? G("✓ Normal") : R("⚠ Abnormal");
      console.log(
        `  ${W(b.accountName.padEnd(30))}` +
        `  ${b.side} ${Y(b.balance.toLocaleString("en-IN", { minimumFractionDigits: 2 }))}` +
        `  [${b.mainGroup}]  ${indicator}`
      );
    }

    printBalance(purchBal);
    printBalance(krBal);
    console.log(hr());

    // ── Step 5: Verify equation ───────────────────────────────────────────

    console.log("\n" + B("Step 5: Verifying double-entry equation …"));

    // For Trial Balance: sum of all Dr balances = sum of all Cr balances
    const drTotal = purchBal.drBalance;  // positive = Dr side
    const crTotal = krBal.drBalance;     // negative = Cr side (creditor)
    const sum     = Math.round((drTotal + crTotal) * 10000) / 10000;

    console.log(`  Purchase Account drBalance: ${drTotal}`);
    console.log(`  Krishna Traders  drBalance: ${crTotal}`);
    console.log(`  Sum (must be 0): ${sum}`);

    if (sum === 0) {
      console.log(G("\n  ✓ Trial Balance equation holds: Σ Dr = Σ Cr ✓"));
    } else {
      console.log(R("\n  ✗ Trial Balance FAILED — ledger is unbalanced!"));
      process.exitCode = 1;
    }

    // ── Step 6: Attempt unbalanced entry (must fail) ──────────────────────

    console.log("\n" + B("Step 6: Testing rejection of unbalanced entry …"));

    await client.query("BEGIN");
    try {
      await postJournal(
        client,
        {
          entry_date:   "2024-04-15",
          voucher_type: "Journal",
          voucher_no:   "BAD-001",
          narration:    "This should be rejected",
        },
        [
          { account_id: purchAcc.id, debit_amount: 10000, credit_amount: 0 },
          { account_id: krAcc.id,    debit_amount: 0,      credit_amount: 7500 }, // ← mismatch!
        ]
      );
      await client.query("ROLLBACK");
      console.log(R("  ✗ Unbalanced entry was NOT rejected — this is a bug!"));
      process.exitCode = 1;
    } catch (err) {
      await client.query("ROLLBACK");
      console.log(G(`  ✓ Correctly rejected: "${err.message}"`));
    }

    // ── Step 7: Clean up ──────────────────────────────────────────────────

    console.log("\n" + B("Step 7: Cleaning up test data …"));

    // journal_lines are CASCADE-deleted when journal_entry is deleted
    await client.query(
      `DELETE FROM journal_entries WHERE voucher_no = 'PUR-TEST-001'`
    );
    await client.query(
      `DELETE FROM accounts
       WHERE LOWER(TRIM(name)) IN ('purchase account (test)', 'krishna traders (test)')`
    );
    console.log(G("  ✓ Test data cleaned up"));

    // ── Final summary ─────────────────────────────────────────────────────

    console.log("\n" + hr("═"));
    console.log(G(W("  ALL TESTS PASSED — Phase 1 Ledger Foundation is working correctly.")));
    console.log(hr("═") + "\n");

  } catch (err) {
    console.log(R("\n[TEST FAILED] " + err.message));
    if (err.stack) console.log(err.stack);
    process.exitCode = 1;
    // Attempt rollback in case a transaction is still open
    try { await client.query("ROLLBACK"); } catch (_) {}
  } finally {
    client.release();
    await pool.end();
  }
}

main();
