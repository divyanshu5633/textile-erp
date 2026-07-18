import React, { useState, useEffect } from 'react';
import { Layers, Plus, Trash2, Save, AlertCircle, CheckCircle2 } from 'lucide-react';
import api from '../services/api';

export const ConsumptionRatioPage = () => {
  const [items, setItems] = useState([]);
  const [selectedFinishedId, setSelectedFinishedId] = useState('');
  const [ratios, setRatios] = useState([]);
  
  const [rawItemId, setRawItemId] = useState('');
  const [qtyPerUnit, setQtyPerUnit] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    fetchItems();
  }, []);

  useEffect(() => {
    if (selectedFinishedId) {
      fetchRatios(selectedFinishedId);
    } else {
      setRatios([]);
    }
  }, [selectedFinishedId]);

  const fetchItems = async () => {
    try {
      const res = await api.get('/items?limit=100');
      setItems(res.data);
      if (res.data.length > 0) {
        setSelectedFinishedId(String(res.data[0].id));
      }
    } catch (err) {
      console.error(err);
    }
  };

  const fetchRatios = async (finishedId) => {
    try {
      const res = await api.get('/inventory/consumption-ratios', {
        params: { finished_item_id: finishedId },
      });
      setRatios(res.data);
    } catch (err) {
      console.error(err);
    }
  };

  const handleAddRatio = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (!selectedFinishedId || !rawItemId || !qtyPerUnit || parseFloat(qtyPerUnit) <= 0) {
      setError('Please select a raw item and enter a valid positive quantity per unit.');
      return;
    }

    if (Number(selectedFinishedId) === Number(rawItemId)) {
      setError('Finished item and raw item cannot be the same item.');
      return;
    }

    setLoading(true);
    try {
      await api.post('/inventory/consumption-ratios', {
        finished_item_id: Number(selectedFinishedId),
        raw_item_id: Number(rawItemId),
        qty_per_unit: parseFloat(qtyPerUnit),
      });

      setSuccess('BOM Consumption ratio saved!');
      setQtyPerUnit('');
      setRawItemId('');
      fetchRatios(selectedFinishedId);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to save consumption ratio.');
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteRatio = async (ratioId) => {
    try {
      await api.delete(`/inventory/consumption-ratios/${ratioId}`);
      fetchRatios(selectedFinishedId);
    } catch (err) {
      console.error(err);
    }
  };

  const selectedFinishedItem = items.find((i) => String(i.id) === String(selectedFinishedId));
  const availableRawItems = items.filter((i) => String(i.id) !== String(selectedFinishedId));

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Item Consumption Ratio (BOM Master)</h1>
          <p className="page-subtitle">Define raw material requirements per 1 unit of finished fabric/item</p>
        </div>
      </div>

      {error && (
        <div style={{ background: 'rgba(239, 68, 68, 0.15)', border: '1px solid rgba(239, 68, 68, 0.3)', padding: '0.75rem 1rem', borderRadius: '8px', color: '#f87171', marginBottom: '1.5rem', display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div style={{ background: 'rgba(16, 185, 129, 0.15)', border: '1px solid rgba(16, 185, 129, 0.3)', padding: '0.75rem 1rem', borderRadius: '8px', color: '#34d399', marginBottom: '1.5rem', display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
          <CheckCircle2 size={18} />
          <span>{success}</span>
        </div>
      )}

      {/* Select Finished Item Header */}
      <div className="glass-panel" style={{ padding: '1.5rem', marginBottom: '1.5rem' }}>
        <div className="form-group" style={{ marginBottom: 0 }}>
          <label className="form-label" htmlFor="finished-item-select" style={{ fontSize: '1rem', fontWeight: 600 }}>
            Select Finished Item (Goods Being Produced):
          </label>
          <select
            id="finished-item-select"
            className="form-select"
            style={{ fontSize: '1.05rem', padding: '0.6rem 0.85rem' }}
            value={selectedFinishedId}
            onChange={(e) => setSelectedFinishedId(e.target.value)}
          >
            {items.map((it) => (
              <option key={it.id} value={it.id}>
                {it.name} ({it.group_name}) — Unit: {it.unit}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '1.5rem' }}>
        {/* Add Ratio Form */}
        <form onSubmit={handleAddRatio} className="glass-panel" style={{ padding: '1.5rem' }}>
          <h3 style={{ fontSize: '1.1rem', fontWeight: 600, marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Plus size={18} style={{ color: 'var(--accent-primary)' }} />
            <span>Add Raw Component</span>
          </h3>

          <div className="form-group">
            <label className="form-label">Raw Material Required *</label>
            <select
              className="form-select"
              value={rawItemId}
              onChange={(e) => setRawItemId(e.target.value)}
              required
            >
              <option value="">-- Select Raw Item --</option>
              {availableRawItems.map((ri) => (
                <option key={ri.id} value={ri.id}>
                  {ri.name} ({ri.unit})
                </option>
              ))}
            </select>
          </div>

          <div className="form-group">
            <label className="form-label">
              Qty Required per 1 {selectedFinishedItem ? selectedFinishedItem.unit : 'unit'} *
            </label>
            <input
              type="number"
              step="0.0001"
              className="form-input"
              value={qtyPerUnit}
              onChange={(e) => setQtyPerUnit(e.target.value)}
              placeholder="e.g. 0.3 (0.3 Kg per Meter)"
              required
            />
          </div>

          <button type="submit" className="btn btn-primary" style={{ width: '100%' }} disabled={loading}>
            <Save size={16} />
            <span>{loading ? 'Saving...' : 'Add to BOM'}</span>
          </button>
        </form>

        {/* Defined Ratios Table */}
        <div className="glass-panel" style={{ overflow: 'hidden' }}>
          <div style={{ padding: '1rem', background: 'rgba(99, 102, 241, 0.1)', borderBottom: '1px solid var(--border-color)' }}>
            <h3 style={{ fontSize: '1.1rem', fontWeight: 600 }}>
              BOM Recipe for {selectedFinishedItem?.name || 'Finished Item'}
            </h3>
            <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
              1 {selectedFinishedItem?.unit || 'unit'} of finished goods consumes the following raw materials:
            </p>
          </div>

          <table className="custom-table">
            <thead>
              <tr>
                <th>Raw Material</th>
                <th>Consumption Rate</th>
                <th>Raw Unit</th>
                <th style={{ textAlign: 'center', width: '80px' }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {ratios.length === 0 ? (
                <tr>
                  <td colSpan={4} style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                    No consumption ratio defined yet for this item. Add raw components using the form on the left.
                  </td>
                </tr>
              ) : (
                ratios.map((r) => (
                  <tr key={r.id}>
                    <td style={{ fontWeight: 600 }}>{r.raw_item_name}</td>
                    <td style={{ fontFamily: 'JetBrains Mono, monospace', fontWeight: 700, color: 'var(--accent-primary)' }}>
                      {r.qty_per_unit} {r.raw_unit}
                    </td>
                    <td><span className="badge badge-info">{r.raw_unit}</span></td>
                    <td style={{ textAlign: 'center' }}>
                      <button
                        type="button"
                        onClick={() => handleDeleteRatio(r.id)}
                        className="btn btn-danger btn-sm"
                        style={{ padding: '0.2rem 0.5rem' }}
                      >
                        <Trash2 size={14} />
                      </button>
                    </td>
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
