/**
 * test_phase4.js — Phase 4 Inventory & Production Integration Test
 *
 * Test scenario per spec:
 *   1. Login as Admin
 *   2. Create raw item ("Yarn 40s Phase 4") and finished item ("Grey Fabric 60 Phase 4")
 *   3. Set consumption ratio: 1 unit finished needs 2 units raw (qty_per_unit = 2.0)
 *   4. Purchase 100 units of raw stock via Credit Purchase
 *   5. Produce 30 units of finished goods via Production Entry ("Produce Finished Goods")
 *   6. Assert:
 *        - Raw stock dropped by 60 (100 - 60 = 40 remaining)
 *        - Finished stock increased by 30 (0 + 30 = 30)
 *        - Production entry did NOT create financial journal entries
 *   7. Clean up test data
 *
 * Run: node src/test_phase4.js
 */

"use strict";

require("dotenv").config();
const http = require("http");
const pool = require("./db");

const G = (s) => `\x1b[32m${s}\x1b[0m`;
const R = (s) => `\x1b[31m${s}\x1b[0m`;
const B = (s) => `\x1b[34m${s}\x1b[0m`;
const Y = (s) => `\x1b[33m${s}\x1b[0m`;
const W = (s) => `\x1b[1m${s}\x1b[0m`;
const hr = (c = "─", w = 68) => c.repeat(w);

function request(method, path, body, token) {
  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : null;
    const options = {
      hostname: "localhost",
      port:     process.env.PORT || 3000,
      path,
      method,
      headers: {
        "Content-Type":  "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(payload ? { "Content-Length": Buffer.byteLength(payload) } : {}),
      },
    };

    const req = http.request(options, (res) => {
      let data = "";
      res.on("data", (chunk) => (data += chunk));
      res.on("end", () => {
        try {
          resolve({ status: res.statusCode, body: JSON.parse(data) });
        } catch {
          resolve({ status: res.statusCode, body: data });
        }
      });
    });

    req.on("error", reject);
    if (payload) req.write(payload);
    req.end();
  });
}

function assert(condition, message) {
  if (!condition) {
    console.log(R(`  ✗ ASSERTION FAILED: ${message}`));
    process.exitCode = 1;
    return false;
  }
  console.log(G(`  ✓ ${message}`));
  return true;
}

