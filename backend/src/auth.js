/**
 * auth.js — JWT authentication helpers
 *
 * Exports:
 *   generateToken(user)        → signed JWT string
 *   requireAuth(...roles)      → Express middleware
 */

"use strict";

const jwt      = require("jsonwebtoken");
const bcrypt   = require("bcryptjs");
const pool     = require("./db");

const JWT_SECRET  = process.env.JWT_SECRET  || "textile-erp-dev-secret-change-in-production";
const JWT_EXPIRES = process.env.JWT_EXPIRES || "24h";

// ─── Token generation ─────────────────────────────────────────────────────────

function generateToken(user) {
  return jwt.sign(
    { sub: user.id, name: user.name, email: user.email, role: user.role },
    JWT_SECRET,
    { expiresIn: JWT_EXPIRES }
  );
}

// ─── Login helper ─────────────────────────────────────────────────────────────

/**
 * Validates credentials and returns a signed JWT.
 * Throws an Error with a user-friendly message on failure.
 */
async function login(email, password) {
  const { rows } = await pool.query(
    "SELECT id, name, email, password_hash, role, is_active FROM users WHERE LOWER(TRIM(email)) = LOWER($1)",
    [email.trim()]
  );

  if (rows.length === 0) {
    throw new Error("Invalid email or password.");
  }

  const user = rows[0];

  if (!user.is_active) {
    throw new Error("Account is deactivated. Contact Admin.");
  }

  const valid = await bcrypt.compare(password, user.password_hash);
  if (!valid) {
    throw new Error("Invalid email or password.");
  }

  const token = generateToken(user);
  return {
    token,
    user: { id: user.id, name: user.name, email: user.email, role: user.role },
  };
}

// ─── requireAuth middleware factory ──────────────────────────────────────────

/**
 * Usage:
 *   router.get('/endpoint', requireAuth(), handler)               // any logged-in user
 *   router.post('/endpoint', requireAuth('admin'), handler)       // admin only
 *   router.post('/endpoint', requireAuth('admin','office'), handler) // admin OR office
 */
function requireAuth(...allowedRoles) {
  return (req, res, next) => {
    const header = req.headers.authorization || "";
    const token  = header.startsWith("Bearer ") ? header.slice(7) : null;

    if (!token) {
      return res.status(401).json({ error: "Authentication required." });
    }

    let payload;
    try {
      payload = jwt.verify(token, JWT_SECRET);
    } catch (err) {
      return res.status(401).json({ error: "Token invalid or expired." });
    }

    // If specific roles are required, check membership
    if (allowedRoles.length > 0 && !allowedRoles.includes(payload.role)) {
      return res.status(403).json({
        error: `Access denied. Required roles: ${allowedRoles.join(", ")}.`,
      });
    }

    req.user = payload; // { sub, name, email, role }
    next();
  };
}

module.exports = { login, generateToken, requireAuth };
