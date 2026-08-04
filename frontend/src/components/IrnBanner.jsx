/**
 * IrnBanner.jsx
 *
 * Visual compliance banner for sale invoices with an IRN (E-Invoice).
 * Displays IRN timestamp, 24h cancellation deadline countdown, and status.
 */

import React, { useState, useEffect } from 'react';
import { ShieldCheck, AlertTriangle, Clock, Lock, FileText } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

export function IrnBanner({ invoice, onOpenCancelModal }) {
  const navigate = useNavigate();
  const [timeLeft, setTimeLeft] = useState('');
  const [isExpired, setIsExpired] = useState(false);

  useEffect(() => {
    if (!invoice?.irn_generated_at) return;

    const calcTime = () => {
      const genTime = new Date(invoice.irn_generated_at).getTime();
      const deadline = genTime + 24 * 60 * 60 * 1000;
      const now = Date.now();
      const diff = deadline - now;

      if (diff <= 0) {
        setIsExpired(true);
        setTimeLeft('Window Closed');
      } else {
        setIsExpired(false);
        const hrs = Math.floor(diff / (1000 * 60 * 60));
        const mins = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
        const secs = Math.floor((diff % (1000 * 60)) / 1000);
        setTimeLeft(`${hrs}h ${mins}m ${secs}s remaining`);
      }
    };

    calcTime();
    const interval = setInterval(calcTime, 1000);
    return () => clearInterval(interval);
  }, [invoice?.irn_generated_at]);

  if (!invoice?.irn) return null;

  const isCancelled = invoice.irn_status === 'CANCELLED' || Boolean(invoice.cancelled_at);
  const hasEway = Boolean(invoice.eway_bill_no && invoice.eway_bill_status === 'GENERATED');

  const genDateStr = new Date(invoice.irn_generated_at).toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  const deadlineStr = new Date(new Date(invoice.irn_generated_at).getTime() + 24 * 60 * 60 * 1000).toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  return (
    <div
      style={{
        background: isCancelled
          ? 'rgba(239, 68, 68, 0.12)'
          : hasEway || isExpired
            ? 'rgba(245, 158, 11, 0.12)'
            : 'rgba(16, 185, 129, 0.12)',
        border: `1px solid ${
          isCancelled
            ? '#ef4444'
            : hasEway || isExpired
              ? '#f59e0b'
              : '#10b981'
        }`,
        borderRadius: '10px',
        padding: '0.875rem 1.25rem',
        marginBottom: '1rem',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '1rem',
      }}
      id="irn-compliance-banner"
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexGrow: 1, minWidth: '280px' }}>
        <div
          style={{
            width: 36,
            height: 36,
            borderRadius: '8px',
            background: isCancelled
              ? '#ef4444'
              : hasEway || isExpired
                ? '#f59e0b'
                : '#10b981',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#fff',
            flexShrink: 0,
          }}
        >
          {isCancelled ? (
            <Lock size={18} />
          ) : hasEway || isExpired ? (
            <AlertTriangle size={18} />
          ) : (
            <ShieldCheck size={18} />
          )}
        </div>
        <div>
          <div style={{ fontWeight: 700, fontSize: '0.875rem', color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <span>IRN Generated on {genDateStr}</span>
            {isCancelled ? (
              <span className="badge badge-danger">CANCELLED</span>
            ) : hasEway ? (
              <span className="badge badge-warning">E-Way Bill Active</span>
            ) : isExpired ? (
              <span className="badge badge-warning">Window Closed (&gt;24h)</span>
            ) : (
              <span className="badge badge-success" style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                <Clock size={12} /> {timeLeft}
              </span>
            )}
          </div>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '2px' }}>
            {isCancelled ? (
              <span>Invoice cancelled on IRP. Reversal entry posted.</span>
            ) : hasEway ? (
              <span>Active E-Way Bill prevents direct cancellation. Use Credit Note to adjust.</span>
            ) : isExpired ? (
              <span>24-hour IRP cancellation window closed on {deadlineStr}. Direct cancellation disabled — use Credit Note.</span>
            ) : (
              <span>Direct IRP cancellation available until <strong>{deadlineStr}</strong> ({timeLeft}).</span>
            )}
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', gap: '0.5rem', flexShrink: 0 }}>
        {!isCancelled && (
          <>
            {!hasEway && !isExpired ? (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ borderColor: '#ef4444', color: '#ef4444' }}
                onClick={onOpenCancelModal}
                id="irn-banner-cancel-btn"
              >
                Cancel Bill (IRP)
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => navigate(`/transactions/credit-note?original_invoice_id=${invoice.id}&note_type=Credit+Note`)}
                id="irn-banner-credit-note-btn"
              >
                <FileText size={14} /> Issue Credit Note
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
