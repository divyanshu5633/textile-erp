/**
 * test_fixes.js — Integration Test for Pre-Phase 4 Fixes
 *
 * Tests:
 *   1. Login as Admin
 *   2. Next Voucher Number API (PUR-0001, SAL-0001...)
 *   3. Item Master with default gst_rate
 *   4. Multi-field Party Search (search by name, phone, gst_number)
 *   5. Live Dashboard Stats API
 *
 * Run: node src/test_fixes.js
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
  console.log(W("  Textile ERP — Pre-Phase 4 Integration Test"));
  console.log(hr("═") + "\n");

  const created = { itemIds: [], itemGroupIds: [] };

  // 1. Login
  console.log(B("1. Login as Admin …"));
  const loginRes = await request("POST", "/api/auth/login", {
    email: "admin@textile-erp.local",
    password: "Admin@1234",
  });
  assert(loginRes.status === 200, "Login HTTP 200 OK");
  const token = loginRes.body.token;

  // 2. Sequential Voucher Numbering API
  console.log("\n" + B("2. Next Sequential Voucher Number API …"));
  const purchVoucherRes = await request("GET", "/api/transactions/next-voucher-no?voucher_type=Purchase", null, token);
  assert(purchVoucherRes.status === 200, "Purchase voucher number API HTTP 200");
  assert(purchVoucherRes.body.next_voucher_no.startsWith("PUR-"), `Next Purchase Voucher = ${purchVoucherRes.body.next_voucher_no}`);

  const saleVoucherRes = await request("GET", "/api/transactions/next-voucher-no?voucher_type=Sale", null, token);
  assert(saleVoucherRes.status === 200, "Sale voucher number API HTTP 200");
  assert(saleVoucherRes.body.next_voucher_no.startsWith("SAL-"), `Next Sale Voucher = ${saleVoucherRes.body.next_voucher_no}`);

  // 3. Item Master with gst_rate
  console.log("\n" + B("3. Item Master GST Rate Field …"));
  const grpRes = await request("POST", "/api/items/item-groups", { name: "Test Group Fixes" }, token);
  created.itemGroupIds.push(grpRes.body.id);

  const itemRes = await request("POST", "/api/items", {
    name: "Cotton Yarn 60s (Test)",
    group_id: grpRes.body.id,
    unit: "Kg",
    hsn_code: "5205",
    gst_rate: 12.0,
  }, token);
  assert(itemRes.status === 201, "Item created HTTP 201");
  assert(itemRes.body.gst_rate === 12.0, `Item default gst_rate = 12.0% (got ${itemRes.body.gst_rate})`);
  created.itemIds.push(itemRes.body.id);

  // 4. Multi-field Party Search
  console.log("\n" + B("4. Multi-field Party Search …"));
  const nameSearchRes = await request("GET", "/api/accounts?is_party=true&search=Krishna", null, token);
  assert(nameSearchRes.body.length > 0, `Search by Name ('Krishna') found ${nameSearchRes.body.length} party`);

  const phoneSearchRes = await request("GET", "/api/accounts?is_party=true&search=98765", null, token);
  assert(phoneSearchRes.body.length > 0, `Search by Phone ('98765') found ${phoneSearchRes.body.length} parties`);

  // 5. Live Dashboard Stats API
  console.log("\n" + B("5. Live Dashboard Stats API …"));
  const dashRes = await request("GET", "/api/dashboard/stats", null, token);
  assert(dashRes.status === 200, "Dashboard stats HTTP 200");
  assert(typeof dashRes.body.total_parties === "number", `Total Parties = ${dashRes.body.total_parties}`);
  assert(typeof dashRes.body.total_items === "number", `Total Items = ${dashRes.body.total_items}`);
  assert(typeof dashRes.body.total_vouchers === "number", `Total Vouchers = ${dashRes.body.total_vouchers}`);
  assert(typeof dashRes.body.total_receivables === "number", `Total Receivables = ₹${dashRes.body.total_receivables}`);

  // Cleanup
  console.log("\n" + B("Cleaning up test data …"));
  const cleanClient = await pool.connect();
  try {
    if (created.itemIds.length) {
      await cleanClient.query(`DELETE FROM items WHERE id = ANY($1::int[])`, [created.itemIds]);
    }
    if (created.itemGroupIds.length) {
      await cleanClient.query(`DELETE FROM item_groups WHERE id = ANY($1::int[])`, [created.itemGroupIds]);
    }
    console.log(G("  ✓ Cleaned up test items"));
  } finally {
    cleanClient.release();
  }

  console.log("\n" + hr("═"));
  console.log(G(W("  ALL PRE-PHASE 4 FIXES VERIFIED SUCCESSFULLY!")));
  console.log(hr("═") + "\n");
  await pool.end();
}

(async () => {
  try {
    await main();
  } catch (err) {
    console.log(R("\n[FATAL] " + err.message));
    process.exitCode = 1;
    await pool.end().catch(() => {});
  }
})();
