/**
 * test_phase3.js — Phase 3 Integration & Trial Balance Tally Test
 *
 * Tests:
 *   1. Login as Admin
 *   2. Post Credit Purchase ₹1,00,000 (Dr Purchase A/c, Cr Party)
 *   3. Post Credit Sale ₹1,25,000 (Dr Party, Cr Sales A/c)
 *   4. Fetch Trial Balance via API GET /api/reports/trial-balance
 *   5. Assert Dr total === Cr total and is_balanced === true
 *   6. Fetch P&L, Balance Sheet, and Outstanding reports via API
 *   7. Clean up test data
 *
 * Run: node src/test_phase3.js
 */

"use strict";

require("dotenv").config();
const http = require("http");
const pool = require("./db");

// ─── ANSI colours ─────────────────────────────────────────────────────────────
const G = (s) => `\x1b[32m${s}\x1b[0m`;
const R = (s) => `\x1b[31m${s}\x1b[0m`;
const B = (s) => `\x1b[34m${s}\x1b[0m`;
const Y = (s) => `\x1b[33m${s}\x1b[0m`;
const W = (s) => `\x1b[1m${s}\x1b[0m`;
const hr = (c = "─", w = 68) => c.repeat(w);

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

async function main() {
  console.log("\n" + hr("═"));
  console.log(W("  Textile ERP — Phase 3 Reports & Trial Balance Test"));
  console.log(hr("═") + "\n");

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

  assert(loginRes.status === 200, `Login status 200 OK`);
  const token = loginRes.body.token;
  assert(!!token, "Received JWT token");

  // ── Step 2: Setup Test Master Records ───────────────────────────────────────
  console.log("\n" + B("Step 2: Creating Test Masters (Party & Item) …"));
  const grpRes = await request("POST", "/api/items/item-groups", { name: "Yarn Phase 3 (Test)" }, token);
  const itemGroupId = grpRes.body.id;
  created.itemGroupIds.push(itemGroupId);

  const accGroupsRes = await request("GET", "/api/accounts/account-groups", null, token);
  const sundryCredGroup = accGroupsRes.body.find(g => g.name === "Sundry Creditors");

  const partyRes = await request("POST", "/api/accounts", {
    name:                 "Surat Silks Phase 3 (Test)",
    group_id:             sundryCredGroup.id,
    opening_balance:      0,
    opening_balance_type: "Cr",
    is_party:             true,
    phone:                "9876543210",
  }, token);
  const partyId = partyRes.body.id;
  created.accountIds.push(partyId);

  const itemRes = await request("POST", "/api/items", {
    name:     "Polyester Fabric Phase 3 (Test)",
    group_id: itemGroupId,
    unit:     "Mtrs",
    hsn_code: "5407",
  }, token);
  const itemId = itemRes.body.id;
  created.itemIds.push(itemId);

  // ── Step 3: Post Credit Purchase ₹1,00,000 ──────────────────────────────────
  console.log("\n" + B("Step 3: Post Credit Purchase ₹1,00,000 …"));
  console.log(Y("  Dr. Purchase Account   ₹ 1,00,000.00"));
  console.log(Y("  Cr. Surat Silks        ₹ 1,00,000.00"));

  const purchRes = await request("POST", "/api/transactions/purchase", {
    entry_date: "2024-04-10",
    voucher_no: "PUR-P3-001",
    narration:  "Purchase of polyester fabric — Phase 3 test",
    party_id:   partyId,
    lines: [
      { item_id: itemId, qty: 1000, rate: 100, sgst_rate: 0, cgst_rate: 0, igst_rate: 0 },
    ],
  }, token);

  assert(purchRes.status === 201, `Purchase posted successfully (HTTP 201)`);
  created.journalEntries.push(purchRes.body.journal_entry_id);

  // ── Step 4: Post Credit Sale ₹1,25,000 ──────────────────────────────────────
  console.log("\n" + B("Step 4: Post Credit Sale ₹1,25,000 …"));
  console.log(Y("  Dr. Surat Silks        ₹ 1,25,000.00"));
  console.log(Y("  Cr. Sales Account      ₹ 1,25,000.00"));

  const saleRes = await request("POST", "/api/transactions/sale", {
    entry_date: "2024-04-15",
    voucher_no: "SAL-P3-001",
    narration:  "Sale of polyester fabric — Phase 3 test",
    party_id:   partyId,
    lines: [
      { item_id: itemId, qty: 1000, rate: 125, sgst_rate: 0, cgst_rate: 0, igst_rate: 0 },
    ],
  }, token);

  assert(saleRes.status === 201, `Sale posted successfully (HTTP 201)`);
  created.journalEntries.push(saleRes.body.journal_entry_id);

  // ── Step 5: Generate Trial Balance via API & Assert Dr Total = Cr Total ───────
  console.log("\n" + B("Step 5: Generating Trial Balance via API (GET /api/reports/trial-balance) …"));
  const tbRes = await request("GET", "/api/reports/trial-balance?as_of_date=2024-04-30", null, token);

  assert(tbRes.status === 200, `Trial Balance API returned HTTP 200`);

  const { total_debit, total_credit, is_balanced, difference, accounts } = tbRes.body;

  console.log("\n" + hr());
  console.log(W("  TRIAL BALANCE REPORT  (as of 2024-04-30)"));
  console.log(hr());
  console.log(`  ${W("Account Name".padEnd(32))} ${W("Debit (Dr)".padStart(14))} ${W("Credit (Cr)".padStart(14))}`);
  console.log(hr());

  accounts.forEach((acc) => {
    if (acc.debit_amount > 0 || acc.credit_amount > 0) {
      const drStr = acc.debit_amount  > 0 ? acc.debit_amount.toLocaleString("en-IN", { minimumFractionDigits: 2 }) : "-";
      const crStr = acc.credit_amount > 0 ? acc.credit_amount.toLocaleString("en-IN", { minimumFractionDigits: 2 }) : "-";
      console.log(`  ${acc.name.padEnd(32)} ${drStr.padStart(14)} ${crStr.padStart(14)}`);
    }
  });

  console.log(hr());
  const drTotalStr = total_debit.toLocaleString("en-IN", { minimumFractionDigits: 2 });
  const crTotalStr = total_credit.toLocaleString("en-IN", { minimumFractionDigits: 2 });
  console.log(W(`  ${"TOTAL".padEnd(32)} ${drTotalStr.padStart(14)} ${crTotalStr.padStart(14)}`));
  console.log(hr());

  const balanceBadge = is_balanced ? G("✓ BALANCED (Dr Total = Cr Total)") : R(`⚠ UNBALANCED (Diff: ₹${difference})`);
  console.log(`  Status: ${balanceBadge}\n`);

  assert(total_debit === total_credit, `Primary Invariant Holds: Dr Total (₹${total_debit}) === Cr Total (₹${total_credit})`);
  assert(is_balanced === true, `is_balanced flag is true`);

  // ── Step 6: Verify P&L, Balance Sheet, and Outstanding API Endpoints ───────
  console.log(B("Step 6: Verifying Profit & Loss, Balance Sheet, and Outstanding APIs …"));

  const plRes = await request("GET", "/api/reports/profit-loss?to_date=2024-04-30", null, token);
  assert(plRes.status === 200, `Profit & Loss API returned HTTP 200`);
  assert(plRes.body.total_income === 125000, `P&L Total Income = ₹1,25,000 (got ${plRes.body.total_income})`);
  assert(plRes.body.total_expense === 100000, `P&L Total Expense = ₹1,00,000 (got ${plRes.body.total_expense})`);
  assert(plRes.body.net_profit === 25000, `P&L Net Profit = ₹25,000 (got ${plRes.body.net_profit})`);

  const bsRes = await request("GET", "/api/reports/balance-sheet?as_of_date=2024-04-30", null, token);
  assert(bsRes.status === 200, `Balance Sheet API returned HTTP 200`);
  assert(bsRes.body.total_assets === 25000, `Balance Sheet Total Assets = ₹25,000 (got ${bsRes.body.total_assets})`);
  assert(bsRes.body.net_profit === 25000, `Balance Sheet Net Profit rolled in = ₹25,000 (got ${bsRes.body.net_profit})`);
  assert(bsRes.body.is_balanced === true, `Balance Sheet is balanced (Assets = Liabilities + Capital)`);

  const outRes = await request("GET", "/api/reports/outstanding?as_of_date=2024-04-30", null, token);
  assert(outRes.status === 200, `Outstanding Report API returned HTTP 200`);
  assert(outRes.body.total_receivable === 25000, `Outstanding Total Receivables = ₹25,000 (got ${outRes.body.total_receivable})`);

  // ── Step 7: Cleanup Test Data ────────────────────────────────────────────────
  console.log("\n" + B("Step 7: Cleaning up test data …"));
  const cleanClient = await pool.connect();
  try {
    if (created.journalEntries.length) {
      await cleanClient.query(`DELETE FROM journal_entries WHERE id = ANY($1::int[])`, [created.journalEntries]);
    }
    if (created.accountIds.length) {
      await cleanClient.query(`DELETE FROM accounts WHERE id = ANY($1::int[])`, [created.accountIds]);
    }
    if (created.itemIds.length) {
      await cleanClient.query(`DELETE FROM items WHERE id = ANY($1::int[])`, [created.itemIds]);
    }
    if (created.itemGroupIds.length) {
      await cleanClient.query(`DELETE FROM item_groups WHERE id = ANY($1::int[])`, [created.itemGroupIds]);
    }
    console.log(G("  ✓ Test data cleaned up successfully"));
  } finally {
    cleanClient.release();
  }

  // ── Final Summary ──────────────────────────────────────────────────────────
  if (process.exitCode === 1) {
    console.log("\n" + hr("═"));
    console.log(R(W("  PHASE 3 TEST FAILED — review errors above.")));
    console.log(hr("═") + "\n");
  } else {
    console.log("\n" + hr("═"));
    console.log(G(W("  ALL PHASE 3 TESTS PASSED — Trial Balance is fully verified!")));
    console.log(hr("═") + "\n");
  }

  await pool.end();
}

(async () => {
  try {
    await request("GET", "/health");
  } catch {
    console.log(R("\n[ERROR] Backend server is not running!"));
    console.log(Y("  Start server: node src/index.js\n"));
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
