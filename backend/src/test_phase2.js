/**
 * test_phase2.js — Phase 2 integration test
 *
 * Tests the full stack:
 *   1. Login as Admin → get JWT
 *   2. Create item group "Yarn"
 *   3. Create party "Ramesh Textiles" via POST /api/accounts
 *   4. Create item  "Grey Yarn 40s"   via POST /api/items
 *   5. Post Credit Purchase ₹75,000 (Dr Purchase A/c, Cr Ramesh Textiles)
 *   6. Post Credit Sale     ₹90,000 (Dr Ramesh Textiles, Cr Sales A/c)
 *   7. getAccountBalance() for all 4 accounts — verify expected values
 *   8. Cleanup all test data
 *
 * Run:  node src/test_phase2.js
 */

"use strict";

require("dotenv").config();
const http = require("http");
const pool = require("./db");
const { getAccountBalance } = require("./ledger");

// ─── ANSI colours ─────────────────────────────────────────────────────────────
const G = (s) => `\x1b[32m${s}\x1b[0m`;
const R = (s) => `\x1b[31m${s}\x1b[0m`;
const B = (s) => `\x1b[34m${s}\x1b[0m`;
const Y = (s) => `\x1b[33m${s}\x1b[0m`;
const W = (s) => `\x1b[1m${s}\x1b[0m`;
const hr = (c = "─", w = 64) => c.repeat(w);

const BASE_URL = `http://localhost:${process.env.PORT || 3000}`;

// ─── HTTP helper ─────────────────────────────────────────────────────────────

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

// ─── Main ─────────────────────────────────────────────────────────────────────

