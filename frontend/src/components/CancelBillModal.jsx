/**
 * CancelBillModal.jsx
 *
 * Modal for cancelling a bill:
 * - Checks eligibility via /api/transactions/sale/:id/cancel-eligibility
 * - If IRN exists and within 24h: requires IRP reason code selection (GSTIN Error, Duplicate, Order Cancelled, Other)
 * - If window expired or E-Way bill exists: blocks cancel and offers "Issue Credit Note" button
 * - If no IRN: permits 1-click reversal
 */

import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../services/api';
import { AlertTriangle, Lock, FileText, X, Check, Loader2 } from 'lucide-react';

const REASON_OPTIONS = [
  { value: 'DUPLICATE', label: '1 - Duplicate Invoice' },
  { value: 'GSTIN_ERROR', label: '2 - Data Entry Mistake (GSTIN / Value Error)' },
  { value: 'ORDER_CANCELLED', label: '3 - Order Cancelled by Buyer' },
  { value: 'OTHER', label: '4 - Others' },
];

export function CancelBillModal({ invoiceId, onClose, onSuccess }) {
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [eligibility, setEligibility] = useState(null);
  const [reasonCode, setReasonCode] = useState('ORDER_CANCELLED');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!invoiceId) return;

    const checkEligibility = async () => {
      setLoading(true);
      setError('');
      try {
        const { data } = await api.get(`/transactions/sale/${invoiceId}/cancel-eligibility`);
        setEligibility(data);
      } catch (err) {
        setError(err.response?.data?.error || 'Failed to check cancellation eligibility.');
      } finally {
        setLoading(false);
      }
    };

    checkEligibility();
  }, [invoiceId]);

  const handleCancel = async () => {
    if (!invoiceId) return;
    setSubmitting(true);
    setError('');

    try {
      const payload = eligibility?.irn ? { reason_code: reasonCode } : {};
      const { data } = await api.post(`/transactions/sale/${invoiceId}/cancel`, payload);

      if (onSuccess) onSuccess(data);
      onClose();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to cancel invoice.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!invoiceId) return null;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0,0,0,0.65)',
        backdropFilter: 'blur(4px)',
        zIndex: 9500,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: 'var(--bg-card)',
          border: '1px solid var(--border-color)',
          borderRadius: '16px',
          width: '460px',
          maxWidth: '95vw',
          padding: '1.5rem',
          boxShadow: '0 25px 60px rgba(0,0,0,0.5)',
        }}
        id="cancel-bill-modal-container"
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
          <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <AlertTriangle size={20} style={{ color: '#ef4444' }} /> Cancel Bill / Invoice
          </h3>
          <button onClick={onClose} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}>
            <X size={18} />
          </button>
        </div>

        {loading ? (
          <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>
            <Loader2 size={24} className="spin" style={{ margin: '0 auto 0.5rem' }} />
            <span>Checking IRP portal &amp; cancellation window...</span>
          </div>
        ) : error ? (
          <div className="alert alert-error" style={{ marginBottom: '1rem' }}>
            {error}
          </div>
        ) : eligibility?.can_cancel ? (
          <div>
            {eligibility.irn ? (
              <div style={{ background: 'rgba(16, 185, 129, 0.1)', border: '1px solid rgba(16, 185, 129, 0.3)', borderRadius: '8px', padding: '0.875rem', marginBottom: '1rem', fontSize: '0.85rem' }}>
                <div style={{ fontWeight: 600, color: '#34d399', marginBottom: '4px' }}>✓ Within 24-Hour IRP Cancellation Window</div>
                <div style={{ color: 'var(--text-muted)' }}>
                  This invoice has an IRN registered on the GST portal. Cancelling will notify the IRP portal and post a full reversing journal entry in your ledger.
                </div>
              </div>
            ) : (
              <div style={{ background: 'rgba(56, 189, 248, 0.1)', border: '1px solid rgba(56, 189, 248, 0.3)', borderRadius: '8px', padding: '0.875rem', marginBottom: '1rem', fontSize: '0.85rem' }}>
                <div style={{ fontWeight: 600, color: '#38bdf8', marginBottom: '4px' }}>No E-Invoice (IRN)</div>
                <div style={{ color: 'var(--text-muted)' }}>
                  This bill will be locked and cancelled by creating an automatic reversing journal entry in the ledger.
                </div>
              </div>
            )}

            {eligibility.irn && (
              <div className="form-group" style={{ marginBottom: '1.25rem' }}>
                <label className="form-label">IRP Cancellation Reason Code *</label>
                <select
                  className="form-input"
                  value={reasonCode}
                  onChange={(e) => setReasonCode(e.target.value)}
                  id="cancel-reason-code-select"
                >
                  {REASON_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end', marginTop: '1.5rem' }}>
              <button className="btn btn-secondary" onClick={onClose} disabled={submitting}>
                Back
              </button>
              <button
                className="btn btn-primary"
                style={{ background: '#ef4444', borderColor: '#ef4444' }}
                onClick={handleCancel}
                disabled={submitting}
                id="confirm-cancel-bill-btn"
              >
                {submitting ? <Loader2 size={16} className="spin" /> : <Check size={16} />}
                {submitting ? 'Cancelling...' : 'Confirm Cancellation'}
              </button>
            </div>
          </div>
        ) : (
          <div>
            <div style={{ background: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.3)', borderRadius: '8px', padding: '1rem', marginBottom: '1.25rem' }}>
              <div style={{ fontWeight: 700, color: '#ef4444', display: 'flex', alignItems: 'center', gap: '0.4rem', marginBottom: '6px' }}>
                <Lock size={16} /> Direct Cancellation Blocked
              </div>
              <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                {eligibility?.reason === 'eway_bill_exists'
                  ? 'An active E-Way Bill exists for this invoice. GST rules forbid direct IRN cancellation once an E-Way Bill is issued.'
                  : 'The 24-hour IRP window for direct e-invoice cancellation has expired.'}
              </div>
            </div>

            <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '1.5rem' }}>
              Per GST regulations, post-24h or post-EWB corrections must be documented using an official <strong>Credit Note</strong> (or Debit Note), which reduces party receivables while preserving full audit history.
            </p>

            <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end' }}>
              <button className="btn btn-secondary" onClick={onClose}>
                Close
              </button>
              <button
                className="btn btn-primary"
                onClick={() => {
                  onClose();
                  navigate(`/transactions/credit-note?original_invoice_id=${invoiceId}&note_type=Credit+Note`);
                }}
                id="cancel-modal-issue-credit-note-btn"
              >
                <FileText size={16} /> Issue Credit Note Instead
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
