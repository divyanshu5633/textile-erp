/**
 * companies.js — Company Master API endpoints
 */

"use strict";

const express = require("express");
const pool    = require("../db");
const { requireAuth } = require("../auth");

const router = express.Router();

// GET /api/companies — List all companies
router.get("/", requireAuth(), async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT id, name, gstin, address, financial_year_start, financial_year_end, logo, created_at, updated_at
       FROM companies
       ORDER BY id`
    );
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

// GET /api/companies/:id — Get specific company
router.get("/:id", requireAuth(), async (req, res, next) => {
  try {
    const companyId = parseInt(req.params.id, 10);
    const { rows } = await pool.query(
      `SELECT id, name, gstin, address, financial_year_start, financial_year_end, logo, created_at, updated_at
       FROM companies
       WHERE id = $1`,
      [companyId]
    );

    if (rows.length === 0) {
      return res.status(404).json({ error: "Company not found." });
    }

    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
});

// POST /api/companies — Create new company
router.post("/", requireAuth(), async (req, res, next) => {
  try {
    const { name, gstin, address, financial_year_start, financial_year_end, logo } = req.body;

    if (!name || !name.trim()) {
      return res.status(400).json({ error: "Company name is required." });
    }

    const fyStart = financial_year_start || "2026-04-01";
    const fyEnd   = financial_year_end   || "2027-03-31";

    const { rows } = await pool.query(
      `INSERT INTO companies (name, gstin, address, financial_year_start, financial_year_end, logo)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, name, gstin, address, financial_year_start, financial_year_end, logo, created_at, updated_at`,
      [name.trim(), gstin || null, address || null, fyStart, fyEnd, logo || null]
    );

    const company = rows[0];

    // Seed default account groups for the new company
    await pool.query(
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
      [company.id]
    );

    res.status(201).json(company);
  } catch (err) {
    next(err);
  }
});

// PUT /api/companies/:id — Update existing company
router.put("/:id", requireAuth(), async (req, res, next) => {
  try {
    const companyId = parseInt(req.params.id, 10);
    const { name, gstin, address, financial_year_start, financial_year_end, logo } = req.body;

    if (!name || !name.trim()) {
      return res.status(400).json({ error: "Company name is required." });
    }

    const { rows } = await pool.query(
      `UPDATE companies
       SET name = $1,
           gstin = $2,
           address = $3,
           financial_year_start = $4,
           financial_year_end = $5,
           logo = $6,
           updated_at = NOW()
       WHERE id = $7
       RETURNING id, name, gstin, address, financial_year_start, financial_year_end, logo, created_at, updated_at`,
      [name.trim(), gstin || null, address || null, financial_year_start, financial_year_end, logo || null, companyId]
    );

    if (rows.length === 0) {
      return res.status(404).json({ error: "Company not found." });
    }

    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
