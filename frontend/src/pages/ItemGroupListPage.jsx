import React, { useState, useEffect } from 'react';
import { Plus, Layers, AlertCircle, CheckCircle2 } from 'lucide-react';
import api from '../services/api';

export const ItemGroupListPage = () => {
  const [itemGroups, setItemGroups] = useState([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    fetchItemGroups();
  }, []);

  const fetchItemGroups = async () => {
    setLoading(true);
    try {
      const res = await api.get('/items/item-groups');
      setItemGroups(res.data);
    } catch (err) {
      console.error('Fetch item groups error:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleCreateGroup = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (!name.trim()) {
      setError('Item group name is required.');
      return;
    }

    setSaving(true);
    try {
      const res = await api.post('/items/item-groups', { name: name.trim() });
      setSuccess(`Created Item Group "${res.data.name}"`);
      setName('');
      fetchItemGroups();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to create item group.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ maxWidth: '900px', margin: '0 auto' }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Item Group Master</h1>
          <p className="page-subtitle">Classify raw yarn, chemicals, grey fabrics & finished goods</p>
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

      {success && (
        <div style={{
          background: 'rgba(16, 185, 129, 0.15)',
          border: '1px solid rgba(16, 185, 129, 0.3)',
          borderRadius: '8px',
          padding: '0.75rem 1rem',
          marginBottom: '1.5rem',
          color: '#34d399',
          fontSize: '0.875rem',
          display: 'flex',
          alignItems: 'center',
          gap: '0.5rem',
        }}>
          <CheckCircle2 size={18} />
          <span>{success}</span>
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '1.5rem' }}>
        {/* Create Form */}
        <form onSubmit={handleCreateGroup} className="glass-panel" style={{ padding: '1.5rem', height: 'fit-content' }}>
          <h3 style={{ fontSize: '1.1rem', fontWeight: 600, marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Layers size={18} style={{ color: 'var(--accent-primary)' }} />
            <span>Add Item Group</span>
          </h3>

          <div className="form-group">
            <label className="form-label" htmlFor="group-name">Group Name *</label>
            <input
              id="group-name"
              type="text"
              className="form-input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Yarn, Chemicals, Finished Fabric"
              required
            />
          </div>

          <button type="submit" className="btn btn-primary" style={{ width: '100%' }} disabled={saving} id="save-item-group-btn">
            <Plus size={18} />
            <span>{saving ? 'Creating...' : 'Create Item Group'}</span>
          </button>
        </form>

        {/* List View */}
        <div className="glass-panel table-container">
          <table className="custom-table" id="item-groups-table">
            <thead>
              <tr>
                <th style={{ width: '15%' }}>ID</th>
                <th>Group Name</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={2} style={{ textAlign: 'center', padding: '2rem' }}>
                    Loading item groups...
                  </td>
                </tr>
              ) : itemGroups.length === 0 ? (
                <tr>
                  <td colSpan={2} style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>
                    No item groups created yet. Use the form to create your first item group (e.g. Yarn).
                  </td>
                </tr>
              ) : (
                itemGroups.map((group) => (
                  <tr key={group.id}>
                    <td style={{ fontFamily: 'JetBrains Mono, monospace', color: 'var(--text-muted)' }}>
                      #{group.id}
                    </td>
                    <td style={{ fontWeight: 600 }}>{group.name}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
