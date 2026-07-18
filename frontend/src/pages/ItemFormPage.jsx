import React, { useState, useEffect } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { ArrowLeft, Save, AlertCircle } from 'lucide-react';
import api from '../services/api';

export const ItemFormPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const isEdit = Boolean(id);

  const [itemGroups, setItemGroups] = useState([]);
  const [formData, setFormData] = useState({
    name: '',
    group_id: '',
    unit: 'Mtrs',
    hsn_code: '',
    gst_rate: 5.0,
    opening_stock: 0,
    opening_stock_value: 0,
  });

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    fetchItemGroups();
    if (isEdit) fetchItem();
  }, [id]);

  const fetchItemGroups = async () => {
    try {
      const res = await api.get('/items/item-groups');
      setItemGroups(res.data);
      if (!formData.group_id && res.data.length > 0) {
        setFormData((prev) => ({ ...prev, group_id: res.data[0].id }));
      }
    } catch (err) {
      console.error('Fetch item groups error:', err);
    }
  };

  const fetchItem = async () => {
    try {
      const res = await api.get(`/items/${id}`);
      setFormData({
        name: res.data.name || '',
        group_id: res.data.group_id || '',
        unit: res.data.unit || 'Mtrs',
        hsn_code: res.data.hsn_code || '',
        gst_rate: res.data.gst_rate !== undefined ? res.data.gst_rate : 5.0,
        opening_stock: res.data.opening_stock || 0,
        opening_stock_value: res.data.opening_stock_value || 0,
      });
    } catch (err) {
      setError('Failed to load item details.');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      if (isEdit) {
        await api.put(`/items/${id}`, formData);
      } else {
        await api.post('/items', formData);
      }
      navigate('/items');
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to save item.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ maxWidth: '700px', margin: '0 auto' }}>
      <div className="page-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <Link to="/items" className="btn btn-secondary btn-sm">
            <ArrowLeft size={16} />
          </Link>
          <div>
            <h1 className="page-title">{isEdit ? 'Edit Item' : 'New Inventory Item'}</h1>
            <p className="page-subtitle">Item master record for sales, purchase & stock</p>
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
          <label className="form-label" htmlFor="name">Item Name *</label>
          <input
            id="name"
            type="text"
            className="form-input"
            value={formData.name}
            onChange={(e) => setFormData({ ...formData, name: e.target.value })}
            required
            placeholder="e.g. Grey Fabric 60 Cotton or Yarn 40s"
          />
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
          <div className="form-group">
            <label className="form-label" htmlFor="group_id">Item Group *</label>
            <select
              id="group_id"
              className="form-select"
              value={formData.group_id}
              onChange={(e) => setFormData({ ...formData, group_id: e.target.value })}
              required
            >
              {itemGroups.map((ig) => (
                <option key={ig.id} value={ig.id}>
                  {ig.name}
                </option>
              ))}
            </select>
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="unit">Primary Unit *</label>
            <select
              id="unit"
              className="form-select"
              value={formData.unit}
              onChange={(e) => setFormData({ ...formData, unit: e.target.value })}
              required
            >
              <option value="Mtrs">Meters (Mtrs)</option>
              <option value="Kg">Kilograms (Kg)</option>
              <option value="Bales">Bales</option>
              <option value="Nos">Numbers (Nos)</option>
            </select>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
          <div className="form-group">
            <label className="form-label" htmlFor="hsn_code">HSN Code</label>
            <input
              id="hsn_code"
              type="text"
              className="form-input"
              value={formData.hsn_code}
              onChange={(e) => setFormData({ ...formData, hsn_code: e.target.value })}
              placeholder="5208 / 5205"
            />
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="gst_rate">Default GST Rate (%) *</label>
            <select
              id="gst_rate"
              className="form-select"
              value={formData.gst_rate}
              onChange={(e) => setFormData({ ...formData, gst_rate: parseFloat(e.target.value || 0) })}
              required
            >
              <option value={0}>0% (Exempt)</option>
              <option value={5.0}>5.0% (Fabric / Yarn)</option>
              <option value={12.0}>12.0% (Made-ups)</option>
              <option value={18.0}>18.0% (Services / Synthetics)</option>
              <option value={28.0}>28.0% (Luxury)</option>
            </select>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
          <div className="form-group">
            <label className="form-label" htmlFor="opening_stock">Opening Stock Qty</label>
            <input
              id="opening_stock"
              type="number"
              step="0.01"
              className="form-input"
              value={formData.opening_stock}
              onChange={(e) => setFormData({ ...formData, opening_stock: parseFloat(e.target.value || 0) })}
            />
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="opening_stock_value">Opening Stock Value (₹)</label>
            <input
              id="opening_stock_value"
              type="number"
              step="0.01"
              className="form-input"
              value={formData.opening_stock_value}
              onChange={(e) => setFormData({ ...formData, opening_stock_value: parseFloat(e.target.value || 0) })}
            />
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '1rem', marginTop: '2rem' }}>
          <Link to="/items" className="btn btn-secondary">
            Cancel
          </Link>
          <button type="submit" className="btn btn-primary" disabled={loading} id="save-item-btn">
            <Save size={18} />
            <span>{loading ? 'Saving...' : 'Save Item'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
