import React, { useState, useEffect } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { ArrowLeft, Save, AlertCircle } from 'lucide-react';
import api from '../services/api';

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
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      if (isEdit) {
        await api.put(`/accounts/${id}`, formData);
      } else {
        await api.post('/accounts', formData);
      }
      navigate(formData.is_party ? '/parties' : '/accounts');
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to save account.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ maxWidth: '800px', margin: '0 auto' }}>
      <div className="page-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <Link to={defaultIsParty ? '/parties' : '/accounts'} className="btn btn-secondary btn-sm">
            <ArrowLeft size={16} />
          </Link>
          <div>
            <h1 className="page-title">{isEdit ? 'Edit Account' : defaultIsParty ? 'New Party' : 'New Account'}</h1>
            <p className="page-subtitle">Master record for ledger posting</p>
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
        <div className="form-group">
          <label className="form-label" htmlFor="name">Account / Party Name *</label>
          <input
            id="name"
            type="text"
            className="form-input"
            value={formData.name}
            onChange={(e) => setFormData({ ...formData, name: e.target.value })}
            required
            placeholder="e.g. Krishna Traders or Yarn Purchase A/c"
          />
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
          <div className="form-group">
            <label className="form-label" htmlFor="group_id">Account Group *</label>
            <select
              id="group_id"
              className="form-select"
              value={formData.group_id}
              onChange={(e) => setFormData({ ...formData, group_id: e.target.value })}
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
          <div className="form-group">
            <label className="form-label" htmlFor="opening_balance">Opening Balance (as of books opening)</label>
            <input
              id="opening_balance"
              type="number"
              step="0.01"
              className="form-input"
              value={formData.opening_balance}
              onChange={(e) => setFormData({ ...formData, opening_balance: parseFloat(e.target.value || 0) })}
            />
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="opening_balance_type">Balance Type</label>
            <select
              id="opening_balance_type"
              className="form-select"
              value={formData.opening_balance_type}
              onChange={(e) => setFormData({ ...formData, opening_balance_type: e.target.value })}
            >
              <option value="Dr">Debit (Dr)</option>
              <option value="Cr">Credit (Cr)</option>
            </select>
          </div>
        </div>

        {formData.is_party && (
          <div style={{ borderTop: '1px solid var(--border-color)', paddingTop: '1.5rem', marginTop: '1rem' }}>
            <h3 style={{ fontSize: '1rem', marginBottom: '1rem', color: 'var(--accent-primary)' }}>
              Party GST & Contact Details
            </h3>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
              <div className="form-group">
                <label className="form-label" htmlFor="gst_number">GSTIN Number</label>
                <input
                  id="gst_number"
                  type="text"
                  className="form-input"
                  value={formData.gst_number}
                  onChange={(e) => setFormData({ ...formData, gst_number: e.target.value })}
                  placeholder="24AAAAA0000A1Z5"
                />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="phone">Phone Number</label>
                <input
                  id="phone"
                  type="text"
                  className="form-input"
                  value={formData.phone}
                  onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                  placeholder="9876543210"
                />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="address">Billing Address</label>
              <textarea
                id="address"
                className="form-textarea"
                rows={3}
                value={formData.address}
                onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                placeholder="Full address for GST invoices..."
              />
            </div>
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '1rem', marginTop: '2rem' }}>
          <Link to={defaultIsParty ? '/parties' : '/accounts'} className="btn btn-secondary">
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
