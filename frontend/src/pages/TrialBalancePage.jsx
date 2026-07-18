import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import { DateRangeFilter } from '../components/DateRangeFilter';
import { AlertCircle, CheckCircle2, FileSpreadsheet, ExternalLink } from 'lucide-react';

export const TrialBalancePage = () => {
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchTrialBalance = async () => {
    try {
      setLoading(true);
      setError('');
      const params = {};
      if (fromDate) params.from_date = fromDate;
      if (toDate) params.to_date = toDate;

      const res = await api.get('/reports/trial-balance', { params });
      setReport(res.data);
    } catch (err) {
      console.error(err);
      setError(err.response?.data?.error || 'Failed to fetch Trial Balance report.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTrialBalance();
  }, [fromDate, toDate]);

  const formatCurrency = (amt) => {
    if (amt === 0 || amt === null || amt === undefined) return '-';
    return `₹${Number(amt).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
        <div>
          <h1 style={{ fontSize: '1.6rem', fontWeight: 700 }}>Trial Balance</h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
            Primary accounting correctness check — verifying Debit Total equals Credit Total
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
          Computing Trial Balance from live ledger...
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
                  <CheckCircle2 size={24} style={{ color: 'var(--success)' }} />
                ) : (
                  <AlertCircle size={24} style={{ color: 'var(--danger)' }} />
                )}
                <div>
                  <h3 style={{ fontSize: '1.1rem', fontWeight: 600, color: report.is_balanced ? 'var(--success)' : 'var(--danger)' }}>
                    {report.is_balanced ? 'Trial Balance Talled & Balanced' : 'CRITICAL MISMATCH: Trial Balance Unbalanced!'}
                  </h3>
                  <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                    {report.is_balanced
                      ? `Total Debits equal Total Credits (₹${report.total_debit.toLocaleString('en-IN', { minimumFractionDigits: 2 })})`
                      : `Difference of ₹${report.difference.toLocaleString('en-IN', { minimumFractionDigits: 2 })} detected between Dr and Cr totals!`}
                  </p>
                </div>
              </div>

              <div style={{ display: 'flex', gap: '1.5rem' }}>
                <div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Total Debit (Dr)</div>
                  <div style={{ fontSize: '1.2rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                    ₹{report.total_debit.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Total Credit (Cr)</div>
                  <div style={{ fontSize: '1.2rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                    ₹{report.total_credit.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Trial Balance Table */}
          <div className="glass-panel" style={{ overflow: 'hidden' }}>
            <table className="table" style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: 'rgba(0, 0, 0, 0.2)', textTransform: 'uppercase', fontSize: '0.75rem', letterSpacing: '0.05em' }}>
                  <th style={{ padding: '1rem', textAlign: 'left' }}>Account Name</th>
                  <th style={{ padding: '1rem', textAlign: 'left' }}>Group</th>
                  <th style={{ padding: '1rem', textAlign: 'left' }}>Type</th>
                  <th style={{ padding: '1rem', textAlign: 'right' }}>Debit Amount (Dr)</th>
                  <th style={{ padding: '1rem', textAlign: 'right' }}>Credit Amount (Cr)</th>
                  <th style={{ padding: '1rem', textAlign: 'center', width: '80px' }}>Ledger</th>
                </tr>
              </thead>
              <tbody>
                {report.accounts.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                      No accounts found.
                    </td>
                  </tr>
                ) : (
                  report.accounts.map((acc) => (
                    <tr key={acc.id} style={{ borderBottom: '1px solid var(--border-color)' }}>
                      <td style={{ padding: '0.85rem 1rem', fontWeight: 500 }}>
                        <Link to={`/accounts/${acc.id}/ledger`} style={{ color: 'var(--text-primary)' }}>
                          {acc.name}
                        </Link>
                      </td>
                      <td style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                        {acc.group_name}
                      </td>
                      <td style={{ padding: '0.85rem 1rem' }}>
                        <span className="badge badge-secondary" style={{ fontSize: '0.75rem' }}>
                          {acc.main_group}
                        </span>
                      </td>
                      <td style={{ padding: '0.85rem 1rem', textAlign: 'right', fontWeight: acc.debit_amount > 0 ? 600 : 400, color: acc.debit_amount > 0 ? 'var(--text-primary)' : 'var(--text-muted)' }}>
                        {formatCurrency(acc.debit_amount)}
                      </td>
                      <td style={{ padding: '0.85rem 1rem', textAlign: 'right', fontWeight: acc.credit_amount > 0 ? 600 : 400, color: acc.credit_amount > 0 ? 'var(--text-primary)' : 'var(--text-muted)' }}>
                        {formatCurrency(acc.credit_amount)}
                      </td>
                      <td style={{ padding: '0.85rem 1rem', textAlign: 'center' }}>
                        <Link to={`/accounts/${acc.id}/ledger`} className="btn btn-secondary btn-sm" style={{ padding: '0.2rem 0.5rem' }}>
                          <ExternalLink size={14} />
                        </Link>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              <tfoot>
                <tr style={{ background: 'rgba(99, 102, 241, 0.1)', borderTop: '2px solid var(--border-color)', fontWeight: 700, fontSize: '1rem' }}>
                  <td colSpan={3} style={{ padding: '1rem', textAlign: 'left', textTransform: 'uppercase' }}>
                    Total
                  </td>
                  <td style={{ padding: '1rem', textAlign: 'right', color: 'var(--accent-primary)' }}>
                    ₹{report.total_debit.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </td>
                  <td style={{ padding: '1rem', textAlign: 'right', color: 'var(--accent-primary)' }}>
                    ₹{report.total_credit.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </td>
                  <td></td>
                </tr>
              </tfoot>
            </table>
          </div>
        </>
      ) : null}
    </div>
  );
};
