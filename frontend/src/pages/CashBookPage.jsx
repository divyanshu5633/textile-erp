import React, { useState, useEffect } from 'react';
import { Banknote, Search, Calendar, CalendarDays, ArrowUpRight, ArrowDownLeft, FileText, Filter } from 'lucide-react';
import api from '../services/api';

export const CashBookPage = () => {
  const [cashAccounts, setCashAccounts]     = useState([]);
  const [selectedCashId, setSelectedCashId] = useState('');
  const [rangePreset, setRangePreset]       = useState('this_month');
  const [search, setSearch]                 = useState('');

  const now = new Date();
  const firstDayMonth = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10);
  const todayStr      = now.toISOString().slice(0, 10);

  // FY calculation (April 1 of current or previous year)
  const currentMonth = now.getMonth(); // 0-indexed (0 = Jan, 3 = Apr)
  const fyYear       = currentMonth >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  const firstDayFY   = `${fyYear}-04-01`;

  const [fromDate, setFromDate]             = useState(firstDayMonth);
  const [toDate, setToDate]                 = useState(todayStr);

  const [reportData, setReportData]         = useState({
    cash_accounts: [],
    days: [],
    period_opening_balance: 0,
    total_receipts: 0,
    total_payments: 0,
    period_closing_balance: 0,
  });

  const [loading, setLoading]               = useState(true);

  useEffect(() => {
    fetchCashAccounts();
  }, []);

  useEffect(() => {
    fetchCashBook();
  }, [selectedCashId, fromDate, toDate, search]);

  const fetchCashAccounts = async () => {
    try {
      const res = await api.get('/accounts/cash-bank', { params: { type: 'cash' } });
      setCashAccounts(res.data);
    } catch (err) {
      console.error('Fetch cash accounts error:', err);
    }
  };

  const fetchCashBook = async () => {
    setLoading(true);
    try {
      const res = await api.get('/reports/cash-book', {
        params: {
          cash_account_id: selectedCashId || undefined,
          from_date:       fromDate || undefined,
          to_date:         toDate || undefined,
          search:          search || undefined,
        },
      });
      setReportData(res.data);
    } catch (err) {
      console.error('Fetch cash book error:', err);
    } finally {
      setLoading(false);
    }
  };

  const handlePresetChange = (preset) => {
    setRangePreset(preset);
    if (preset === 'this_month') {
      setFromDate(firstDayMonth);
      setToDate(todayStr);
    } else if (preset === 'this_fy') {
      setFromDate(firstDayFY);
      setToDate(todayStr);
    } else if (preset === 'all_time') {
      setFromDate('2000-01-01');
      setToDate(todayStr);
    }
  };

  const fmtCurrency = (n) =>
    `₹${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const fmtDayHeader = (dStr) => {
    const d = new Date(dStr);
    return d.toLocaleDateString('en-IN', { weekday: 'long', day: '2-digit', month: 'short', year: 'numeric' });
  };

  return (
    <div>
      {/* ── Page Header ── */}
      <div className="page-header">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.25rem' }}>
            <div style={{
              width: '2.5rem', height: '2.5rem', borderRadius: '0.75rem',
              background: 'linear-gradient(135deg, #10b981, #059669)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}>
              <Banknote size={20} style={{ color: '#fff' }} />
            </div>
            <h1 className="page-title">Cash Book</h1>
          </div>
          <p className="page-subtitle" style={{ marginLeft: '3.25rem' }}>
            Day-wise physical cash statement · Opening balance, daily inflows/outflows &amp; daily closing balance
          </p>
        </div>
      </div>

      {/* ── Filter Bar ── */}
      <div className="glass-panel" style={{ padding: '1.25rem', marginBottom: '1.5rem' }}>
        <div style={{ display: 'grid', gridTemplateColumns: '1.5fr 2fr 1fr 1fr 1.5fr', gap: '1rem', alignItems: 'flex-end' }}>
          {/* Account Filter */}
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label" htmlFor="cash-account-filter">Cash Account</label>
            <select
              id="cash-account-filter"
              className="form-select"
              value={selectedCashId}
              onChange={(e) => setSelectedCashId(e.target.value)}
            >
              <option value="">All Cash Accounts (Combined)</option>
              {cashAccounts.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          {/* Date Presets */}
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label">Date Range</label>
            <div style={{ display: 'flex', gap: '0.35rem' }}>
              {[
                { id: 'this_month', label: 'This Month' },
                { id: 'this_fy',    label: 'This FY' },
                { id: 'all_time',   label: 'All Time' },
                { id: 'custom',     label: 'Custom' },
              ].map((p) => (
                <button
                  key={p.id}
                  type="button"
                  id={`cash-preset-${p.id}`}
                  onClick={() => handlePresetChange(p.id)}
                  style={{
                    padding: '0.45rem 0.75rem',
                    fontSize: '0.78rem',
                    borderRadius: '6px',
                    border: rangePreset === p.id ? '1px solid var(--accent-primary)' : '1px solid rgba(255,255,255,0.1)',
                    background: rangePreset === p.id ? 'rgba(99,102,241,0.18)' : 'rgba(255,255,255,0.04)',
                    color: rangePreset === p.id ? 'var(--accent-primary)' : 'var(--text-muted)',
                    cursor: 'pointer',
                    fontWeight: rangePreset === p.id ? 600 : 400,
                  }}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {/* From Date */}
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label">From Date</label>
            <input
              type="date"
              className="form-input"
              value={fromDate}
              onChange={(e) => { setFromDate(e.target.value); setRangePreset('custom'); }}
            />
          </div>

          {/* To Date */}
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label">To Date</label>
            <input
              type="date"
              className="form-input"
              value={toDate}
              onChange={(e) => { setToDate(e.target.value); setRangePreset('custom'); }}
            />
          </div>

          {/* Search */}
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label">Search</label>
            <div style={{ position: 'relative' }}>
              <Search size={15} style={{ position: 'absolute', left: '0.8rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
              <input
                type="text"
                className="form-input"
                style={{ paddingLeft: '2.2rem' }}
                placeholder="Voucher, party..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>
        </div>
      </div>

      {/* ── Summary Bar ── */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: '1rem', marginBottom: '1.5rem' }}>
        <div className="glass-panel" style={{ padding: '1.25rem', borderLeft: '4px solid var(--accent-primary)' }}>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '0.25rem' }}>
            Period Opening Cash
          </div>
          <div style={{ fontSize: '1.3rem', fontWeight: 700, fontFamily: 'JetBrains Mono, monospace' }}>
            {fmtCurrency(reportData.period_opening_balance)}
          </div>
        </div>

        <div className="glass-panel" style={{ padding: '1.25rem', borderLeft: '4px solid #10b981' }}>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '0.25rem' }}>
            Total Cash Receipts (+ Dr)
          </div>
          <div style={{ fontSize: '1.3rem', fontWeight: 700, color: '#10b981', fontFamily: 'JetBrains Mono, monospace' }}>
            {fmtCurrency(reportData.total_receipts)}
          </div>
        </div>

        <div className="glass-panel" style={{ padding: '1.25rem', borderLeft: '4px solid #ef4444' }}>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '0.25rem' }}>
            Total Cash Payments (- Cr)
          </div>
          <div style={{ fontSize: '1.3rem', fontWeight: 700, color: '#ef4444', fontFamily: 'JetBrains Mono, monospace' }}>
            {fmtCurrency(reportData.total_payments)}
          </div>
        </div>

        <div className="glass-panel" style={{ padding: '1.25rem', borderLeft: '4px solid #10b981' }}>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '0.25rem' }}>
            Period Closing Cash
          </div>
          <div style={{ fontSize: '1.3rem', fontWeight: 700, color: reportData.period_closing_balance >= 0 ? '#10b981' : '#ef4444', fontFamily: 'JetBrains Mono, monospace' }}>
            {fmtCurrency(reportData.period_closing_balance)}
          </div>
        </div>
      </div>

      {/* ── Day-wise Cash Book Sections ── */}
      {loading ? (
        <div className="glass-panel" style={{ padding: '2.5rem', textAlign: 'center', color: 'var(--text-muted)' }}>
          Loading Cash Book entries...
        </div>
      ) : reportData.days.length === 0 ? (
        <div className="glass-panel" style={{ padding: '2.5rem', textAlign: 'center', color: 'var(--text-muted)' }}>
          No cash transactions recorded for the selected period.
        </div>
      ) : (
        reportData.days.map((day) => (
          <div key={day.date} className="glass-panel" style={{ marginBottom: '1.5rem', overflow: 'hidden' }}>
            {/* Day Header */}
            <div style={{
              background: 'rgba(255,255,255,0.04)',
              padding: '0.85rem 1.25rem',
              borderBottom: '1px solid var(--border-color)',
              display: 'flex', justifyContent: 'space-between', alignItems: 'center'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                <CalendarDays size={16} style={{ color: 'var(--accent-primary)' }} />
                <span style={{ fontWeight: 700, fontSize: '0.95rem' }}>{fmtDayHeader(day.date)}</span>
              </div>
              <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                Day Opening Balance: <strong style={{ color: 'var(--text)', fontFamily: 'JetBrains Mono, monospace' }}>{fmtCurrency(day.day_opening_balance)}</strong>
              </div>
            </div>

            {/* Entries Table */}
            <div className="table-container">
              <table className="custom-table" style={{ width: '100%' }}>
                <thead>
                  <tr>
                    <th>Voucher No.</th>
                    <th>Type</th>
                    {!selectedCashId && <th>Cash Register</th>}
                    <th>Party / Particulars</th>
                    <th>Narration</th>
                    <th style={{ textAlign: 'right' }}>Receipt (+ Dr ₹)</th>
                    <th style={{ textAlign: 'right' }}>Payment (- Cr ₹)</th>
                  </tr>
                </thead>
                <tbody>
                  {day.entries.map((entry) => {
                    const isReceipt = entry.receipt_amount > 0;
                    return (
                      <tr key={entry.id}>
                        <td style={{ fontWeight: 600, fontFamily: 'monospace' }}>{entry.voucher_no}</td>
                        <td>
                          <span className={`badge ${isReceipt ? 'badge-success' : 'badge-warning'}`}>
                            {entry.voucher_type}
                          </span>
                        </td>
                        {!selectedCashId && <td style={{ fontSize: '0.82rem' }}>{entry.cash_account_name}</td>}
                        <td style={{ fontWeight: 600, color: 'var(--accent-primary)' }}>{entry.party_name}</td>
                        <td style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>{entry.narration || '—'}</td>

                        {/* Inflow / Dr */}
                        <td style={{ textAlign: 'right', fontFamily: 'JetBrains Mono, monospace', fontWeight: 600, color: isReceipt ? '#10b981' : 'var(--text-muted)' }}>
                          {entry.receipt_amount > 0 ? fmtCurrency(entry.receipt_amount) : '—'}
                        </td>

                        {/* Outflow / Cr */}
                        <td style={{ textAlign: 'right', fontFamily: 'JetBrains Mono, monospace', fontWeight: 600, color: !isReceipt ? '#ef4444' : 'var(--text-muted)' }}>
                          {entry.payment_amount > 0 ? fmtCurrency(entry.payment_amount) : '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Day Footer Summary */}
            <div style={{
              background: 'rgba(0,0,0,0.18)',
              padding: '0.75rem 1.25rem',
              borderTop: '1px solid var(--border-color)',
              display: 'flex', justifyContent: 'space-between', alignItems: 'center',
              fontSize: '0.85rem'
            }}>
              <div style={{ display: 'flex', gap: '1.5rem' }}>
                <span style={{ color: '#10b981' }}>
                  Total Receipts: <strong>+{fmtCurrency(day.day_receipts)}</strong>
                </span>
                <span style={{ color: '#ef4444' }}>
                  Total Payments: <strong>-{fmtCurrency(day.day_payments)}</strong>
                </span>
              </div>
              <div>
                Day Closing Balance: <strong style={{ color: day.day_closing_balance >= 0 ? '#10b981' : '#ef4444', fontFamily: 'JetBrains Mono, monospace', fontSize: '0.95rem', marginLeft: '0.4rem' }}>{fmtCurrency(day.day_closing_balance)}</strong>
              </div>
            </div>
          </div>
        ))
      )}
    </div>
  );
};
