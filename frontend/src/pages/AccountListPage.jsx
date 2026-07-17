import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Plus, Search, BookOpen, Edit, FileText } from 'lucide-react';
import api from '../services/api';

export const AccountListPage = ({ isPartyOnly = false }) => {
  const navigate = useNavigate();
  const [accounts, setAccounts] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchAccounts();
  }, [search, isPartyOnly]);

  const fetchAccounts = async () => {
    setLoading(true);
    try {
      const res = await api.get('/accounts', {
        params: {
          search,
          is_party: isPartyOnly ? 'true' : undefined,
        },
      });
      setAccounts(res.data);
    } catch (err) {
      console.error('Fetch accounts error:', err);
    } finally {
      setLoading(false);
    }
  };

  const title = isPartyOnly ? 'Party Master' : 'Chart of Accounts';
  const createPath = isPartyOnly ? '/parties/new' : '/accounts/new';

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">{title}</h1>
          <p className="page-subtitle">
            {isPartyOnly ? 'Manage customers and suppliers • Click any row to view live ledger statement' : 'All ledger accounts & master groups • Click any row to view live ledger statement'}
          </p>
        </div>
        <Link to={createPath} className="btn btn-primary" id="create-account-btn">
          <Plus size={18} />
          <span>New {isPartyOnly ? 'Party' : 'Account'}</span>
        </Link>
      </div>

      <div className="glass-panel" style={{ padding: '1.25rem', marginBottom: '1.5rem' }}>
        <div style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
          <div style={{ position: 'relative', flex: 1 }}>
            <Search className="search-icon" size={16} />
            <input
              type="text"
              className="form-input"
              style={{ paddingLeft: '2.25rem' }}
              placeholder={`Search ${isPartyOnly ? 'parties' : 'accounts'} by name...`}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              id="account-search-input"
            />
          </div>
        </div>
      </div>

      <div className="glass-panel table-container">
        <table className="custom-table" id="accounts-table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Group</th>
              <th>Main Group</th>
              <th>Opening Balance</th>
              {isPartyOnly && <th>GST Number</th>}
              {isPartyOnly && <th>Phone</th>}
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={isPartyOnly ? 7 : 5} style={{ textAlign: 'center', padding: '2rem' }}>
                  Loading ledger accounts...
                </td>
              </tr>
            ) : accounts.length === 0 ? (
              <tr>
                <td colSpan={isPartyOnly ? 7 : 5} style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>
                  No accounts found. Click 'New' to create one.
                </td>
              </tr>
            ) : (
              accounts.map((acc) => (
                <tr
                  key={acc.id}
                  style={{ cursor: 'pointer' }}
                  onClick={() => navigate(`/accounts/${acc.id}/ledger`)}
                >
                  <td style={{ fontWeight: 600, color: 'var(--accent-primary)' }}>
                    <Link to={`/accounts/${acc.id}/ledger`} onClick={(e) => e.stopPropagation()}>
                      {acc.name}
                    </Link>
                    {acc.is_party && !isPartyOnly && (
                      <span className="badge badge-info" style={{ marginLeft: '0.5rem' }}>Party</span>
                    )}
                  </td>
                  <td>{acc.group_name}</td>
                  <td>
                    <span className={`badge ${
                      acc.main_group === 'Assets' ? 'badge-success' :
                      acc.main_group === 'Liabilities' ? 'badge-warning' : 'badge-info'
                    }`}>
                      {acc.main_group}
                    </span>
                  </td>
                  <td style={{ fontFamily: 'JetBrains Mono, monospace' }}>
                    ₹ {Number(acc.opening_balance).toLocaleString('en-IN', { minimumFractionDigits: 2 })} {acc.opening_balance_type}
                  </td>
                  {isPartyOnly && <td>{acc.gst_number || '-'}</td>}
                  {isPartyOnly && <td>{acc.phone || '-'}</td>}
                  <td onClick={(e) => e.stopPropagation()}>
                    <div style={{ display: 'flex', gap: '0.5rem' }}>
                      <Link to={`/accounts/${acc.id}/ledger`} className="btn btn-secondary btn-sm" id={`view-ledger-${acc.id}`}>
                        <FileText size={14} />
                        <span>Ledger</span>
                      </Link>
                      <Link to={`/accounts/${acc.id}`} className="btn btn-secondary btn-sm" id={`edit-account-${acc.id}`}>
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
