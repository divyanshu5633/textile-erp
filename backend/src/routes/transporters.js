/**
 * routes/transporters.js
 *
 * Transporter Master CRUD
 *
 * GET    /api/transporters          — list (supports ?search=)
 * POST   /api/transporters          — create
 * PUT    /api/transporters/:id      — update
 * DELETE /api/transporters/:id      — soft-deactivate
 */

"use strict";

const express         = require("express");
const pool            = require("../db");
const { requireAuth } = require("../auth");

const router = express.Router();

// ── GET /api/transporters ─────────────────────────────────────────────────────
router.get("/", requireAuth(), async (req, res, next) => {
  try {
    const { search = "", limit = 50, offset = 0 } = req.query;
    const conditions = ["is_active = TRUE"];
    const params     = [];

    if (search) {
      params.push(`%${search}%`);
      conditions.push(`(name ILIKE $${params.length} OR COALESCE(vehicle_number,'') ILIKE $${params.length} OR COALESCE(phone,'') ILIKE $${params.length})`);
    }

    params.push(Number(limit), Number(offset));

    const { rows } = await pool.query(
      `SELECT id, name, vehicle_number, phone, gstin, is_active, created_at
       FROM   transporters
       WHERE  ${conditions.join(" AND ")}
       ORDER  BY name
       LIMIT  $${params.length - 1} OFFSET $${params.length}`,
      params
    );
    res.json(rows);
  } catch (err) { next(err); }
});

// ── POST /api/transporters ────────────────────────────────────────────────────
router.post("/", requireAuth("admin", "office", "billing"), async (req, res, next) => {
  try {
    const { name, vehicle_number, phone, gstin } = req.body;
    if (!name?.trim()) {
      return res.status(400).json({ error: "Transporter name is required." });
    }

    const { rows } = await pool.query(
      `INSERT INTO transporters (name, vehicle_number, phone, gstin)
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [name.trim(), vehicle_number || null, phone || null, gstin || null]
    );
    res.status(201).json(rows[0]);
  } catch (err) {
    if (err.code === "23505") {
      return res.status(409).json({ error: "A transporter with this name already exists." });
    }
    next(err);
  }
});

// ── PUT /api/transporters/:id ─────────────────────────────────────────────────
router.put("/:id", requireAuth("admin", "office", "billing"), async (req, res, next) => {
  try {
    const { name, vehicle_number, phone, gstin, is_active } = req.body;
    const { rows } = await pool.query(
      `UPDATE transporters SET
         name           = COALESCE($1, name),
         vehicle_number = COALESCE($2, vehicle_number),
         phone          = COALESCE($3, phone),
         gstin          = COALESCE($4, gstin),
         is_active      = COALESCE($5, is_active)
       WHERE id = $6
       RETURNING *`,
      [name?.trim() || null, vehicle_number || null, phone || null, gstin || null,
       is_active !== undefined ? Boolean(is_active) : null,
       req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: "Transporter not found." });
    res.json(rows[0]);
  } catch (err) {
    if (err.code === "23505") {
      return res.status(409).json({ error: "A transporter with this name already exists." });
    }
    next(err);
  }
});

// ── DELETE /api/transporters/:id ─────────────────────────────────────────────
// Soft delete (deactivate) to preserve references in existing invoices
router.delete("/:id", requireAuth("admin", "office"), async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      "UPDATE transporters SET is_active = FALSE WHERE id = $1 RETURNING id",
      [req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: "Transporter not found." });
    res.json({ success: true, deactivated_id: rows[0].id });
  } catch (err) { next(err); }
});

module.exports = router;
