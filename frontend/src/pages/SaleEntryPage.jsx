import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { SearchSelect } from '../components/SearchSelect';
import { Plus, Trash2, Save, TrendingUp, CheckCircle2, AlertCircle, ArrowUpCircle } from 'lucide-react';
import api from '../services/api';

export const SaleEntryPage = () => {
  const navigate = useNavigate();

  const [party, setParty]             = useState(null);
  const [entryDate, setEntryDate]     = useState(new Date().toISOString().slice(0, 10));
  const [voucherNo, setVoucherNo]     = useState('');
  const [narration, setNarration]     = useState('');
  const [agent, setAgent]             = useState(null);
  const [saleOrder, setSaleOrder]     = useState(null);
  const [saleOrders, setSaleOrders]   = useState([]);
  const [outstandingAdv, setOutstandingAdv] = useState([]);

  const [lines, setLines] = useState([
    { id: 1, item: null, qty: 500, rate: 0, sgst_rate: 2.5, cgst_rate: 2.5, igst_rate: 0 },
  ]);

  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState('');
  const [success, setSuccess] = useState(null);

  const fetchNextVoucherNo = async () => {
    try {
      const res = await api.get('/transactions/next-voucher-no', { params: { voucher_type: 'Sale' } });
      if (res.data?.next_voucher_no) setVoucherNo(res.data.next_voucher_no);
    } catch {
      setVoucherNo(`SAL-${Date.now().toString().slice(-4)}`);
    }
  };

  useEffect(() => { fetchNextVoucherNo(); }, []);

  // Load sale orders for party
  const loadSaleOrders = useCallback(async (partyId) => {
    if (!partyId) { setSaleOrders([]); return; }
    try {
      const res = await api.get('/orders/sale', { params: { party_id: partyId } });
      const openOrPartial = res.data.filter(o => o.status === 'open' || o.status === 'partial');
      setSaleOrders(openOrPartial);
    } catch { setSaleOrders([]); }
  }, []);

  // Load outstanding advances for party + order
  const loadOutstandingAdvances = useCallback(async (partyId, orderId) => {
    if (!partyId) { setOutstandingAdv([]); return; }
    try {
      const params = { party_id: partyId };
      if (orderId) params.sale_order_id = orderId;
      const res = await api.get('/advances/outstanding', { params });
      setOutstandingAdv(res.data);
    } catch { setOutstandingAdv([]); }
  }, []);

  const handlePartyChange = (p) => {
    setParty(p);
    setSaleOrder(null);
    setOutstandingAdv([]);
    if (p) { loadSaleOrders(p.id); }
    else setSaleOrders([]);
  };

  const handleOrderChange = async (orderId) => {
    const found = saleOrders.find(o => String(o.id) === String(orderId));
    setSaleOrder(found || null);
    if (found && party) {
      loadOutstandingAdvances(party.id, found.id);
      try {
        const res = await api.get(`/orders/sale/${found.id}`);
        const pendingLines = (res.data.lines || [])
          .filter(l => parseFloat(l.pending_qty !== undefined ? l.pending_qty : l.qty || 0) > 0)
          .map((l, i) => {
            const gstRate = l.gst_rate !== undefined ? parseFloat(l.gst_rate) : 5.0;
            const halfRate = Math.round((gstRate / 2) * 100) / 100;
            return {
              id: Date.now() + i,
              item: { id: l.item_id, name: l.item_name, unit: l.unit, hsn_code: l.hsn_code, gst_rate: l.gst_rate },
              qty: parseFloat(l.pending_qty !== undefined ? l.pending_qty : l.qty || 0),
              rate: parseFloat(l.rate || 0),
              sgst_rate: halfRate,
              cgst_rate: halfRate,
              igst_rate: 0,
            };
          });
        if (pendingLines.length > 0) {
          setLines(pendingLines);
        }
      } catch { /* ignore */ }
    } else if (party) {
      loadOutstandingAdvances(party.id, null);
    }
  };

  const addLine = () => setLines(prev => [
    ...prev,
    { id: Date.now(), item: null, qty: 100, rate: 0, sgst_rate: 2.5, cgst_rate: 2.5, igst_rate: 0 },
  ]);

  const removeLine = (index) => { if (lines.length > 1) setLines(prev => prev.filter((_, i) => i !== index)); };

  const updateLine = (index, field, val) => {
    setLines(prev => {
      const copy = [...prev];
      if (field === 'item' && val && typeof val === 'object') {
        const gstRate = val.gst_rate !== undefined ? parseFloat(val.gst_rate) : 5.0;
        const halfRate = Math.round((gstRate / 2) * 100) / 100;
        copy[index] = { ...copy[index], item: val, sgst_rate: halfRate, cgst_rate: halfRate, igst_rate: 0 };
      } else {
        copy[index] = { ...copy[index], [field]: val };
      }
      return copy;
    });
  };

  // Live totals
  let subtotal = 0, totalSGST = 0, totalCGST = 0, totalIGST = 0;
  lines.forEach(line => {
    const lineAmt = parseFloat(line.qty || 0) * parseFloat(line.rate || 0);
    subtotal  += lineAmt;
    totalSGST += lineAmt * (parseFloat(line.sgst_rate || 0) / 100);
    totalCGST += lineAmt * (parseFloat(line.cgst_rate || 0) / 100);
    totalIGST += lineAmt * (parseFloat(line.igst_rate || 0) / 100);
  });
  const grandTotal = subtotal + totalSGST + totalCGST + totalIGST;
  const totalAdvAvail = outstandingAdv.reduce((s, a) => s + (a.available || 0), 0);
  const advToApply    = Math.min(totalAdvAvail, grandTotal);
  const netReceivable = grandTotal - advToApply;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(''); setSuccess(null);

    if (!party) { setError('Please select a Party (customer) from the master list.'); return; }
    if (lines.some(l => !l.item)) { setError('Every line must have an Item selected from the Item Master.'); return; }

    setLoading(true);
    try {
      const payload = {
        entry_date:   entryDate,
        voucher_no:   voucherNo,
        narration:    narration || `Credit sale to ${party.name}`,
        party_id:     party.id,
        agent_id:     agent?.id || null,
        sale_order_id: saleOrder?.id || null,
        lines: lines.map(l => ({
          item_id:   l.item.id,
          qty:       parseFloat(l.qty || 0),
          rate:      parseFloat(l.rate || 0),
          sgst_rate: parseFloat(l.sgst_rate || 0),
          cgst_rate: parseFloat(l.cgst_rate || 0),
          igst_rate: parseFloat(l.igst_rate || 0),
        })),
      };

      const res = await api.post('/transactions/sale', payload);
      const advApplied = res.data.advance_applied || 0;
      setSuccess(
        `Credit Sale saved & posted! Entry #${res.data.journal_entry_id}` +
        (advApplied > 0 ? ` · ₹ ${advApplied.toLocaleString('en-IN')} advance auto-adjusted` : '')
      );

      setTimeout(() => {
        setLines([{ id: 1, item: null, qty: 500, rate: 0, sgst_rate: 2.5, cgst_rate: 2.5, igst_rate: 0 }]);
        setParty(null); setAgent(null); setSaleOrder(null);
        setNarration(''); setOutstandingAdv([]); setSaleOrders([]);
        fetchNextVoucherNo(); setSuccess(null);
      }, 2500);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to save sales entry.');
    } finally { setLoading(false); }
  };

  const fmtN = (n) => Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 });

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Credit Sale Entry</h1>
          <p className="page-subtitle">Post grey fabric sale into ledger & customer account</p>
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
        {/* Header Fields */}
        <div className="glass-panel" style={{ padding:'1.5rem', marginBottom:'1.5rem', position:'relative', zIndex:50 }}>
          <div style={{ display:'grid', gridTemplateColumns:'2fr 1fr 1fr', gap:'1rem', marginBottom:'1rem' }}>
            <SearchSelect
              id="sale-party-select"
              label="Buyer / Party (Sundry Debtor)"
              endpoint="/accounts"
              queryParams={{ is_party:'true' }}
              value={party}
              onChange={handlePartyChange}
              placeholder="Type customer name..."
              getOptionSubtext={o => `[${o.group_name}] GST: ${o.gst_number || 'N/A'} · Phone: ${o.phone || 'N/A'}`}
              required
            />
            <div className="form-group">
              <label className="form-label" htmlFor="entry-date">Invoice Date *</label>
              <input id="entry-date" type="date" className="form-input" value={entryDate} onChange={e => setEntryDate(e.target.value)} required />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="voucher-no">Invoice No *</label>
              <input id="voucher-no" type="text" className="form-input" value={voucherNo} onChange={e => setVoucherNo(e.target.value)} required />
            </div>
          </div>

          {/* Agent + Sale Order row */}
          <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:'1rem' }}>
            <SearchSelect
              id="sale-agent-select"
              label="Agent / Broker (optional)"
              endpoint="/agents"
              value={agent}
              onChange={setAgent}
              placeholder="Search agent..."
              getOptionSubtext={o => `Commission: ${o.commission_pct}%`}
            />
            <div className="form-group">
              <label className="form-label">Against Sale Order (optional)</label>
              <select
                className="form-input"
                value={saleOrder?.id || ''}
                onChange={e => handleOrderChange(e.target.value)}
                id="sale-order-select"
                disabled={!party}
              >
                <option value="">— No sale order —</option>
                {saleOrders.map(o => (
                  <option key={o.id} value={o.id}>{o.order_no} · ₹ {fmtN(o.order_value)}</option>
                ))}
              </select>
            </div>
          </div>

          {/* Outstanding advance banner */}
          {outstandingAdv.length > 0 && (
            <div style={{ marginTop:'0.75rem', background:'rgba(16,185,129,0.1)', border:'1px solid rgba(16,185,129,0.3)', borderRadius:'8px', padding:'0.75rem 1rem', display:'flex', alignItems:'center', gap:'0.75rem' }}>
              <ArrowUpCircle size={18} style={{ color:'#34d399', flexShrink:0 }}/>
              <div>
                <span style={{ fontWeight:600, color:'#34d399' }}>₹ {fmtN(totalAdvAvail)} advance outstanding</span>
                <span style={{ color:'var(--text-muted)', fontSize:'0.85rem', marginLeft:'0.5rem' }}>
                  — ₹ {fmtN(advToApply)} will be auto-adjusted against this invoice on save
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Line Items Table */}
        <div className="glass-panel" style={{ padding:'1.5rem', marginBottom:'1.5rem' }}>
          <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:'1rem' }}>
            <h3 style={{ fontSize:'1rem', fontWeight:600 }}>Sales Items</h3>
            <button type="button" onClick={addLine} className="btn btn-secondary btn-sm" id="add-sale-line-btn">
              <Plus size={16}/><span>Add Line</span>
            </button>
          </div>
          <div className="table-container overflow-visible">
            <table className="custom-table" id="sale-lines-table">
              <thead>
                <tr>
                  <th style={{ width:'38%' }}>Item (Search Master)</th>
                  <th style={{ width:'12%' }}>Qty</th>
                  <th style={{ width:'12%' }}>Rate (₹)</th>
                  <th style={{ width:'9%' }}>HSN</th>
                  <th style={{ width:'9%' }}>SGST %</th>
                  <th style={{ width:'9%' }}>CGST %</th>
                  <th style={{ width:'9%' }}>Amount (₹)</th>
                  <th style={{ width:'2%' }}></th>
                </tr>
              </thead>
              <tbody>
                {lines.map((line, idx) => {
                  const lineAmt = parseFloat(line.qty || 0) * parseFloat(line.rate || 0);
                  return (
                    <tr key={line.id}>
                      <td>
                        <SearchSelect
                          id={`sale-item-select-${idx}`}
                          endpoint="/items"
                          value={line.item}
                          onChange={itemObj => updateLine(idx, 'item', itemObj)}
                          placeholder="Select item..."
                          getOptionSubtext={o => `Unit: ${o.unit} · HSN: ${o.hsn_code || 'N/A'} · GST: ${o.gst_rate}%`}
                        />
                      </td>
                      <td>
                        <input id={`sale-qty-input-${idx}`} type="number" step="0.01" className="form-input"
                          value={line.qty} onChange={e => updateLine(idx, 'qty', e.target.value)} required />
                      </td>
                      <td>
                        <input id={`sale-rate-input-${idx}`} type="number" step="0.01" className="form-input"
                          value={line.rate} onChange={e => updateLine(idx, 'rate', e.target.value)} required />
                      </td>
                      <td style={{ fontSize:'0.75rem', color:'var(--text-muted)', fontFamily:'monospace' }}>
                        {line.item?.hsn_code || '—'}
                      </td>
                      <td>
                        <input type="number" step="0.1" className="form-input"
                          value={line.sgst_rate} onChange={e => updateLine(idx, 'sgst_rate', e.target.value)} />
                      </td>
                      <td>
                        <input type="number" step="0.1" className="form-input"
                          value={line.cgst_rate} onChange={e => updateLine(idx, 'cgst_rate', e.target.value)} />
                      </td>
                      <td style={{ fontFamily:'JetBrains Mono, monospace', fontWeight:600 }}>
                        ₹ {lineAmt.toLocaleString('en-IN', { minimumFractionDigits:2 })}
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
              <label className="form-label" htmlFor="narration">Voucher Narration / Terms</label>
              <textarea
                id="narration" className="form-textarea" rows={3} value={narration}
                onChange={e => setNarration(e.target.value)}
                placeholder="e.g. Grey fabric sales bill. Terms: 30 days credit."
              />
            </div>
            {agent && (
              <div style={{ marginTop:'0.75rem', padding:'0.6rem 0.9rem', background:'rgba(251,191,36,0.08)', borderRadius:'6px', fontSize:'0.82rem', color:'#fbbf24' }}>
                <TrendingUp size={13} style={{ verticalAlign:'middle', marginRight:'0.3rem' }}/>
                <strong>{agent.name}</strong> · {agent.commission_pct}% commission
                {subtotal > 0 && <span style={{ color:'var(--text-muted)' }}> = ₹ {fmtN(subtotal * agent.commission_pct / 100)}</span>}
              </div>
            )}
          </div>

          <div className="glass-panel totals-card">
            <div className="total-row">
              <span>Subtotal</span>
              <span>₹ {fmtN(subtotal)}</span>
            </div>
            {totalSGST > 0 && <div className="total-row"><span>Output SGST Payable</span><span>+ ₹ {fmtN(totalSGST)}</span></div>}
            {totalCGST > 0 && <div className="total-row"><span>Output CGST Payable</span><span>+ ₹ {fmtN(totalCGST)}</span></div>}
            {totalIGST > 0 && <div className="total-row"><span>Output IGST Payable</span><span>+ ₹ {fmtN(totalIGST)}</span></div>}
            <div className="total-row grand-total">
              <span>Grand Total</span>
              <span>₹ {fmtN(grandTotal)}</span>
            </div>
            {advToApply > 0 && (
              <>
                <div className="total-row" style={{ color:'#34d399' }}>
                  <span>Less: Advance Adjustment</span>
                  <span>− ₹ {fmtN(advToApply)}</span>
                </div>
                <div className="total-row" style={{ borderTop:'1px solid var(--border)', fontWeight:700, paddingTop:'0.5rem' }}>
                  <span>Net Receivable</span>
                  <span style={{ color:'#34d399' }}>₹ {fmtN(netReceivable)}</span>
                </div>
              </>
            )}

            <button
              type="submit" className="btn btn-primary"
              style={{ marginTop:'1rem', width:'100%' }}
              disabled={loading} id="save-sale-btn"
            >
              <Save size={18}/>
              <span>{loading ? 'Posting Ledger...' : 'Save & Post Ledger'}</span>
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
