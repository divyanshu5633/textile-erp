/**
 * routes/inventory.js
 *
 * Phase 4 — Inventory & Production API
 *
 * Departments:
 *   GET  /api/inventory/departments
 *   POST /api/inventory/departments
 *
 * Item Consumption Ratios (BOM):
 *   GET    /api/inventory/consumption-ratios?finished_item_id=X
 *   POST   /api/inventory/consumption-ratios
 *   DELETE /api/inventory/consumption-ratios/:id
 *
 * Stock Reports:
 *   GET  /api/inventory/stock?department_id=X&as_of_date=YYYY-MM-DD
 *
 * Production Entries:
 *   GET  /api/inventory/production/next-voucher-no
 *   POST /api/inventory/production  — "Produce Finished Goods" physical stock conversion
 */

"use strict";

const express         = require("express");
const pool            = require("../db");
const { requireAuth } = require("../auth");
const { getItemStock } = require("../stock");

const router = express.Router();

// ── Departments ───────────────────────────────────────────────────────────────
router.get("/departments", requireAuth(), async (req, res, next) => {
  try {
    const companyId = req.companyId;
    const { rows } = await pool.query(
      "SELECT id, name, created_at FROM departments WHERE company_id = $1 ORDER BY name",
      [companyId]
    );
    res.json(rows);
  } catch (err) { next(err); }
});

router.post("/departments", requireAuth("admin", "office"), async (req, res, next) => {
  try {
    const { name } = req.body;
    const companyId = req.companyId;
    if (!name || !name.trim()) return res.status(400).json({ error: "Department name is required." });

    const { rows } = await pool.query(
      "INSERT INTO departments (name, company_id) VALUES ($1, $2) RETURNING *",
      [name.trim(), companyId]
    );
    res.status(201).json(rows[0]);
  } catch (err) {
    if (err.code === "23505") {
      return res.status(409).json({ error: "A department with this name already exists." });
    }
    next(err);
  }
});

// ── Item Consumption Ratios (BOM) ─────────────────────────────────────────────
router.get("/consumption-ratios", requireAuth(), async (req, res, next) => {
  try {
    const { finished_item_id } = req.query;
    const companyId  = req.companyId;
    const conditions = ["icr.company_id = $1"];
    const params     = [companyId];

    if (finished_item_id) {
      params.push(Number(finished_item_id));
      conditions.push(`icr.finished_item_id = $${params.length}`);
    }

    const { rows } = await pool.query(
      `SELECT icr.id, icr.finished_item_id, fi.name AS finished_item_name, fi.unit AS finished_unit,
              icr.raw_item_id, ri.name AS raw_item_name, ri.unit AS raw_unit,
              icr.qty_per_unit::float AS qty_per_unit, icr.created_at
       FROM   item_consumption_ratios icr
       JOIN   items fi ON fi.id = icr.finished_item_id
       JOIN   items ri ON ri.id = icr.raw_item_id
       WHERE  ${conditions.join(" AND ")}
       ORDER  BY fi.name, ri.name`,
      params
    );
    res.json(rows);
  } catch (err) { next(err); }
});

router.post("/consumption-ratios", requireAuth("admin", "office"), async (req, res, next) => {
  try {
    const { finished_item_id, raw_item_id, qty_per_unit } = req.body;
    const companyId = req.companyId;

    if (!finished_item_id || !raw_item_id || !qty_per_unit || parseFloat(qty_per_unit) <= 0) {
      return res.status(400).json({ error: "finished_item_id, raw_item_id, and positive qty_per_unit are required." });
    }

    if (Number(finished_item_id) === Number(raw_item_id)) {
      return res.status(400).json({ error: "Finished item and raw item cannot be the same item." });
    }

    const { rows } = await pool.query(
      `INSERT INTO item_consumption_ratios (finished_item_id, raw_item_id, qty_per_unit, company_id)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (finished_item_id, raw_item_id)
       DO UPDATE SET qty_per_unit = EXCLUDED.qty_per_unit
       RETURNING *, qty_per_unit::float AS qty_per_unit`,
      [finished_item_id, raw_item_id, parseFloat(qty_per_unit), companyId]
    );

    res.status(201).json(rows[0]);
  } catch (err) { next(err); }
});

router.delete("/consumption-ratios/:id", requireAuth("admin", "office"), async (req, res, next) => {
  try {
    const companyId = req.companyId;
    const { rowCount } = await pool.query(
      "DELETE FROM item_consumption_ratios WHERE id = $1 AND company_id = $2",
      [req.params.id, companyId]
    );
    if (!rowCount) return res.status(404).json({ error: "Consumption ratio not found." });
    res.json({ message: "Consumption ratio deleted." });
  } catch (err) { next(err); }
});

