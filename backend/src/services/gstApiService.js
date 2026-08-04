/**
 * services/gstApiService.js
 *
 * GST E-Invoice (IRN) and E-Way Bill API Service
 *
 * Configured via process.env.GST_API_MODE ('mock' vs 'live')
 * Currently implements 'mock' mode for sandbox testing.
 * In live mode, this module will handle GSP authentication, payload mapping,
 * and API calls to NIC E-Invoice / E-Way Bill portals.
 */

"use strict";

const crypto = require("crypto");

class GstApiService {
  constructor() {
    this.mode = (process.env.GST_API_MODE || "mock").toLowerCase();
  }

  /**
   * Generate E-Invoice (IRN) for a sale invoice
   * @param {Object} invoice - Invoice metadata & lines
   * @returns {Promise<Object>} IRN details
   */
  async generateEInvoice(invoice) {
    if (this.mode === "mock") {
      // 64-character lowercase hex string matching standard IRN format
      const fakeIrn = crypto.randomBytes(32).toString("hex");
      const fakeAckNo = `11${Math.floor(1000000000000 + Math.random() * 9000000000000)}`;
      const now = new Date();

      return {
        success: true,
        mode: "mock",
        irn: fakeIrn,
        ack_no: fakeAckNo,
        ack_date: now.toISOString(),
        status: "GENERATED",
        qrcode_url: `https://einvoice.gst.gov.in/qr/${fakeIrn.slice(0, 16)}`,
      };
    }

    // Future Live GSP integration branch
    throw new Error("Live GST API integration is not configured. Please set GST_API_MODE=mock.");
  }

  /**
   * Generate E-Way Bill for a sale invoice
   * @param {Object} invoice - Invoice details including transporter & vehicle info
   * @returns {Promise<Object>} E-Way Bill details
   */
  async generateEWayBill(invoice) {
    // Business validation rule: Vehicle number is mandatory for E-Way bill generation
    const vehicleNumber = (invoice.vehicle_number || "").trim();
    if (!vehicleNumber) {
      throw new Error("Vehicle number is required to generate E-Way Bill. Please update transporter details.");
    }

    if (this.mode === "mock") {
      // 12-digit numeric string matching standard E-Way Bill number format
      const fakeEwayBillNo = `${Math.floor(100000000000 + Math.random() * 900000000000)}`;
      const now = new Date();
      // Valid for 24 hours from generation (standard 100km distance rule mock)
      const validUntil = new Date(now.getTime() + 24 * 60 * 60 * 1000);

      return {
        success: true,
        mode: "mock",
        eway_bill_no: fakeEwayBillNo,
        eway_bill_generated_at: now.toISOString(),
        eway_bill_valid_until: validUntil.toISOString(),
        status: "GENERATED",
        vehicle_number: vehicleNumber,
      };
    }

    throw new Error("Live GST API integration is not configured. Please set GST_API_MODE=mock.");
  }

  /**
   * Cancel an E-Invoice (IRN) at the IRP portal
   *
   * Real IRP accepts exactly 4 reason codes:
   *   1 → Duplicate
   *   2 → Data Entry Mistake
   *   3 → Order Cancelled
   *   4 → Others
   *
   * @param {Object} invoice - Invoice with irn, voucher_no
   * @param {string} reasonCode - One of: 'DUPLICATE','GSTIN_ERROR','ORDER_CANCELLED','OTHER'
   * @returns {Promise<Object>} Cancellation confirmation
   */
  async cancelEInvoice(invoice, reasonCode) {
    const VALID_REASONS = {
      DUPLICATE:        { code: 1, label: 'Duplicate' },
      GSTIN_ERROR:      { code: 2, label: 'Data Entry Mistake (GSTIN/Value Error)' },
      ORDER_CANCELLED:  { code: 3, label: 'Order Cancelled' },
      OTHER:            { code: 4, label: 'Others' },
    };

    if (!VALID_REASONS[reasonCode]) {
      throw new Error(
        `Invalid cancellation reason '${reasonCode}'. ` +
        `Must be one of: ${Object.keys(VALID_REASONS).join(', ')}.`
      );
    }

    if (!invoice.irn) {
      throw new Error('Cannot cancel: no IRN found on this invoice.');
    }

    if (this.mode === 'mock') {
      const reason = VALID_REASONS[reasonCode];
      const now = new Date();

      // Simulate a brief network delay for realism
      await new Promise((resolve) => setTimeout(resolve, 80));

      return {
        success:            true,
        mode:               'mock',
        irn:                invoice.irn,
        cancel_date:        now.toISOString(),
        cancel_reason_code: reason.code,
        cancel_reason_label:reason.label,
        status:             'CANCELLED',
        portal_ack:         `MOCK-CANCEL-${Date.now()}`,
      };
    }

    throw new Error('Live GST API integration is not configured. Please set GST_API_MODE=mock.');
  }
}

// ── Public reason-code reference (used by route layer for validation) ──────────
GstApiService.CANCEL_REASONS = {
  DUPLICATE:       { code: 1, label: 'Duplicate Invoice' },
  GSTIN_ERROR:     { code: 2, label: 'Data Entry Mistake (GSTIN / Value Error)' },
  ORDER_CANCELLED: { code: 3, label: 'Order Cancelled by Buyer' },
  OTHER:           { code: 4, label: 'Others' },
};

module.exports = new GstApiService();

