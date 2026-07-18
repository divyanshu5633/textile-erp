import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, Users, Package, ShoppingCart, TrendingUp, ArrowRight, ShieldCheck } from 'lucide-react';
import api from '../services/api';

export const DashboardPage = () => {
  const [stats, setStats] = useState({
    total_parties: 0,
    total_items: 0,
    total_vouchers: 0,
    total_receivables: 0,
    total_payables: 0,
  });
  const [recentVouchers, setRecentVouchers] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchDashboardData();
  }, []);

  const fetchDashboardData = async () => {
    try {
      const res = await api.get('/dashboard/stats');
      setStats({
        total_parties: res.data.total_parties || 0,
        total_items: res.data.total_items || 0,
        total_vouchers: res.data.total_vouchers || 0,
        total_receivables: res.data.total_receivables || 0,
        total_payables: res.data.total_payables || 0,
      });
      setRecentVouchers(res.data.recent_vouchers || []);
    } catch (err) {
      console.error('Dashboard data error:', err);
    } finally {
      setLoading(false);
    }
  };

  const formatCurrency = (amt) => {
    return `₹ ${Number(amt).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Executive Dashboard</h1>
          <p className="page-subtitle">Single shared database • Live double-entry ledger status</p>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1.25rem', marginBottom: '2rem' }}>
        <div className="glass-panel" style={{ padding: '1.25rem', display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <div style={{ padding: '0.8rem', borderRadius: '10px', background: 'rgba(99, 102, 241, 0.15)', color: 'var(--accent-primary)' }}>
            <Users size={24} />
          </div>
          <div>
            <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Party Masters</div>
            <div style={{ fontSize: '1.4rem', fontWeight: 700 }}>{stats.total_parties} Parties</div>
          </div>
        </div>

        <div className="glass-panel" style={{ padding: '1.25rem', display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <div style={{ padding: '0.8rem', borderRadius: '10px', background: 'rgba(16, 185, 129, 0.15)', color: '#34d399' }}>
            <Package size={24} />
          </div>
          <div>
            <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Item Masters</div>
            <div style={{ fontSize: '1.4rem', fontWeight: 700 }}>{stats.total_items} Items</div>
          </div>
        </div>

        <div className="glass-panel" style={{ padding: '1.25rem', display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <div style={{ padding: '0.8rem', borderRadius: '10px', background: 'rgba(245, 158, 11, 0.15)', color: '#fbbf24' }}>
            <ShoppingCart size={24} />
          </div>
          <div>
            <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Vouchers Posted</div>
            <div style={{ fontSize: '1.4rem', fontWeight: 700 }}>{stats.total_vouchers} Entries</div>
          </div>
        </div>

        <div className="glass-panel" style={{ padding: '1.25rem', display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <div style={{ padding: '0.8rem', borderRadius: '10px', background: 'rgba(16, 185, 129, 0.15)', color: '#34d399' }}>
            <TrendingUp size={24} />
          </div>
          <div>
            <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Live Receivables</div>
            <div style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--success)' }}>{formatCurrency(stats.total_receivables)}</div>
          </div>
        </div>

        <div className="glass-panel" style={{ padding: '1.25rem', display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <div style={{ padding: '0.8rem', borderRadius: '10px', background: 'rgba(239, 68, 68, 0.15)', color: '#f87171' }}>
            <BookOpen size={24} />
          </div>
          <div>
            <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Live Payables</div>
            <div style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--danger)' }}>{formatCurrency(stats.total_payables)}</div>
          </div>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '1.5rem' }}>
        <div className="glass-panel" style={{ padding: '1.5rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
            <h3 style={{ fontSize: '1.1rem', fontWeight: 600 }}>Recent Journal Vouchers</h3>
            <span className="badge badge-info">Double Entry Engine</span>
          </div>

          <div className="table-container">
            <table className="custom-table">
              <thead>
                <tr>
                  <th>Voucher No</th>
                  <th>Type</th>
                  <th>Date</th>
                  <th>Narration</th>
                  <th>Amount</th>
                </tr>
              </thead>
              <tbody>
                {recentVouchers.length === 0 ? (
                  <tr>
                    <td colSpan={5} style={{ textAlign: 'center', padding: '1.5rem', color: 'var(--text-muted)' }}>
                      No recent vouchers posted yet.
                    </td>
                  </tr>
                ) : (
                  recentVouchers.map((v) => (
                    <tr key={v.id}>
                      <td style={{ fontWeight: 600, fontFamily: 'JetBrains Mono, monospace' }}>{v.voucher_no}</td>
                      <td>
                        <span className={`badge ${v.voucher_type === 'Purchase' ? 'badge-warning' : 'badge-success'}`}>
                          {v.voucher_type}
                        </span>
                      </td>
                      <td>{new Date(v.entry_date).toLocaleDateString('en-IN')}</td>
                      <td>{v.narration || '-'}</td>
                      <td style={{ fontFamily: 'JetBrains Mono, monospace', fontWeight: 600 }}>
                        ₹ {Number(v.total_amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="glass-panel" style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <h3 style={{ fontSize: '1.1rem', fontWeight: 600 }}>Quick Actions</h3>

          <Link to="/transactions/purchase" className="btn btn-secondary" style={{ justifyContent: 'flex-start' }}>
            <ShoppingCart size={18} />
            <span>New Credit Purchase</span>
            <ArrowRight size={16} style={{ marginLeft: 'auto' }} />
          </Link>

          <Link to="/transactions/sale" className="btn btn-secondary" style={{ justifyContent: 'flex-start' }}>
            <TrendingUp size={18} />
            <span>New Credit Sale</span>
            <ArrowRight size={16} style={{ marginLeft: 'auto' }} />
          </Link>

          <Link to="/reports/trial-balance" className="btn btn-secondary" style={{ justifyContent: 'flex-start' }}>
            <BookOpen size={18} />
            <span>View Trial Balance</span>
            <ArrowRight size={16} style={{ marginLeft: 'auto' }} />
          </Link>

          <Link to="/reports/outstanding" className="btn btn-secondary" style={{ justifyContent: 'flex-start' }}>
            <Users size={18} />
            <span>View Outstanding Report</span>
            <ArrowRight size={16} style={{ marginLeft: 'auto' }} />
          </Link>
        </div>
      </div>
    </div>
  );
};
