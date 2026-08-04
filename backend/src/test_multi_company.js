/**
 * test_multi_company.js
 *
 * Integration test: Multi-company data isolation.
 *
 * Steps:
 *  1. Connect to the DB directly (no HTTP).
 *  2. Get the default Company A (id = 1).
 *  3. Create Company B.
 *  4. Create a test party account under Company A.
 *  5. Query accounts filtered by Company B — party must NOT appear.
 *  6. Query accounts filtered by Company A — party MUST appear.
 *  7. Repeat the same isolation check for items.
 *  8. Clean up all test data.
 *
 * Run:  node src/test_multi_company.js
 */

"use strict";

const pool = require("./db");

// ── Helpers ────────────────────────────────────────────────────────────────────

let passed = 0;
let failed = 0;

function assert(condition, message) {
  if (condition) {
    console.log(`  ✅  PASS: ${message}`);
    passed++;
  } else {
    console.error(`  ❌  FAIL: ${message}`);
    failed++;
  }
}

// ── Main ───────────────────────────────────────────────────────────────────────

async function run() {
  const client = await pool.connect();
  console.log("\n══════════════════════════════════════════════════════════");
  console.log(" Multi-Company Data Isolation — Integration Test");
  console.log("══════════════════════════════════════════════════════════\n");

  // IDs to clean up at the end (all rolled back via transaction)
  let companyBId    = null;
  let testAccountId = null;
  let testItemId    = null;
  let testItemGrpAId = null;
  let testItemGrpBId = null;

  try {
    await client.query("BEGIN");

    // ── 1. Verify default company A exists ──────────────────────────────────
    console.log("── Step 1: Verify default company (id=1) ──");
    const { rows: [companyA] } = await client.query(
      "SELECT id, name FROM companies WHERE id = 1"
    );
    assert(!!companyA, `Default company exists (found: ${companyA?.name})`);

    // ── 2. Create Company B ─────────────────────────────────────────────────
    console.log("\n── Step 2: Create Company B ──");
    const { rows: [companyB] } = await client.query(
      `INSERT INTO companies (name, gstin, address, financial_year_start, financial_year_end)
       VALUES ('Test Company B', '27AABCT1332L1ZU', 'Mumbai', '2024-04-01', '2025-03-31')
       RETURNING id, name`
    );
    companyBId = companyB.id;
    assert(companyBId > 1, `Company B created with id=${companyBId}`);

    // Seed default account groups for Company B (mirrors companies.js POST handler)
    await client.query(
      `INSERT INTO account_groups (company_id, name, parent_group_id, main_group) VALUES
         ($1, 'Capital Account',         NULL, 'Liabilities'),
         ($1, 'Loans (Liability)',        NULL, 'Liabilities'),
         ($1, 'Current Liabilities',     NULL, 'Liabilities'),
         ($1, 'Sundry Creditors',        NULL, 'Liabilities'),
         ($1, 'Fixed Assets',            NULL, 'Assets'),
         ($1, 'Current Assets',          NULL, 'Assets'),
         ($1, 'Bank Accounts',           NULL, 'Assets'),
         ($1, 'Cash-in-Hand',            NULL, 'Assets'),
         ($1, 'Sundry Debtors',          NULL, 'Assets'),
         ($1, 'Purchase Accounts',       NULL, 'Expense'),
         ($1, 'Direct Expenses',         NULL, 'Expense'),
         ($1, 'Indirect Expenses',       NULL, 'Expense'),
         ($1, 'Sales Accounts',          NULL, 'Income'),
         ($1, 'Direct Income',           NULL, 'Income'),
         ($1, 'Indirect Income',         NULL, 'Income')`,
      [companyBId]
    );
    assert(true, "Company B account groups seeded");

    // ── 3. Create a test party in Company A ─────────────────────────────────
    console.log("\n── Step 3: Create party account in Company A ──");
    const { rows: [grpA] } = await client.query(
      `SELECT id FROM account_groups WHERE name = 'Sundry Debtors' AND company_id = 1 LIMIT 1`
    );
    assert(!!grpA, "Company A has Sundry Debtors group");

    const { rows: [testAcc] } = await client.query(
      `INSERT INTO accounts (name, group_id, is_party, company_id)
       VALUES ('__TEST_PARTY_COMPANY_A__', $1, true, 1) RETURNING id`,
      [grpA.id]
    );
    testAccountId = testAcc.id;
    assert(!!testAccountId, `Test party created in Company A (account_id=${testAccountId})`);

    // ── 4. Isolation check: party must NOT appear in Company B ──────────────
    console.log("\n── Step 4: Data isolation — account must NOT appear in Company B ──");
    const { rows: accsInB } = await client.query(
      `SELECT id FROM accounts WHERE name = '__TEST_PARTY_COMPANY_A__' AND company_id = $1`,
      [companyBId]
    );
    assert(accsInB.length === 0, "Party does NOT appear when querying Company B's accounts");

    // ── 5. Visibility check: party MUST appear in Company A ─────────────────
    console.log("\n── Step 5: Visibility — account MUST appear in Company A ──");
    const { rows: accsInA } = await client.query(
      `SELECT id FROM accounts WHERE name = '__TEST_PARTY_COMPANY_A__' AND company_id = 1`
    );
    assert(accsInA.length === 1, "Party DOES appear when querying Company A's accounts");

    // ── 6. Item isolation ───────────────────────────────────────────────────
    console.log("\n── Step 6: Item isolation between companies ──");

    // Get or create item group for Company A
    const { rows: [existingItemGrpA] } = await client.query(
      `SELECT id FROM item_groups WHERE name = 'Fabric' AND company_id = 1 LIMIT 1`
    );
    let itemGrpAId;
    if (existingItemGrpA) {
      itemGrpAId = existingItemGrpA.id;
    } else {
      const { rows: [newIG] } = await client.query(
        `INSERT INTO item_groups (name, company_id) VALUES ('Fabric', 1) RETURNING id`
      );
      testItemGrpAId = newIG.id;
      itemGrpAId = newIG.id;
    }

    // Create item group for Company B
    const { rows: [igB] } = await client.query(
      `INSERT INTO item_groups (name, company_id) VALUES ('Fabric', $1) RETURNING id`,
      [companyBId]
    );
    testItemGrpBId = igB.id;

    // Create item in Company A
    const { rows: [testItem] } = await client.query(
      `INSERT INTO items (name, group_id, unit, company_id)
       VALUES ('__TEST_ITEM_COMPANY_A__', $1, 'MTR', 1) RETURNING id`,
      [itemGrpAId]
    );
    testItemId = testItem.id;
    assert(!!testItemId, `Test item created in Company A (item_id=${testItemId})`);

    // Item must NOT appear in Company B
    const { rows: itemsInB } = await client.query(
      `SELECT id FROM items WHERE name = '__TEST_ITEM_COMPANY_A__' AND company_id = $1`,
      [companyBId]
    );
    assert(itemsInB.length === 0, "Item does NOT appear when querying Company B's items");

    // Item MUST appear in Company A
    const { rows: itemsInA } = await client.query(
      `SELECT id FROM items WHERE name = '__TEST_ITEM_COMPANY_A__' AND company_id = 1`
    );
    assert(itemsInA.length === 1, "Item DOES appear when querying Company A's items");

    // ── 7. Journal entry isolation ──────────────────────────────────────────
    console.log("\n── Step 7: Journal entry isolation ──");

    // Insert a dummy journal entry for Company A
    const { rows: [je] } = await client.query(
      `INSERT INTO journal_entries
         (entry_date, voucher_type, voucher_no, narration, created_by, company_id)
       VALUES (CURRENT_DATE, 'Journal', '__TEST_JE_001__', 'Test entry', 'test', 1)
       RETURNING id`
    );
    const jeId = je.id;

    // Must NOT appear in Company B
    const { rows: jeInB } = await client.query(
      `SELECT id FROM journal_entries WHERE id = $1 AND company_id = $2`,
      [jeId, companyBId]
    );
    assert(jeInB.length === 0, "Journal entry does NOT appear when querying Company B");

    // MUST appear in Company A
    const { rows: jeInA } = await client.query(
      `SELECT id FROM journal_entries WHERE id = $1 AND company_id = 1`,
      [jeId]
    );
    assert(jeInA.length === 1, "Journal entry DOES appear when querying Company A");

    // Clean up journal entry
    await client.query("DELETE FROM journal_entries WHERE id = $1", [jeId]);

    // ── Rollback everything (cleanup) ────────────────────────────────────────
    await client.query("ROLLBACK");
    console.log("\n── Cleanup: rolled back all test data ──");

  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    console.error("\n💥 Unexpected error during test:", err.message);
    console.error(err.stack);
    failed++;
  } finally {
    client.release();
  }

  // ── Summary ──────────────────────────────────────────────────────────────
  console.log("\n══════════════════════════════════════════════════════════");
  console.log(` Results: ${passed} passed, ${failed} failed`);
  console.log("══════════════════════════════════════════════════════════\n");

  await pool.end();
  process.exit(failed > 0 ? 1 : 0);
}

run().catch((err) => {
  console.error("Fatal:", err);
  process.exit(1);
});
