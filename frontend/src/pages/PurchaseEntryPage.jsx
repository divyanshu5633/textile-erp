import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { SearchSelect } from '../components/SearchSelect';
import { Plus, Trash2, Save, ShoppingCart, CheckCircle2, AlertCircle, Tag } from 'lucide-react';
import api from '../services/api';

// ── Keyboard navigation helpers ──────────────────────────────────────────────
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
  if (e.target.tagName === 'TEXTAREA' && !e.ctrlKey && !e.metaKey) return;
  e.preventDefault();
  if (nextId) focusById(nextId);
  else if (submitFn) submitFn();
};

// ── emptyLine factory ────────────────────────────────────────────────────────
const emptyLine = () => ({
  id: Date.now() + Math.random(),
  item: null,
  qty: 100,
  rate: 0,
  discount_pct: 0,
  discount_amt: 0,
  freight: 0,
  tcs_rate: 0,
  sgst_rate: 2.5,
  cgst_rate: 2.5,
  igst_rate: 0,
  _rateOverridden: false,
});

const computeLineAmt = (line) => {
  const qty     = parseFloat(line.qty          || 0);
  const rate    = parseFloat(line.rate         || 0);
  const discPct = parseFloat(line.discount_pct || 0);
  const discAmt = parseFloat(line.discount_amt || 0);
  const freight = parseFloat(line.freight      || 0);
  const base    = qty * rate;
  return Math.max(0, base * (1 - discPct / 100) - discAmt + freight);
};

