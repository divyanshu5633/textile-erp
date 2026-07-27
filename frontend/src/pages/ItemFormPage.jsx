import React, { useState, useEffect } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { ArrowLeft, Save, AlertCircle } from 'lucide-react';
import { SearchSelect } from '../components/SearchSelect';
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
  e.preventDefault();
  if (nextId) focusById(nextId);
  else if (submitFn) submitFn();
};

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
    if (e && e.preventDefault) e.preventDefault();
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
            <p className="page-subtitle">
              Item master record for sales, purchase &amp; stock
              <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginLeft: '0.75rem' }}>
                — <kbd style={{ background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.15)', borderRadius: '3px', padding: '1px 5px', fontFamily: 'monospace' }}>Enter</kbd> to advance · last field saves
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
        {/* 1. Item Name */}
        <div className="form-group">
          <label className="form-label" htmlFor="item-name">Item Name *</label>
          <input
            id="item-name"
            type="text"
            className="form-input"
            value={formData.name}
            onChange={(e) => setFormData({ ...formData, name: e.target.value })}
            onKeyDown={onEnter('item-group-id')}
            required
            placeholder="e.g. Grey Fabric 60 Cotton or Yarn 40s"
            autoFocus
          />
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
          {/* 2. Item Group (with inline creation) */}
          <SearchSelect
            id="item-group-id"
            label="Item Group *"
            endpoint="/items/item-groups"
            createEndpoint="/items/item-groups"
            createEntityName="Item Group"
            allowCreate
            value={itemGroups.find(ig => String(ig.id) === String(formData.group_id)) || (formData.group_id ? { id: formData.group_id, name: '' } : null)}
            onChange={(ig) => setFormData({ ...formData, group_id: ig ? ig.id : '' })}
            onAfterSelect={() => focusById('item-unit')}
            placeholder="Select or type to create Item Group..."
            required
          />

          {/* 3. Unit */}
          <div className="form-group">
            <label className="form-label" htmlFor="item-unit">Primary Unit *</label>
            <select
              id="item-unit"
              className="form-select"
              value={formData.unit}
              onChange={(e) => setFormData({ ...formData, unit: e.target.value })}
              onKeyDown={onEnter('item-hsn-code')}
              required
            >
              <option value="Mtrs">Meters (Mtrs)</option>
              <option value="Kg">Kilograms (Kg)</option>
              <option value="Pcs">Pieces (Pcs)</option>
              <option value="Bags">Bags</option>
              <option value="Ltr">Liters (Ltr)</option>
              <option value="Dozen">Dozen</option>
              <option value="Box">Box</option>
              <option value="Bundle">Bundle</option>
              <option value="Rolls">Rolls</option>
              <option value="Nos">Numbers (Nos)</option>
            </select>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
          {/* 4. HSN Code */}
          <div className="form-group">
            <label className="form-label" htmlFor="item-hsn-code">HSN Code</label>
            <input
              id="item-hsn-code"
              type="text"
              className="form-input"
              value={formData.hsn_code}
              onChange={(e) => setFormData({ ...formData, hsn_code: e.target.value })}
              onKeyDown={onEnter('item-gst-rate')}
              placeholder="5208 / 5205"
            />
          </div>

          {/* 5. GST Rate */}
          <div className="form-group">
            <label className="form-label" htmlFor="item-gst-rate">Default GST Rate (%) *</label>
            <select
              id="item-gst-rate"
              className="form-select"
              value={formData.gst_rate}
              onChange={(e) => setFormData({ ...formData, gst_rate: parseFloat(e.target.value || 0) })}
              onKeyDown={onEnter('item-opening-stock')}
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
          {/* 6. Opening Stock */}
          <div className="form-group">
            <label className="form-label" htmlFor="item-opening-stock">Opening Stock Qty</label>
            <input
              id="item-opening-stock"
              type="number"
              step="0.01"
              className="form-input"
              value={formData.opening_stock}
              onChange={(e) => setFormData({ ...formData, opening_stock: parseFloat(e.target.value || 0) })}
              onKeyDown={onEnter('item-opening-stock-value')}
            />
          </div>

          {/* 7. Opening Stock Value — Enter submits */}
          <div className="form-group">
            <label className="form-label" htmlFor="item-opening-stock-value">
              Opening Stock Value (₹)
              <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginLeft: '0.5rem' }}>(Enter to save)</span>
            </label>
            <input
              id="item-opening-stock-value"
              type="number"
              step="0.01"
              className="form-input"
              value={formData.opening_stock_value}
              onChange={(e) => setFormData({ ...formData, opening_stock_value: parseFloat(e.target.value || 0) })}
              onKeyDown={onEnter(null, handleSubmit)}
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
