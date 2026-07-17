/**
 * routes/auth.js
 *
 * POST /api/auth/login   — email + password → JWT
 * GET  /api/auth/me      — returns current user from token
 */

"use strict";

const express = require("express");
const { login, requireAuth } = require("../auth");

const router = express.Router();

// POST /api/auth/login
router.post("/login", async (req, res, next) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: "email and password are required." });
    }
    const result = await login(email, password);
    res.json(result);
  } catch (err) {
    // login() throws user-safe messages
    res.status(401).json({ error: err.message });
  }
});

// GET /api/auth/me
router.get("/me", requireAuth(), (req, res) => {
  res.json({ user: req.user });
});

module.exports = router;
