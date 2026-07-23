import React, { useState, useEffect, useCallback } from 'react';
import { SearchSelect } from '../components/SearchSelect';
import { Plus, Trash2, Save, CheckCircle2, AlertCircle, Tag, RefreshCw } from 'lucide-react';
import api from '../services/api';

export const PartyRatePage = () => {
  const [party, setParty]     = useState(null);
  const [rates, setRates]     = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState('');
  const [success, setSuccess] = useState('');

  // Inline new-rate form
  const [newItem, setNewItem]   = useState(null);
  const [newRate, setNewRate]   = useState('');
  const [saving,  setSaving]   = useState(false);

  const loadRates = useCallback(async (partyId) => {
    if (!partyId) { setRates([]); return; }
    setLoading(true);
    try {
      const res = await api.get('/party-rates', { params: { account_id: partyId } });
      setRates(res.data);
    } catch {
      setError('Failed to load rates.');
    } finally {
      setLoading(false);
    }
  }, []);

  const handlePartyChange = (p) => {
    setParty(p);
    setError(''); setSuccess('');
    setNewItem(null); setNewRate('');
    if (p) loadRates(p.id);
    else setRates([]);
  };

  const handleSaveNew = async (e) => {
    e.preventDefault();
    if (!party)   { setError('Select a party first.'); return; }
    if (!newItem) { setError('Select an item.'); return; }
    const rateVal = parseFloat(newRate);
    if (isNaN(rateVal) || rateVal < 0) { setError('Enter a valid rate (≥ 0).'); return; }

    setError(''); setSaving(true);
    try {
      await api.post('/party-rates', {
        account_id: party.id,
        item_id:    newItem.id,
        rate:       rateVal,
      });
      setSuccess(`Rate saved: ${newItem.name} → ₹${rateVal.toLocaleString('en-IN', { minimumFractionDigits:2 })} / ${newItem.unit}`);
      setNewItem(null); setNewRate('');
      loadRates(party.id);
      setTimeout(() => setSuccess(''), 3000);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to save rate.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (rateId, itemName) => {
    if (!window.confirm(`Remove rate override for "${itemName}"?`)) return;
    try {
      await api.delete(`/party-rates/${rateId}`);
      setRates(prev => prev.filter(r => r.id !== rateId));
      setSuccess(`Rate for "${itemName}" removed.`);
      setTimeout(() => setSuccess(''), 2500);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to delete rate.');
    }
  };

  const handleInlineRateChange = async (rateObj, newRateStr) => {
    const val = parseFloat(newRateStr);
    if (isNaN(val) || val < 0) return;
    try {
      await api.post('/party-rates', {
        account_id: rateObj.account_id,
        item_id:    rateObj.item_id,
        rate:       val,
      });
      setRates(prev => prev.map(r => r.id === rateObj.id ? { ...r, rate: val } : r));
    } catch { /* silent on inline */ }
  };

  const fmtN = (n) => Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 });

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Party-wise Item Rate Master</h1>
          <p className="page-subtitle">
            Override the standard rate for a specific party + item combination.
            These rates auto-fill in Sale / Purchase entry when that combination is selected.
          </p>
        </div>
      </div>

      {error && (
        <div style={{ background:'rgba(239,68,68,0.15)', border:'1px solid rgba(239,68,68,0.3)', borderRadius:'8px', padding:'0.75rem 1rem', marginBottom:'1rem', color:'#f87171', fontSize:'0.875rem', display:'flex', alignItems:'center', gap:'0.5rem' }}>
          <AlertCircle size={16}/><span>{error}</span>
        </div>
      )}
      {success && (
        <div style={{ background:'rgba(16,185,129,0.15)', border:'1px solid rgba(16,185,129,0.3)', borderRadius:'8px', padding:'0.75rem 1rem', marginBottom:'1rem', color:'#34d399', fontSize:'0.875rem', display:'flex', alignItems:'center', gap:'0.5rem' }}>
          <CheckCircle2 size={16}/><span>{success}</span>
        </div>
      )}

      {/* Party Selector */}
      <div className="glass-panel" style={{ padding:'1.5rem', marginBottom:'1.5rem', position:'relative', zIndex:50 }}>
        <div style={{ maxWidth:'520px' }}>
          <SearchSelect
            id="party-rate-party-select"
            label="Select Party *"
            endpoint="/accounts"
            queryParams={{ is_party:'true' }}
            value={party}
            onChange={handlePartyChange}
            placeholder="Search party name..."
            getOptionSubtext={o => `[${o.group_name}] GST: ${o.gst_number || 'N/A'}`}
          />
        </div>
        {party && (
          <p style={{ marginTop:'0.5rem', fontSize:'0.82rem', color:'var(--text-muted)' }}>
            Showing rates configured for <strong style={{ color:'var(--text)' }}>{party.name}</strong>.
            These will auto-fill when this party is selected in a Sale or Purchase entry.
          </p>
        )}
      </div>

      {party && (
        <>
          {/* Existing rates table */}
          <div className="glass-panel" style={{ padding:'1.5rem', marginBottom:'1.5rem' }}>
            <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:'1rem' }}>
              <h3 style={{ fontSize:'1rem', fontWeight:600, display:'flex', alignItems:'center', gap:'0.5rem' }}>
                <Tag size={16} style={{ color:'var(--accent)' }}/>
                Rate Overrides for {party.name}
              </h3>
              <button className="btn btn-secondary btn-sm" onClick={() => loadRates(party.id)} title="Refresh">
                <RefreshCw size={14}/>
              </button>
            </div>

            {loading ? (
              <div style={{ textAlign:'center', padding:'2rem', color:'var(--text-muted)' }}>Loading rates…</div>
            ) : rates.length === 0 ? (
              <div style={{ textAlign:'center', padding:'2rem', color:'var(--text-muted)', fontSize:'0.9rem' }}>
                No rate overrides set for this party yet. Add one below.
              </div>
            ) : (
              <div className="table-container">
                <table className="custom-table" id="party-rates-table">
                  <thead>
                    <tr>
                      <th>Item</th>
                      <th>Unit</th>
                      <th style={{ width:'180px' }}>Rate (₹)</th>
                      <th style={{ width:'80px' }}>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rates.map(r => (
                      <tr key={r.id}>
                        <td style={{ fontWeight:500 }}>{r.item_name}</td>
                        <td style={{ color:'var(--text-muted)', fontSize:'0.85rem' }}>{r.unit}</td>
                        <td>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            className="form-input"
                            defaultValue={r.rate}
                            id={`rate-input-${r.id}`}
                            onBlur={e => handleInlineRateChange(r, e.target.value)}
                            style={{ fontFamily:'JetBrains Mono, monospace' }}
                          />
                        </td>
                        <td>
                          <button
                            className="clear-btn"
                            style={{ color:'var(--danger)' }}
                            onClick={() => handleDelete(r.id, r.item_name)}
                            title="Remove rate override"
                          >
                            <Trash2 size={15}/>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Add new rate */}
          <div className="glass-panel" style={{ padding:'1.5rem' }}>
            <h3 style={{ fontSize:'1rem', fontWeight:600, marginBottom:'1rem', display:'flex', alignItems:'center', gap:'0.5rem' }}>
              <Plus size={16} style={{ color:'var(--accent)' }}/>
              Add / Update Rate Override
            </h3>
            <form onSubmit={handleSaveNew} id="add-party-rate-form">
              <div style={{ display:'grid', gridTemplateColumns:'1fr 200px auto', gap:'1rem', alignItems:'flex-end', position:'relative', zIndex:10 }}>
                <SearchSelect
                  id="party-rate-item-select"
                  label="Item *"
                  endpoint="/items"
                  value={newItem}
                  onChange={setNewItem}
                  placeholder="Search item..."
                  getOptionSubtext={o => `Unit: ${o.unit} · HSN: ${o.hsn_code || 'N/A'}`}
                />
                <div className="form-group">
                  <label className="form-label">Rate (₹ / {newItem?.unit || 'unit'}) *</label>
                  <input
                    id="new-rate-input"
                    type="number"
                    step="0.01"
                    min="0"
                    className="form-input"
                    value={newRate}
                    onChange={e => setNewRate(e.target.value)}
                    placeholder="0.00"
                    required
                  />
                </div>
                <div className="form-group">
                  <label className="form-label" style={{ opacity:0 }}>Save</label>
                  <button
                    id="save-party-rate-btn"
                    type="submit"
                    className="btn btn-primary"
                    disabled={saving}
                    style={{ width:'100%' }}
                  >
                    <Save size={16}/>
                    <span>{saving ? 'Saving…' : 'Save Rate'}</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </>
      )}
    </div>
  );
};
