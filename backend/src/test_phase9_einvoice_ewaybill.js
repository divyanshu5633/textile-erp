/**
 * test_phase9_einvoice_ewaybill.js
 *
 * Tests:
 * 1. Create a Credit Sale with transporter details (with vehicle number)
 * 2. Generate E-Invoice (IRN) -> verifies 64-character hex format IRN generated & stored in DB
 * 3. Generate E-Way Bill -> verifies 12-digit numeric E-Way Bill # generated & stored in DB
 * 4. Create a Credit Sale WITHOUT vehicle number
 * 5. Attempt E-Way Bill generation without vehicle number -> verifies BLOCKED with clear error message:
 *    "Vehicle number is required to generate E-Way Bill. Please update transporter details."
 * 6. Attach vehicle number to the invoice -> re-attempt E-Way Bill -> verifies SUCCESS
 */

"use strict";

require("dotenv").config();
const pool = require("./db");
const gstApiService = require("./services/gstApiService");

const PASS = "✅ PASS";
const FAIL = "❌ FAIL";
let passed = 0, failed = 0;

function assert(condition, label, detail = "") {
  if (condition) { console.log(`  ${PASS} ${label}`); passed++; }
  else { console.log(`  ${FAIL} ${label}${detail ? " — " + detail : ""}`); failed++; }
}

