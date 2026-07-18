import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import { DateRangeFilter } from '../components/DateRangeFilter';
import { AlertCircle, CheckCircle2, ShieldCheck, ExternalLink } from 'lucide-react';

export const BalanceSheetPage = () => {
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchBalanceSheet = async () => {
    try {
      setLoading(true);
      setError('');
      const params = {};
      if (fromDate) params.from_date = fromDate;
      if (toDate) params.to_date = toDate;

      const res = await api.get('/reports/balance-sheet', { params });
      setReport(res.data);
    } catch (err) {
      console.error(err);
      setError(err.response?.data?.error || 'Failed to fetch Balance Sheet report.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchBalanceSheet();
  }, [fromDate, toDate]);

  const formatCurrency = (amt) => {
    return `₹${Number(amt).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
        <div>
          <h1 style={{ fontSize: '1.6rem', fontWeight: 700 }}>Balance Sheet</h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
            Financial position statement (Assets = Liabilities + Capital)
          </p>
        </div>
      </div>

      <DateRangeFilter
        fromDate={fromDate}
        toDate={toDate}
        onChange={({ fromDate: f, toDate: t }) => { setFromDate(f); setToDate(t); }}
        onReset={() => { setFromDate(''); setToDate(''); }}
      />

      {loading ? (
        <div className="glass-panel" style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-muted)' }}>
          Computing Balance Sheet from live ledger...
        </div>
      ) : error ? (
        <div className="glass-panel" style={{ padding: '2rem', color: 'var(--danger)', display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <AlertCircle size={24} />
          <span>{error}</span>
        </div>
      ) : report ? (
        <>
          {/* Status Banner */}
          <div
            className="glass-panel"
            style={{
              padding: '1.25rem 1.5rem',
              marginBottom: '1.5rem',
              borderLeft: `4px solid ${report.is_balanced ? 'var(--success)' : 'var(--danger)'}`,
              background: report.is_balanced
                ? 'rgba(16, 185, 129, 0.08)'
                : 'rgba(239, 68, 68, 0.12)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '1rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                {report.is_balanced ? (
                  <ShieldCheck size={28} style={{ color: 'var(--success)' }} />
                ) : (
                  <AlertCircle size={28} style={{ color: 'var(--danger)' }} />
                )}
                <div>
                  <h3 style={{ fontSize: '1.1rem', fontWeight: 600, color: report.is_balanced ? 'var(--success)' : 'var(--danger)' }}>
                    {report.is_balanced ? 'Balance Sheet Tallied & Verified' : 'MISMATCH DETECTED: Balance Sheet Unbalanced!'}
                  </h3>
                  <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                    Total Assets ({formatCurrency(report.total_assets)}) = Total Liabilities ({formatCurrency(report.total_liabilities)}) + Net Profit ({formatCurrency(report.net_profit)})
                  </p>
                </div>
              </div>

              <div style={{ display: 'flex', gap: '1.5rem' }}>
                <div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Total Assets</div>
                  <div style={{ fontSize: '1.25rem', fontWeight: 700, color: 'var(--accent-primary)' }}>
                    {formatCurrency(report.total_assets)}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Total Liabilities & Equity</div>
                  <div style={{ fontSize: '1.25rem', fontWeight: 700, color: 'var(--accent-primary)' }}>
                    {formatCurrency(report.total_liabilities_and_capital)}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Two Column Layout: Liabilities Left, Assets Right (Indian Standard Balance Sheet) */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.5rem' }}>
            {/* Liabilities & Capital Column */}
            <div className="glass-panel" style={{ overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
              <div style={{ padding: '1rem', background: 'rgba(99, 102, 241, 0.1)', borderBottom: '1px solid var(--border-color)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h3 style={{ fontSize: '1.1rem', fontWeight: 600 }}>Capital & Liabilities</h3>
                <span style={{ fontWeight: 700 }}>{formatCurrency(report.total_liabilities_and_capital)}</span>
              </div>

              <table className="table" style={{ width: '100%', borderCollapse: 'collapse', flex: 1 }}>
                <thead>
                  <tr style={{ background: 'rgba(0, 0, 0, 0.2)', fontSize: '0.75rem', textTransform: 'uppercase' }}>
                    <th style={{ padding: '0.75rem 1rem', textAlign: 'left' }}>Particulars</th>
                    <th style={{ padding: '0.75rem 1rem', textAlign: 'left' }}>Group</th>
                    <th style={{ padding: '0.75rem 1rem', textAlign: 'right' }}>Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {report.liability_accounts.map((acc) => (
                    <tr key={acc.id} style={{ borderBottom: '1px solid var(--border-color)' }}>
                      <td style={{ padding: '0.75rem 1rem', fontWeight: 500 }}>
                        <Link to={`/accounts/${acc.id}/ledger`} style={{ color: 'var(--text-primary)' }}>
                          {acc.name}
                        </Link>
                      </td>
                      <td style={{ padding: '0.75rem 1rem', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                        {acc.group_name}
                      </td>
                      <td style={{ padding: '0.75rem 1rem', textAlign: 'right', fontWeight: 600 }}>
                        {formatCurrency(acc.balance)}
                      </td>
                    </tr>
                  ))}

                  {/* Net Profit rolled in line */}
                  <tr style={{ borderBottom: '1px solid var(--border-color)', background: 'rgba(16, 185, 129, 0.05)' }}>
                    <td style={{ padding: '0.85rem 1rem', fontWeight: 600, color: report.net_profit >= 0 ? 'var(--success)' : 'var(--danger)' }}>
                      {report.net_profit >= 0 ? 'Net Profit (P&L Retained Earnings)' : 'Net Loss (P&L Deficit)'}
                    </td>
                    <td style={{ padding: '0.85rem 1rem', fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                      Capital / Profit
                    </td>
                    <td style={{ padding: '0.85rem 1rem', textAlign: 'right', fontWeight: 700, color: report.net_profit >= 0 ? 'var(--success)' : 'var(--danger)' }}>
                      {formatCurrency(Math.abs(report.net_profit))}
                    </td>
                  </tr>
                </tbody>
              </table>

              <div style={{ padding: '1rem', background: 'rgba(0, 0, 0, 0.3)', borderTop: '2px solid var(--border-color)', display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}>
                <span>TOTAL LIABILITIES & CAPITAL</span>
                <span style={{ color: 'var(--accent-primary)' }}>{formatCurrency(report.total_liabilities_and_capital)}</span>
              </div>
            </div>

            {/* Assets Column */}
            <div className="glass-panel" style={{ overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
              <div style={{ padding: '1rem', background: 'rgba(99, 102, 241, 0.1)', borderBottom: '1px solid var(--border-color)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h3 style={{ fontSize: '1.1rem', fontWeight: 600 }}>Assets</h3>
                <span style={{ fontWeight: 700 }}>{formatCurrency(report.total_assets)}</span>
              </div>

              <table className="table" style={{ width: '100%', borderCollapse: 'collapse', flex: 1 }}>
                <thead>
                  <tr style={{ background: 'rgba(0, 0, 0, 0.2)', fontSize: '0.75rem', textTransform: 'uppercase' }}>
                    <th style={{ padding: '0.75rem 1rem', textAlign: 'left' }}>Particulars</th>
                    <th style={{ padding: '0.75rem 1rem', textAlign: 'left' }}>Group</th>
                    <th style={{ padding: '0.75rem 1rem', textAlign: 'right' }}>Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {report.asset_accounts.length === 0 ? (
                    <tr>
                      <td colSpan={3} style={{ padding: '1.5rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                        No asset accounts recorded.
                      </td>
                    </tr>
                  ) : (
                    report.asset_accounts.map((acc) => (
                      <tr key={acc.id} style={{ borderBottom: '1px solid var(--border-color)' }}>
                        <td style={{ padding: '0.75rem 1rem', fontWeight: 500 }}>
                          <Link to={`/accounts/${acc.id}/ledger`} style={{ color: 'var(--text-primary)' }}>
                            {acc.name}
                          </Link>
                        </td>
                        <td style={{ padding: '0.75rem 1rem', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                          {acc.group_name}
                        </td>
                        <td style={{ padding: '0.75rem 1rem', textAlign: 'right', fontWeight: 600 }}>
                          {formatCurrency(acc.balance)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>

              <div style={{ padding: '1rem', background: 'rgba(0, 0, 0, 0.3)', borderTop: '2px solid var(--border-color)', display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}>
                <span>TOTAL ASSETS</span>
                <span style={{ color: 'var(--accent-primary)' }}>{formatCurrency(report.total_assets)}</span>
              </div>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
};
