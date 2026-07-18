import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import { DateRangeFilter } from '../components/DateRangeFilter';
import { AlertCircle, Users, ArrowUpRight, ArrowDownLeft, ExternalLink } from 'lucide-react';

export const OutstandingPage = () => {
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [activeTab, setActiveTab] = useState('all'); // 'all' | 'debtors' | 'creditors'
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchOutstanding = async () => {
    try {
      setLoading(true);
      setError('');
      const params = { type: activeTab };
      if (fromDate) params.from_date = fromDate;
      if (toDate) params.to_date = toDate;

      const res = await api.get('/reports/outstanding', { params });
      setReport(res.data);
    } catch (err) {
      console.error(err);
      setError(err.response?.data?.error || 'Failed to fetch Outstanding report.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOutstanding();
  }, [fromDate, toDate, activeTab]);

  const formatCurrency = (amt) => {
    return `₹${Number(amt).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
        <div>
          <h1 style={{ fontSize: '1.6rem', fontWeight: 700 }}>Outstanding Report</h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
            Track Receivables (Who owes you) and Payables (Who you owe)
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
          Calculating party-wise balances...
        </div>
      ) : error ? (
        <div className="glass-panel" style={{ padding: '2rem', color: 'var(--danger)', display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <AlertCircle size={24} />
          <span>{error}</span>
        </div>
      ) : report ? (
        <>
          {/* Summary KPIs */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem', marginBottom: '1.5rem' }}>
            <div
              className="glass-panel"
              style={{
                padding: '1.25rem',
                borderLeft: '4px solid var(--success)',
                cursor: 'pointer',
                opacity: activeTab === 'creditors' ? 0.6 : 1,
              }}
              onClick={() => setActiveTab('debtors')}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '0.25rem' }}>
                    Total Receivables (Debtors)
                  </div>
                  <div style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--success)' }}>
                    {formatCurrency(report.total_receivable)}
                  </div>
                  <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginTop: '0.25rem' }}>
                    {report.debtors.length} parties owe money
                  </div>
                </div>
                <ArrowUpRight size={32} style={{ color: 'var(--success)', opacity: 0.8 }} />
              </div>
            </div>

            <div
              className="glass-panel"
              style={{
                padding: '1.25rem',
                borderLeft: '4px solid var(--warning)',
                cursor: 'pointer',
                opacity: activeTab === 'debtors' ? 0.6 : 1,
              }}
              onClick={() => setActiveTab('creditors')}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '0.25rem' }}>
                    Total Payables (Creditors)
                  </div>
                  <div style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--warning)' }}>
                    {formatCurrency(report.total_payable)}
                  </div>
                  <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginTop: '0.25rem' }}>
                    {report.creditors.length} parties you owe
                  </div>
                </div>
                <ArrowDownLeft size={32} style={{ color: 'var(--warning)', opacity: 0.8 }} />
              </div>
            </div>

            <div className="glass-panel" style={{ padding: '1.25rem' }}>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '0.25rem' }}>
                Net Position
              </div>
              <div style={{ fontSize: '1.5rem', fontWeight: 700, color: report.net_outstanding >= 0 ? 'var(--success)' : 'var(--danger)' }}>
                {formatCurrency(Math.abs(report.net_outstanding))} {report.net_outstanding >= 0 ? 'Dr (Net Receivable)' : 'Cr (Net Payable)'}
              </div>
            </div>
          </div>

          {/* Filter Tabs */}
          <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem' }}>
            <button
              className={`btn ${activeTab === 'all' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setActiveTab('all')}
            >
              All Parties
            </button>
            <button
              className={`btn ${activeTab === 'debtors' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setActiveTab('debtors')}
            >
              Sundry Debtors (Receivables)
            </button>
            <button
              className={`btn ${activeTab === 'creditors' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setActiveTab('creditors')}
            >
              Sundry Creditors (Payables)
            </button>
          </div>

          {/* Debtors Table */}
          {(activeTab === 'all' || activeTab === 'debtors') && (
            <div className="glass-panel" style={{ marginBottom: '1.5rem', overflow: 'hidden' }}>
              <div style={{ padding: '1rem', background: 'rgba(16, 185, 129, 0.1)', borderBottom: '1px solid var(--border-color)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h3 style={{ fontSize: '1.1rem', fontWeight: 600, color: 'var(--success)' }}>
                  Sundry Debtors (People who owe you)
                </h3>
                <span style={{ fontWeight: 700 }}>Total: {formatCurrency(report.total_receivable)}</span>
              </div>

              <table className="table" style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ background: 'rgba(0, 0, 0, 0.2)', fontSize: '0.75rem', textTransform: 'uppercase' }}>
                    <th style={{ padding: '0.85rem 1rem', textAlign: 'left' }}>Party Name</th>
                    <th style={{ padding: '0.85rem 1rem', textAlign: 'left' }}>Group</th>
                    <th style={{ padding: '0.85rem 1rem', textAlign: 'left' }}>Phone</th>
                    <th style={{ padding: '0.85rem 1rem', textAlign: 'right' }}>Credit Limit</th>
                    <th style={{ padding: '0.85rem 1rem', textAlign: 'right' }}>Receivable Balance</th>
                    <th style={{ padding: '0.85rem 1rem', textAlign: 'center', width: '80px' }}>Ledger</th>
                  </tr>
                </thead>
                <tbody>
                  {report.debtors.length === 0 ? (
                    <tr>
                      <td colSpan={6} style={{ padding: '1.5rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                        No receivable balances found.
                      </td>
                    </tr>
                  ) : (
                    report.debtors.map((p) => (
                      <tr key={p.id} style={{ borderBottom: '1px solid var(--border-color)' }}>
                        <td style={{ padding: '0.85rem 1rem', fontWeight: 500 }}>
                          <Link to={`/accounts/${p.id}/ledger`} style={{ color: 'var(--text-primary)' }}>
                            {p.name}
                          </Link>
                        </td>
                        <td style={{ padding: '0.85rem 1rem', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                          {p.group_name}
                        </td>
                        <td style={{ padding: '0.85rem 1rem', fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                          {p.phone || '-'}
                        </td>
                        <td style={{ padding: '0.85rem 1rem', textAlign: 'right', fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                          {p.credit_limit ? formatCurrency(p.credit_limit) : 'No limit'}
                        </td>
                        <td style={{ padding: '0.85rem 1rem', textAlign: 'right', fontWeight: 700, color: 'var(--success)' }}>
                          {formatCurrency(p.balance)} Dr
                        </td>
                        <td style={{ padding: '0.85rem 1rem', textAlign: 'center' }}>
                          <Link to={`/accounts/${p.id}/ledger`} className="btn btn-secondary btn-sm" style={{ padding: '0.2rem 0.5rem' }}>
                            <ExternalLink size={14} />
                          </Link>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* Creditors Table */}
          {(activeTab === 'all' || activeTab === 'creditors') && (
            <div className="glass-panel" style={{ overflow: 'hidden' }}>
              <div style={{ padding: '1rem', background: 'rgba(245, 158, 11, 0.1)', borderBottom: '1px solid var(--border-color)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h3 style={{ fontSize: '1.1rem', fontWeight: 600, color: 'var(--warning)' }}>
                  Sundry Creditors (People you owe)
                </h3>
                <span style={{ fontWeight: 700 }}>Total: {formatCurrency(report.total_payable)}</span>
              </div>

              <table className="table" style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ background: 'rgba(0, 0, 0, 0.2)', fontSize: '0.75rem', textTransform: 'uppercase' }}>
                    <th style={{ padding: '0.85rem 1rem', textAlign: 'left' }}>Party Name</th>
                    <th style={{ padding: '0.85rem 1rem', textAlign: 'left' }}>Group</th>
                    <th style={{ padding: '0.85rem 1rem', textAlign: 'left' }}>Phone</th>
                    <th style={{ padding: '0.85rem 1rem', textAlign: 'right' }}>Credit Limit</th>
                    <th style={{ padding: '0.85rem 1rem', textAlign: 'right' }}>Payable Balance</th>
                    <th style={{ padding: '0.85rem 1rem', textAlign: 'center', width: '80px' }}>Ledger</th>
                  </tr>
                </thead>
                <tbody>
                  {report.creditors.length === 0 ? (
                    <tr>
                      <td colSpan={6} style={{ padding: '1.5rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                        No payable balances found.
                      </td>
                    </tr>
                  ) : (
                    report.creditors.map((p) => (
                      <tr key={p.id} style={{ borderBottom: '1px solid var(--border-color)' }}>
                        <td style={{ padding: '0.85rem 1rem', fontWeight: 500 }}>
                          <Link to={`/accounts/${p.id}/ledger`} style={{ color: 'var(--text-primary)' }}>
                            {p.name}
                          </Link>
                        </td>
                        <td style={{ padding: '0.85rem 1rem', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                          {p.group_name}
                        </td>
                        <td style={{ padding: '0.85rem 1rem', fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                          {p.phone || '-'}
                        </td>
                        <td style={{ padding: '0.85rem 1rem', textAlign: 'right', fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                          {p.credit_limit ? formatCurrency(p.credit_limit) : 'No limit'}
                        </td>
                        <td style={{ padding: '0.85rem 1rem', textAlign: 'right', fontWeight: 700, color: 'var(--warning)' }}>
                          {formatCurrency(p.balance)} Cr
                        </td>
                        <td style={{ padding: '0.85rem 1rem', textAlign: 'center' }}>
                          <Link to={`/accounts/${p.id}/ledger`} className="btn btn-secondary btn-sm" style={{ padding: '0.2rem 0.5rem' }}>
                            <ExternalLink size={14} />
                          </Link>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </>
      ) : null}
    </div>
  );
};