async function runTests() {
  const client = await pool.connect();
  console.log("\n═══════════════════════════════════════════════════════════════════");
  console.log(" Phase 9: E-Invoice (IRN) & E-Way Bill Integration Tests");
  console.log("═══════════════════════════════════════════════════════════════════\n");

  try {
    await client.query("BEGIN");

    // ── Setup helper accounts & items ─────────────────────────────────────────
    const debtorGrp = await client.query("SELECT id FROM account_groups WHERE name = 'Sundry Debtors' LIMIT 1");
    const debtorGrpId = debtorGrp.rows[0].id;

    const salesGrp = await client.query("SELECT id FROM account_groups WHERE name = 'Sales Accounts' LIMIT 1");
    const salesGrpId = salesGrp.rows[0].id;

    const itemGrp = await client.query("SELECT id FROM item_groups LIMIT 1");
    const itemGrpId = itemGrp.rows[0].id;

    // Party account
    const { rows: pRows } = await client.query(
      `INSERT INTO accounts (name, group_id, is_party, gst_number)
       VALUES ('TEST_Govt_Compliance_Party', $1, true, '24AAACT1234F1Z9')
       RETURNING id`, [debtorGrpId]
    );
    const partyId = pRows[0].id;

    // Sales account
    const { rows: sRows } = await client.query(
      `INSERT INTO accounts (name, group_id, opening_balance_type)
       VALUES ('TEST_Sales_A/c_Compliance', $1, 'Dr')
       RETURNING id`, [salesGrpId]
    );
    const salesAccId = sRows[0].id;

    // Transporter
    const { rows: tRows } = await client.query(
      `INSERT INTO transporters (name, vehicle_number, phone)
       VALUES ('TEST_Express_Logistics', 'GJ05CD5678', '9998887770')
       RETURNING id`, []
    );
    const transporterId = tRows[0].id;

    // Item
    const { rows: iRows } = await client.query(
      `INSERT INTO items (name, group_id, unit, gst_rate, hsn_code)
       VALUES ('TEST_Compliance_Fabric', $1, 'Mtr', 5.0, '5208')
       RETURNING id`, [itemGrpId]
    );
    const itemId = iRows[0].id;

    // ─────────────────────────────────────────────────────────────────────────
    console.log("TEST 1: Create Credit Sale with Transporter Details (Vehicle: GJ05CD5678)");
    // ─────────────────────────────────────────────────────────────────────────

    const { rows: jeRows1 } = await client.query(
      `INSERT INTO journal_entries
         (entry_date, voucher_type, voucher_no, narration,
          transporter_id, vehicle_number, lr_number, created_by)
       VALUES (CURRENT_DATE, 'Sale', 'TEST-SAL-COMP-001', 'E-Invoice test',
               $1, 'GJ05CD5678', 'LR-998811', 'test')
       RETURNING id`, [transporterId]
    );
    const saleId1 = jeRows1[0].id;

    // Journal lines: Dr. Party 10500, Cr. Sales 10000, Cr. GST 500
    await client.query(
      `INSERT INTO journal_lines (journal_entry_id, account_id, debit_amount, credit_amount)
       VALUES ($1, $2, 10500, 0), ($1, $3, 0, 10000)`,
      [saleId1, partyId, salesAccId]
    );

    // Sales invoice line
    await client.query(
      `INSERT INTO sales_invoice_lines
         (journal_entry_id, item_id, qty, rate, taxable_amt, sgst_amt, cgst_amt, line_total)
       VALUES ($1, $2, 100, 100, 10000, 250, 250, 10500)`,
      [saleId1, itemId]
    );

    assert(saleId1 > 0, "Sale invoice 1 created with vehicle number GJ05CD5678");

    // ─────────────────────────────────────────────────────────────────────────
    console.log("\nTEST 2: Generate E-Invoice (IRN)");
    // ─────────────────────────────────────────────────────────────────────────

    const { rows: inv1Fetch } = await client.query("SELECT * FROM journal_entries WHERE id = $1", [saleId1]);
    const irnResult = await gstApiService.generateEInvoice(inv1Fetch[0]);

    assert(irnResult.success === true,            "generateEInvoice returned success");
    assert(typeof irnResult.irn === 'string',    "IRN is a string");
    assert(irnResult.irn.length === 64,          "IRN is exactly 64 characters long", `length=${irnResult.irn.length}`);
    assert(/^[0-9a-f]{64}$/i.test(irnResult.irn), "IRN is a valid 64-character hex string", `irn=${irnResult.irn}`);
    assert(irnResult.ack_no.length >= 10,        "Ack No generated", `ack_no=${irnResult.ack_no}`);

    // Update DB
    await client.query(
      `UPDATE journal_entries SET irn = $1, ack_no = $2, ack_date = $3, irn_status = 'GENERATED' WHERE id = $4`,
      [irnResult.irn, irnResult.ack_no, irnResult.ack_date, saleId1]
    );

    const { rows: dbIrnCheck } = await client.query("SELECT irn, ack_no, irn_status FROM journal_entries WHERE id = $1", [saleId1]);
    assert(dbIrnCheck[0].irn === irnResult.irn, "IRN string stored in journal_entries table");
    assert(dbIrnCheck[0].irn_status === 'GENERATED', "IRN status stored as GENERATED");

    // ─────────────────────────────────────────────────────────────────────────
    console.log("\nTEST 3: Generate E-Way Bill (with vehicle number present)");
    // ─────────────────────────────────────────────────────────────────────────

    const ewayResult = await gstApiService.generateEWayBill(inv1Fetch[0]);

    assert(ewayResult.success === true,                 "generateEWayBill returned success");
    assert(typeof ewayResult.eway_bill_no === 'string', "E-Way Bill No is a string");
    assert(ewayResult.eway_bill_no.length === 12,       "E-Way Bill No is exactly 12 digits long", `no=${ewayResult.eway_bill_no}`);
    assert(/^\d{12}$/.test(ewayResult.eway_bill_no),    "E-Way Bill No is purely numeric", `no=${ewayResult.eway_bill_no}`);
    assert(Boolean(ewayResult.eway_bill_valid_until),   "E-Way Bill valid_until timestamp generated");

    // Update DB
    await client.query(
      `UPDATE journal_entries SET eway_bill_no = $1, eway_bill_status = 'GENERATED', eway_bill_valid_until = $2 WHERE id = $3`,
      [ewayResult.eway_bill_no, ewayResult.eway_bill_valid_until, saleId1]
    );

    const { rows: dbEwayCheck } = await client.query("SELECT eway_bill_no, eway_bill_status FROM journal_entries WHERE id = $1", [saleId1]);
    assert(dbEwayCheck[0].eway_bill_no === ewayResult.eway_bill_no, "E-Way Bill number stored in DB");

    // ─────────────────────────────────────────────────────────────────────────
    console.log("\nTEST 4: Create Credit Sale WITHOUT vehicle number");
    // ─────────────────────────────────────────────────────────────────────────

    const { rows: jeRows2 } = await client.query(
      `INSERT INTO journal_entries
         (entry_date, voucher_type, voucher_no, narration, created_by)
       VALUES (CURRENT_DATE, 'Sale', 'TEST-SAL-NOVEH-002', 'No vehicle test', 'test')
       RETURNING id`, []
    );
    const saleId2 = jeRows2[0].id;
    assert(saleId2 > 0, "Sale invoice 2 created WITHOUT vehicle number");

    // ─────────────────────────────────────────────────────────────────────────
    console.log("\nTEST 5: Attempt E-Way Bill generation WITHOUT vehicle number -> MUST BE BLOCKED");
    // ─────────────────────────────────────────────────────────────────────────

    const { rows: inv2Fetch } = await client.query("SELECT * FROM journal_entries WHERE id = $1", [saleId2]);
    let blockedAsExpected = false;
    let errorMessage = "";

    try {
      await gstApiService.generateEWayBill(inv2Fetch[0]);
    } catch (err) {
      blockedAsExpected = true;
      errorMessage = err.message;
    }

    assert(blockedAsExpected === true, "E-Way Bill generation BLOCKED when vehicle number is missing");
    assert(
      errorMessage.includes("Vehicle number is required to generate E-Way Bill"),
      "Returns clear user-facing error message",
      `got: "${errorMessage}"`
    );

    // ─────────────────────────────────────────────────────────────────────────
    console.log("\nTEST 6: Update vehicle number & re-attempt E-Way Bill generation -> SUCCESS");
    // ─────────────────────────────────────────────────────────────────────────

    await client.query("UPDATE journal_entries SET vehicle_number = 'KA01MH1234' WHERE id = $1", [saleId2]);
    const { rows: inv2Updated } = await client.query("SELECT * FROM journal_entries WHERE id = $1", [saleId2]);

    const ewayRetry = await gstApiService.generateEWayBill(inv2Updated[0]);
    assert(ewayRetry.success === true,           "E-Way Bill generation succeeds after attaching vehicle number");
    assert(ewayRetry.eway_bill_no.length === 12, "Valid 12-digit E-Way Bill number returned", `no=${ewayRetry.eway_bill_no}`);

    await client.query("ROLLBACK");

    // ─────────────────────────────────────────────────────────────────────────
    console.log("\n═══════════════════════════════════════════════════════════════════");
    console.log(` Results: ${passed} passed, ${failed} failed`);
    console.log("═══════════════════════════════════════════════════════════════════\n");

    if (failed > 0) process.exit(1);
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    console.error("\n❌ Test suite crashed:", err.message);
    console.error(err.stack);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

runTests();
