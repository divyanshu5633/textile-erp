/**
 * routes/orders.js
 *
 * Sale Orders & Purchase Orders — planning documents, no ledger posting.
 *
 * GET  /api/orders/sale             — list sale orders (filter: party_id, status)
 * POST /api/orders/sale             — create sale order
 * GET  /api/orders/sale/:id         — get sale order with lines
 * PUT  /api/orders/sale/:id/status  — update status
 *
 * GET  /api/orders/purchase         — list purchase orders
 * POST /api/orders/purchase         — create purchase order
 * GET  /api/orders/purchase/:id     — get purchase order with lines
 * PUT  /api/orders/purchase/:id/status
 *
 * GET  /api/orders/next-order-no    — auto-increment helper (?type=SO|PO)
 */

"use strict";

const express         = require("express");
const pool            = require("../db");
const { requireAuth } = require("../auth");

const router = express.Router();

// ── Helper: next order number ─────────────────────────────────────────────────
router.get("/next-order-no", requireAuth(), async (req, res, next) => {
  try {
    const type   = req.query.type || "SO";
    const table  = type === "PO" ? "purchase_orders" : "sale_orders";
    const prefix = type === "PO" ? "PO-" : "SO-";
    const companyId = req.companyId;

    const { rows } = await pool.query(`SELECT order_no FROM ${table} WHERE company_id = $1`, [companyId]);
    let maxNum = 0;
    for (const r of rows) {
      const v = r.order_no || "";
      if (v.startsWith(prefix)) {
        const num = parseInt(v.slice(prefix.length), 10);
        if (!isNaN(num) && num > maxNum) maxNum = num;
      }
    }
    const nextVal = `${prefix}${String(maxNum + 1).padStart(4, "0")}`;
    res.json({ next_order_no: nextVal });
  } catch (err) { next(err); }
});

// ════════════════════════════════════════════════════════════════════════
// SALE ORDERS
// ════════════════════════════════════════════════════════════════════════

// ── GET /api/orders/sale ─────────────────────────────────────────────────────
router.get("/sale", requireAuth(), async (req, res, next) => {
  try {
    const { party_id, status, search, limit = 50, offset = 0 } = req.query;
    const companyId  = req.companyId;
    const conditions = ["so.company_id = $1"];
    const params     = [companyId];

    if (party_id) { params.push(Number(party_id)); conditions.push(`so.party_id = $${params.length}`); }
    if (status)   { params.push(status);            conditions.push(`so.status   = $${params.length}`); }
    if (search)   { params.push(`%${search}%`);     conditions.push(`(so.order_no ILIKE $${params.length} OR a.name ILIKE $${params.length})`); }

    params.push(Number(limit), Number(offset));

    const { rows } = await pool.query(
      `SELECT so.id, so.order_no, so.party_id, a.name AS party_name,
              so.order_date, so.status, so.narration, so.created_at,
              COALESCE(SUM(sol.qty * sol.rate), 0)::float AS order_value,
              COALESCE(SUM(sol.qty), 0)::float AS total_ordered_qty,
              COALESCE(del.total_delivered, 0)::float AS total_delivered_qty,
              GREATEST(0, COALESCE(SUM(sol.qty), 0) - COALESCE(del.total_delivered, 0))::float AS total_pending_qty
       FROM   sale_orders so
       JOIN   accounts a ON a.id = so.party_id
       LEFT JOIN sale_order_lines sol ON sol.sale_order_id = so.id
       LEFT JOIN (
         SELECT sol_inner.sale_order_id,
                SUM(sm.qty)::float AS total_delivered
         FROM   sale_order_lines sol_inner
         JOIN   journal_entries je ON je.sale_order_id = sol_inner.sale_order_id
         JOIN   stock_movements sm ON sm.reference_voucher_id = je.id
                                  AND sm.item_id = sol_inner.item_id
                                  AND sm.movement_type = 'sale'
         WHERE  sol_inner.company_id = $1
         GROUP BY sol_inner.sale_order_id
       ) del ON del.sale_order_id = so.id
       WHERE  ${conditions.join(" AND ")}
       GROUP  BY so.id, a.name, del.total_delivered
       ORDER  BY so.order_date DESC, so.id DESC
       LIMIT  $${params.length - 1} OFFSET $${params.length}`,
      params
    );
    res.json(rows);
  } catch (err) { next(err); }
});

