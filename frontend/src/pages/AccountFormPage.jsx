import React, { useState, useEffect } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { ArrowLeft, Save, AlertCircle } from 'lucide-react';
import api from '../services/api';

// ── Keyboard helpers ─────────────────────────────────────────────────────────
const focusById = (id, delay = 0) => {
  setTimeout(() => {
    const el = document.getElementById(id);
    if (el) {
      el.focus();
      if (typeof el.select === 'function' && el.type !== 'date') el.select();
    }
  }, delay);
};

const onEnter = (nextId, submitFn) => (e) => {
  if (e.key !== 'Enter') return;
  // Allow Enter in textarea only with Ctrl
  if (e.target.tagName === 'TEXTAREA' && !e.ctrlKey && !e.metaKey) return;
  e.preventDefault();
  if (nextId) focusById(nextId);
  else if (submitFn) submitFn();
};

export const AccountFormPage = ({ defaultIsParty = false }) => {
  const { id } = useParams();
  const navigate = useNavigate();
  const isEdit = Boolean(id);

  const [groups, setGroups] = useState([]);
  const [formData, setFormData] = useState({
    name: '',
    group_id: '',
    opening_balance: 0,
    opening_balance_type: 'Dr',
    is_party: defaultIsParty,
    gst_number: '',
    credit_limit: '',
    address: '',
    phone: '',
  });

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    fetchGroups();
    if (isEdit) fetchAccount();
  }, [id]);

  const fetchGroups = async () => {
    try {
      const res = await api.get('/account-groups');
      setGroups(res.data);
      if (!formData.group_id && res.data.length > 0) {
        setFormData((prev) => ({ ...prev, group_id: res.data[0].id }));
      }
    } catch (err) {
      console.error('Fetch account groups error:', err);
    }
  };

  const fetchAccount = async () => {
    try {
      const res = await api.get(`/accounts/${id}`);
      setFormData({
        name: res.data.name || '',
        group_id: res.data.group_id || '',
        opening_balance: res.data.opening_balance || 0,
        opening_balance_type: res.data.opening_balance_type || 'Dr',
        is_party: Boolean(res.data.is_party),
        gst_number: res.data.gst_number || '',
        credit_limit: res.data.credit_limit || '',
        address: res.data.address || '',
        phone: res.data.phone || '',
      });
    } catch (err) {
      setError('Failed to load account details.');
    }
  };

  const handleSubmit = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    setError('');
    setLoading(true);

    try {
      if (isEdit) {
        await api.put(`/accounts/${id}`, formData);
      } else {
        await api.post('/accounts', formData);
      }
      navigate(formData.is_party ? '/accounts?filter=party' : '/accounts');
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to save account.');
    } finally {
      setLoading(false);
    }
  };

  // Determine what "next field" is after opening_balance_type
  const nextAfterBalType = formData.is_party ? 'acc-gst-number' : 'save-account-btn';

  return (
    <div style={{ maxWidth: '800px', margin: '0 auto' }}>
      <div className="page-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <Link to={defaultIsParty ? '/accounts?filter=party' : '/accounts'} className="btn btn-secondary btn-sm">
            <ArrowLeft size={16} />
          </Link>
          <div>
            <h1 className="page-title">{isEdit ? 'Edit Account' : defaultIsParty ? 'New Party' : 'New Account'}</h1>
            <p className="page-subtitle">
              Master record for ledger posting
              <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginLeft: '0.75rem' }}>
                — <kbd style={{ background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.15)', borderRadius: '3px', padding: '1px 5px', fontFamily: 'monospace' }}>Enter</kbd> to advance fields
              </span>
            </p>
          </div>
        </div>
      </div>

      {error && (
        <div style={{
          background: 'rgba(239, 68, 68, 0.15)',
          border: '1px solid rgba(239, 68, 68, 0.3)',
          borderRadius: '8px',
          padding: '0.75rem 1rem',
          marginBottom: '1.5rem',
          color: '#f87171',
          fontSize: '0.875rem',
          display: 'flex',
          alignItems: 'center',
          gap: '0.5rem',
        }}>
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="glass-panel" style={{ padding: '2rem' }}>
        {/* 1. Account Name */}
        <div className="form-group">
          <label className="form-label" htmlFor="acc-name">Account / Party Name *</label>
          <input
            id="acc-name"
            type="text"
            className="form-input"
            value={formData.name}
            onChange={(e) => setFormData({ ...formData, name: e.target.value })}
            onKeyDown={onEnter('acc-group-id')}
            required
            placeholder="e.g. Krishna Traders or Yarn Purchase A/c"
            autoFocus
          />
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
          {/* 2. Account Group */}
          <div className="form-group">
            <label className="form-label" htmlFor="acc-group-id">Account Group *</label>
            <select
              id="acc-group-id"
              className="form-select"
              value={formData.group_id}
              onChange={(e) => setFormData({ ...formData, group_id: e.target.value })}
              onKeyDown={onEnter('acc-opening-balance')}
              required
            >
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name} ({g.main_group})
                </option>
              ))}
            </select>
          </div>

          <div className="form-group">
            <label className="form-label">Account Type</label>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginTop: '0.5rem', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={formData.is_party}
                onChange={(e) => setFormData({ ...formData, is_party: e.target.checked })}
              />
              <span>Is Party (Customer / Supplier)</span>
            </label>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '1rem' }}>
          {/* 3. Opening Balance */}
          <div className="form-group">
            <label className="form-label" htmlFor="acc-opening-balance">Opening Balance (as of books opening)</label>
            <input
              id="acc-opening-balance"
              type="number"
              step="0.01"
              className="form-input"
              value={formData.opening_balance}
              onChange={(e) => setFormData({ ...formData, opening_balance: parseFloat(e.target.value || 0) })}
              onKeyDown={onEnter('acc-bal-type')}
            />
          </div>

          {/* 4. Balance Type */}
          <div className="form-group">
            <label className="form-label" htmlFor="acc-bal-type">Balance Type</label>
            <select
              id="acc-bal-type"
              className="form-select"
              value={formData.opening_balance_type}
              onChange={(e) => setFormData({ ...formData, opening_balance_type: e.target.value })}
              onKeyDown={onEnter(nextAfterBalType, !formData.is_party ? handleSubmit : undefined)}
            >
              <option value="Dr">Debit (Dr)</option>
              <option value="Cr">Credit (Cr)</option>
            </select>
          </div>
        </div>

        {/* Party-specific fields */}
        {formData.is_party && (
          <div style={{ borderTop: '1px solid var(--border-color)', paddingTop: '1.5rem', marginTop: '1rem' }}>
            <h3 style={{ fontSize: '1rem', marginBottom: '1rem', color: 'var(--accent-primary)' }}>
              Party GST &amp; Contact Details
            </h3>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
              {/* 5. GSTIN */}
              <div className="form-group">
                <label className="form-label" htmlFor="acc-gst-number">GSTIN Number</label>
                <input
                  id="acc-gst-number"
                  type="text"
                  className="form-input"
                  value={formData.gst_number}
                  onChange={(e) => setFormData({ ...formData, gst_number: e.target.value })}
                  onKeyDown={onEnter('acc-phone')}
                  placeholder="24AAAAA0000A1Z5"
                />
              </div>

              {/* 6. Phone */}
              <div className="form-group">
                <label className="form-label" htmlFor="acc-phone">Phone Number</label>
                <input
                  id="acc-phone"
                  type="text"
                  className="form-input"
                  value={formData.phone}
                  onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                  onKeyDown={onEnter('acc-address')}
                  placeholder="9876543210"
                />
              </div>
            </div>

            {/* 7. Address — Ctrl+Enter submits */}
            <div className="form-group">
              <label className="form-label" htmlFor="acc-address">
                Billing Address
                <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginLeft: '0.5rem' }}>(Ctrl+Enter to save)</span>
              </label>
              <textarea
                id="acc-address"
                className="form-textarea"
                rows={3}
                value={formData.address}
                onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                    e.preventDefault();
                    handleSubmit(e);
                  }
                }}
                placeholder="Full address for GST invoices..."
              />
            </div>
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '1rem', marginTop: '2rem' }}>
          <Link to={defaultIsParty ? '/accounts?filter=party' : '/accounts'} className="btn btn-secondary">
            Cancel
          </Link>
          <button type="submit" className="btn btn-primary" disabled={loading} id="save-account-btn">
            <Save size={18} />
            <span>{loading ? 'Saving...' : 'Save Account'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