async function main() {
  console.log("\n" + hr("═"));
  console.log(W("  Textile ERP — Phase 4 Inventory & Production Integration Test"));
  console.log(hr("═") + "\n");

  const created = {
    journalEntries: [],
    accountIds:     [],
    itemIds:        [],
    itemGroupIds:   [],
    ratioIds:       [],
    movementIds:    [],
  };

  // 1. Login
  console.log(B("Step 1: Login as Admin …"));
  const loginRes = await request("POST", "/api/auth/login", {
    email:    "admin@textile-erp.local",
    password: "Admin@1234",
  });
  assert(loginRes.status === 200, "Login status 200 OK");
  const token = loginRes.body.token;

  // 2. Setup Test Masters (Item Group, Raw Item, Finished Item, Party)
  console.log("\n" + B("Step 2: Creating Test Items & Supplier …"));
  const grpRes = await request("POST", "/api/items/item-groups", { name: "Textile Phase 4 (Test)" }, token);
  const itemGroupId = grpRes.body.id;
  created.itemGroupIds.push(itemGroupId);

  const rawItemRes = await request("POST", "/api/items", {
    name:          "Yarn 40s (Raw P4 Test)",
    group_id:      itemGroupId,
    unit:          "Kg",
    hsn_code:      "5205",
    opening_stock: 0,
  }, token);
  const rawItemId = rawItemRes.body.id;
  created.itemIds.push(rawItemId);
  console.log(G(`  ✓ Raw item created: 'Yarn 40s' (id=${rawItemId})`));

  const finItemRes = await request("POST", "/api/items", {
    name:          "Grey Fabric 60 (Finished P4 Test)",
    group_id:      itemGroupId,
    unit:          "Mtrs",
    hsn_code:      "5208",
    opening_stock: 0,
  }, token);
  const finItemId = finItemRes.body.id;
  created.itemIds.push(finItemId);
  console.log(G(`  ✓ Finished item created: 'Grey Fabric 60' (id=${finItemId})`));

  // Party for raw material purchase
  const accGroupsRes = await request("GET", "/api/accounts/account-groups", null, token);
  const sundryCredGroup = accGroupsRes.body.find(g => g.name === "Sundry Creditors");
  const partyRes = await request("POST", "/api/accounts", {
    name: "Standard Spinning Mills (P4 Test)",
    group_id: sundryCredGroup.id,
    is_party: true,
  }, token);
  const partyId = partyRes.body.id;
  created.accountIds.push(partyId);

  // 3. Set Item Consumption Ratio (BOM): 1 unit finished needs 2 units raw
  console.log("\n" + B("Step 3: Setting Item Consumption Ratio (BOM) …"));
  console.log(Y("  1 Mtr Grey Fabric 60  →  requires 2.0 Kg Yarn 40s"));

  const ratioRes = await request("POST", "/api/inventory/consumption-ratios", {
    finished_item_id: finItemId,
    raw_item_id:      rawItemId,
    qty_per_unit:     2.0,
  }, token);

  assert(ratioRes.status === 201, "BOM ratio created HTTP 201");
  assert(ratioRes.body.qty_per_unit === 2.0, "qty_per_unit = 2.0");
  created.ratioIds.push(ratioRes.body.id);

  // 4. Purchase 100 units of raw stock via Credit Purchase
  console.log("\n" + B("Step 4: Purchasing 100 units of Raw Stock ('Yarn 40s') …"));
  const purchRes = await request("POST", "/api/transactions/purchase", {
    entry_date: "2024-04-10",
    voucher_no: "PUR-P4-001",
    narration:  "Purchase of 100 Kg raw yarn — Phase 4 test",
    party_id:   partyId,
    lines: [
      { item_id: rawItemId, qty: 100, rate: 150, sgst_rate: 2.5, cgst_rate: 2.5, igst_rate: 0 },
    ],
  }, token);

  assert(purchRes.status === 201, "Raw purchase posted successfully HTTP 201");
  created.journalEntries.push(purchRes.body.journal_entry_id);

  // Verify stock before production
  const stockBeforeRes = await request("GET", "/api/inventory/stock", null, token);
  const rawStockBefore = stockBeforeRes.body.find(s => s.itemId === rawItemId);
  const finStockBefore = stockBeforeRes.body.find(s => s.itemId === finItemId);

  console.log("\n" + hr());
  console.log(W("  STOCK LEVELS BEFORE PRODUCTION"));
  console.log(hr());
  console.log(`  Raw Item ('Yarn 40s'):          ${rawStockBefore.currentStock} ${rawStockBefore.unit}`);
  console.log(`  Finished Item ('Grey Fabric'):  ${finStockBefore.currentStock} ${finStockBefore.unit}`);
  console.log(hr());

  assert(rawStockBefore.currentStock === 100, "Raw stock before production = 100 Kg");
  assert(finStockBefore.currentStock === 0, "Finished stock before production = 0 Mtrs");

  // 5. Produce 30 units of Finished Goods
  console.log("\n" + B("Step 5: Producing 30 units of Finished Goods ('Grey Fabric 60') …"));
  console.log(Y("  Finished Goods Produced: 30 Mtrs"));
  console.log(Y("  Projected Raw Material Required: 30 × 2.0 = 60 Kg Yarn 40s"));

  const prodRes = await request("POST", "/api/inventory/production", {
    entry_date:       "2024-04-15",
    voucher_no:       "PROD-P4-001",
    finished_item_id: finItemId,
    produced_qty:     30,
    narration:        "Production of 30 Mtrs grey fabric — Phase 4 test",
  }, token);

  assert(prodRes.status === 201, "Production entry posted HTTP 201");
  assert(prodRes.body.produced_qty === 30, "Produced Qty = 30");
  assert(prodRes.body.raw_consumptions[0].required_qty === 60, "Raw material consumed = 60 Kg");

  // 6. Verify Stock After Production
  console.log("\n" + B("Step 6: Verifying Live Stock Levels After Production …"));

  const stockAfterRes = await request("GET", "/api/inventory/stock", null, token);
  const rawStockAfter = stockAfterRes.body.find(s => s.itemId === rawItemId);
  const finStockAfter = stockAfterRes.body.find(s => s.itemId === finItemId);

  console.log("\n" + hr());
  console.log(W("  STOCK LEVELS AFTER PRODUCTION"));
  console.log(hr());
  console.log(`  Raw Item ('Yarn 40s'):          ${rawStockAfter.currentStock} ${rawStockAfter.unit}  (Dropped by 60)`);
  console.log(`  Finished Item ('Grey Fabric'):  ${finStockAfter.currentStock} ${finStockAfter.unit}  (Increased by 30)`);
  console.log(hr());

  assert(rawStockAfter.currentStock === 40, "Raw stock dropped by 60 → 40 Kg remaining (100 - 60)");
  assert(finStockAfter.currentStock === 30, "Finished stock increased by 30 → 30 Mtrs");

  // Verify journal was NOT touched by production entry
  const journalRes = await request("GET", "/api/transactions", null, token);
  const prodJournal = journalRes.body.find(j => j.voucher_no === "PROD-P4-001");
  assert(prodJournal === undefined, "Production entry did NOT create financial journal entries");

  // 7. Cleanup Test Data
  console.log("\n" + B("Step 7: Cleaning up test data …"));
  const cleanClient = await pool.connect();
  try {
    if (created.journalEntries.length) {
      await cleanClient.query(`DELETE FROM journal_entries WHERE id = ANY($1::int[])`, [created.journalEntries]);
    }
    await cleanClient.query(`DELETE FROM stock_movements WHERE item_id = ANY($1::int[])`, [created.itemIds]);
    if (created.ratioIds.length) {
      await cleanClient.query(`DELETE FROM item_consumption_ratios WHERE id = ANY($1::int[])`, [created.ratioIds]);
    }
    if (created.itemIds.length) {
      await cleanClient.query(`DELETE FROM items WHERE id = ANY($1::int[])`, [created.itemIds]);
    }
    if (created.accountIds.length) {
      await cleanClient.query(`DELETE FROM accounts WHERE id = ANY($1::int[])`, [created.accountIds]);
    }
    if (created.itemGroupIds.length) {
      await cleanClient.query(`DELETE FROM item_groups WHERE id = ANY($1::int[])`, [created.itemGroupIds]);
    }
    console.log(G("  ✓ Phase 4 test data cleaned up successfully"));
  } finally {
    cleanClient.release();
  }

  // Final summary
  if (process.exitCode === 1) {
    console.log("\n" + hr("═"));
    console.log(R(W("  PHASE 4 TEST FAILED — review errors above.")));
    console.log(hr("═") + "\n");
  } else {
    console.log("\n" + hr("═"));
    console.log(G(W("  ALL PHASE 4 TESTS PASSED — Inventory & Production working perfectly!")));
    console.log(hr("═") + "\n");
  }

  await pool.end();
}

(async () => {
  try {
    await request("GET", "/health");
  } catch {
    console.log(R("\n[ERROR] Backend server is not running!"));
    process.exit(1);
  }

  try {
    await main();
  } catch (err) {
    console.log(R("\n[FATAL] " + err.message));
    console.log(err.stack);
    process.exitCode = 1;
    await pool.end().catch(() => {});
  }
})();