// ── GET /api/orders/sale/:id ─────────────────────────────────────────────────
router.get("/sale/:id", requireAuth(), async (req, res, next) => {
  try {
    const companyId = req.companyId;
    const { rows: orders } = await pool.query(
      `SELECT so.*, a.name AS party_name
       FROM   sale_orders so
       JOIN   accounts a ON a.id = so.party_id
       WHERE  so.id = $1 AND so.company_id = $2`,
      [req.params.id, companyId]
    );
    if (!orders.length) return res.status(404).json({ error: "Sale order not found." });

    const { rows: lines } = await pool.query(
      `SELECT sol.id, sol.sale_order_id, sol.item_id, sol.qty::float AS qty, sol.rate::float AS rate,
              i.name AS item_name, i.unit, i.hsn_code, i.gst_rate::float AS gst_rate,
              COALESCE(SUM(sm.qty), 0)::float AS delivered_qty,
              GREATEST(0, sol.qty - COALESCE(SUM(sm.qty), 0))::float AS pending_qty
       FROM   sale_order_lines sol
       JOIN   items i ON i.id = sol.item_id
       LEFT JOIN journal_entries je ON je.sale_order_id = sol.sale_order_id
       LEFT JOIN stock_movements sm ON sm.reference_voucher_id = je.id
                                   AND sm.item_id = sol.item_id
                                   AND sm.movement_type = 'sale'
       WHERE  sol.sale_order_id = $1 AND sol.company_id = $2
       GROUP  BY sol.id, sol.sale_order_id, sol.item_id, sol.qty, sol.rate, i.id, i.name, i.unit, i.hsn_code, i.gst_rate
       ORDER  BY sol.id`,
      [req.params.id, companyId]
    );

    const { rows: advances } = await pool.query(
      `SELECT adv.id, adv.amount::float, adv.adjusted_amount::float,
              (adv.amount - adv.adjusted_amount)::float AS available,
              adv.entry_date, adv.remarks,
              je.voucher_no
       FROM   advances adv
       LEFT   JOIN journal_entries je ON je.id = adv.journal_entry_id
       WHERE  adv.sale_order_id = $1 AND adv.company_id = $2
       ORDER  BY adv.entry_date`,
      [req.params.id, companyId]
    );

    res.json({ order: orders[0], lines, advances });
  } catch (err) { next(err); }
});