export const PurchaseEntryPage = () => {
  const navigate = useNavigate();

  const [party, setParty]                 = useState(null);
  const [purchaseOrder, setPurchaseOrder] = useState(null);
  const [purchaseOrders, setPurchaseOrders] = useState([]);
  const [entryDate, setEntryDate]         = useState(new Date().toISOString().slice(0, 10));
  const [voucherNo, setVoucherNo]         = useState('');
  const [narration, setNarration]         = useState('');

  const [billType, setBillType] = useState('Input Goods');

  const [lines, setLines] = useState([emptyLine()]);

  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState('');
  const [success, setSuccess] = useState(null);

  const fetchNextVoucherNo = async () => {
    try {
      const res = await api.get('/transactions/next-voucher-no', { params: { voucher_type: 'Purchase' } });
      if (res.data?.next_voucher_no) setVoucherNo(res.data.next_voucher_no);
    } catch {
      setVoucherNo(`PUR-${Date.now().toString().slice(-4)}`);
    }
  };

  useEffect(() => { fetchNextVoucherNo(); }, []);

  const loadPurchaseOrders = async (partyId) => {
    if (!partyId) { setPurchaseOrders([]); return; }
    try {
      const res = await api.get('/orders/purchase', { params: { party_id: partyId } });
      setPurchaseOrders(res.data.filter(o => o.status === 'open' || o.status === 'partial'));
    } catch { setPurchaseOrders([]); }
  };

  const handlePartyChange = (p) => {
    setParty(p);
    setPurchaseOrder(null);
    if (p) { loadPurchaseOrders(p.id); }
    else setPurchaseOrders([]);
    setLines(prev => prev.map(l => ({ ...l, _rateOverridden: false })));
  };

  const handleOrderChange = async (orderId) => {
    const found = purchaseOrders.find(o => String(o.id) === String(orderId));
    setPurchaseOrder(found || null);
    if (found) {
      try {
        const res = await api.get(`/orders/purchase/${found.id}`);
        const pendingLines = (res.data.lines || [])
          .filter(l => parseFloat(l.pending_qty !== undefined ? l.pending_qty : l.qty || 0) > 0)
          .map((l, i) => {
            const gstRate  = l.gst_rate !== undefined ? parseFloat(l.gst_rate) : 5.0;
            const halfRate = Math.round((gstRate / 2) * 100) / 100;
            return {
              ...emptyLine(),
              id:        Date.now() + i,
              item:      { id: l.item_id, name: l.item_name, unit: l.unit, hsn_code: l.hsn_code, gst_rate: l.gst_rate },
              qty:       parseFloat(l.pending_qty !== undefined ? l.pending_qty : l.qty || 0),
              rate:      parseFloat(l.rate || 0),
              sgst_rate: halfRate,
              cgst_rate: halfRate,
              igst_rate: 0,
            };
          });
        if (pendingLines.length > 0) setLines(pendingLines);
      } catch { /* ignore */ }
    }
  };

  const fetchPartyRate = async (partyId, itemId, lineIndex) => {
    if (!partyId || !itemId) return;
    try {
      const res = await api.get('/party-rates/lookup', { params: { account_id: partyId, item_id: itemId } });
      if (res.data?.found) {
        setLines(prev => {
          const copy = [...prev];
          copy[lineIndex] = { ...copy[lineIndex], rate: res.data.rate, _rateOverridden: true };
          return copy;
        });
      }
    } catch { /* no override */ }
  };

  const addLine = () => setLines(prev => [...prev, emptyLine()]);

  const removeLine = (index) => {
    if (lines.length > 1) setLines(prev => prev.filter((_, i) => i !== index));
  };

  const updateLine = (index, field, val) => {
    setLines(prev => {
      const copy = [...prev];
      if (field === 'item' && val && typeof val === 'object') {
        const gstRate  = val.gst_rate !== undefined ? parseFloat(val.gst_rate) : 5.0;
        const halfRate = Math.round((gstRate / 2) * 100) / 100;
        copy[index] = { ...copy[index], item: val, sgst_rate: halfRate, cgst_rate: halfRate, igst_rate: 0, _rateOverridden: false };
        if (party?.id) setTimeout(() => fetchPartyRate(party.id, val.id, index), 0);
      } else {
        copy[index] = { ...copy[index], [field]: val };
        if (field === 'rate') copy[index]._rateOverridden = false;
      }
      return copy;
    });
  };

  // Grid last column: CGST → next row or narration (no auto-add)
  const handleGridCgstEnter = (idx) => (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (idx < lines.length - 1) {
      // Move to the next existing row
      focusById(`pur-item-select-${idx + 1}`);
    } else {
      // Last row — jump to narration so user can confirm and save
      focusById('pur-narration');
    }
  };

  // Compute live totals
  let subtotal = 0, totalSGST = 0, totalCGST = 0, totalIGST = 0, totalTCS = 0;
  lines.forEach(line => {
    const taxable = computeLineAmt(line);
    const sgst    = taxable * (parseFloat(line.sgst_rate || 0) / 100);
    const cgst    = taxable * (parseFloat(line.cgst_rate || 0) / 100);
    const igst    = taxable * (parseFloat(line.igst_rate || 0) / 100);
    const gst     = sgst + cgst + igst;
    const tcs     = (taxable + gst) * (parseFloat(line.tcs_rate || 0) / 100);
    subtotal  += taxable;
    totalSGST += sgst;
    totalCGST += cgst;
    totalIGST += igst;
    totalTCS  += tcs;
  });
  const grandTotal = subtotal + totalSGST + totalCGST + totalIGST + totalTCS;

  const handleSubmit = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    setError(''); setSuccess(null);
    if (!party) { setError('Please select a Party (supplier) from the master list.'); return; }
    if (lines.some(l => !l.item)) { setError('Every line must have an Item selected from the Item Master.'); return; }

    setLoading(true);
    try {
      const payload = {
        entry_date:        entryDate,
        voucher_no:        voucherNo,
        narration:         narration || `Credit purchase from ${party.name}`,
        party_id:          party.id,
        purchase_order_id: purchaseOrder ? purchaseOrder.id : null,
        bill_type:         billType,
        lines: lines.map(l => ({
          item_id:      l.item.id,
          qty:          parseFloat(l.qty          || 0),
          rate:         parseFloat(l.rate         || 0),
          discount_pct: parseFloat(l.discount_pct || 0),
          discount_amt: parseFloat(l.discount_amt || 0),
          freight:      parseFloat(l.freight      || 0),
          tcs_rate:     parseFloat(l.tcs_rate     || 0),
          sgst_rate:    parseFloat(l.sgst_rate    || 0),
          cgst_rate:    parseFloat(l.cgst_rate    || 0),
          igst_rate:    parseFloat(l.igst_rate    || 0),
        })),
      };

      const res = await api.post('/transactions/purchase', payload);
      setSuccess(`Credit Purchase saved & posted! Journal Entry #${res.data.journal_entry_id}`);

      setTimeout(() => {
        setLines([emptyLine()]);
        setParty(null); setPurchaseOrder(null); setNarration('');
        setBillType('Input Goods');
        fetchNextVoucherNo(); setSuccess(null);
        focusById('purchase-party-select', 50);
      }, 1500);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to save purchase entry.');
    } finally {
      setLoading(false);
    }
  };

  const fmtN = (n) => Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 });

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Credit Purchase Entry</h1>
          <p className="page-subtitle">Post yarn / chemical purchase into ledger &amp; inventory</p>
        </div>
        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
          <kbd style={{ background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.15)', borderRadius: '4px', padding: '2px 6px', fontFamily: 'monospace' }}>Enter</kbd>
          <span>to advance fields</span>
        </div>
      </div>

      {error && (
        <div style={{ background:'rgba(239,68,68,0.15)', border:'1px solid rgba(239,68,68,0.3)', borderRadius:'8px', padding:'0.75rem 1rem', marginBottom:'1.5rem', color:'#f87171', fontSize:'0.875rem', display:'flex', alignItems:'center', gap:'0.5rem' }}>
          <AlertCircle size={18}/><span>{error}</span>
        </div>
      )}
      {success && (
        <div style={{ background:'rgba(16,185,129,0.15)', border:'1px solid rgba(16,185,129,0.3)', borderRadius:'8px', padding:'0.75rem 1rem', marginBottom:'1.5rem', color:'#34d399', fontSize:'0.875rem', display:'flex', alignItems:'center', gap:'0.5rem' }}>
          <CheckCircle2 size={18}/><span>{success}</span>
        </div>
      )}

      <form onSubmit={handleSubmit}>
        {/* Header */}
        <div className="glass-panel" style={{ padding:'1.5rem', marginBottom:'1.5rem', position:'relative', zIndex:50 }}>
          <div className="form-grid-3">
            {/* 1. Party */}
            <SearchSelect
              id="purchase-party-select"
              label="Supplier / Party (Sundry Creditor) *"
              endpoint="/accounts"
              queryParams={{ is_party:'true' }}
              value={party}
              onChange={handlePartyChange}
              onAfterSelect={() => focusById(party ? 'pur-order-select' : 'pur-entry-date')}
              placeholder="Type supplier name..."
              getOptionSubtext={opt => `[${opt.group_name}] GST: ${opt.gst_number || 'N/A'} • Phone: ${opt.phone || 'N/A'}`}
              required
            />
            {/* 2. Purchase Order (conditional) */}
            {party && (
              <div className="form-group">
                <label className="form-label">Link Purchase Order (Optional)</label>
                <select
                  id="pur-order-select"
                  className="form-input"
                  value={purchaseOrder?.id || ''}
                  onChange={e => handleOrderChange(e.target.value)}
                  onKeyDown={onEnter('pur-entry-date')}
                >
                  <option value="">-- No Purchase Order --</option>
                  {purchaseOrders.map(o => (
                    <option key={o.id} value={o.id}>
                      {o.order_no} ({new Date(o.order_date).toLocaleDateString('en-IN')}) — {o.status.toUpperCase()} ({o.total_pending_qty || 0} pending)
                    </option>
                  ))}
                </select>
              </div>
            )}
            {/* 3. Date */}
            <div className="form-group">
              <label className="form-label" htmlFor="pur-entry-date">Invoice / Entry Date *</label>
              <input
                id="pur-entry-date"
                type="date"
                className="form-input"
                value={entryDate}
                onChange={e => setEntryDate(e.target.value)}
                onKeyDown={onEnter('pur-voucher-no')}
                required
              />
            </div>
            {/* 4. Voucher No */}
            <div className="form-group">
              <label className="form-label" htmlFor="pur-voucher-no">Bill / Voucher No *</label>
              <input
                id="pur-voucher-no"
                type="text"
                className="form-input"
                value={voucherNo}
                onChange={e => setVoucherNo(e.target.value)}
                onKeyDown={onEnter('pur-bill-type')}
                required
              />
            </div>
            {/* 5. Bill Type */}
            <div className="form-group">
              <label className="form-label" htmlFor="pur-bill-type">Bill Type *</label>
              <select
                id="pur-bill-type"
                className="form-input"
                value={billType}
                onChange={e => setBillType(e.target.value)}
                onKeyDown={onEnter('pur-item-select-0')}
                style={{
                  borderColor: billType === 'Capital Goods' ? 'rgba(167,139,250,0.6)' : undefined,
                  background:  billType === 'Capital Goods' ? 'rgba(167,139,250,0.06)' : undefined,
                  color:       billType === 'Capital Goods' ? '#a78bfa' : undefined,
                }}
              >
                <option value="Input Goods">Input Goods</option>
                <option value="Capital Goods">Capital Goods</option>
              </select>
              {billType === 'Capital Goods' && (
                <div style={{ fontSize:'0.72rem', color:'#a78bfa', marginTop:'3px' }}>
                  ⚠ GST input credit treatment may differ — confirm with your CA
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Line Items Table */}
        <div className="glass-panel" style={{ padding:'1.5rem', marginBottom:'1.5rem' }}>
          <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:'1rem' }}>
            <h3 style={{ fontSize:'1rem', fontWeight:600 }}>Purchase Items</h3>
            <button type="button" onClick={addLine} className="btn btn-secondary btn-sm" id="add-line-btn">
              <Plus size={16}/><span>Add Line</span>
            </button>
          </div>
          <div className="table-container">
            <table className="custom-table responsive-table" id="purchase-lines-table" style={{ borderCollapse:'collapse', width:'100%' }}>
              <thead>
                <tr style={{ background:'rgba(0,0,0,0.2)', fontSize:'0.75rem', textTransform:'uppercase', letterSpacing:'0.04em' }}>
                  <th style={{ width:'20%', textAlign:'left', padding:'0.65rem 0.75rem' }}>Item</th>
                  <th style={{ width:'5%', textAlign:'center', padding:'0.65rem 0.5rem' }}>Unit</th>
                  <th style={{ width:'7%', textAlign:'right', padding:'0.65rem 0.5rem' }}>Qty</th>
                  <th style={{ width:'8%', textAlign:'right', padding:'0.65rem 0.5rem' }}>Rate (₹)</th>
                  <th style={{ width:'6%', textAlign:'right', padding:'0.65rem 0.5rem' }}>Disc %</th>
                  <th style={{ width:'7%', textAlign:'right', padding:'0.65rem 0.5rem' }}>Disc Amt</th>
                  <th style={{ width:'7%', textAlign:'right', padding:'0.65rem 0.5rem' }}>Freight</th>
                  <th style={{ width:'5%', textAlign:'right', padding:'0.65rem 0.5rem' }}>TCS %</th>
                  <th style={{ width:'5%', textAlign:'right', padding:'0.65rem 0.5rem' }}>SGST %</th>
                  <th style={{ width:'5%', textAlign:'right', padding:'0.65rem 0.5rem' }}>CGST %</th>
                  <th style={{ width:'10%', textAlign:'right', padding:'0.65rem 0.75rem', color:'var(--accent-primary)' }}>Taxable (₹)</th>
                  <th style={{ width:'2%', padding:'0.65rem 0.25rem' }}></th>
                </tr>
              </thead>
              <tbody>
                {lines.map((line, idx) => {
                  const taxable = computeLineAmt(line);
                  const inputStyle = { textAlign:'right', padding:'0.4rem 0.5rem', fontSize:'0.82rem' };
                  return (
                    <tr key={line.id} style={{ borderBottom:'1px solid rgba(255,255,255,0.05)' }}>
                      {/* Item */}
                      <td className="td-item" data-label="Item" style={{ padding:'0.25rem 0.5rem', verticalAlign:'middle' }}>
                        <SearchSelect
                          id={`pur-item-select-${idx}`}
                          endpoint="/items"
                          value={line.item}
                          onChange={itemObj => updateLine(idx, 'item', itemObj)}
                          onAfterSelect={() => focusById(`pur-qty-${idx}`)}
                          placeholder="Search item..."
                          getOptionSubtext={opt => `${opt.unit} • HSN: ${opt.hsn_code || 'N/A'}`}
                        />
                      </td>
                      {/* Unit badge */}
                      <td className="td-unit" data-label="Unit" style={{ padding:'0.25rem 0.25rem', textAlign:'center', verticalAlign:'middle' }}>
                        {line.item?.unit
                          ? <span style={{ display:'inline-block', fontSize:'0.7rem', fontWeight:600, padding:'2px 6px', borderRadius:'4px', background:'rgba(99,102,241,0.15)', color:'#a5b4fc', whiteSpace:'nowrap' }}>{line.item.unit}</span>
                          : <span style={{ color:'var(--text-muted)', fontSize:'0.75rem' }}>—</span>}
                      </td>
                      {/* Qty */}
                      <td className="td-qty" data-label="Qty" style={{ padding:'0.25rem 0.25rem', verticalAlign:'middle' }}>
                        <input
                          id={`pur-qty-${idx}`}
                          type="number" step="0.01" min="0" className="form-input"
                          style={inputStyle}
                          placeholder="0"
                          value={line.qty}
                          onChange={e => updateLine(idx, 'qty', e.target.value)}
                          onKeyDown={onEnter(`pur-rate-${idx}`)}
                          required
                        />
                      </td>
                      {/* Rate */}
                      <td className="td-rate" data-label="Rate (₹)" style={{ padding:'0.25rem 0.25rem', verticalAlign:'middle', position:'relative' }}>
                        <input
                          id={`pur-rate-${idx}`}
                          type="number" step="0.01" min="0" className="form-input"
                          style={line._rateOverridden
                            ? { ...inputStyle, borderColor:'#34d399', background:'rgba(16,185,129,0.08)' }
                            : inputStyle}
                          placeholder="0.00"
                          value={line.rate}
                          onChange={e => updateLine(idx, 'rate', e.target.value)}
                          onKeyDown={onEnter(`pur-disc-pct-${idx}`)}
                          required
                        />
                        {line._rateOverridden && (
                          <Tag size={10} style={{ position:'absolute', top:'50%', right:'8px', transform:'translateY(-50%)', color:'#34d399', pointerEvents:'none' }} />
                        )}
                      </td>
                      {/* Disc % */}
                      <td className="td-disc-pct" data-label="Disc %" style={{ padding:'0.25rem 0.25rem', verticalAlign:'middle' }}>
                        <input
                          id={`pur-disc-pct-${idx}`}
                          type="number" step="0.01" min="0" max="100" className="form-input"
                          style={inputStyle}
                          placeholder="0"
                          value={line.discount_pct}
                          onChange={e => updateLine(idx, 'discount_pct', e.target.value)}
                          onKeyDown={onEnter(`pur-disc-amt-${idx}`)}
                        />
                      </td>
                      {/* Disc Amt */}
                      <td className="td-disc-amt" data-label="Disc Amt" style={{ padding:'0.25rem 0.25rem', verticalAlign:'middle' }}>
                        <input
                          id={`pur-disc-amt-${idx}`}
                          type="number" step="0.01" min="0" className="form-input"
                          style={inputStyle}
                          placeholder="0.00"
                          value={line.discount_amt}
                          onChange={e => updateLine(idx, 'discount_amt', e.target.value)}
                          onKeyDown={onEnter(`pur-freight-${idx}`)}
                        />
                      </td>
                      {/* Freight */}
                      <td className="td-freight" data-label="Freight" style={{ padding:'0.25rem 0.25rem', verticalAlign:'middle' }}>
                        <input
                          id={`pur-freight-${idx}`}
                          type="number" step="0.01" min="0" className="form-input"
                          style={inputStyle}
                          placeholder="0.00"
                          value={line.freight}
                          onChange={e => updateLine(idx, 'freight', e.target.value)}
                          onKeyDown={onEnter(`pur-tcs-${idx}`)}
                        />
                      </td>
                      {/* TCS % */}
                      <td className="td-tcs" data-label="TCS %" style={{ padding:'0.25rem 0.25rem', verticalAlign:'middle' }}>
                        <input
                          id={`pur-tcs-${idx}`}
                          type="number" step="0.01" min="0" className="form-input"
                          style={inputStyle}
                          placeholder="0"
                          value={line.tcs_rate}
                          onChange={e => updateLine(idx, 'tcs_rate', e.target.value)}
                          onKeyDown={onEnter(`pur-sgst-${idx}`)}
                        />
                      </td>
                      {/* SGST % */}
                      <td className="td-sgst" data-label="SGST %" style={{ padding:'0.25rem 0.25rem', verticalAlign:'middle' }}>
                        <input
                          id={`pur-sgst-${idx}`}
                          type="number" step="0.1" min="0" className="form-input"
                          style={inputStyle}
                          placeholder="0"
                          value={line.sgst_rate}
                          onChange={e => updateLine(idx, 'sgst_rate', e.target.value)}
                          onKeyDown={onEnter(`pur-cgst-${idx}`)}
                        />
                      </td>
                      {/* CGST % */}
                      <td className="td-cgst" data-label="CGST %" style={{ padding:'0.25rem 0.25rem', verticalAlign:'middle' }}>
                        <input
                          id={`pur-cgst-${idx}`}
                          type="number" step="0.1" min="0" className="form-input"
                          style={inputStyle}
                          placeholder="0"
                          value={line.cgst_rate}
                          onChange={e => updateLine(idx, 'cgst_rate', e.target.value)}
                          onKeyDown={handleGridCgstEnter(idx)}
                        />
                      </td>
                      {/* Taxable */}
                      <td className="td-taxable" data-label="Taxable (₹)" style={{ padding:'0.25rem 0.75rem', textAlign:'right', verticalAlign:'middle' }}>
                        <span style={{ fontFamily:'JetBrains Mono, monospace', fontWeight:700, fontSize:'0.85rem', color: taxable > 0 ? 'var(--text)' : 'var(--text-muted)' }}>
                          ₹ {taxable.toLocaleString('en-IN', { minimumFractionDigits:2 })}
                        </span>
                      </td>
                      {/* Delete */}
                      <td className="td-actions" style={{ padding:'0.25rem 0.25rem', textAlign:'center', verticalAlign:'middle' }}>
                        <button type="button" onClick={() => removeLine(idx)} className="clear-btn"
                          style={{ color:'var(--danger)', opacity: lines.length === 1 ? 0.3 : 1 }}
                          title="Remove line" tabIndex={-1}
                          disabled={lines.length === 1}>
                          <Trash2 size={15}/>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Totals & Narration */}
        <div className="transaction-grid">
          <div className="glass-panel" style={{ padding:'1.5rem' }}>
            <div className="form-group">
              <label className="form-label" htmlFor="pur-narration">
                Voucher Narration / Remarks
                <span style={{ fontSize:'0.7rem', color:'var(--text-muted)', marginLeft:'0.5rem' }}>(Enter to save)</span>
              </label>
              <textarea
                id="pur-narration"
                className="form-textarea" rows={2} value={narration}
                onChange={e => setNarration(e.target.value)}
                onKeyDown={(e) => {
                  // Plain Enter OR Ctrl+Enter — both save
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSubmit(e);
                  }
                }}
                placeholder="e.g. Credit purchase against Bill #1024. (Shift+Enter for new line)"
              />
            </div>
          </div>

          <div className="glass-panel totals-card">
            <div className="total-row">
              <span>Subtotal (Taxable)</span>
              <span>₹ {fmtN(subtotal)}</span>
            </div>
            {totalSGST > 0 && <div className="total-row"><span>Input SGST</span><span>+ ₹ {fmtN(totalSGST)}</span></div>}
            {totalCGST > 0 && <div className="total-row"><span>Input CGST</span><span>+ ₹ {fmtN(totalCGST)}</span></div>}
            {totalIGST > 0 && <div className="total-row"><span>Input IGST</span><span>+ ₹ {fmtN(totalIGST)}</span></div>}
            {totalTCS  > 0 && <div className="total-row" style={{ color:'#a78bfa' }}><span>TCS</span><span>+ ₹ {fmtN(totalTCS)}</span></div>}
            <div className="total-row grand-total">
              <span>Grand Total</span>
              <span>₹ {fmtN(grandTotal)}</span>
            </div>

            <button
              type="submit"
              className="btn btn-primary"
              style={{ marginTop:'1rem', width:'100%' }}
              disabled={loading}
              id="save-purchase-btn"
            >
              <Save size={18}/>
              <span>{loading ? 'Posting Ledger...' : 'Save & Post Ledger'}</span>
            </button>
            <div style={{ textAlign:'center', fontSize:'0.7rem', color:'var(--text-muted)', marginTop:'0.4rem' }}>
              or press <kbd style={{ background:'rgba(255,255,255,0.08)', border:'1px solid rgba(255,255,255,0.15)', borderRadius:'3px', padding:'1px 5px', fontFamily:'monospace' }}>Ctrl+Enter</kbd> in Narration
            </div>
          </div>
        </div>
      </form>
    </div>
  );
};
