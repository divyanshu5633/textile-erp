/**
 * routes/items.js
 *
 * GET  /api/items           — list (supports ?search=, ?group_id=)
 * POST /api/items           — create
 * GET  /api/items/:id       — get single
 * PUT  /api/items/:id       — update
 *
 * GET  /api/item-groups     — list all item groups (for the dropdown)
 * POST /api/item-groups     — create item group
 */

"use strict";

const express       = require("express");
const pool          = require("../db");
const { requireAuth } = require("../auth");

const router = express.Router();

// ── GET /api/item-groups ──────────────────────────────────────────────────────
router.get("/item-groups", requireAuth(), async (req, res, next) => {
  try {
    const companyId = req.companyId;
    const { rows } = await pool.query(
      "SELECT id, name FROM item_groups WHERE company_id = $1 ORDER BY name",
      [companyId]
    );
    res.json(rows);
  } catch (err) { next(err); }
});

// ── POST /api/item-groups ─────────────────────────────────────────────────────
router.post("/item-groups", requireAuth("admin", "office"), async (req, res, next) => {
  try {
    const { name } = req.body;
    const companyId = req.companyId;
    if (!name) return res.status(400).json({ error: "name is required." });
    const { rows } = await pool.query(
      "INSERT INTO item_groups (name, company_id) VALUES ($1, $2) RETURNING *",
      [name.trim(), companyId]
    );
    res.status(201).json(rows[0]);
  } catch (err) { next(err); }
});

// ── GET /api/items ────────────────────────────────────────────────────────────
router.get("/", requireAuth(), async (req, res, next) => {
  try {
    const { search = "", group_id, limit = 50, offset = 0 } = req.query;
    const companyId = req.companyId;

    const conditions = ["i.company_id = $1"];
    const params     = [companyId];

    if (search) {
      params.push(`%${search}%`);
      conditions.push(`i.name ILIKE $${params.length}`);
    }
    if (group_id) {
      params.push(Number(group_id));
      conditions.push(`i.group_id = $${params.length}`);
    }

    params.push(Number(limit), Number(offset));

    const { rows } = await pool.query(
      `SELECT i.id, i.name, i.group_id, ig.name AS group_name,
              i.unit, i.hsn_code, i.gst_rate::float AS gst_rate,
              i.opening_stock::float AS opening_stock,
              i.opening_stock_value::float AS opening_stock_value,
              i.is_active
       FROM   items i
       JOIN   item_groups ig ON ig.id = i.group_id
       WHERE  ${conditions.join(" AND ")}
       ORDER  BY i.name
       LIMIT  $${params.length - 1} OFFSET $${params.length}`,
      params
    );

    res.json(rows);
  } catch (err) { next(err); }
});

// ── GET /api/items/:id ────────────────────────────────────────────────────────
router.get("/:id", requireAuth(), async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT i.id, i.name, i.group_id, ig.name AS group_name,
              i.unit, i.hsn_code, i.gst_rate::float AS gst_rate,
              i.opening_stock::float AS opening_stock,
              i.opening_stock_value::float AS opening_stock_value,
              i.is_active
       FROM   items i
       JOIN   item_groups ig ON ig.id = i.group_id
       WHERE  i.id = $1 AND i.company_id = $2`,
      [req.params.id, req.companyId]
    );
    if (!rows.length) return res.status(404).json({ error: "Item not found." });
    res.json(rows[0]);
  } catch (err) { next(err); }
});

// ── POST /api/items ───────────────────────────────────────────────────────────
router.post("/", requireAuth("admin", "office"), async (req, res, next) => {
  try {
    const {
      name, group_id, unit = "Mtrs", hsn_code, gst_rate = 5.0,
      opening_stock = 0, opening_stock_value = 0,
    } = req.body;
    const companyId = req.companyId;

    if (!name || !group_id) {
      return res.status(400).json({ error: "name and group_id are required." });
    }

    const { rows } = await pool.query(
      `INSERT INTO items (name, group_id, unit, hsn_code, gst_rate, opening_stock, opening_stock_value, company_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       RETURNING *, gst_rate::float AS gst_rate`,
      [name.trim(), group_id, unit, hsn_code || null, gst_rate, opening_stock, opening_stock_value, companyId]
    );

    res.status(201).json(rows[0]);
  } catch (err) {
    if (err.code === "23505") {
      return res.status(409).json({ error: "An item with this name already exists." });
    }
    next(err);
  }
});

// ── PUT /api/items/:id ────────────────────────────────────────────────────────
router.put("/:id", requireAuth("admin", "office"), async (req, res, next) => {
  try {
    const { name, group_id, unit, hsn_code, gst_rate, opening_stock, opening_stock_value, is_active } = req.body;
    const companyId = req.companyId;

    const { rows } = await pool.query(
      `UPDATE items SET
         name                = COALESCE($1, name),
         group_id            = COALESCE($2, group_id),
         unit                = COALESCE($3, unit),
         hsn_code            = COALESCE($4, hsn_code),
         gst_rate            = COALESCE($5, gst_rate),
         opening_stock       = COALESCE($6, opening_stock),
         opening_stock_value = COALESCE($7, opening_stock_value),
         is_active           = COALESCE($8, is_active)
       WHERE id = $9 AND company_id = $10
       RETURNING *, gst_rate::float AS gst_rate`,
      [name?.trim(), group_id, unit, hsn_code, gst_rate, opening_stock, opening_stock_value, is_active, req.params.id, companyId]
    );

    if (!rows.length) return res.status(404).json({ error: "Item not found." });
    res.json(rows[0]);
  } catch (err) { next(err); }
});

module.exports = router;