// ── POST /api/orders/sale ────────────────────────────────────────────────────
router.post("/sale", requireAuth("admin", "office", "billing"), async (req, res, next) => {
  const client = await pool.connect();
  try {
    const { order_no, party_id, order_date, status = "open", narration, lines = [] } = req.body;
    const companyId = req.companyId;

    if (!order_no || !party_id || !order_date) {
      return res.status(400).json({ error: "order_no, party_id, and order_date are required." });
    }

    await client.query("BEGIN");

    const { rows } = await client.query(
      `INSERT INTO sale_orders (order_no, party_id, order_date, status, narration, company_id)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [order_no.trim(), party_id, order_date, status, narration || null, companyId]
    );
    const orderId = rows[0].id;

    for (const line of lines) {
      if (line.item_id) {
        await client.query(
          `INSERT INTO sale_order_lines (sale_order_id, item_id, qty, rate, company_id)
           VALUES ($1, $2, $3, $4, $5)`,
          [orderId, line.item_id, parseFloat(line.qty || 0), parseFloat(line.rate || 0), companyId]
        );
      }
    }

    await client.query("COMMIT");
    res.status(201).json({ ...rows[0], lines_count: lines.length });
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    if (err.code === "23505") return res.status(409).json({ error: "Order number already exists." });
    next(err);
  } finally { client.release(); }
});

// ── PUT /api/orders/sale/:id/status ─────────────────────────────────────────
router.put("/sale/:id/status", requireAuth("admin", "office", "billing"), async (req, res, next) => {
  try {
    const { status } = req.body;
    const companyId = req.companyId;
    if (!status) return res.status(400).json({ error: "status is required." });
    const { rows } = await pool.query(
      "UPDATE sale_orders SET status = $1 WHERE id = $2 AND company_id = $3 RETURNING *",
      [status, req.params.id, companyId]
    );
    if (!rows.length) return res.status(404).json({ error: "Sale order not found." });
    res.json(rows[0]);
  } catch (err) { next(err); }
});

// ════════════════════════════════════════════════════════════════════════
// PURCHASE ORDERS
// ════════════════════════════════════════════════════════════════════════

// ── GET /api/orders/purchase ─────────────────────────────────────────────────
router.get("/purchase", requireAuth(), async (req, res, next) => {
  try {
    const { party_id, status, search, limit = 50, offset = 0 } = req.query;
    const companyId  = req.companyId;
    const conditions = ["po.company_id = $1"];
    const params     = [companyId];

    if (party_id) { params.push(Number(party_id)); conditions.push(`po.party_id = $${params.length}`); }
    if (status)   { params.push(status);            conditions.push(`po.status   = $${params.length}`); }
    if (search)   { params.push(`%${search}%`);     conditions.push(`(po.order_no ILIKE $${params.length} OR a.name ILIKE $${params.length})`); }

    params.push(Number(limit), Number(offset));

    const { rows } = await pool.query(
      `SELECT po.id, po.order_no, po.party_id, a.name AS party_name,
              po.order_date, po.status, po.narration, po.created_at,
              COALESCE(SUM(pol.qty * pol.rate), 0)::float AS order_value,
              COALESCE(SUM(pol.qty), 0)::float AS total_ordered_qty,
              COALESCE(rec.total_received, 0)::float AS total_received_qty,
              GREATEST(0, COALESCE(SUM(pol.qty), 0) - COALESCE(rec.total_received, 0))::float AS total_pending_qty
       FROM   purchase_orders po
       JOIN   accounts a ON a.id = po.party_id
       LEFT JOIN purchase_order_lines pol ON pol.purchase_order_id = po.id
       LEFT JOIN (
         SELECT pol_inner.purchase_order_id,
                SUM(sm.qty)::float AS total_received
         FROM   purchase_order_lines pol_inner
         JOIN   journal_entries je ON je.purchase_order_id = pol_inner.purchase_order_id
         JOIN   stock_movements sm ON sm.reference_voucher_id = je.id
                                  AND sm.item_id = pol_inner.item_id
                                  AND sm.movement_type = 'purchase'
         WHERE  pol_inner.company_id = $1
         GROUP BY pol_inner.purchase_order_id
       ) rec ON rec.purchase_order_id = po.id
       WHERE  ${conditions.join(" AND ")}
       GROUP  BY po.id, a.name, rec.total_received
       ORDER  BY po.order_date DESC, po.id DESC
       LIMIT  $${params.length - 1} OFFSET $${params.length}`,
      params
    );
    res.json(rows);
  } catch (err) { next(err); }
});

// ── GET /api/orders/purchase/:id ─────────────────────────────────────────────
router.get("/purchase/:id", requireAuth(), async (req, res, next) => {
  try {
    const companyId = req.companyId;
    const { rows: orders } = await pool.query(
      `SELECT po.*, a.name AS party_name
       FROM   purchase_orders po
       JOIN   accounts a ON a.id = po.party_id
       WHERE  po.id = $1 AND po.company_id = $2`,
      [req.params.id, companyId]
    );
    if (!orders.length) return res.status(404).json({ error: "Purchase order not found." });

    const { rows: lines } = await pool.query(
      `SELECT pol.id, pol.purchase_order_id, pol.item_id, pol.qty::float AS qty, pol.rate::float AS rate,
              i.name AS item_name, i.unit, i.hsn_code,
              COALESCE(SUM(sm.qty), 0)::float AS received_qty,
              GREATEST(0, pol.qty - COALESCE(SUM(sm.qty), 0))::float AS pending_qty
       FROM   purchase_order_lines pol
       JOIN   items i ON i.id = pol.item_id
       LEFT JOIN journal_entries je ON je.purchase_order_id = pol.purchase_order_id
       LEFT JOIN stock_movements sm ON sm.reference_voucher_id = je.id
                                   AND sm.item_id = pol.item_id
                                   AND sm.movement_type = 'purchase'
       WHERE  pol.purchase_order_id = $1 AND pol.company_id = $2
       GROUP  BY pol.id, pol.purchase_order_id, pol.item_id, pol.qty, pol.rate, i.id, i.name, i.unit, i.hsn_code
       ORDER  BY pol.id`,
      [req.params.id, companyId]
    );
    res.json({ order: orders[0], lines });
  } catch (err) { next(err); }
});

// ── POST /api/orders/purchase ────────────────────────────────────────────────
router.post("/purchase", requireAuth("admin", "office", "billing"), async (req, res, next) => {
  const client = await pool.connect();
  try {
    const { order_no, party_id, order_date, status = "open", narration, lines = [] } = req.body;
    const companyId = req.companyId;

    if (!order_no || !party_id || !order_date) {
      return res.status(400).json({ error: "order_no, party_id, and order_date are required." });
    }

    await client.query("BEGIN");

    const { rows } = await client.query(
      `INSERT INTO purchase_orders (order_no, party_id, order_date, status, narration, company_id)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [order_no.trim(), party_id, order_date, status, narration || null, companyId]
    );
    const orderId = rows[0].id;

    for (const line of lines) {
      if (line.item_id) {
        await client.query(
          `INSERT INTO purchase_order_lines (purchase_order_id, item_id, qty, rate, company_id)
           VALUES ($1, $2, $3, $4, $5)`,
          [orderId, line.item_id, parseFloat(line.qty || 0), parseFloat(line.rate || 0), companyId]
        );
      }
    }

    await client.query("COMMIT");
    res.status(201).json({ ...rows[0], lines_count: lines.length });
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    if (err.code === "23505") return res.status(409).json({ error: "Order number already exists." });
    next(err);
  } finally { client.release(); }
});

// ── PUT /api/orders/purchase/:id/status ──────────────────────────────────────
router.put("/purchase/:id/status", requireAuth("admin", "office", "billing"), async (req, res, next) => {
  try {
    const { status } = req.body;
    const companyId = req.companyId;
    if (!status) return res.status(400).json({ error: "status is required." });
    const { rows } = await pool.query(
      "UPDATE purchase_orders SET status = $1 WHERE id = $2 AND company_id = $3 RETURNING *",
      [status, req.params.id, companyId]
    );
    if (!rows.length) return res.status(404).json({ error: "Purchase order not found." });
    res.json(rows[0]);
  } catch (err) { next(err); }
});

module.exports = router;
