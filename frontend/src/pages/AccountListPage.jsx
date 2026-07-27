import React, { useState, useEffect } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, Search, BookOpen, Edit, FileText, Users, SlidersHorizontal } from 'lucide-react';
import api from '../services/api';

// Filter tab definitions
const TABS = [
  { key: 'all',       label: 'All Accounts',       icon: BookOpen },
  { key: 'party',     label: 'Parties Only',        icon: Users },
  { key: 'non-party', label: 'Non-Party Accounts',  icon: SlidersHorizontal },
];

export const AccountListPage = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  // Read active tab from URL query so browser back/forward works
  const activeTab = searchParams.get('filter') || 'all';

  const [accounts, setAccounts]   = useState([]);
  const [search, setSearch]       = useState('');
  const [loading, setLoading]     = useState(true);

  useEffect(() => {
    fetchAccounts();
  }, [search, activeTab]);

  const fetchAccounts = async () => {
    setLoading(true);
    try {
      const params = { search };
      if (activeTab === 'party')     params.is_party = 'true';
      if (activeTab === 'non-party') params.is_party = 'false';
      const res = await api.get('/accounts', { params });
      setAccounts(res.data);
    } catch (err) {
      console.error('Fetch accounts error:', err);
    } finally {
      setLoading(false);
    }
  };

  const setTab = (key) => {
    setSearch('');
    setSearchParams(key === 'all' ? {} : { filter: key });
  };

  const colSpan = activeTab === 'party' ? 7 : 5;

  return (
    <div>
      {/* ── Page Header ── */}
      <div className="page-header">
        <div>
          <h1 className="page-title">Accounts</h1>
          <p className="page-subtitle">
            Ledger master — customers, suppliers &amp; internal accounts · Click any row to view live ledger
          </p>
        </div>
        <Link to="/accounts/new" className="btn btn-primary" id="create-account-btn">
          <Plus size={18} />
          <span>New Account</span>
        </Link>
      </div>

      {/* ── Filter Tabs ── */}
      <div style={{ display: 'flex', gap: '0.35rem', marginBottom: '1.25rem' }}>
        {TABS.map(({ key, label, icon: Icon }) => {
          const isActive = activeTab === key;
          return (
            <button
              key={key}
              id={`accounts-tab-${key}`}
              onClick={() => setTab(key)}
              style={{
                display: 'flex', alignItems: 'center', gap: '0.45rem',
                padding: '0.45rem 1rem',
                borderRadius: '8px',
                border: isActive
                  ? '1px solid var(--accent-primary)'
                  : '1px solid rgba(255,255,255,0.1)',
                background: isActive
                  ? 'rgba(99,102,241,0.18)'
                  : 'rgba(255,255,255,0.04)',
                color: isActive ? 'var(--accent-primary)' : 'var(--text-muted)',
                fontWeight: isActive ? 600 : 400,
                fontSize: '0.82rem',
                cursor: 'pointer',
                transition: 'all 0.15s',
                whiteSpace: 'nowrap',
              }}
            >
              <Icon size={14} />
              {label}
            </button>
          );
        })}

        {/* live count badge */}
        {!loading && (
          <span style={{
            marginLeft: 'auto', alignSelf: 'center',
            fontSize: '0.75rem', color: 'var(--text-muted)',
            background: 'rgba(255,255,255,0.06)',
            border: '1px solid rgba(255,255,255,0.1)',
            borderRadius: '6px', padding: '3px 10px',
          }}>
            {accounts.length} record{accounts.length !== 1 ? 's' : ''}
          </span>
        )}
      </div>

      {/* ── Search Bar ── */}
      <div className="glass-panel" style={{ padding: '1rem 1.25rem', marginBottom: '1.25rem' }}>
        <div style={{ position: 'relative' }}>
          <Search
            size={15}
            style={{ position: 'absolute', left: '0.9rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', pointerEvents: 'none' }}
          />
          <input
            id="account-search-input"
            type="text"
            className="form-input"
            style={{ paddingLeft: '2.25rem' }}
            placeholder={
              activeTab === 'party'     ? 'Search parties by name...' :
              activeTab === 'non-party' ? 'Search non-party accounts by name...' :
              'Search all accounts by name...'
            }
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            autoFocus
          />
        </div>
      </div>

      {/* ── Accounts Table ── */}
      <div className="glass-panel table-container">
        <table className="custom-table" id="accounts-table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Group</th>
              <th>Main Group</th>
              <th>Opening Balance</th>
              {/* Party-specific columns shown when on "All" or "Parties Only" tab */}
              {activeTab !== 'non-party' && <th>GST Number</th>}
              {activeTab !== 'non-party' && <th>Phone</th>}
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={colSpan} style={{ textAlign: 'center', padding: '2.5rem', color: 'var(--text-muted)' }}>
                  <BookOpen size={22} style={{ opacity: 0.4, marginBottom: '0.5rem', display: 'block', margin: '0 auto 0.5rem' }} />
                  Loading accounts...
                </td>
              </tr>
            ) : accounts.length === 0 ? (
              <tr>
                <td colSpan={colSpan} style={{ textAlign: 'center', padding: '2.5rem', color: 'var(--text-muted)' }}>
                  {search
                    ? `No accounts match "${search}"`
                    : activeTab === 'party'
                    ? 'No parties found. Click New Account to create one with "Is Party" enabled.'
                    : 'No accounts found. Click New Account to create one.'}
                </td>
              </tr>
            ) : (
              accounts.map((acc) => (
                <tr
                  key={acc.id}
                  style={{ cursor: 'pointer' }}
                  onClick={() => navigate(`/accounts/${acc.id}/ledger`)}
                >
                  {/* Name + party badge */}
                  <td style={{ fontWeight: 600, color: 'var(--accent-primary)' }}>
                    <Link
                      to={`/accounts/${acc.id}/ledger`}
                      onClick={(e) => e.stopPropagation()}
                    >
                      {acc.name}
                    </Link>
                    {acc.is_party && activeTab !== 'party' && (
                      <span
                        className="badge badge-info"
                        style={{ marginLeft: '0.5rem', fontSize: '0.65rem', verticalAlign: 'middle' }}
                      >
                        Party
                      </span>
                    )}
                  </td>

                  <td>{acc.group_name}</td>

                  <td>
                    <span className={`badge ${
                      acc.main_group === 'Assets'      ? 'badge-success' :
                      acc.main_group === 'Liabilities' ? 'badge-warning' : 'badge-info'
                    }`}>
                      {acc.main_group}
                    </span>
                  </td>

                  <td style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: '0.85rem' }}>
                    ₹{Number(acc.opening_balance).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    {' '}
                    <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{acc.opening_balance_type}</span>
                  </td>

                  {/* Party-specific columns */}
                  {activeTab !== 'non-party' && (
                    <td style={{ fontSize: '0.82rem', fontFamily: 'monospace', color: acc.gst_number ? 'var(--text)' : 'var(--text-muted)' }}>
                      {acc.gst_number || '—'}
                    </td>
                  )}
                  {activeTab !== 'non-party' && (
                    <td style={{ fontSize: '0.82rem', color: acc.phone ? 'var(--text)' : 'var(--text-muted)' }}>
                      {acc.phone || '—'}
                    </td>
                  )}

                  {/* Actions */}
                  <td onClick={(e) => e.stopPropagation()}>
                    <div style={{ display: 'flex', gap: '0.5rem' }}>
                      <Link
                        to={`/accounts/${acc.id}/ledger`}
                        className="btn btn-secondary btn-sm"
                        id={`view-ledger-${acc.id}`}
                      >
                        <FileText size={14} />
                        <span>Ledger</span>
                      </Link>
                      <Link
                        to={`/accounts/${acc.id}`}
                        className="btn btn-secondary btn-sm"
                        id={`edit-account-${acc.id}`}
                      >
                        <Edit size={14} />
                        <span>Edit</span>
                      </Link>
                    </div>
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