// ── Stock Report (Live Computed Stock) ───────────────────────────────────────
router.get("/stock", requireAuth(), async (req, res, next) => {
  try {
    const { department_id, as_of_date } = req.query;
    const companyId = req.companyId;

    const { rows: items } = await pool.query(
      `SELECT i.id, i.name, i.group_id, ig.name AS group_name, i.unit, i.opening_stock::float AS opening_stock
       FROM   items i
       JOIN   item_groups ig ON ig.id = i.group_id
       WHERE  i.is_active = TRUE AND i.company_id = $1
       ORDER  BY ig.name, i.name`,
      [companyId]
    );

    const stockList = await Promise.all(
      items.map(async (item) => {
        return await getItemStock(pool, item.id, department_id ? Number(department_id) : null, as_of_date, companyId);
      })
    );

    res.json(stockList);
  } catch (err) { next(err); }
});

// ── Production Voucher Numbering ─────────────────────────────────────────────
router.get("/production/next-voucher-no", requireAuth(), async (req, res, next) => {
  try {
    const prefix = "PROD-";
    const companyId = req.companyId;
    const { rows } = await pool.query(
      `SELECT DISTINCT narration FROM stock_movements WHERE movement_type = 'production_in' AND company_id = $1`,
      [companyId]
    );

    let maxNum = 0;
    for (const r of rows) {
      const narr = r.narration || "";
      const match = narr.match(/PROD-(\d+)/);
      if (match) {
        const num = parseInt(match[1], 10);
        if (num > maxNum) maxNum = num;
      }
    }

    const nextNum = maxNum + 1;
    const nextVoucherNo = `${prefix}${String(nextNum).padStart(4, "0")}`;

    res.json({ prefix, next_num: nextNum, next_voucher_no: nextVoucherNo });
  } catch (err) { next(err); }
});

// ── Production Entry ("Produce Finished Goods") ──────────────────────────────
router.post("/production", requireAuth("admin", "office"), async (req, res, next) => {
  const client = await pool.connect();
  try {
    const { entry_date, voucher_no, finished_item_id, produced_qty, department_id, narration } = req.body;
    const companyId = req.companyId;

    if (!entry_date || !finished_item_id || !produced_qty || parseFloat(produced_qty) <= 0) {
      return res.status(400).json({ error: "entry_date, finished_item_id, and positive produced_qty are required." });
    }

    const prodQty = parseFloat(produced_qty);

    const { rows: ratioRows } = await client.query(
      `SELECT icr.raw_item_id, ri.name AS raw_item_name, ri.unit AS raw_unit,
              icr.qty_per_unit::float AS qty_per_unit
       FROM   item_consumption_ratios icr
       JOIN   items ri ON ri.id = icr.raw_item_id
       WHERE  icr.finished_item_id = $1 AND icr.company_id = $2`,
      [finished_item_id, companyId]
    );

    if (ratioRows.length === 0) {
      return res.status(422).json({
        error: "No consumption ratio (BOM) defined for this finished item. Set up consumption ratio first!"
      });
    }

    const rawConsumptions = ratioRows.map((r) => ({
      raw_item_id:   r.raw_item_id,
      raw_item_name: r.raw_item_name,
      raw_unit:      r.raw_unit,
      qty_per_unit:  r.qty_per_unit,
      required_qty:  Math.round(r.qty_per_unit * prodQty * 10000) / 10000,
    }));

    await client.query("BEGIN");

    const vNo = voucher_no || `PROD-${Date.now().toString().slice(-4)}`;
    const narr = narration || `Production Entry ${vNo}`;

    const finishedStockRes = await client.query(
      `INSERT INTO stock_movements
         (item_id, movement_type, qty, department_id, entry_date, narration, created_by, company_id)
       VALUES ($1, 'production_in', $2, $3, $4, $5, $6, $7)
       RETURNING id`,
      [
        finished_item_id,
        prodQty,
        department_id || null,
        entry_date,
        narr,
        req.user?.name || "system",
        companyId,
      ]
    );

    const rawMovementIds = [];
    for (const raw of rawConsumptions) {
      const rawRes = await client.query(
        `INSERT INTO stock_movements
           (item_id, movement_type, qty, department_id, entry_date, narration, created_by, company_id)
         VALUES ($1, 'production_out', $2, $3, $4, $5, $6, $7)
         RETURNING id`,
        [
          raw.raw_item_id,
          raw.required_qty,
          department_id || null,
          entry_date,
          narr,
          req.user?.name || "system",
          companyId,
        ]
      );
      rawMovementIds.push(rawRes.rows[0].id);
    }

    await client.query("COMMIT");

    res.status(201).json({
      message: "Production entry posted successfully to stock.",
      voucher_no: vNo,
      finished_item_id,
      produced_qty: prodQty,
      finished_movement_id: finishedStockRes.rows[0].id,
      raw_consumptions: rawConsumptions,
    });
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    next(err);
  } finally {
    client.release();
  }
});

module.exports = router;
