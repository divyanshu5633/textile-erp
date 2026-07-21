import React, { useState, useEffect, useCallback } from 'react';
import { SearchSelect } from '../components/SearchSelect';
import { Plus, Trash2, Save, Package, CheckCircle2, AlertCircle, RefreshCw, Eye, X } from 'lucide-react';
import api from '../services/api';

const STATUS_COLORS = {
  open:      { bg: 'rgba(16,185,129,0.15)', color: '#34d399', label: 'Open' },
  partial:   { bg: 'rgba(245,158,11,0.15)', color: '#fbbf24', label: 'Partial' },
  fulfilled: { bg: 'rgba(99,102,241,0.15)', color: '#a78bfa', label: 'Fulfilled' },
  cancelled: { bg: 'rgba(239,68,68,0.15)',  color: '#f87171', label: 'Cancelled' },
};

const fmt = (n) => Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 });

export const PurchaseOrderPage = () => {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading]   = useState(false);
  const [error, setError]       = useState('');
  const [success, setSuccess]   = useState('');
  const [showForm, setShowForm] = useState(false);
  const [detailOrder, setDetailOrder] = useState(null);

  const [party, setParty]         = useState(null);
  const [orderDate, setOrderDate] = useState(new Date().toISOString().slice(0, 10));
  const [orderNo, setOrderNo]     = useState('');
  const [narration, setNarration] = useState('');
  const [lines, setLines]         = useState([{ id: 1, item: null, qty: 0, rate: 0 }]);

  const loadOrders = useCallback(async () => {
    try { const res = await api.get('/orders/purchase'); setOrders(res.data); } catch { /* ignore */ }
  }, []);

  const fetchNextOrderNo = async () => {
    try {
      const res = await api.get('/orders/next-order-no', { params: { type: 'PO' } });
      setOrderNo(res.data.next_order_no);
    } catch { setOrderNo(`PO-${Date.now().toString().slice(-4)}`); }
  };

  useEffect(() => { loadOrders(); }, [loadOrders]);

  const addLine = () => setLines(p => [...p, { id: Date.now(), item: null, qty: 0, rate: 0 }]);
  const removeLine = (i) => { if (lines.length > 1) setLines(p => p.filter((_, idx) => idx !== i)); };
  const updateLine = (i, field, val) => setLines(p => { const c = [...p]; c[i] = { ...c[i], [field]: val }; return c; });

  const resetForm = () => {
    setParty(null); setNarration('');
    setLines([{ id: 1, item: null, qty: 0, rate: 0 }]);
    fetchNextOrderNo();
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(''); setSuccess('');
    if (!party) { setError('Please select a Party/Supplier.'); return; }
    if (lines.some(l => !l.item)) { setError('All lines must have an item selected.'); return; }

    setLoading(true);
    try {
      await api.post('/orders/purchase', {
        order_no: orderNo, party_id: party.id, order_date: orderDate, narration,
        lines: lines.map(l => ({ item_id: l.item.id, qty: parseFloat(l.qty || 0), rate: parseFloat(l.rate || 0) })),
      });
      setSuccess(`Purchase Order ${orderNo} created successfully!`);
      resetForm(); setShowForm(false); loadOrders();
      setTimeout(() => setSuccess(''), 3000);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to create purchase order.');
    } finally { setLoading(false); }
  };

  const openDetail = async (id) => {
    try { const res = await api.get(`/orders/purchase/${id}`); setDetailOrder(res.data); }
    catch { setError('Failed to load order detail.'); }
  };

  const orderValue = lines.reduce((s, l) => s + parseFloat(l.qty || 0) * parseFloat(l.rate || 0), 0);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Purchase Orders</h1>
          <p className="page-subtitle">Plan & track supplier orders — no ledger posting</p>
        </div>
        <button className="btn btn-primary" onClick={() => { setShowForm(true); fetchNextOrderNo(); }} id="new-po-btn">
          <Plus size={18}/> <span>New Purchase Order</span>
        </button>
      </div>

      {error && <div style={{ background:'rgba(239,68,68,0.15)', border:'1px solid rgba(239,68,68,0.3)', borderRadius:'8px', padding:'0.75rem 1rem', marginBottom:'1rem', color:'#f87171', display:'flex', gap:'0.5rem' }}><AlertCircle size={18}/><span>{error}</span></div>}
      {success && <div style={{ background:'rgba(16,185,129,0.15)', border:'1px solid rgba(16,185,129,0.3)', borderRadius:'8px', padding:'0.75rem 1rem', marginBottom:'1rem', color:'#34d399', display:'flex', gap:'0.5rem' }}><CheckCircle2 size={18}/><span>{success}</span></div>}

      {showForm && (
        <div className="glass-panel" style={{ padding:'1.5rem', marginBottom:'1.5rem' }}>
          <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:'1.25rem' }}>
            <h3 style={{ fontSize:'1rem', fontWeight:600 }}>Create New Purchase Order</h3>
            <button className="clear-btn" onClick={() => setShowForm(false)}><X size={18}/></button>
          </div>
          <form onSubmit={handleSubmit}>
            <div style={{ display:'grid', gridTemplateColumns:'2fr 1fr 1fr', gap:'1rem', marginBottom:'1.25rem', position:'relative', zIndex:50 }}>
              <SearchSelect id="po-party-select" label="Supplier / Party *" endpoint="/accounts" queryParams={{ is_party:'true' }} value={party} onChange={setParty} placeholder="Search supplier..." required />
              <div className="form-group"><label className="form-label">Order Date *</label><input type="date" className="form-input" value={orderDate} onChange={e => setOrderDate(e.target.value)} required /></div>
              <div className="form-group"><label className="form-label">Order No *</label><input type="text" className="form-input" value={orderNo} onChange={e => setOrderNo(e.target.value)} required /></div>
            </div>

            <div className="glass-panel" style={{ padding:'1rem', marginBottom:'1rem', background:'rgba(255,255,255,0.03)' }}>
              <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:'0.75rem' }}>
                <span style={{ fontWeight:600, fontSize:'0.9rem' }}>Order Lines</span>
                <button type="button" className="btn btn-secondary btn-sm" onClick={addLine}><Plus size={14}/> Add Line</button>
              </div>
              <div className="table-container overflow-visible">
                <table className="custom-table">
                  <thead><tr><th style={{ width:'50%' }}>Item</th><th>Qty</th><th>Expected Rate (₹)</th><th>Value (₹)</th><th></th></tr></thead>
                  <tbody>
                    {lines.map((line, idx) => {
                      const val = parseFloat(line.qty || 0) * parseFloat(line.rate || 0);
                      return (
                        <tr key={line.id}>
                          <td><SearchSelect id={`po-item-${idx}`} endpoint="/items" value={line.item} onChange={v => updateLine(idx, 'item', v)} placeholder="Select item..." getOptionSubtext={o => `${o.unit} · HSN: ${o.hsn_code || 'N/A'}`} /></td>
                          <td><input type="number" step="0.01" className="form-input" value={line.qty} onChange={e => updateLine(idx, 'qty', e.target.value)} /></td>
                          <td><input type="number" step="0.01" className="form-input" value={line.rate} onChange={e => updateLine(idx, 'rate', e.target.value)} /></td>
                          <td style={{ fontFamily:'monospace', fontWeight:600 }}>₹ {fmt(val)}</td>
                          <td><button type="button" className="clear-btn" style={{ color:'var(--danger)' }} onClick={() => removeLine(idx)}><Trash2 size={15}/></button></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div style={{ textAlign:'right', marginTop:'0.75rem', fontSize:'0.875rem', color:'var(--text-muted)' }}>
                Order Value: <strong style={{ color:'var(--text-primary)', fontSize:'1rem' }}>₹ {fmt(orderValue)}</strong>
              </div>
            </div>

            <div className="form-group" style={{ marginBottom:'1rem' }}>
              <label className="form-label">Narration / Remarks</label>
              <textarea className="form-textarea" rows={2} value={narration} onChange={e => setNarration(e.target.value)} placeholder="Optional notes..." />
            </div>

            <div style={{ display:'flex', gap:'0.75rem' }}>
              <button type="submit" className="btn btn-primary" disabled={loading} id="save-po-btn"><Save size={18}/> <span>{loading ? 'Saving...' : 'Save Order'}</span></button>
              <button type="button" className="btn btn-secondary" onClick={() => setShowForm(false)}>Cancel</button>
            </div>
          </form>
        </div>
      )}

      <div className="glass-panel" style={{ padding:'1.5rem' }}>
        <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:'1rem' }}>
          <h3 style={{ fontSize:'1rem', fontWeight:600 }}>All Purchase Orders</h3>
          <button className="btn btn-secondary btn-sm" onClick={loadOrders}><RefreshCw size={15}/> Refresh</button>
        </div>
        <div className="table-container">
          <table className="custom-table">
            <thead><tr><th>Order No</th><th>Party</th><th>Date</th><th>Order Value (₹)</th><th>Status</th><th></th></tr></thead>
            <tbody>
              {orders.length === 0
                ? <tr><td colSpan={6} style={{ textAlign:'center', color:'var(--text-muted)', padding:'2rem' }}>No purchase orders yet.</td></tr>
                : orders.map(o => {
                    const s = STATUS_COLORS[o.status] || STATUS_COLORS.open;
                    return (
                      <tr key={o.id}>
                        <td style={{ fontFamily:'monospace', fontWeight:600 }}>{o.order_no}</td>
                        <td>{o.party_name}</td>
                        <td>{new Date(o.order_date).toLocaleDateString('en-IN')}</td>
                        <td style={{ fontFamily:'monospace' }}>₹ {fmt(o.order_value)}</td>
                        <td><span style={{ background:s.bg, color:s.color, padding:'0.2rem 0.6rem', borderRadius:'20px', fontSize:'0.75rem', fontWeight:600 }}>{s.label}</span></td>
                        <td><button className="btn btn-secondary btn-sm" onClick={() => openDetail(o.id)}><Eye size={14}/> View</button></td>
                      </tr>
                    );
                  })}
            </tbody>
          </table>
        </div>
      </div>

      {detailOrder && (
        <div style={{ position:'fixed', inset:0, background:'rgba(0,0,0,0.6)', zIndex:1000, display:'flex', alignItems:'center', justifyContent:'center' }} onClick={() => setDetailOrder(null)}>
          <div style={{ background:'var(--surface)', border:'1px solid var(--border)', borderRadius:'12px', padding:'1.5rem', width:'580px', maxHeight:'75vh', overflowY:'auto' }} onClick={e => e.stopPropagation()}>
            <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:'1rem' }}>
              <h3 style={{ fontWeight:700 }}>{detailOrder.order.order_no}</h3>
              <button className="clear-btn" onClick={() => setDetailOrder(null)}><X size={18}/></button>
            </div>
            <p style={{ color:'var(--text-muted)', marginBottom:'1rem' }}>Supplier: <strong>{detailOrder.order.party_name}</strong> · Date: {new Date(detailOrder.order.order_date).toLocaleDateString('en-IN')}</p>
            <table className="custom-table">
              <thead><tr><th>Item</th><th>Qty</th><th>Rate</th><th>Value</th></tr></thead>
              <tbody>
                {detailOrder.lines.map(l => (
                  <tr key={l.id}>
                    <td>{l.item_name}</td>
                    <td>{fmt(l.qty)} {l.unit}</td>
                    <td>₹ {fmt(l.rate)}</td>
                    <td style={{ fontFamily:'monospace' }}>₹ {fmt(parseFloat(l.qty) * parseFloat(l.rate))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
