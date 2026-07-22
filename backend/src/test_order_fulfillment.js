/**
 * test_order_fulfillment.js — Integration test for Sale & Purchase Order Partial Delivery & Receipt Tracking
 */

const pool = require('./db');

async function testOrderFulfillment() {
  const client = await pool.connect();
  try {
    console.log("=== STARTING ORDER FULFILLMENT TEST ===");

    // 1. Get or create a sample Party (Customer & Supplier) and Item
    const partyRes = await client.query(
      `SELECT id FROM accounts WHERE is_party = true LIMIT 1`
    );
    const partyId = partyRes.rows[0]?.id;
    if (!partyId) throw new Error("No party account found for testing.");

    const itemRes = await client.query(`SELECT id FROM items LIMIT 1`);
    const itemId = itemRes.rows[0]?.id;
    if (!itemId) throw new Error("No item found for testing.");

    // 2. Create Sale Order for 100 units
    const soNo = `TEST-SO-${Date.now()}`;
    const soRes = await client.query(
      `INSERT INTO sale_orders (order_no, party_id, order_date, status, narration)
       VALUES ($1, $2, NOW(), 'open', 'Test Sale Order') RETURNING id`,
      [soNo, partyId]
    );
    const soId = soRes.rows[0].id;

    await client.query(
      `INSERT INTO sale_order_lines (sale_order_id, item_id, qty, rate)
       VALUES ($1, $2, 100, 500)`,
      [soId, itemId]
    );
    console.log(`✓ Sale Order created with ID: ${soId}, Qty: 100`);

    // 3. Post partial Sale Entry (40 units)
    const { postJournal } = require('./ledger');
    const salesAccRes = await client.query(`SELECT id FROM accounts WHERE name = 'Sales Account' LIMIT 1`);
    const salesAccId = salesAccRes.rows[0]?.id;

    await client.query("BEGIN");
    const result1 = await postJournal(
      client,
      {
        entry_date: new Date().toISOString().slice(0, 10),
        voucher_type: "Sale",
        voucher_no: `TEST-INV-1-${Date.now()}`,
        narration: "Partial sale delivery",
        created_by: "test",
        sale_order_id: soId,
      },
      [
        { account_id: partyId, debit_amount: 20000, credit_amount: 0 },
        { account_id: salesAccId, debit_amount: 0, credit_amount: 20000 },
      ]
    );

    await client.query(
      `INSERT INTO stock_movements (item_id, movement_type, qty, reference_voucher_id, entry_date, created_by)
       VALUES ($1, 'sale', 40, $2, NOW(), 'test')`,
      [itemId, result1.journalEntryId]
    );

    // Call updateSaleOrderStatus helper logic inline
    const { rows: lineTotals1 } = await client.query(
      `SELECT sol.item_id, sol.qty AS ordered_qty,
              COALESCE(SUM(sm.qty), 0)::float AS delivered_qty
       FROM   sale_order_lines sol
       LEFT JOIN journal_entries je ON je.sale_order_id = sol.sale_order_id
       LEFT JOIN stock_movements sm ON sm.reference_voucher_id = je.id
                                   AND sm.item_id = sol.item_id
                                   AND sm.movement_type = 'sale'
       WHERE  sol.sale_order_id = $1
       GROUP BY sol.id, sol.item_id, sol.qty`,
      [soId]
    );

    const delivered1 = lineTotals1[0].delivered_qty;
    const status1 = delivered1 >= 100 ? 'fulfilled' : (delivered1 > 0 ? 'partial' : 'open');
    await client.query(`UPDATE sale_orders SET status = $1 WHERE id = $2`, [status1, soId]);
    await client.query("COMMIT");

    console.log(`✓ Partial delivery 1: Delivered = ${delivered1}, Status = ${status1}`);
    if (status1 !== 'partial' || delivered1 !== 40) {
      throw new Error(`Expected status 'partial' and delivered 40, got status=${status1}, delivered=${delivered1}`);
    }

    // 4. Post final Sale Entry (60 units)
    await client.query("BEGIN");
    const result2 = await postJournal(
      client,
      {
        entry_date: new Date().toISOString().slice(0, 10),
        voucher_type: "Sale",
        voucher_no: `TEST-INV-2-${Date.now()}`,
        narration: "Final sale delivery",
        created_by: "test",
        sale_order_id: soId,
      },
      [
        { account_id: partyId, debit_amount: 30000, credit_amount: 0 },
        { account_id: salesAccId, debit_amount: 0, credit_amount: 30000 },
      ]
    );

    await client.query(
      `INSERT INTO stock_movements (item_id, movement_type, qty, reference_voucher_id, entry_date, created_by)
       VALUES ($1, 'sale', 60, $2, NOW(), 'test')`,
      [itemId, result2.journalEntryId]
    );

    const { rows: lineTotals2 } = await client.query(
      `SELECT sol.item_id, sol.qty AS ordered_qty,
              COALESCE(SUM(sm.qty), 0)::float AS delivered_qty
       FROM   sale_order_lines sol
       LEFT JOIN journal_entries je ON je.sale_order_id = sol.sale_order_id
       LEFT JOIN stock_movements sm ON sm.reference_voucher_id = je.id
                                   AND sm.item_id = sol.item_id
                                   AND sm.movement_type = 'sale'
       WHERE  sol.sale_order_id = $1
       GROUP BY sol.id, sol.item_id, sol.qty`,
      [soId]
    );

    const delivered2 = lineTotals2[0].delivered_qty;
    const status2 = delivered2 >= 100 ? 'fulfilled' : (delivered2 > 0 ? 'partial' : 'open');
    await client.query(`UPDATE sale_orders SET status = $1 WHERE id = $2`, [status2, soId]);
    await client.query("COMMIT");

    console.log(`✓ Final delivery 2: Delivered = ${delivered2}, Status = ${status2}`);
    if (status2 !== 'fulfilled' || delivered2 !== 100) {
      throw new Error(`Expected status 'fulfilled' and delivered 100, got status=${status2}, delivered=${delivered2}`);
    }

    // 5. Create Purchase Order for 200 units
    const poNo = `TEST-PO-${Date.now()}`;
    const poRes = await client.query(
      `INSERT INTO purchase_orders (order_no, party_id, order_date, status, narration)
       VALUES ($1, $2, NOW(), 'open', 'Test Purchase Order') RETURNING id`,
      [poNo, partyId]
    );
    const poId = poRes.rows[0].id;

    await client.query(
      `INSERT INTO purchase_order_lines (purchase_order_id, item_id, qty, rate)
       VALUES ($1, $2, 200, 300)`,
      [poId, itemId]
    );
    console.log(`✓ Purchase Order created with ID: ${poId}, Qty: 200`);

    // 6. Post partial Purchase Entry (80 units)
    const purAccRes = await client.query(`SELECT id FROM accounts WHERE name = 'Purchase Account' LIMIT 1`);
    const purAccId = purAccRes.rows[0]?.id;

    await client.query("BEGIN");
    const result3 = await postJournal(
      client,
      {
        entry_date: new Date().toISOString().slice(0, 10),
        voucher_type: "Purchase",
        voucher_no: `TEST-PUR-1-${Date.now()}`,
        narration: "Partial purchase receipt",
        created_by: "test",
        purchase_order_id: poId,
      },
      [
        { account_id: purAccId, debit_amount: 24000, credit_amount: 0 },
        { account_id: partyId, debit_amount: 0, credit_amount: 24000 },
      ]
    );

    await client.query(
      `INSERT INTO stock_movements (item_id, movement_type, qty, reference_voucher_id, entry_date, created_by)
       VALUES ($1, 'purchase', 80, $2, NOW(), 'test')`,
      [itemId, result3.journalEntryId]
    );

    const { rows: lineTotals3 } = await client.query(
      `SELECT pol.item_id, pol.qty AS ordered_qty,
              COALESCE(SUM(sm.qty), 0)::float AS received_qty
       FROM   purchase_order_lines pol
       LEFT JOIN journal_entries je ON je.purchase_order_id = pol.purchase_order_id
       LEFT JOIN stock_movements sm ON sm.reference_voucher_id = je.id
                                   AND sm.item_id = pol.item_id
                                   AND sm.movement_type = 'purchase'
       WHERE  pol.purchase_order_id = $1
       GROUP BY pol.id, pol.item_id, pol.qty`,
      [poId]
    );

    const received1 = lineTotals3[0].received_qty;
    const poStatus1 = received1 >= 200 ? 'fulfilled' : (received1 > 0 ? 'partial' : 'open');
    await client.query(`UPDATE purchase_orders SET status = $1 WHERE id = $2`, [poStatus1, poId]);
    await client.query("COMMIT");

    console.log(`✓ Partial receipt 1: Received = ${received1}, Status = ${poStatus1}`);
    if (poStatus1 !== 'partial' || received1 !== 80) {
      throw new Error(`Expected PO status 'partial' and received 80, got status=${poStatus1}, received=${received1}`);
    }

    console.log("\nALL ORDER FULFILLMENT TESTS PASSED SUCCESSFULLY! 🎉");
  } catch (err) {
    console.error("❌ Test failed:", err);
    process.exit(1);
  } finally {
    try {
      await client.query("BEGIN");
      await client.query("DELETE FROM stock_movements WHERE narration ILIKE '%test%' OR created_by = 'test'");
      await client.query("DELETE FROM journal_lines WHERE journal_entry_id IN (SELECT id FROM journal_entries WHERE voucher_no ILIKE 'TEST%')");
      await client.query("DELETE FROM journal_entries WHERE voucher_no ILIKE 'TEST%'");
      await client.query("DELETE FROM sale_order_lines WHERE sale_order_id IN (SELECT id FROM sale_orders WHERE order_no ILIKE 'TEST%')");
      await client.query("DELETE FROM sale_orders WHERE order_no ILIKE 'TEST%'");
      await client.query("DELETE FROM purchase_order_lines WHERE purchase_order_id IN (SELECT id FROM purchase_orders WHERE order_no ILIKE 'TEST%')");
      await client.query("DELETE FROM purchase_orders WHERE order_no ILIKE 'TEST%'");
      await client.query("COMMIT");
      console.log("✓ Test data cleaned up successfully.");
    } catch { /* ignore */ }
    client.release();
    await pool.end();
  }
}

testOrderFulfillment();
