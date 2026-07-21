/**
 * test_phase5.js — Phase 5: Cash & Bank Entries
 *
 * Tests:
 *  1. Find Krishna Traders' account (a Creditor with Purchase invoices)
 *  2. Record their balance before payment
 *  3. Post a partial ₹50,000 Cash/Bank Payment against their oldest open bill
 *  4. Verify:
 *     a. Krishna Traders' balance (Cr = what we owe them) decreased by ₹50,000
 *     b. Cash in Hand account balance decreased by ₹50,000 (we paid out)
 *     c. payment_allocations row was written correctly
 *     d. open-bills endpoint reflects reduced amount_due
 */

"use strict";

require("dotenv").config();
const pool                             = require("./db");
const { postJournal, getAccountBalance } = require("./ledger");

const ROUND2 = (n) => Math.round(n * 100) / 100;

let passed = 0;
let failed = 0;

function assert(condition, label, extra = "") {
  if (condition) {
    console.log(`  ✅ PASS: ${label}${extra ? "  →  " + extra : ""}`);
    passed++;
  } else {
    console.log(`  ❌ FAIL: ${label}${extra ? "  →  " + extra : ""}`);
    failed++;
  }
}

async function run() {
  const client = await pool.connect();
  console.log("\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");
  console.log("  PHASE 5 TEST — Cash/Bank Payment: Partial settlement with Krishna Traders");
  console.log("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n");

  try {
    // ────────────────────────────────────────────────────────────────────────
    // STEP 1: Find Krishna Traders account
    // ────────────────────────────────────────────────────────────────────────
    console.log("► STEP 1 — Locate Krishna Traders account");
    const { rows: partyRows } = await pool.query(
      `SELECT a.id, a.name FROM accounts a WHERE LOWER(a.name) ILIKE $1 LIMIT 1`,
      ["%krishna%"]
    );

    if (partyRows.length === 0) throw new Error("Krishna Traders account not found in DB. Please create it via the party master.");

    const krishnaId   = partyRows[0].id;
    const krishnaName = partyRows[0].name;
    assert(!!krishnaId, `Found party: ${krishnaName}`, `account_id = ${krishnaId}`);

    // ────────────────────────────────────────────────────────────────────────
    // STEP 2: Get balance BEFORE payment
    // ────────────────────────────────────────────────────────────────────────
    console.log("\n► STEP 2 — Record balance before payment");
    const balBefore = await getAccountBalance(pool, krishnaId);
    console.log(`  Balance before: ₹${ROUND2(balBefore.balance).toLocaleString("en-IN")} ${balBefore.side}`);
    assert(balBefore.balance > 0, "Krishna Traders has an outstanding balance", `₹${ROUND2(balBefore.balance).toLocaleString("en-IN")} ${balBefore.side}`);

    // We owe Krishna Traders (Cr balance) = creditor, so we do a Payment voucher
    // Journal: Dr. Krishna Traders (reduce our liability), Cr. Cash/Bank (cash goes out)

    // ────────────────────────────────────────────────────────────────────────
    // STEP 3: Find open Purchase invoices for Krishna Traders
    // ────────────────────────────────────────────────────────────────────────
    console.log("\n► STEP 3 — Find open Purchase bills for Krishna Traders");
    const { rows: invoices } = await pool.query(
      `SELECT
         je.id, je.voucher_no, je.entry_date,
         ABS(SUM(
           CASE WHEN jl.account_id = $1 THEN jl.debit_amount - jl.credit_amount ELSE 0 END
         ))::float AS invoice_amount,
         COALESCE((
           SELECT SUM(pa.allocated_amount) FROM payment_allocations pa
           WHERE pa.invoice_entry_id = je.id AND pa.party_id = $1
         )::float, 0) AS paid_amount
       FROM journal_entries je
       JOIN journal_lines jl ON jl.journal_entry_id = je.id
       WHERE je.voucher_type = 'Purchase' AND jl.account_id = $1
       GROUP BY je.id
       HAVING ABS(SUM(
         CASE WHEN jl.account_id = $1 THEN jl.debit_amount - jl.credit_amount ELSE 0 END
       )) > 0
       ORDER BY je.entry_date ASC
       LIMIT 5`,
      [krishnaId]
    );

    assert(invoices.length > 0, "At least one open Purchase bill found", `${invoices.length} bill(s)`);

    const oldestBill = invoices[0];
    const amountDue  = ROUND2(Math.abs(oldestBill.invoice_amount) - oldestBill.paid_amount);
    console.log(`  Oldest bill: ${oldestBill.voucher_no}`);
    console.log(`    Invoice amount : ₹${ROUND2(Math.abs(oldestBill.invoice_amount)).toLocaleString("en-IN")}`);
    console.log(`    Already paid   : ₹${ROUND2(oldestBill.paid_amount).toLocaleString("en-IN")}`);
    console.log(`    Amount due     : ₹${amountDue.toLocaleString("en-IN")}`);
    assert(amountDue > 0, "Oldest bill has amount_due > 0", `₹${amountDue.toLocaleString("en-IN")} outstanding`);

    const PAYMENT_AMOUNT = 50000;
    console.log(`\n  📋 Scenario: Paying ₹${PAYMENT_AMOUNT.toLocaleString("en-IN")} (partial) against ${oldestBill.voucher_no}`);
    console.log(`              This will leave ₹${(amountDue - PAYMENT_AMOUNT).toLocaleString("en-IN")} still outstanding on that bill`);
    assert(
      PAYMENT_AMOUNT < amountDue,
      `₹${PAYMENT_AMOUNT.toLocaleString("en-IN")} is a PARTIAL payment (less than bill amount ₹${amountDue.toLocaleString("en-IN")})`,
      `Remaining due after payment: ₹${(amountDue - PAYMENT_AMOUNT).toLocaleString("en-IN")}`
    );

    // ────────────────────────────────────────────────────────────────────────
    // STEP 4: Ensure "Cash in Hand" account exists
    // ────────────────────────────────────────────────────────────────────────
    console.log("\n► STEP 4 — Get Cash in Hand account");
    const { rows: cashRows } = await pool.query(
      `SELECT a.id, a.name FROM accounts a
       JOIN account_groups ag ON ag.id = a.group_id
       WHERE ag.name = 'Cash-in-Hand' AND a.is_active = TRUE
       ORDER BY a.id LIMIT 1`
    );

    assert(cashRows.length > 0, "Cash in Hand account exists in DB");
    if (!cashRows.length) throw new Error("Cash in Hand account not found.");

    const cashId   = cashRows[0].id;
    const cashName = cashRows[0].name;
    console.log(`  Using: ${cashName} (id=${cashId})`);

    // ────────────────────────────────────────────────────────────────────────
    // STEP 5: Get Cash balance BEFORE payment
    // ────────────────────────────────────────────────────────────────────────
    const cashBefore = await getAccountBalance(pool, cashId);
    const signedCashBefore = ROUND2(cashBefore.side === "Dr" ? cashBefore.balance : -cashBefore.balance);
    console.log(`  Cash balance before: ₹${ROUND2(cashBefore.balance).toLocaleString("en-IN")} ${cashBefore.side}`);

    // ────────────────────────────────────────────────────────────────────────
    // STEP 6: Post ₹50,000 Payment voucher
    //   Journal: Dr. Krishna Traders ₹50,000 (reduce liability)
    //            Cr. Cash in Hand    ₹50,000 (cash out)
    // ────────────────────────────────────────────────────────────────────────
    console.log(`\n► STEP 6 — Post Cash/Bank Payment voucher of ₹${PAYMENT_AMOUNT.toLocaleString("en-IN")}`);
    await client.query("BEGIN");

    const { rows: vnoRows } = await client.query(
      `SELECT voucher_no FROM journal_entries WHERE voucher_type = 'Payment' ORDER BY id DESC LIMIT 1`
    );
    const lastNum = vnoRows.length > 0
      ? parseInt((vnoRows[0].voucher_no || "PMT-0000").split("-")[1] || "0", 10)
      : 0;
    const nextNo = `PMT-${String(lastNum + 1).padStart(4, "0")}`;

    const payResult = await postJournal(
      client,
      {
        entry_date:   new Date().toISOString().slice(0, 10),
        voucher_type: "Payment",
        voucher_no:   nextNo,
        narration:    `Partial payment ₹${PAYMENT_AMOUNT.toLocaleString("en-IN")} to ${krishnaName} against ${oldestBill.voucher_no}`,
        created_by:   "test_phase5",
      },
      [
        // Dr. Party (reduce Cr liability)
        { account_id: krishnaId, debit_amount: PAYMENT_AMOUNT, credit_amount: 0 },
        // Cr. Cash (cash goes out)
        { account_id: cashId,    debit_amount: 0, credit_amount: PAYMENT_AMOUNT },
      ]
    );

    const paymentEntryId = payResult.journalEntryId;

    // Write bill-wise allocation
    await client.query(
      `INSERT INTO payment_allocations
         (payment_entry_id, invoice_entry_id, party_id, allocated_amount)
       VALUES ($1, $2, $3, $4)`,
      [paymentEntryId, oldestBill.id, krishnaId, PAYMENT_AMOUNT]
    );

    await client.query("COMMIT");
    console.log(`  Payment voucher posted: ${nextNo} (journal_entry_id = ${paymentEntryId})`);
    assert(paymentEntryId > 0, "Journal entry created", `id = ${paymentEntryId}`);

    // ────────────────────────────────────────────────────────────────────────
    // STEP 7: Verify Krishna Traders' balance dropped by ₹50,000
    // ────────────────────────────────────────────────────────────────────────
    console.log("\n► STEP 7 — Verify balances after payment");

    const balAfter  = await getAccountBalance(pool, krishnaId);
    const cashAfter = await getAccountBalance(pool, cashId);

    // Krishna Traders: Cr balance should DECREASE (we paid part of what we owe)
    const balBeforeAbs = ROUND2(balBefore.balance);
    const balAfterAbs  = ROUND2(balAfter.balance);
    const krishnaChange = ROUND2(balBeforeAbs - balAfterAbs); // should be +50000 if Cr reduced

    // Cash: Dr balance should DECREASE (cash went out) OR Cr side should increase
    const signedCashAfter  = ROUND2(cashAfter.side === "Dr" ? cashAfter.balance : -cashAfter.balance);
    const cashChange = ROUND2(signedCashBefore - signedCashAfter); // should be +50000 (cash reduced)

    console.log(`\n  ${krishnaName} (creditor — what we owe):`);
    console.log(`    Before : ₹${balBeforeAbs.toLocaleString("en-IN")} ${balBefore.side}`);
    console.log(`    After  : ₹${balAfterAbs.toLocaleString("en-IN")}  ${balAfter.side}`);
    console.log(`    Change : -₹${krishnaChange.toLocaleString("en-IN")} (expected -₹${PAYMENT_AMOUNT.toLocaleString("en-IN")})`);

    assert(
      Math.abs(krishnaChange - PAYMENT_AMOUNT) < 0.01,
      `${krishnaName}'s outstanding balance DECREASED by ₹${PAYMENT_AMOUNT.toLocaleString("en-IN")}`,
      `Δ = ₹${krishnaChange.toLocaleString("en-IN")}`
    );

    console.log(`\n  ${cashName} (asset — what we hold):`);
    console.log(`    Before : ₹${Math.abs(signedCashBefore).toLocaleString("en-IN")} ${cashBefore.side}`);
    console.log(`    After  : ₹${Math.abs(signedCashAfter).toLocaleString("en-IN")}  ${cashAfter.side}`);
    console.log(`    Change : -₹${cashChange.toLocaleString("en-IN")} (expected -₹${PAYMENT_AMOUNT.toLocaleString("en-IN")} — cash went out)`);

    assert(
      Math.abs(cashChange - PAYMENT_AMOUNT) < 0.01,
      `${cashName} balance DECREASED by ₹${PAYMENT_AMOUNT.toLocaleString("en-IN")} (cash paid out)`,
      `Δ = ₹${cashChange.toLocaleString("en-IN")}`
    );

    // ────────────────────────────────────────────────────────────────────────
    // STEP 8: Verify payment_allocations row
    // ────────────────────────────────────────────────────────────────────────
    console.log("\n► STEP 8 — Verify payment_allocations row");
    const { rows: allocRows } = await pool.query(
      `SELECT * FROM payment_allocations WHERE payment_entry_id = $1`,
      [paymentEntryId]
    );

    assert(allocRows.length === 1, "Exactly one payment_allocation row written");
    if (allocRows.length > 0) {
      assert(
        Number(allocRows[0].invoice_entry_id) === Number(oldestBill.id),
        `Allocation correctly references invoice ${oldestBill.voucher_no}`,
        `invoice_entry_id = ${allocRows[0].invoice_entry_id}`
      );
      assert(
        Math.abs(parseFloat(allocRows[0].allocated_amount) - PAYMENT_AMOUNT) < 0.01,
        `Allocated amount = ₹${PAYMENT_AMOUNT.toLocaleString("en-IN")}`,
        `stored: ₹${parseFloat(allocRows[0].allocated_amount).toLocaleString("en-IN")}`
      );
    }

    // ────────────────────────────────────────────────────────────────────────
    // STEP 9: Verify bill-wise outstanding shows correct remaining amount_due
    // ────────────────────────────────────────────────────────────────────────
    console.log("\n► STEP 9 — Verify bill-wise outstanding is updated");
    const { rows: billsAfter } = await pool.query(
      `SELECT
         je.id, je.voucher_no,
         ABS(SUM(
           CASE WHEN jl.account_id = $1 THEN jl.debit_amount - jl.credit_amount ELSE 0 END
         ))::float AS invoice_amount,
         COALESCE((SELECT SUM(pa.allocated_amount) FROM payment_allocations pa
                   WHERE pa.invoice_entry_id = je.id AND pa.party_id = $1)::float, 0) AS paid_amount
       FROM journal_entries je
       JOIN journal_lines jl ON jl.journal_entry_id = je.id
       WHERE je.voucher_type = 'Purchase' AND jl.account_id = $1 AND je.id = $2
       GROUP BY je.id`,
      [krishnaId, oldestBill.id]
    );

    assert(billsAfter.length > 0, "Bill still visible in open-bills query");
    if (billsAfter.length > 0) {
      const b          = billsAfter[0];
      const newDue     = ROUND2(Math.abs(b.invoice_amount) - b.paid_amount);
      const expectedDue = ROUND2(amountDue - PAYMENT_AMOUNT);
      console.log(`\n  Bill ${oldestBill.voucher_no} after partial payment:`);
      console.log(`    Invoice amount : ₹${ROUND2(Math.abs(b.invoice_amount)).toLocaleString("en-IN")}`);
      console.log(`    Total paid     : ₹${ROUND2(b.paid_amount).toLocaleString("en-IN")}`);
      console.log(`    Amount due NOW : ₹${newDue.toLocaleString("en-IN")} (expected ₹${expectedDue.toLocaleString("en-IN")})`);
      assert(
        Math.abs(newDue - expectedDue) < 0.01,
        `Bill ${oldestBill.voucher_no} amount_due correctly reduced from ₹${amountDue.toLocaleString("en-IN")} to ₹${expectedDue.toLocaleString("en-IN")}`,
        `New due: ₹${newDue.toLocaleString("en-IN")}`
      );
    }

    // ────────────────────────────────────────────────────────────────────────
    // STEP 10 — Clean up test data
    // ────────────────────────────────────────────────────────────────────────
    console.log("\n► STEP 10 — Clean up test data");
    if (paymentEntryId) {
      await pool.query("DELETE FROM payment_allocations WHERE payment_entry_id = $1", [paymentEntryId]);
      await pool.query("DELETE FROM journal_lines WHERE journal_entry_id = $1", [paymentEntryId]);
      await pool.query("DELETE FROM journal_entries WHERE id = $1", [paymentEntryId]);
      console.log("  ✓ Test payment voucher and allocations deleted.");
    }

    // ────────────────────────────────────────────────────────────────────────
    // SUMMARY
    // ────────────────────────────────────────────────────────────────────────
    console.log("\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");
    console.log(`  RESULTS:  ${passed} passed  |  ${failed} failed`);
    if (failed === 0) {
      console.log("  🎉 All Phase 5 tests PASSED — bill-wise partial payments work correctly!");
    } else {
      console.log("  ⚠  Some tests failed — check output above.");
    }
    console.log("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n");

    process.exitCode = failed > 0 ? 1 : 0;
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    console.error("\n  💥 FATAL ERROR:", err.message);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

run();
