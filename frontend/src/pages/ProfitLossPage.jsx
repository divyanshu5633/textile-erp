import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import { DateRangeFilter } from '../components/DateRangeFilter';
import { AlertCircle, TrendingUp, TrendingDown, ExternalLink } from 'lucide-react';

export const ProfitLossPage = () => {
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchProfitLoss = async () => {
    try {
      setLoading(true);
      setError('');
      const params = {};
      if (fromDate) params.from_date = fromDate;
      if (toDate) params.to_date = toDate;

      const res = await api.get('/reports/profit-loss', { params });
      setReport(res.data);
    } catch (err) {
      console.error(err);
      setError(err.response?.data?.error || 'Failed to fetch Profit & Loss report.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchProfitLoss();
  }, [fromDate, toDate]);

  const formatCurrency = (amt) => {
    return `₹${Number(amt).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
        <div>
          <h1 style={{ fontSize: '1.6rem', fontWeight: 700 }}>Profit & Loss Account</h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
            Income & Expense summary for computing Net Profit or Loss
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
          Computing Profit & Loss from live ledger...
        </div>
      ) : error ? (
        <div className="glass-panel" style={{ padding: '2rem', color: 'var(--danger)', display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <AlertCircle size={24} />
          <span>{error}</span>
        </div>
      ) : report ? (
        <>
          {/* Summary KPI Banner */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem', marginBottom: '1.5rem' }}>
            <div className="glass-panel" style={{ padding: '1.25rem' }}>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '0.25rem' }}>
                Total Income
              </div>
              <div style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--success)' }}>
                {formatCurrency(report.total_income)}
              </div>
            </div>

            <div className="glass-panel" style={{ padding: '1.25rem' }}>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '0.25rem' }}>
                Total Expenses
              </div>
              <div style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--danger)' }}>
                {formatCurrency(report.total_expense)}
              </div>
            </div>

            <div
              className="glass-panel"
              style={{
                padding: '1.25rem',
                borderLeft: `4px solid ${report.is_profit ? 'var(--success)' : 'var(--danger)'}`,
                background: report.is_profit ? 'rgba(16, 185, 129, 0.08)' : 'rgba(239, 68, 68, 0.08)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '0.25rem' }}>
                    {report.is_profit ? 'Net Profit' : 'Net Loss'}
                  </div>
                  <div style={{ fontSize: '1.5rem', fontWeight: 700, color: report.is_profit ? 'var(--success)' : 'var(--danger)' }}>
                    {formatCurrency(Math.abs(report.net_profit))}
                  </div>
                </div>
                {report.is_profit ? (
                  <TrendingUp size={32} style={{ color: 'var(--success)', opacity: 0.8 }} />
                ) : (
                  <TrendingDown size={32} style={{ color: 'var(--danger)', opacity: 0.8 }} />
                )}
              </div>
            </div>
          </div>

          {/* Two Column Layout: Expense Left, Income Right (Indian Standard P&L) */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.5rem' }}>
            {/* Expense Accounts Column */}
            <div className="glass-panel" style={{ overflow: 'hidden' }}>
              <div style={{ padding: '1rem', background: 'rgba(239, 68, 68, 0.1)', borderBottom: '1px solid var(--border-color)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h3 style={{ fontSize: '1.1rem', fontWeight: 600, color: 'var(--danger)' }}>Expenses</h3>
                <span style={{ fontWeight: 700 }}>{formatCurrency(report.total_expense)}</span>
              </div>
              <table className="table" style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ background: 'rgba(0, 0, 0, 0.2)', fontSize: '0.75rem', textTransform: 'uppercase' }}>
                    <th style={{ padding: '0.75rem 1rem', textAlign: 'left' }}>Account</th>
                    <th style={{ padding: '0.75rem 1rem', textAlign: 'left' }}>Group</th>
                    <th style={{ padding: '0.75rem 1rem', textAlign: 'right' }}>Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {report.expense_accounts.length === 0 ? (
                    <tr>
                      <td colSpan={3} style={{ padding: '1.5rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                        No expense accounts recorded.
                      </td>
                    </tr>
                  ) : (
                    report.expense_accounts.map((acc) => (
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
                          {formatCurrency(acc.amount)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Income Accounts Column */}
            <div className="glass-panel" style={{ overflow: 'hidden' }}>
              <div style={{ padding: '1rem', background: 'rgba(16, 185, 129, 0.1)', borderBottom: '1px solid var(--border-color)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h3 style={{ fontSize: '1.1rem', fontWeight: 600, color: 'var(--success)' }}>Income</h3>
                <span style={{ fontWeight: 700 }}>{formatCurrency(report.total_income)}</span>
              </div>
              <table className="table" style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ background: 'rgba(0, 0, 0, 0.2)', fontSize: '0.75rem', textTransform: 'uppercase' }}>
                    <th style={{ padding: '0.75rem 1rem', textAlign: 'left' }}>Account</th>
                    <th style={{ padding: '0.75rem 1rem', textAlign: 'left' }}>Group</th>
                    <th style={{ padding: '0.75rem 1rem', textAlign: 'right' }}>Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {report.income_accounts.length === 0 ? (
                    <tr>
                      <td colSpan={3} style={{ padding: '1.5rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                        No income accounts recorded.
                      </td>
                    </tr>
                  ) : (
                    report.income_accounts.map((acc) => (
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
                          {formatCurrency(acc.amount)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
};
