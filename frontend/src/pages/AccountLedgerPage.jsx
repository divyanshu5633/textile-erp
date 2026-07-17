import React, { useState, useEffect } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, BookOpen, Calendar, DollarSign, Edit, ShieldCheck } from 'lucide-react';
import api from '../services/api';

export const AccountLedgerPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();

  const [account, setAccount] = useState(null);
  const [ledgerData, setLedgerData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    fetchLedger();
  }, [id]);

  const fetchLedger = async () => {
    setLoading(true);
    setError('');
    try {
      const [accRes, ledgerRes] = await Promise.all([
        api.get(`/accounts/${id}`),
        api.get(`/accounts/${id}/ledger`),
      ]);
      setAccount(accRes.data);
      setLedgerData(ledgerRes.data);
    } catch (err) {
      console.error('Fetch ledger error:', err);
      setError('Failed to load ledger entries for this account.');
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div style={{ textAlign: 'center', padding: '4rem' }}>
        <p style={{ color: 'var(--text-secondary)' }}>Loading account ledger...</p>
      </div>
    );
  }

  if (error || !account) {
    return (
      <div style={{ maxWidth: '800px', margin: '0 auto', textAlign: 'center', padding: '4rem' }}>
        <p style={{ color: 'var(--danger)', marginBottom: '1rem' }}>{error || 'Account not found.'}</p>
        <button onClick={() => navigate(-1)} className="btn btn-secondary">
          <ArrowLeft size={16} /> Go Back
        </button>
      </div>
    );
  }

  const { summary, lines } = ledgerData || {};

  return (
    <div style={{ maxWidth: '1100px', margin: '0 auto' }}>
      <div className="page-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <button onClick={() => navigate(-1)} className="btn btn-secondary btn-sm" id="ledger-back-btn">
            <ArrowLeft size={16} />
          </button>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <h1 className="page-title">{account.name}</h1>
              {account.is_party && <span className="badge badge-info">Party Master</span>}
            </div>
            <p className="page-subtitle">
              Group: {account.group_name} ({account.main_group})
              {account.gst_number && ` • GSTIN: ${account.gst_number}`}
              {account.phone && ` • Phone: ${account.phone}`}
            </p>
          </div>
        </div>

        <Link to={`/accounts/${account.id}`} className="btn btn-secondary btn-sm" id="edit-account-from-ledger">
          <Edit size={14} />
          <span>Edit Master</span>
        </Link>
      </div>

      {/* Summary Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1.25rem', marginBottom: '2rem' }}>
        <div className="glass-panel" style={{ padding: '1.25rem' }}>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Opening Balance</div>
          <div style={{ fontSize: '1.4rem', fontWeight: 700, fontFamily: 'JetBrains Mono, monospace', marginTop: '0.25rem' }}>
            ₹ {Number(account.opening_balance).toLocaleString('en-IN', { minimumFractionDigits: 2 })} {account.opening_balance_type}
          </div>
        </div>

        <div className="glass-panel" style={{ padding: '1.25rem' }}>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Live Computed Balance (Source of Truth)</div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.5rem', marginTop: '0.25rem' }}>
            <span style={{ fontSize: '1.4rem', fontWeight: 700, fontFamily: 'JetBrains Mono, monospace', color: 'var(--accent-primary)' }}>
              ₹ {summary?.balance ? summary.balance.toLocaleString('en-IN', { minimumFractionDigits: 2 }) : '0.00'} {summary?.side}
            </span>
            <span className={`badge ${summary?.side === summary?.normalSide ? 'badge-success' : 'badge-warning'}`}>
              {summary?.side === summary?.normalSide ? '✓ Normal' : '⚠ Abnormal'}
            </span>
          </div>
        </div>

        <div className="glass-panel" style={{ padding: '1.25rem' }}>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Total Journal Lines</div>
          <div style={{ fontSize: '1.4rem', fontWeight: 700, marginTop: '0.25rem' }}>
            {lines?.length || 0} Posted Lines
          </div>
        </div>
      </div>

      {/* Ledger Lines Table */}
      <div className="glass-panel table-container">
        <div style={{ padding: '1.25rem 1.5rem', borderBottom: '1px solid var(--border-color)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3 style={{ fontSize: '1.1rem', fontWeight: 600 }}>Ledger Journal Statements</h3>
          <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
            Single Ledger Engine • getAccountBalance()
          </span>
        </div>

        <table className="custom-table" id="ledger-lines-table">
          <thead>
            <tr>
              <th style={{ width: '12%' }}>Date</th>
              <th style={{ width: '15%' }}>Voucher Type / No</th>
              <th>Narration</th>
              <th style={{ width: '15%', textAlign: 'right' }}>Debit (Dr)</th>
              <th style={{ width: '15%', textAlign: 'right' }}>Credit (Cr)</th>
              <th style={{ width: '18%', textAlign: 'right' }}>Running Balance</th>
            </tr>
          </thead>
          <tbody>
            {/* Opening Balance Row */}
            <tr style={{ background: 'rgba(255, 255, 255, 0.02)', fontStyle: 'italic' }}>
              <td>—</td>
              <td><strong>Opening Balance</strong></td>
              <td>Books opening balance as of start date</td>
              <td style={{ textAlign: 'right', fontFamily: 'JetBrains Mono, monospace' }}>
                {account.opening_balance_type === 'Dr' ? `₹ ${Number(account.opening_balance).toLocaleString('en-IN', { minimumFractionDigits: 2 })}` : '-'}
              </td>
              <td style={{ textAlign: 'right', fontFamily: 'JetBrains Mono, monospace' }}>
                {account.opening_balance_type === 'Cr' ? `₹ ${Number(account.opening_balance).toLocaleString('en-IN', { minimumFractionDigits: 2 })}` : '-'}
              </td>
              <td style={{ textAlign: 'right', fontFamily: 'JetBrains Mono, monospace', fontWeight: 600 }}>
                ₹ {Number(account.opening_balance).toLocaleString('en-IN', { minimumFractionDigits: 2 })} {account.opening_balance_type}
              </td>
            </tr>

            {!lines || lines.length === 0 ? (
              <tr>
                <td colSpan={6} style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>
                  No journal transactions posted to this account yet.
                </td>
              </tr>
            ) : (
              lines.map((line) => (
                <tr key={line.id}>
                  <td>{new Date(line.entry_date).toLocaleDateString('en-IN')}</td>
                  <td>
                    <span className={`badge ${line.voucher_type === 'Purchase' ? 'badge-warning' : 'badge-info'}`}>
                      {line.voucher_type} #{line.voucher_no}
                    </span>
                  </td>
                  <td style={{ color: 'var(--text-secondary)' }}>{line.narration || '-'}</td>
                  <td style={{ textAlign: 'right', fontFamily: 'JetBrains Mono, monospace', color: line.debit_amount > 0 ? '#34d399' : 'inherit' }}>
                    {line.debit_amount > 0 ? `₹ ${line.debit_amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}` : '-'}
                  </td>
                  <td style={{ textAlign: 'right', fontFamily: 'JetBrains Mono, monospace', color: line.credit_amount > 0 ? '#fbbf24' : 'inherit' }}>
                    {line.credit_amount > 0 ? `₹ ${line.credit_amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}` : '-'}
                  </td>
                  <td style={{ textAlign: 'right', fontFamily: 'JetBrains Mono, monospace', fontWeight: 600 }}>
                    ₹ {line.running_balance.toLocaleString('en-IN', { minimumFractionDigits: 2 })} {line.running_side}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