async function main() {
  console.log("\n" + hr("═"));
  console.log(W("  Textile ERP — Phase 2 Integration Test"));
  console.log(hr("═") + "\n");

  // Keep track of created IDs for cleanup
  const created = {
    journalEntries: [],
    accountIds:     [],
    itemIds:        [],
    itemGroupIds:   [],
  };

  // ── Step 1: Login ───────────────────────────────────────────────────────────
  console.log(B("Step 1: Login as Admin …"));
  const loginRes = await request("POST", "/api/auth/login", {
    email:    "admin@textile-erp.local",
    password: "Admin@1234",
  });

  assert(loginRes.status === 200, `Login returned HTTP ${loginRes.status}`);
  assert(!!loginRes.body.token, "Received JWT token");
  assert(loginRes.body.user?.role === "admin", `Role is 'admin' (got '${loginRes.body.user?.role}')`);

  const token = loginRes.body.token;
  console.log(G(`  ✓ Logged in as: ${loginRes.body.user?.name} [${loginRes.body.user?.role}]`));

  // ── Step 2: Create item group ────────────────────────────────────────────────
  console.log("\n" + B("Step 2: Create item group 'Yarn (Test)' …"));
  const grpRes = await request("POST", "/api/items/item-groups", { name: "Yarn (Test)" }, token);
  assert(grpRes.status === 201, `Item group created (HTTP ${grpRes.status})`);
  const itemGroupId = grpRes.body.id;
  created.itemGroupIds.push(itemGroupId);
  console.log(G(`  ✓ Item group id=${itemGroupId}`));

  // ── Step 3: Create party ─────────────────────────────────────────────────────
  console.log("\n" + B("Step 3: Create party 'Ramesh Textiles (Test)' …"));

  // Resolve Sundry Creditors group id
  const groupsRes = await request("GET", "/api/accounts/account-groups", null, token);
  const sundryCredGroup = groupsRes.body.find(g => g.name === "Sundry Creditors");
  assert(!!sundryCredGroup, "Found Sundry Creditors group");

  const partyRes = await request("POST", "/api/accounts", {
    name:                 "Ramesh Textiles (Test)",
    group_id:             sundryCredGroup.id,
    opening_balance:      0,
    opening_balance_type: "Cr",
    is_party:             true,
    phone:                "9876500001",
  }, token);

  assert(partyRes.status === 201, `Party created (HTTP ${partyRes.status})`);
  const partyId = partyRes.body.id;
  created.accountIds.push(partyId);
  console.log(G(`  ✓ Party 'Ramesh Textiles (Test)' id=${partyId}`));

  // ── Step 4: Create item ───────────────────────────────────────────────────────
  console.log("\n" + B("Step 4: Create item 'Grey Yarn 40s (Test)' …"));
  const itemRes = await request("POST", "/api/items", {
    name:     "Grey Yarn 40s (Test)",
    group_id: itemGroupId,
    unit:     "Kg",
    hsn_code: "5205",
  }, token);

  assert(itemRes.status === 201, `Item created (HTTP ${itemRes.status})`);
  const itemId = itemRes.body.id;
  created.itemIds.push(itemId);
  console.log(G(`  ✓ Item 'Grey Yarn 40s (Test)' id=${itemId}`));

  // ── Step 5: Post Credit Purchase ₹75,000 ─────────────────────────────────────
  console.log("\n" + B("Step 5: Post Credit Purchase ₹75,000 …"));
  console.log(Y("  Dr. Purchase Account   ₹ 75,000.00"));
  console.log(Y("  Cr. Ramesh Textiles    ₹ 75,000.00"));

  const purchRes = await request("POST", "/api/transactions/purchase", {
    entry_date: "2024-04-20",
    voucher_no: "PUR-P2-001",
    narration:  "Credit purchase of grey yarn — Phase 2 test",
    party_id:   partyId,
    lines: [
      { item_id: itemId, qty: 500, rate: 150, sgst_rate: 0, cgst_rate: 0, igst_rate: 0 },
    ],
  }, token);

  assert(purchRes.status === 201, `Purchase posted (HTTP ${purchRes.status})`);
  assert(purchRes.body.grand_total === 75000, `Grand total = ₹75,000 (got ${purchRes.body.grand_total})`);
  created.journalEntries.push(purchRes.body.journal_entry_id);
  console.log(G(`  ✓ journal_entry_id=${purchRes.body.journal_entry_id}`));

  // ── Step 6: Post Credit Sale ₹90,000 ─────────────────────────────────────────
  console.log("\n" + B("Step 6: Post Credit Sale ₹90,000 …"));
  console.log(Y("  Dr. Ramesh Textiles    ₹ 90,000.00"));
  console.log(Y("  Cr. Sales Account      ₹ 90,000.00"));

  const saleRes = await request("POST", "/api/transactions/sale", {
    entry_date: "2024-04-22",
    voucher_no: "SAL-P2-001",
    narration:  "Credit sale of grey fabric — Phase 2 test",
    party_id:   partyId,
    lines: [
      { item_id: itemId, qty: 300, rate: 300, sgst_rate: 0, cgst_rate: 0, igst_rate: 0 },
    ],
  }, token);

  assert(saleRes.status === 201, `Sale posted (HTTP ${saleRes.status})`);
  assert(saleRes.body.grand_total === 90000, `Grand total = ₹90,000 (got ${saleRes.body.grand_total})`);
  created.journalEntries.push(saleRes.body.journal_entry_id);
  console.log(G(`  ✓ journal_entry_id=${saleRes.body.journal_entry_id}`));

  // ── Step 7: Verify balances via getAccountBalance() ──────────────────────────
  console.log("\n" + B("Step 7: Verifying account balances …"));

  const client = await pool.connect();
  try {
    // Find system accounts auto-created by transaction routes
    const sysAccRes = await client.query(
      `SELECT id, name FROM accounts WHERE name IN ('Purchase Account', 'Sales Account')`
    );
    const purchAccRow = sysAccRes.rows.find(r => r.name === "Purchase Account");
    const salesAccRow = sysAccRes.rows.find(r => r.name === "Sales Account");

    if (!purchAccRow || !salesAccRow) {
      throw new Error("System accounts (Purchase Account / Sales Account) not found — check transaction routes.");
    }

    // Get balances as of 2024-04-30 (covers both entries)
    const asOf = "2024-04-30";
    const [purchBal, salesBal, partyBal] = await Promise.all([
      getAccountBalance(client, purchAccRow.id, asOf),
      getAccountBalance(client, salesAccRow.id, asOf),
      getAccountBalance(client, partyId, asOf),
    ]);

    console.log("\n" + hr());
    console.log(W("  ACCOUNT BALANCES  (as of 2024-04-30)"));
    console.log(hr());

    const printBal = (b) => {
      const isNormal  = b.side === b.normalSide;
      const indicator = isNormal ? G("✓ Normal") : R("⚠ Abnormal");
      const amt       = b.balance.toLocaleString("en-IN", { minimumFractionDigits: 2 });
      console.log(`  ${W(b.accountName.padEnd(32))} ${b.side} ${Y(amt.padStart(14))}  [${b.mainGroup}]  ${indicator}`);
    };

    printBal(purchBal);
    printBal(salesBal);
    printBal(partyBal);
    console.log(hr());

    // ── Assertions ────────────────────────────────────────────────────────────
    console.log("\n" + B("Step 7b: Checking expected values …"));

    // Purchase Account: Dr ₹75,000 (expenses are Dr-normal)
    assert(
      purchBal.balance === 75000 && purchBal.side === "Dr",
      `Purchase Account = Dr ₹75,000 (got ${purchBal.side} ₹${purchBal.balance})`
    );

    // Sales Account: Cr ₹90,000 (income is Cr-normal)
    assert(
      salesBal.balance === 90000 && salesBal.side === "Cr",
      `Sales Account = Cr ₹90,000 (got ${salesBal.side} ₹${salesBal.balance})`
    );

    // Ramesh Textiles: purchased ₹75,000 (Cr) then sold to him ₹90,000 (Dr) → net Dr ₹15,000
    // drBalance = 90,000 Dr − 75,000 Cr = +15,000 → side Dr
    assert(
      partyBal.balance === 15000 && partyBal.side === "Dr",
      `Ramesh Textiles net = Dr ₹15,000 (bought ₹75k, sold ₹90k) — got ${partyBal.side} ₹${partyBal.balance}`
    );

    // Trial Balance: sum of all drBalance values should be 0
    const trialSum = Math.round((purchBal.drBalance + salesBal.drBalance + partyBal.drBalance) * 10000) / 10000;
    assert(trialSum === 0, `Trial Balance equation holds (Σ drBalance = ${trialSum})`);

  } finally {
    client.release();
  }

  // ── Step 8: Cleanup ───────────────────────────────────────────────────────────
  console.log("\n" + B("Step 8: Cleaning up test data …"));

  const cleanClient = await pool.connect();
  try {
    // Delete journal entries (lines cascade)
    if (created.journalEntries.length) {
      await cleanClient.query(
        `DELETE FROM journal_entries WHERE id = ANY($1::int[])`,
        [created.journalEntries]
      );
      console.log(G(`  ✓ Deleted ${created.journalEntries.length} journal entries`));
    }

    // Delete test accounts
    if (created.accountIds.length) {
      await cleanClient.query(
        `DELETE FROM accounts WHERE id = ANY($1::int[])`,
        [created.accountIds]
      );
      console.log(G(`  ✓ Deleted test party accounts`));
    }

    // Delete test items
    if (created.itemIds.length) {
      await cleanClient.query(
        `DELETE FROM items WHERE id = ANY($1::int[])`,
        [created.itemIds]
      );
      console.log(G(`  ✓ Deleted test items`));
    }

    // Delete test item groups
    if (created.itemGroupIds.length) {
      await cleanClient.query(
        `DELETE FROM item_groups WHERE id = ANY($1::int[])`,
        [created.itemGroupIds]
      );
      console.log(G(`  ✓ Deleted test item groups`));
    }
  } finally {
    cleanClient.release();
  }

  // ── Summary ────────────────────────────────────────────────────────────────
  if (process.exitCode === 1) {
    console.log("\n" + hr("═"));
    console.log(R(W("  SOME TESTS FAILED — review output above.")));
    console.log(hr("═") + "\n");
  } else {
    console.log("\n" + hr("═"));
    console.log(G(W("  ALL TESTS PASSED — Phase 2 backend is working correctly.")));
    console.log(hr("═") + "\n");
  }

  await pool.end();
}

// ─── Require server to be running ─────────────────────────────────────────────
// Give the server 2 seconds to be up, then run tests
(async () => {
  // Quick connectivity check
  try {
    await request("GET", "/health");
  } catch {
    console.log(R("\n[ERROR] Backend server is not running!"));
    console.log(Y("  Start it first:  node src/index.js"));
    console.log(Y("  Then re-run:     node src/test_phase2.js\n"));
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
