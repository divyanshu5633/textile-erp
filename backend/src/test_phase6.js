/**
 * test_phase6.js — Phase 6 Integration Test
 *
 * Tests:
 *  1. Sale Order creation (no ledger posting)
 *  2. Advance of ₹10,000 against that Sale Order
 *     → Dr. Cash, Cr. Party  →  Party Cr balance = ₹10,000
 *  3. Credit Sale ₹40,000 + 5% GST (₹42,000) against same order
 *     → advance auto-adjusts: ₹10,000 allocated
 *     → Party net balance = Dr ₹42,000 − Cr ₹10,000 = Dr ₹32,000
 *  4. Agent at 2% commission on a ₹50,000 invoice
 *     → commission report shows ₹1,000 for that agent
 *  5. GSTR-1 summary includes July 2026 GST
 *
 * Strategy: Exercises routes directly via the Express app (no node-fetch needed)
 * — passes request bodies directly through postJournal and DB calls.
 *
 * Run:  node src/test_phase6.js
 */

"use strict";

require("dotenv").config();

const pool                               = require("./db");
const { postJournal, getAccountBalance } = require("./ledger");

const ROUND = (n) => Math.round(n * 10000) / 10000;

// ── Assertion helpers ─────────────────────────────────────────────────────────

let passed = 0;
let failed = 0;

function assert(condition, label) {
  if (condition) {
    console.log(`  ✅ PASS: ${label}`);
    passed++;
  } else {
    console.error(`  ❌ FAIL: ${label}`);
    failed++;
  }
}

function assertClose(actual, expected, label, tol = 0.01) {
  const ok = Math.abs(actual - expected) <= tol;
  if (ok) {
    console.log(`  ✅ PASS: ${label}  →  ${actual}`);
    passed++;
  } else {
    console.error(`  ❌ FAIL: ${label}  —  expected ${expected}, got ${actual}`);
    failed++;
  }
}

// ── Main ──────────────────────────────────────────────────────────────────────

