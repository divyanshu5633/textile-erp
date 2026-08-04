/**
 * company.js — Express middleware for Multi-Company isolation context
 *
 * Extracts company ID from header `X-Company-Id` or query `company_id`.
 * Sets `req.companyId` as a valid integer (defaulting to 1 for backward compatibility).
 */

"use strict";

function extractCompanyId(req, res, next) {
  const headerVal = req.headers["x-company-id"];
  const queryVal  = req.query ? req.query.company_id : null;

  let companyId = 1;

  if (headerVal && !isNaN(parseInt(headerVal, 10))) {
    companyId = parseInt(headerVal, 10);
  } else if (queryVal && !isNaN(parseInt(queryVal, 10))) {
    companyId = parseInt(queryVal, 10);
  }

  req.companyId = companyId;
  next();
}

module.exports = { extractCompanyId };
