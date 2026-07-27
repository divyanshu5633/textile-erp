import React, { useState, useEffect } from 'react';
import { Landmark, Search, Filter, CalendarDays, ArrowUpRight, ArrowDownLeft, FileText, CheckCircle2, Clock, AlertTriangle } from 'lucide-react';
import api from '../services/api';

const MODES = ['All', 'UPI', 'NEFT', 'RTGS', 'IMPS', 'Cheque', 'DD', 'Card'];

export const BankBookPage = () => {
  const [bankAccounts, setBankAccounts]   = useState([]);
  const [selectedBankId, setSelectedBankId] = useState('');
  const [paymentMode, setPaymentMode]     = useState('All');
  const [search, setSearch]               = useState('');

  // Default to current month
  const now = new Date();
  const firstDay = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10);
  const today    = now.toISOString().slice(0, 10);

  const [fromDate, setFromDate]           = useState(firstDay);
  const [toDate, setToDate]               = useState(today);

  const [reportData, setReportData]       = useState({ entries: [], total_receipts: 0, total_payments: 0, net_movement: 0 });
  const [loading, setLoading]             = useState(true);

  useEffect(() => {
    fetchBankAccounts();
  }, []);

  useEffect(() => {
    fetchBankBook();
  }, [selectedBankId, paymentMode, fromDate, toDate, search]);

  const fetchBankAccounts = async () => {
    try {
      const res = await api.get('/accounts/cash-bank', { params: { type: 'bank' } });
      setBankAccounts(res.data);
    } catch (err) {
      console.error('Fetch bank accounts error:', err);
    }
  };

  const fetchBankBook = async () => {
    setLoading(true);
    try {
      const res = await api.get('/reports/bank-book', {
        params: {
          bank_account_id: selectedBankId || undefined,
          payment_mode:    paymentMode !== 'All' ? paymentMode : undefined,
          from_date:       fromDate || undefined,
          to_date:         toDate || undefined,
          search:          search || undefined,
        },
      });
      setReportData(res.data);
    } catch (err) {
      console.error('Fetch bank book error:', err);
    } finally {
      setLoading(false);
    }
  };

  const fmtCurrency = (n) =>
    `₹${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const fmtDate = (d) => new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });

  return (
    <div>
      {/* ── Page Header ── */}
      <div className="page-header">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.25rem' }}>
            <div style={{
              width: '2.5rem', height: '2.5rem', borderRadius: '0.75rem',
              background: 'linear-gradient(135deg, #3b82f6, #1d4ed8)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}>
              <Landmark size={20} style={{ color: '#fff' }} />
            </div>
            <h1 className="page-title">Bank Book</h1>
          </div>
          <p className="page-subtitle" style={{ marginLeft: '3.25rem' }}>
            Detailed ledger statement for all bank accounts · Filter by Payment Mode (Cheque, NEFT, UPI, etc.)
          </p>
        </div>
      </div>

      {/* ── Filter Bar ── */}
      <div className="glass-panel" style={{ padding: '1.25rem', marginBottom: '1.5rem' }}>
        <div style={{ display: 'grid', gridTemplateColumns: '1.5fr 1fr 1fr 1fr 1.5fr', gap: '1rem', alignItems: 'flex-end' }}>
          {/* Bank Account Selector */}
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label">Bank Account</label>
            <select
              className="form-select"
              value={selectedBankId}
              onChange={(e) => setSelectedBankId(e.target.value)}
              id="bank-account-filter"
            >
              <option value="">All Bank Accounts (Total)</option>
              {bankAccounts.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>

          {/* Payment Mode Filter */}
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label" htmlFor="mode-filter">Payment Mode</label>
            <select
              id="mode-filter"
              className="form-select"
              value={paymentMode}
              onChange={(e) => setPaymentMode(e.target.value)}
            >
              {MODES.map((m) => (
                <option key={m} value={m}>
                  {m === 'All' ? 'All Payment Modes' : m}
                </option>
              ))}
            </select>
          </div>

          {/* From Date */}
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label">From Date</label>
            <input
              type="date"
              className="form-input"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
            />
          </div>

          {/* To Date */}
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label">To Date</label>
            <input
              type="date"
              className="form-input"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
            />
          </div>

          {/* Search */}
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label">Search Transaction</label>
            <div style={{ position: 'relative' }}>
              <Search size={15} style={{ position: 'absolute', left: '0.8rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
              <input
                type="text"
                className="form-input"
                style={{ paddingLeft: '2.2rem' }}
                placeholder="Voucher, party, UTR, cheque..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>
        </div>
      </div>

      {/* ── Summary Bar ── */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '1rem', marginBottom: '1.5rem' }}>
        <div className="glass-panel" style={{ padding: '1.25rem', borderLeft: '4px solid #10b981' }}>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '0.25rem' }}>
            Total Receipts (Dr)
          </div>
          <div style={{ fontSize: '1.35rem', fontWeight: 700, color: '#10b981', fontFamily: 'JetBrains Mono, monospace' }}>
            {fmtCurrency(reportData.total_receipts)}
          </div>
        </div>

        <div className="glass-panel" style={{ padding: '1.25rem', borderLeft: '4px solid #ef4444' }}>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '0.25rem' }}>
            Total Payments (Cr)
          </div>
          <div style={{ fontSize: '1.35rem', fontWeight: 700, color: '#ef4444', fontFamily: 'JetBrains Mono, monospace' }}>
            {fmtCurrency(reportData.total_payments)}
          </div>
        </div>

        <div className="glass-panel" style={{ padding: '1.25rem', borderLeft: '4px solid var(--accent-primary)' }}>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '0.25rem' }}>
            Net Bank Movement
          </div>
          <div style={{ fontSize: '1.35rem', fontWeight: 700, color: reportData.net_movement >= 0 ? '#10b981' : '#ef4444', fontFamily: 'JetBrains Mono, monospace' }}>
            {fmtCurrency(reportData.net_movement)}
          </div>
        </div>
      </div>

      {/* ── Transactions Table ── */}
      <div className="glass-panel table-container">
        <table className="custom-table" id="bank-book-table">
          <thead>
            <tr>
              <th>Date</th>
              <th>Voucher No.</th>
              <th>Voucher Type</th>
              <th>Bank Account</th>
              <th>Party</th>
              <th>Payment Mode</th>
              <th>Reference Details</th>
              <th style={{ textAlign: 'right' }}>Receipts (Dr ₹)</th>
              <th style={{ textAlign: 'right' }}>Payments (Cr ₹)</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={9} style={{ textAlign: 'center', padding: '2.5rem', color: 'var(--text-muted)' }}>
                  Loading bank transactions...
                </td>
              </tr>
            ) : reportData.entries.length === 0 ? (
              <tr>
                <td colSpan={9} style={{ textAlign: 'center', padding: '2.5rem', color: 'var(--text-muted)' }}>
                  No bank transactions found matching the selected filters.
                </td>
              </tr>
            ) : (
              reportData.entries.map((entry) => {
                const isReceipt = entry.voucher_type === 'Bank Receipt' || parseFloat(entry.receipt_amount || 0) > 0;
                return (
                  <tr key={entry.id}>
                    <td style={{ fontSize: '0.85rem' }}>{fmtDate(entry.entry_date)}</td>
                    <td style={{ fontWeight: 600, fontFamily: 'monospace' }}>{entry.voucher_no}</td>
                    <td>
                      <span className={`badge ${isReceipt ? 'badge-success' : 'badge-warning'}`}>
                        {entry.voucher_type}
                      </span>
                    </td>
                    <td style={{ fontSize: '0.85rem', fontWeight: 500 }}>{entry.bank_account_name}</td>
                    <td style={{ fontWeight: 600, color: 'var(--accent-primary)' }}>{entry.party_name || '—'}</td>

                    {/* Mode Badge */}
                    <td>
                      {entry.payment_mode ? (
                        <span className="badge badge-info" style={{ fontWeight: 600 }}>
                          {entry.payment_mode}
                        </span>
                      ) : (
                        <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>—</span>
                      )}
                    </td>

                    {/* Reference Details */}
                    <td style={{ fontSize: '0.82rem' }}>
                      {entry.ref_no && (
                        <div>
                          <strong style={{ color: 'var(--text-secondary)' }}>Ref:</strong> {entry.ref_no}
                        </div>
                      )}
                      {entry.bank_name && (
                        <div style={{ color: 'var(--text-muted)' }}>
                          Bank: {entry.bank_name}
                        </div>
                      )}
                      {entry.cheque_date && (
                        <div style={{ color: 'var(--text-muted)' }}>
                          Date: {fmtDate(entry.cheque_date)}
                        </div>
                      )}
                      {entry.cheque_status && (
                        <div style={{ marginTop: '2px' }}>
                          <span
                            className={`badge ${
                              entry.cheque_status === 'Cleared'
                                ? 'badge-success'
                                : entry.cheque_status === 'Bounced'
                                ? 'badge-danger'
                                : 'badge-warning'
                            }`}
                            style={{ fontSize: '0.65rem' }}
                          >
                            {entry.cheque_status}
                          </span>
                        </div>
                      )}
                      {entry.card_last4 && (
                        <div style={{ color: 'var(--text-muted)' }}>
                          Card: **** {entry.card_last4} {entry.card_approval_code && `(${entry.card_approval_code})`}
                        </div>
                      )}
                    </td>

                    {/* Dr Amount */}
                    <td style={{ textAlign: 'right', fontFamily: 'JetBrains Mono, monospace', fontWeight: 600, color: isReceipt ? '#10b981' : 'var(--text-muted)' }}>
                      {parseFloat(entry.receipt_amount || 0) > 0 ? fmtCurrency(entry.receipt_amount) : '—'}
                    </td>

                    {/* Cr Amount */}
                    <td style={{ textAlign: 'right', fontFamily: 'JetBrains Mono, monospace', fontWeight: 600, color: !isReceipt ? '#ef4444' : 'var(--text-muted)' }}>
                      {parseFloat(entry.payment_amount || 0) > 0 ? fmtCurrency(entry.payment_amount) : '—'}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
