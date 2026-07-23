import React, { useState, useEffect, useCallback } from 'react';
import { Plus, Edit2, Trash2, Save, X, CheckCircle2, AlertCircle, Truck, RefreshCw } from 'lucide-react';
import api from '../services/api';

const emptyForm = () => ({ name: '', vehicle_number: '', phone: '', gstin: '' });

export const TransporterListPage = () => {
  const [transporters, setTransporters] = useState([]);
  const [loading, setLoading]           = useState(false);
  const [search, setSearch]             = useState('');
  const [error, setError]               = useState('');
  const [success, setSuccess]           = useState('');

  // Form state
  const [showForm, setShowForm]   = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm]           = useState(emptyForm());
  const [saving, setSaving]       = useState(false);

  const load = useCallback(async (q = '') => {
    setLoading(true);
    try {
      const res = await api.get('/transporters', { params: { search: q, limit: 100 } });
      setTransporters(res.data);
    } catch { setError('Failed to load transporters.'); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  // Debounce search
  useEffect(() => {
    const t = setTimeout(() => load(search), 300);
    return () => clearTimeout(t);
  }, [search, load]);

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) { setError('Name is required.'); return; }
    setError(''); setSaving(true);
    try {
      if (editingId) {
        await api.put(`/transporters/${editingId}`, form);
        setSuccess('Transporter updated.');
      } else {
        await api.post('/transporters', form);
        setSuccess('Transporter created.');
      }
      setShowForm(false); setEditingId(null); setForm(emptyForm());
      load(search);
      setTimeout(() => setSuccess(''), 2500);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to save.');
    } finally { setSaving(false); }
  };

  const handleEdit = (t) => {
    setEditingId(t.id);
    setForm({ name: t.name, vehicle_number: t.vehicle_number || '', phone: t.phone || '', gstin: t.gstin || '' });
    setShowForm(true);
    setError('');
  };

  const handleDelete = async (id, name) => {
    if (!window.confirm(`Deactivate "${name}"? It will be hidden from new entries but existing invoices retain the reference.`)) return;
    try {
      await api.delete(`/transporters/${id}`);
      setSuccess(`"${name}" deactivated.`);
      load(search);
      setTimeout(() => setSuccess(''), 2500);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to deactivate.');
    }
  };

  const cancelForm = () => { setShowForm(false); setEditingId(null); setForm(emptyForm()); setError(''); };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Transporter Master</h1>
          <p className="page-subtitle">Manage transporters used in Credit Sale shipments for e-way bill purposes</p>
        </div>
        <button className="btn btn-primary" onClick={() => { cancelForm(); setShowForm(true); }} id="add-transporter-btn">
          <Plus size={18}/><span>Add Transporter</span>
        </button>
      </div>

      {error && (
        <div style={{ background:'rgba(239,68,68,0.15)', border:'1px solid rgba(239,68,68,0.3)', borderRadius:'8px', padding:'0.75rem 1rem', marginBottom:'1rem', color:'#f87171', display:'flex', alignItems:'center', gap:'0.5rem' }}>
          <AlertCircle size={16}/><span>{error}</span>
        </div>
      )}
      {success && (
        <div style={{ background:'rgba(16,185,129,0.15)', border:'1px solid rgba(16,185,129,0.3)', borderRadius:'8px', padding:'0.75rem 1rem', marginBottom:'1rem', color:'#34d399', display:'flex', alignItems:'center', gap:'0.5rem' }}>
          <CheckCircle2 size={16}/><span>{success}</span>
        </div>
      )}

      {/* Add/Edit Form */}
      {showForm && (
        <div className="glass-panel" style={{ padding:'1.5rem', marginBottom:'1.5rem' }}>
          <h3 style={{ fontSize:'1rem', fontWeight:600, marginBottom:'1rem', display:'flex', alignItems:'center', gap:'0.5rem' }}>
            <Truck size={16} style={{ color:'var(--accent)' }}/>
            {editingId ? 'Edit Transporter' : 'New Transporter'}
          </h3>
          <form onSubmit={handleSave} id="transporter-form">
            <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr 1fr 1fr', gap:'1rem', marginBottom:'1rem' }}>
              <div className="form-group">
                <label className="form-label">Transporter Name *</label>
                <input id="transporter-name" type="text" className="form-input" placeholder="e.g. Raj Transport"
                  value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} required />
              </div>
              <div className="form-group">
                <label className="form-label">Default Vehicle No.</label>
                <input id="transporter-vehicle" type="text" className="form-input" placeholder="e.g. GJ05 AB 1234"
                  value={form.vehicle_number} onChange={e => setForm(f => ({ ...f, vehicle_number: e.target.value }))} />
              </div>
              <div className="form-group">
                <label className="form-label">Phone</label>
                <input id="transporter-phone" type="tel" className="form-input" placeholder="Mobile number"
                  value={form.phone} onChange={e => setForm(f => ({ ...f, phone: e.target.value }))} />
              </div>
              <div className="form-group">
                <label className="form-label">GSTIN (if applicable)</label>
                <input id="transporter-gstin" type="text" className="form-input" placeholder="15-digit GSTIN"
                  value={form.gstin} onChange={e => setForm(f => ({ ...f, gstin: e.target.value.toUpperCase() }))} maxLength={15} />
              </div>
            </div>
            <div style={{ display:'flex', gap:'0.75rem' }}>
              <button type="submit" className="btn btn-primary" disabled={saving} id="save-transporter-btn">
                <Save size={16}/><span>{saving ? 'Saving…' : (editingId ? 'Update' : 'Save')}</span>
              </button>
              <button type="button" className="btn btn-secondary" onClick={cancelForm}>
                <X size={16}/><span>Cancel</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Search + Table */}
      <div className="glass-panel" style={{ padding:'1.5rem' }}>
        <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:'1rem', gap:'1rem' }}>
          <input
            type="text" className="form-input" placeholder="Search by name, vehicle, phone…"
            value={search} onChange={e => setSearch(e.target.value)}
            style={{ maxWidth:'320px' }} id="transporter-search"
          />
          <button className="btn btn-secondary btn-sm" onClick={() => load(search)}>
            <RefreshCw size={14}/>
          </button>
        </div>

        {loading ? (
          <div style={{ textAlign:'center', padding:'2rem', color:'var(--text-muted)' }}>Loading…</div>
        ) : transporters.length === 0 ? (
          <div style={{ textAlign:'center', padding:'3rem', color:'var(--text-muted)' }}>
            <Truck size={48} style={{ opacity:0.3, marginBottom:'1rem', display:'block', margin:'0 auto 1rem' }}/>
            <p>No transporters found. Add one to get started.</p>
          </div>
        ) : (
          <div className="table-container">
            <table className="custom-table" id="transporters-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Default Vehicle No.</th>
                  <th>Phone</th>
                  <th>GSTIN</th>
                  <th style={{ width:'100px' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {transporters.map(t => (
                  <tr key={t.id}>
                    <td style={{ fontWeight:600, display:'flex', alignItems:'center', gap:'0.5rem' }}>
                      <Truck size={14} style={{ color:'var(--accent)', flexShrink:0 }}/>{t.name}
                    </td>
                    <td style={{ fontFamily:'JetBrains Mono, monospace', fontSize:'0.85rem' }}>{t.vehicle_number || '—'}</td>
                    <td>{t.phone || '—'}</td>
                    <td style={{ fontFamily:'JetBrains Mono, monospace', fontSize:'0.85rem' }}>{t.gstin || '—'}</td>
                    <td>
                      <div style={{ display:'flex', gap:'0.5rem' }}>
                        <button className="clear-btn" onClick={() => handleEdit(t)} title="Edit" style={{ color:'var(--accent)' }}>
                          <Edit2 size={15}/>
                        </button>
                        <button className="clear-btn" onClick={() => handleDelete(t.id, t.name)} title="Deactivate" style={{ color:'var(--danger)' }}>
                          <Trash2 size={15}/>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
