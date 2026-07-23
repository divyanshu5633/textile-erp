import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { SearchSelect } from '../components/SearchSelect';
import { Plus, Trash2, Save, ShoppingCart, CheckCircle2, AlertCircle, Tag } from 'lucide-react';
import api from '../services/api';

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
    e.preventDefault();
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
        <div className="glass-panel" style={{ padding:'1.5rem', marginBottom:'1.5rem', position:'relative', zIndex:50 }}>
          <div style={{ display:'grid', gridTemplateColumns: party ? '2fr 1.5fr 1fr 1fr 1fr' : '2fr 1fr 1fr 1fr', gap:'1rem' }}>
            <SearchSelect
              id="purchase-party-select"
              label="Supplier / Party (Sundry Creditor) *"
              endpoint="/accounts"
              queryParams={{ is_party:'true' }}
              value={party}
              onChange={handlePartyChange}
              placeholder="Type supplier name..."
              getOptionSubtext={opt => `[${opt.group_name}] GST: ${opt.gst_number || 'N/A'} • Phone: ${opt.phone || 'N/A'}`}
              required
            />
            {party && (
              <div className="form-group">
                <label className="form-label">Link Purchase Order (Optional)</label>
                <select className="form-input" value={purchaseOrder?.id || ''} onChange={e => handleOrderChange(e.target.value)}>
                  <option value="">-- No Purchase Order --</option>
                  {purchaseOrders.map(o => (
                    <option key={o.id} value={o.id}>
                      {o.order_no} ({new Date(o.order_date).toLocaleDateString('en-IN')}) — {o.status.toUpperCase()} ({o.total_pending_qty || 0} pending)
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="form-group">
              <label className="form-label" htmlFor="entry-date">Invoice / Entry Date *</label>
              <input id="entry-date" type="date" className="form-input" value={entryDate} onChange={e => setEntryDate(e.target.value)} required />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="voucher-no">Bill / Voucher No *</label>
              <input id="voucher-no" type="text" className="form-input" value={voucherNo} onChange={e => setVoucherNo(e.target.value)} required />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="bill-type-select">Bill Type *</label>
              <select
                id="bill-type-select"
                className="form-input"
                value={billType}
                onChange={e => setBillType(e.target.value)}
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
          <div style={{ overflowX:'auto' }}>
            <table className="custom-table" id="purchase-lines-table" style={{ minWidth:'1100px' }}>
              <thead>
                <tr>
                  <th style={{ width:'22%' }}>Item</th>
                  <th style={{ width:'7%' }}>Qty</th>
                  <th style={{ width:'8%' }}>Rate (₹)</th>
                  <th style={{ width:'7%' }}>Disc %</th>
                  <th style={{ width:'8%' }}>Disc Amt</th>
                  <th style={{ width:'8%' }}>Freight</th>
                  <th style={{ width:'6%' }}>TCS %</th>
                  <th style={{ width:'6%' }}>SGST %</th>
                  <th style={{ width:'6%' }}>CGST %</th>
                  <th style={{ width:'9%' }}>Taxable (₹)</th>
                  <th style={{ width:'2%' }}></th>
                </tr>
              </thead>
              <tbody>
                {lines.map((line, idx) => {
                  const taxable = computeLineAmt(line);
                  return (
                    <tr key={line.id}>
                      <td>
                        <SearchSelect
                          id={`purchase-item-select-${idx}`}
                          endpoint="/items"
                          value={line.item}
                          onChange={itemObj => updateLine(idx, 'item', itemObj)}
                          placeholder="Select item..."
                          getOptionSubtext={opt => `Unit: ${opt.unit} • HSN: ${opt.hsn_code || 'N/A'}`}
                        />
                      </td>
                      <td>
                        <input id={`qty-input-${idx}`} type="number" step="0.01" className="form-input"
                          value={line.qty} onChange={e => updateLine(idx, 'qty', e.target.value)} required />
                      </td>
                      <td style={{ position:'relative' }}>
                        <input id={`rate-input-${idx}`} type="number" step="0.01" className="form-input"
                          value={line.rate} onChange={e => updateLine(idx, 'rate', e.target.value)} required
                          style={line._rateOverridden ? { borderColor:'#34d399', background:'rgba(16,185,129,0.08)' } : {}}
                        />
                        {line._rateOverridden && (
                          <Tag size={11} style={{ position:'absolute', top:'50%', right:'6px', transform:'translateY(-50%)', color:'#34d399', pointerEvents:'none' }} />
                        )}
                      </td>
                      <td>
                        <input type="number" step="0.01" min="0" max="100" className="form-input"
                          value={line.discount_pct} onChange={e => updateLine(idx, 'discount_pct', e.target.value)} />
                      </td>
                      <td>
                        <input type="number" step="0.01" min="0" className="form-input"
                          value={line.discount_amt} onChange={e => updateLine(idx, 'discount_amt', e.target.value)} />
                      </td>
                      <td>
                        <input type="number" step="0.01" min="0" className="form-input"
                          value={line.freight} onChange={e => updateLine(idx, 'freight', e.target.value)} />
                      </td>
                      <td>
                        <input type="number" step="0.01" min="0" className="form-input"
                          value={line.tcs_rate} onChange={e => updateLine(idx, 'tcs_rate', e.target.value)} />
                      </td>
                      <td>
                        <input type="number" step="0.1" className="form-input"
                          value={line.sgst_rate} onChange={e => updateLine(idx, 'sgst_rate', e.target.value)} />
                      </td>
                      <td>
                        <input type="number" step="0.1" className="form-input"
                          value={line.cgst_rate} onChange={e => updateLine(idx, 'cgst_rate', e.target.value)} />
                      </td>
                      <td style={{ fontFamily:'JetBrains Mono, monospace', fontWeight:600, fontSize:'0.82rem' }}>
                        ₹ {taxable.toLocaleString('en-IN', { minimumFractionDigits:2 })}
                      </td>
                      <td>
                        <button type="button" onClick={() => removeLine(idx)} className="clear-btn"
                          style={{ color:'var(--danger)' }} title="Remove line">
                          <Trash2 size={16}/>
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
              <label className="form-label" htmlFor="narration">Voucher Narration / Remarks</label>
              <textarea
                id="narration" className="form-textarea" rows={3} value={narration}
                onChange={e => setNarration(e.target.value)}
                placeholder="e.g. Credit purchase against Bill #1024 delivered by transport"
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

            <button type="submit" className="btn btn-primary" style={{ marginTop:'1rem', width:'100%' }}
              disabled={loading} id="save-purchase-btn">
              <Save size={18}/>
              <span>{loading ? 'Posting Ledger...' : 'Save & Post Ledger'}</span>
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