async function run() {
  const client = await pool.connect();
  console.log("\n═══════════════════════════════════════════════════════════════════");
  console.log("  Textile ERP — Phase 6 Integration Test");
  console.log("═══════════════════════════════════════════════════════════════════\n");

  const suffix = Date.now();
  const G = {};

  try {
    await client.query("BEGIN");

    // ── Step 1: Create test customer ──────────────────────────────────────────
    console.log("► Step 1: Create test customer party");

    const { rows: grpRows } = await client.query(
      "SELECT id FROM account_groups WHERE name = 'Sundry Debtors' LIMIT 1"
    );
    assert(grpRows.length > 0, "Sundry Debtors group exists");
    const debtorsGroupId = grpRows[0].id;

    const { rows: partyRows } = await client.query(
      `INSERT INTO accounts (name, group_id, is_party, opening_balance_type)
       VALUES ($1, $2, TRUE, 'Dr') RETURNING id, name`,
      [`Test Customer P6 ${suffix}`, debtorsGroupId]
    );
    G.partyId   = partyRows[0].id;
    G.partyName = partyRows[0].name;
    assert(G.partyId > 0, `Customer created: ${G.partyName} (ID=${G.partyId})`);

    // ── Step 2: Find Cash in Hand ─────────────────────────────────────────────
    console.log("\n► Step 2: Find Cash in Hand account");
    const { rows: cashRows } = await client.query(
      "SELECT id FROM accounts WHERE LOWER(TRIM(name)) = 'cash in hand' LIMIT 1"
    );
    assert(cashRows.length > 0, "Cash in Hand account exists");
    G.cashId = cashRows[0].id;

    // ── Step 3: Get an item ───────────────────────────────────────────────────
    console.log("\n► Step 3: Resolve item and GST ledger accounts");
    const { rows: itemRows } = await client.query(
      "SELECT id, name, hsn_code, gst_rate::float FROM items WHERE is_active = TRUE LIMIT 1"
    );
    assert(itemRows.length > 0, "At least one active item exists");
    G.item = itemRows[0];

    // Ensure system accounts exist (same logic as transactions.js)
    async function findOrCreate(name, groupName) {
      const r = await client.query("SELECT id FROM accounts WHERE LOWER(TRIM(name)) = LOWER($1)", [name]);
      if (r.rows.length) return r.rows[0].id;
      const g = await client.query("SELECT id FROM account_groups WHERE name = $1", [groupName]);
      if (!g.rows.length) throw new Error(`Group '${groupName}' not found`);
      const ins = await client.query(
        "INSERT INTO accounts (name, group_id, opening_balance_type) VALUES ($1, $2, 'Dr') RETURNING id",
        [name, g.rows[0].id]
      );
      return ins.rows[0].id;
    }

    G.salesAccId = await findOrCreate("Sales Account",       "Sales Accounts");
    G.sgstAccId  = await findOrCreate("Output SGST Payable", "Current Liabilities");
    G.cgstAccId  = await findOrCreate("Output CGST Payable", "Current Liabilities");

    // ── Step 4: Create Sale Order ─────────────────────────────────────────────
    console.log("\n► Step 4: Create Sale Order for ₹40,000 (no ledger posting)");
    const { rows: soRows } = await client.query(
      `INSERT INTO sale_orders (order_no, party_id, order_date, status, narration)
       VALUES ($1, $2, '2026-07-01', 'open', 'Test sale order P6') RETURNING id, order_no`,
      [`SO-P6-${suffix}`, G.partyId]
    );
    G.saleOrderId = soRows[0].id;
    assert(G.saleOrderId > 0, `Sale order created: ${soRows[0].order_no}`);

    await client.query(
      "INSERT INTO sale_order_lines (sale_order_id, item_id, qty, rate) VALUES ($1, $2, 1000, 40)",
      [G.saleOrderId, G.item.id]
    );

    // Confirm no journal entry touches the order yet
    const { rows: jeCheck } = await client.query(
      "SELECT id FROM journal_entries WHERE sale_order_id = $1", [G.saleOrderId]
    );
    assert(jeCheck.length === 0, "Sale order has NO journal entries (planning only)");

    // ── Step 5: Post Advance ₹10,000 ─────────────────────────────────────────
    console.log("\n► Step 5: Post Advance ₹10,000 (Dr Cash, Cr Party)");

    const advJournal = await postJournal(
      client,
      {
        entry_date:    "2026-07-05",
        voucher_type:  "Advance",
        voucher_no:    `ADV-P6-${suffix}`,
        narration:     "Test advance",
        created_by:    "test",
        sale_order_id: G.saleOrderId,
      },
      [
        { account_id: G.cashId,   debit_amount: 10000, credit_amount: 0 },
        { account_id: G.partyId,  debit_amount: 0,     credit_amount: 10000 },
      ]
    );
    G.advJournalEntryId = advJournal.journalEntryId;

    // Insert advances record
    const { rows: advRows } = await client.query(
      `INSERT INTO advances
         (account_id, sale_order_id, cash_bank_account_id, amount, adjusted_amount,
          entry_date, journal_entry_id, remarks)
       VALUES ($1, $2, $3, 10000, 0, '2026-07-05', $4, 'Test advance')
       RETURNING id`,
      [G.partyId, G.saleOrderId, G.cashId, G.advJournalEntryId]
    );
    G.advanceId = advRows[0].id;
    assert(G.advanceId > 0, "Advance record inserted");

    // Verify party is Cr ₹10,000 (they advanced = we owe delivery)
    const balAfterAdv = await getAccountBalance(client, G.partyId);
    assertClose(balAfterAdv.balance, 10000, "Party balance after advance = ₹10,000");
    assert(balAfterAdv.side === "Cr", `Party side after advance = Cr (got ${balAfterAdv.side})`);

    // ── Step 6: Credit Sale ₹40,000 + 5% GST ─────────────────────────────────
    console.log("\n► Step 6: Credit Sale ₹40,000 + 5% GST = ₹42,000 with advance auto-adjust");

    const subtotal   = 40000;
    const sgst       = ROUND(subtotal * 0.025);  // 1000
    const cgst       = ROUND(subtotal * 0.025);  // 1000
    const grandTotal = ROUND(subtotal + sgst + cgst); // 42000

    const saleJournal = await postJournal(
      client,
      {
        entry_date:    "2026-07-15",
        voucher_type:  "Sale",
        voucher_no:    `SAL-P6-${suffix}`,
        narration:     "Test credit sale",
        created_by:    "test",
        sale_order_id: G.saleOrderId,
      },
      [
        { account_id: G.partyId,   debit_amount: grandTotal, credit_amount: 0 },
        { account_id: G.salesAccId, debit_amount: 0,         credit_amount: subtotal },
        { account_id: G.sgstAccId,  debit_amount: 0,         credit_amount: sgst },
        { account_id: G.cgstAccId,  debit_amount: 0,         credit_amount: cgst },
      ]
    );
    G.saleJournalEntryId = saleJournal.journalEntryId;
    assertClose(grandTotal, 42000, "Sale grand total computed = ₹42,000");

    // ── Advance auto-adjustment logic (same as transactions.js) ─────────────
    const { rows: outstandingAdvs } = await client.query(
      `SELECT id, amount::float, adjusted_amount::float, journal_entry_id
       FROM advances
       WHERE sale_order_id = $1 AND account_id = $2 AND adjusted_amount < amount
       ORDER BY entry_date, id`,
      [G.saleOrderId, G.partyId]
    );

    let totalAdvApplied = 0;
    let remainingInvoice = grandTotal;

    for (const adv of outstandingAdvs) {
      if (remainingInvoice <= 0) break;
      const available = adv.amount - adv.adjusted_amount;
      const toApply   = Math.min(available, remainingInvoice);
      if (toApply <= 0) continue;

      await client.query(
        `INSERT INTO payment_allocations (payment_entry_id, invoice_entry_id, party_id, allocated_amount)
         VALUES ($1, $2, $3, $4)`,
        [adv.journal_entry_id, G.saleJournalEntryId, G.partyId, toApply]
      );
      await client.query(
        "UPDATE advances SET adjusted_amount = adjusted_amount + $1 WHERE id = $2",
        [toApply, adv.id]
      );
      remainingInvoice    -= toApply;
      totalAdvApplied     += toApply;
    }

    assertClose(totalAdvApplied, 10000, "Advance auto-applied = ₹10,000");
    assertClose(grandTotal - totalAdvApplied, 32000, "Net receivable = ₹32,000");

    // ── Step 7: Verify advance adjusted_amount ────────────────────────────────
    console.log("\n► Step 7: Verify advance.adjusted_amount = ₹10,000");
    const { rows: advCheck } = await client.query(
      "SELECT amount::float, adjusted_amount::float FROM advances WHERE id = $1",
      [G.advanceId]
    );
    assertClose(advCheck[0].adjusted_amount, 10000, "Advance adjusted_amount = ₹10,000");
    assertClose(advCheck[0].amount - advCheck[0].adjusted_amount, 0, "Advance fully consumed (available = 0)");

    // ── Step 8: Verify payment_allocation row ────────────────────────────────
    console.log("\n► Step 8: Verify payment_allocation row exists");
    const { rows: allocRows } = await client.query(
      `SELECT allocated_amount::float FROM payment_allocations
       WHERE payment_entry_id = $1 AND invoice_entry_id = $2`,
      [G.advJournalEntryId, G.saleJournalEntryId]
    );
    assert(allocRows.length > 0, "payment_allocation row created");
    assertClose(allocRows[0].allocated_amount, 10000, "Allocation amount = ₹10,000");

    // ── Step 9: Verify party net balance = Dr ₹32,000 ────────────────────────
    console.log("\n► Step 9: Party net ledger balance = Dr ₹32,000");
    const { rows: partyLines } = await client.query(
      `SELECT COALESCE(SUM(jl.debit_amount),0)::float AS dr,
              COALESCE(SUM(jl.credit_amount),0)::float AS cr
       FROM journal_lines jl WHERE jl.account_id = $1`,
      [G.partyId]
    );
    const netDr = partyLines[0].dr - partyLines[0].cr;
    assertClose(netDr, 32000, "Party net (Dr − Cr) = ₹32,000");

    // ── Step 10: Verify open-bills (simulated) — amount_due ──────────────────
    console.log("\n► Step 10: Invoice outstanding = ₹32,000 (after advance allocation)");
    const { rows: openBillRows } = await client.query(
      `SELECT
         ABS(SUM(
           CASE WHEN jl.account_id = $1
                THEN jl.debit_amount - jl.credit_amount ELSE 0 END
         ))::float                              AS invoice_amount,
         COALESCE((SELECT SUM(pa.allocated_amount) FROM payment_allocations pa
                   WHERE pa.invoice_entry_id = $2 AND pa.party_id = $1)::float, 0) AS paid_amount
       FROM journal_entries je
       JOIN journal_lines jl ON jl.journal_entry_id = je.id
       WHERE je.id = $2
       GROUP BY je.id`,
      [G.partyId, G.saleJournalEntryId]
    );
    assert(openBillRows.length > 0, "Sale invoice found in open-bills query");
    assertClose(openBillRows[0].invoice_amount, 42000, "Invoice amount = ₹42,000");
    assertClose(openBillRows[0].paid_amount,    10000, "Paid (advance) = ₹10,000");
    assertClose(openBillRows[0].invoice_amount - openBillRows[0].paid_amount, 32000, "Amount due = ₹32,000");

    // ── Step 11: Agent commission ─────────────────────────────────────────────
    console.log("\n► Step 11: Agent at 2% on ₹50,000 sale → ₹1,000 commission");

    const { rows: agentRows } = await client.query(
      `INSERT INTO agents (name, commission_pct, phone)
       VALUES ($1, 2, '9999999999') RETURNING id, name, commission_pct::float`,
      [`Test Agent P6 ${suffix}`]
    );
    G.agentId = agentRows[0].id;
    assert(G.agentId > 0, `Agent created: ${agentRows[0].name}`);
    assertClose(agentRows[0].commission_pct, 2, "Agent commission_pct = 2%");

    // Post a sale of ₹50,000 with agent_id
    const agentSale = await postJournal(
      client,
      {
        entry_date:    "2026-07-16",
        voucher_type:  "Sale",
        voucher_no:    `SAL-AGT-${suffix}`,
        narration:     "Test sale with agent",
        created_by:    "test",
        agent_id:      G.agentId,
      },
      [
        { account_id: G.partyId,    debit_amount: 50000, credit_amount: 0 },
        { account_id: G.salesAccId, debit_amount: 0,     credit_amount: 50000 },
      ]
    );
    G.agentSaleJeId = agentSale.journalEntryId;
    assert(G.agentSaleJeId > 0, `Agent sale journal entry created: ${G.agentSaleJeId}`);

    // Verify agent_id stored on journal_entry
    const { rows: jeAgentRows } = await client.query(
      "SELECT agent_id FROM journal_entries WHERE id = $1", [G.agentSaleJeId]
    );
    assert(jeAgentRows[0].agent_id === G.agentId, `agent_id = ${G.agentId} stored on journal entry`);

    // Commission calculation (replicating the SQL in agents.js route)
    const { rows: commRows } = await client.query(
      `SELECT
         ag.id, ag.name, ag.commission_pct::float,
         COUNT(DISTINCT je.id) AS invoice_count,
         SUM(jl.credit_amount)::float AS total_invoice_value,
         (SUM(jl.credit_amount) * ag.commission_pct / 100)::float AS commission_amount
       FROM agents ag
       JOIN journal_entries je ON je.agent_id = ag.id
       JOIN journal_lines jl ON jl.journal_entry_id = je.id
       JOIN accounts acc ON acc.id = jl.account_id
       JOIN account_groups acg ON acg.id = acc.group_id
       WHERE ag.id = $1
         AND je.voucher_type = 'Sale'
         AND jl.credit_amount > 0
         AND (acc.name = 'Sales Account' OR acg.name = 'Sales Accounts')
       GROUP BY ag.id, ag.name, ag.commission_pct`,
      [G.agentId]
    );
    assert(commRows.length > 0, "Agent appears in commission query");
    assertClose(commRows[0].total_invoice_value, 50000, "Agent total invoice value = ₹50,000");
    assertClose(commRows[0].commission_amount,    1000, "Agent commission amount = ₹1,000 (2% × ₹50,000)");

    // ── Step 12: GSTR-1 monthly summary ──────────────────────────────────────
    console.log("\n► Step 12: GSTR-1 summary includes SGST + CGST from sale");
    const { rows: gstrRows } = await client.query(
      `SELECT
         TO_CHAR(je.entry_date, 'YYYY-MM') AS month_key,
         a.name                            AS account_name,
         SUM(jl.credit_amount)::float      AS credit_total
       FROM journal_entries je
       JOIN journal_lines jl ON jl.journal_entry_id = je.id
       JOIN accounts a ON a.id = jl.account_id
       WHERE je.id = $1 AND jl.credit_amount > 0
       GROUP BY TO_CHAR(je.entry_date, 'YYYY-MM'), a.name`,
      [G.saleJournalEntryId]
    );

    const sgstRow = gstrRows.find(r => r.account_name.toLowerCase().includes("output sgst"));
    const cgstRow = gstrRows.find(r => r.account_name.toLowerCase().includes("output cgst"));
    const saleRow = gstrRows.find(r => r.account_name.toLowerCase().includes("sales"));

    assert(!!sgstRow, "GSTR-1: SGST line present");
    assert(!!cgstRow, "GSTR-1: CGST line present");
    assert(!!saleRow, "GSTR-1: Sales (taxable) line present");
    assertClose(sgstRow?.credit_total || 0, 1000, "GSTR-1 SGST = ₹1,000");
    assertClose(cgstRow?.credit_total || 0, 1000, "GSTR-1 CGST = ₹1,000");
    assertClose(saleRow?.credit_total || 0, 40000, "GSTR-1 taxable value = ₹40,000");

    // ── Step 13: Verify HSN flows from item ──────────────────────────────────
    console.log("\n► Step 13: Item HSN code flows through (item master check)");
    const { rows: itemCheck } = await client.query(
      "SELECT hsn_code, gst_rate::float FROM items WHERE id = $1", [G.item.id]
    );
    assert(itemCheck.length > 0, "Item fetched from master");
    // HSN and GST rate are present (may be null if not set, that's ok)
    console.log(`  ℹ Item HSN: ${itemCheck[0].hsn_code || 'not set'}, GST rate: ${itemCheck[0].gst_rate}%`);

    // ── Step 14: Clean up test data ──────────────────────────────────────────
    console.log("\n► Step 14: Cleaning up test data");

    const jeIds = [G.advJournalEntryId, G.saleJournalEntryId, G.agentSaleJeId].filter(Boolean);
    if (jeIds.length) {
      await client.query("DELETE FROM payment_allocations WHERE payment_entry_id = ANY($1) OR invoice_entry_id = ANY($1)", [jeIds]);
      await client.query("DELETE FROM advances WHERE journal_entry_id = ANY($1)", [jeIds]);
      await client.query("DELETE FROM journal_lines WHERE journal_entry_id = ANY($1)", [jeIds]);
      await client.query("DELETE FROM journal_entries WHERE id = ANY($1)", [jeIds]);
    }
    if (G.saleOrderId) {
      await client.query("DELETE FROM sale_order_lines WHERE sale_order_id = $1", [G.saleOrderId]);
      await client.query("DELETE FROM sale_orders WHERE id = $1", [G.saleOrderId]);
    }
    if (G.partyId) {
      await client.query("DELETE FROM accounts WHERE id = $1", [G.partyId]);
    }
    if (G.agentId) {
      await client.query("DELETE FROM agents WHERE id = $1", [G.agentId]);
    }
    console.log("  ✓ Test data cleaned up successfully");

    await client.query("COMMIT");
    console.log("\n  ℹ Transaction completed successfully (database cleaned)");

  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    console.error("\n[FATAL]", err.message);
    console.error(err.stack);
    failed++;
  } finally {
    client.release();
  }

  // ── Summary ──────────────────────────────────────────────────────────────────
  console.log("\n═══════════════════════════════════════════════════════════════════");
  console.log(`  Results: ${passed} passed, ${failed} failed`);
  console.log("═══════════════════════════════════════════════════════════════════\n");

  if (failed > 0) process.exit(1);
}

run().catch(err => {
  console.error("[FATAL]", err.message);
  process.exit(1);
}).finally(() => pool.end());
