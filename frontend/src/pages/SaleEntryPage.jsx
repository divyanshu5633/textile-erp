import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { SearchSelect } from '../components/SearchSelect';
import { InvoiceViewModal } from '../components/InvoiceViewModal';
import { IrnBanner } from '../components/IrnBanner';
import { CancelBillModal } from '../components/CancelBillModal';
import {
  Plus, Trash2, Save, TrendingUp, CheckCircle2, AlertCircle,
  ArrowUpCircle, Tag, Truck, ShieldAlert, FileCheck, Printer, Eye, RefreshCw
} from 'lucide-react';
import api from '../services/api';

// ── Keyboard navigation helper ───────────────────────────────────────────────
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
  // Allow Enter in textareas only if Ctrl/Meta is held
  if (e.target.tagName === 'TEXTAREA' && !e.ctrlKey && !e.metaKey) return;
  e.preventDefault();
  if (nextId) focusById(nextId);
  else if (submitFn) submitFn();
};

// ── emptyLine factory ────────────────────────────────────────────────────────
const emptyLine = () => ({
  id: Date.now() + Math.random(),
  item: null,
  qty: 500,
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

const fmtN = (n) => Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 });

export const SaleEntryPage = () => {
  const navigate = useNavigate();
  const submitBtnRef = useRef(null);

  // ── Header fields ──────────────────────────────────────────────────────────
  const [party, setParty]             = useState(null);
  const [entryDate, setEntryDate]     = useState(new Date().toISOString().slice(0, 10));
  const [voucherNo, setVoucherNo]     = useState('');
  const [narration, setNarration]     = useState('');
  const [agent, setAgent]             = useState(null);
  const [saleOrder, setSaleOrder]     = useState(null);
  const [saleOrders, setSaleOrders]   = useState([]);
  const [outstandingAdv, setOutstandingAdv] = useState([]);

  // ── Transporter section ────────────────────────────────────────────────────
  const [transporter, setTransporter]     = useState(null);
  const [shipVehicle, setShipVehicle]     = useState('');
  const [lrNumber, setLrNumber]           = useState('');

  // ── Line items ─────────────────────────────────────────────────────────────
  const [lines, setLines] = useState([emptyLine()]);

  // ── Credit limit state ─────────────────────────────────────────────────────
  const [creditStatus, setCreditStatus]         = useState(null);
  const [creditWarning, setCreditWarning]        = useState(null);
  const [creditOverrideOk, setCreditOverrideOk] = useState(false);

  // ── Post-Save & Compliance state ───────────────────────────────────────────
  const [savedInvoice, setSavedInvoice]     = useState(null);
  const [showModalId, setShowModalId]       = useState(null);
  const [cancelModalInvoiceId, setCancelModalInvoiceId] = useState(null);
  const [generatingIrn, setGeneratingIrn]   = useState(false);
  const [generatingEway, setGeneratingEway] = useState(false);

  // ── UI state ───────────────────────────────────────────────────────────────
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState('');
  const [success, setSuccess] = useState(null);

  // ── Effects ────────────────────────────────────────────────────────────────
  const fetchNextVoucherNo = async () => {
    try {
      const res = await api.get('/transactions/next-voucher-no', { params: { voucher_type: 'Sale' } });
      if (res.data?.next_voucher_no) setVoucherNo(res.data.next_voucher_no);
    } catch {
      setVoucherNo(`SAL-${Date.now().toString().slice(-4)}`);
    }
  };

  useEffect(() => { fetchNextVoucherNo(); }, []);

  const loadSaleOrders = useCallback(async (partyId) => {
    if (!partyId) { setSaleOrders([]); return; }
    try {
      const res = await api.get('/orders/sale', { params: { party_id: partyId } });
      setSaleOrders(res.data.filter(o => o.status === 'open' || o.status === 'partial'));
    } catch { setSaleOrders([]); }
  }, []);

  const loadOutstandingAdvances = useCallback(async (partyId, orderId) => {
    if (!partyId) { setOutstandingAdv([]); return; }
    try {
      const params = { party_id: partyId };
      if (orderId) params.sale_order_id = orderId;
      const res = await api.get('/advances/outstanding', { params });
      setOutstandingAdv(res.data);
    } catch { setOutstandingAdv([]); }
  }, []);

  const fetchCreditStatus = useCallback(async (partyId) => {
    if (!partyId) { setCreditStatus(null); return; }
    try {
      const res = await api.get(`/accounts/${partyId}/credit-status`);
      setCreditStatus(res.data);
    } catch { setCreditStatus(null); }
  }, []);

  const fetchPartyRate = useCallback(async (partyId, itemId, lineIndex) => {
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
  }, []);

  // ── Handlers ───────────────────────────────────────────────────────────────
  const handlePartyChange = (p) => {
    setParty(p);
    setSaleOrder(null); setOutstandingAdv([]);
    setCreditStatus(null); setCreditWarning(null); setCreditOverrideOk(false);
    if (p) {
      loadSaleOrders(p.id);
      fetchCreditStatus(p.id);
    } else {
      setSaleOrders([]);
    }
    setLines(prev => prev.map(l => ({ ...l, _rateOverridden: false })));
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
            const gstRate  = l.gst_rate !== undefined ? parseFloat(l.gst_rate) : 5.0;
            const halfRate = Math.round((gstRate / 2) * 100) / 100;
            return {
              ...emptyLine(),
              id: Date.now() + i,
              item:      { id: l.item_id, name: l.item_name, unit: l.unit, hsn_code: l.hsn_code, gst_rate: l.gst_rate },
              qty:       parseFloat(l.pending_qty !== undefined ? l.pending_qty : l.qty || 0),
              rate:      parseFloat(l.rate || 0),
              sgst_rate: halfRate, cgst_rate: halfRate, igst_rate: 0,
            };
          });
        if (pendingLines.length > 0) setLines(pendingLines);
      } catch { /* ignore */ }
    } else if (party) {
      loadOutstandingAdvances(party.id, null);
    }
  };

  const addLine = () => setLines(prev => [...prev, emptyLine()]);
  const removeLine = (index) => { if (lines.length > 1) setLines(prev => prev.filter((_, i) => i !== index)); };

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
    setCreditOverrideOk(false);
  };

  // ── Grid keyboard: CGST% Enter → next row or narration (no auto-add) ──
  const handleGridCgstEnter = (idx) => (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (idx < lines.length - 1) {
      // Move to the next existing row
      focusById(`sale-item-select-${idx + 1}`);
    } else {
      // Last row — jump to narration so user can confirm and save
      focusById('narration');
    }
  };

  // ── Live totals ────────────────────────────────────────────────────────────
  let subtotal = 0, totalSGST = 0, totalCGST = 0, totalIGST = 0, totalTCS = 0;
  lines.forEach(line => {
    const taxable = computeLineAmt(line);
    const sgst    = taxable * (parseFloat(line.sgst_rate || 0) / 100);
    const cgst    = taxable * (parseFloat(line.cgst_rate || 0) / 100);
    const igst    = taxable * (parseFloat(line.igst_rate || 0) / 100);
    const gst     = sgst + cgst + igst;
    const tcs     = (taxable + gst) * (parseFloat(line.tcs_rate || 0) / 100);
    subtotal  += taxable; totalSGST += sgst; totalCGST += cgst; totalIGST += igst; totalTCS += tcs;
  });
  const grandTotal    = subtotal + totalSGST + totalCGST + totalIGST + totalTCS;
  const totalAdvAvail = outstandingAdv.reduce((s, a) => s + (a.available || 0), 0);
  const advToApply    = Math.min(totalAdvAvail, grandTotal);
  const netReceivable = grandTotal - advToApply;

  // ── Credit limit check (reactive) ──
  useEffect(() => {
    setCreditOverrideOk(false);
    if (!creditStatus?.has_limit || grandTotal <= 0) {
      setCreditWarning(null);
      return;
    }
    const projected = (creditStatus.outstanding_balance || 0) + grandTotal;
    if (projected > creditStatus.credit_limit) {
      setCreditWarning({
        projected,
        limit: creditStatus.credit_limit,
        party_name: creditStatus.party_name,
      });
    } else {
      setCreditWarning(null);
    }
  }, [grandTotal, creditStatus]);

  // ── Submit Credit Sale ─────────────────────────────────────────────────────
  const handleSubmit = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    setError(''); setSuccess(null);

    if (!party) { setError('Please select a Party (customer) from the master list.'); return; }
    if (lines.some(l => !l.item)) { setError('Every line must have an Item selected from the Item Master.'); return; }

    if (creditWarning && !creditOverrideOk) {
      setError('Please acknowledge the credit limit warning before saving.');
      return;
    }

    setLoading(true);
    try {
      const payload = {
        entry_date:      entryDate,
        voucher_no:      voucherNo,
        narration:       narration || `Credit sale to ${party.name}`,
        party_id:        party.id,
        agent_id:        agent?.id || null,
        sale_order_id:   saleOrder?.id || null,
        transporter_id:  transporter?.id || null,
        vehicle_number:  shipVehicle || null,
        lr_number:       lrNumber || null,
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

      const res        = await api.post('/transactions/sale', payload);
      const advApplied = res.data.advance_applied || 0;
      const invId      = res.data.journal_entry_id;

      setSavedInvoice({
        id: invId,
        voucher_no: voucherNo,
        party_name: party.name,
        grand_total: grandTotal,
        vehicle_number: shipVehicle,
        irn: null,
        eway_bill_no: null,
      });

      setSuccess(
        `Credit Sale saved & posted! Invoice #${voucherNo} (Journal #${invId})` +
        (advApplied > 0 ? ` · ₹ ${fmtN(advApplied)} advance auto-adjusted` : '')
      );

      // Reset form fields for new entry
      setLines([emptyLine()]);
      setParty(null); setAgent(null); setSaleOrder(null);
      setTransporter(null); setShipVehicle(''); setLrNumber('');
      setNarration(''); setOutstandingAdv([]); setSaleOrders([]);
      setCreditStatus(null); setCreditWarning(null); setCreditOverrideOk(false);
      fetchNextVoucherNo();
      // Focus party field for next entry
      focusById('sale-party-select', 100);

    } catch (err) {
      setError(err.response?.data?.error || 'Failed to save sales entry.');
    } finally { setLoading(false); }
  };

  // ── Post-Save Direct E-Invoice / E-Way Bill Actions ───────────────────────
  const handleDirectGenerateIrn = async () => {
    if (!savedInvoice?.id) return;
    setError(''); setGeneratingIrn(true);
    try {
      const res = await api.post(`/transactions/sale/${savedInvoice.id}/einvoice`);
      setSavedInvoice(prev => ({
        ...prev,
        irn: res.data.irn,
        ack_no: res.data.ack_no,
        irn_generated_at: res.data.irn_generated_at || new Date().toISOString(),
        irn_status: res.data.irn_status || 'GENERATED',
      }));
      setSuccess(`✅ E-Invoice (IRN) generated: ${res.data.irn.slice(0, 16)}…`);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to generate E-Invoice.');
    } finally { setGeneratingIrn(false); }
  };

  const handleDirectGenerateEway = async () => {
    if (!savedInvoice?.id) return;
    setError(''); setGeneratingEway(true);
    try {
      const res = await api.post(`/transactions/sale/${savedInvoice.id}/ewaybill`);
      setSavedInvoice(prev => ({
        ...prev,
        eway_bill_no: res.data.eway_bill_no,
        eway_bill_valid_until: res.data.eway_bill_valid_until,
      }));
      setSuccess(`✅ E-Way Bill generated: ${res.data.eway_bill_no}`);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to generate E-Way Bill.');
    } finally { setGeneratingEway(false); }
  };

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Credit Sale Entry</h1>
          <p className="page-subtitle">Post grey fabric sale into ledger &amp; customer account</p>
        </div>
        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
          <kbd style={{ background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.15)', borderRadius: '4px', padding: '2px 6px', fontFamily: 'monospace' }}>Enter</kbd>
          <span>to advance fields</span>
          <kbd style={{ background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.15)', borderRadius: '4px', padding: '2px 6px', fontFamily: 'monospace', marginLeft: '0.5rem' }}>↑↓</kbd>
          <span>to navigate dropdowns</span>
        </div>
      </div>

      {/* ── Saved Invoice Action Panel ── */}
      {savedInvoice && (
        <div style={{
          background:'rgba(30, 41, 59, 0.85)', border:'2px solid var(--accent, #38bdf8)',
          borderRadius:'12px', padding:'1.25rem 1.5rem', marginBottom:'1.5rem',
          boxShadow:'0 10px 25px -5px rgba(0,0,0,0.3)', position:'relative', zIndex:60
        }} id="saved-invoice-compliance-panel">
          <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', flexWrap:'wrap', gap:'1rem', marginBottom:'1rem' }}>
            <div>
              <div style={{ fontSize:'0.75rem', textTransform:'uppercase', letterSpacing:'1px', color:'#38bdf8', fontWeight:700 }}>
                Saved Invoice Actions · #{savedInvoice.voucher_no}
              </div>
              <div style={{ fontSize:'1.05rem', fontWeight:700, color:'var(--text)' }}>
                {savedInvoice.party_name} · ₹ {fmtN(savedInvoice.grand_total)}
              </div>
            </div>
            <div style={{ display:'flex', gap:'0.75rem', flexWrap:'wrap' }}>
              <button
                id="btn-direct-einvoice"
                type="button"
                onClick={handleDirectGenerateIrn}
                disabled={generatingIrn || Boolean(savedInvoice.irn)}
                className="btn btn-primary btn-sm"
                style={{ background: savedInvoice.irn ? 'rgba(16,185,129,0.2)' : undefined, borderColor: savedInvoice.irn ? '#34d399' : undefined }}
              >
                <FileCheck size={16}/>
                <span>{savedInvoice.irn ? '✓ IRN Generated' : (generatingIrn ? 'Generating IRN…' : 'Generate E-Invoice (IRN)')}</span>
              </button>

              <button
                id="btn-direct-ewaybill"
                type="button"
                onClick={handleDirectGenerateEway}
                disabled={generatingEway || Boolean(savedInvoice.eway_bill_no)}
                className="btn btn-secondary btn-sm"
                style={{ borderColor:'#38bdf8', color:'#38bdf8', background: savedInvoice.eway_bill_no ? 'rgba(56,189,248,0.15)' : undefined }}
              >
                <Truck size={16}/>
                <span>{savedInvoice.eway_bill_no ? '✓ E-Way Bill Generated' : (generatingEway ? 'Generating E-Way Bill…' : 'Generate E-Way Bill')}</span>
              </button>

              <button
                id="btn-open-invoice-modal"
                type="button"
                onClick={() => setShowModalId(savedInvoice.id)}
                className="btn btn-secondary btn-sm"
              >
                <Eye size={16}/><span>View &amp; Print Invoice</span>
              </button>

              <button
                id="btn-cancel-saved-invoice"
                type="button"
                onClick={() => setCancelModalInvoiceId(savedInvoice.id)}
                className="btn btn-secondary btn-sm"
                style={{ borderColor: '#ef4444', color: '#ef4444' }}
              >
                <span>Cancel Bill</span>
              </button>
            </div>
          </div>

          <IrnBanner
            invoice={savedInvoice}
            onOpenCancelModal={() => setCancelModalInvoiceId(savedInvoice.id)}
          />

          {(savedInvoice.irn || savedInvoice.eway_bill_no) && (
            <div style={{ display:'flex', gap:'1rem', flexWrap:'wrap', paddingTop:'0.75rem', borderTop:'1px solid rgba(255,255,255,0.1)', fontSize:'0.82rem' }}>
              {savedInvoice.irn && (
                <div style={{ background:'rgba(16,185,129,0.12)', border:'1px solid rgba(16,185,129,0.3)', padding:'0.4rem 0.75rem', borderRadius:'6px', color:'#34d399' }}>
                  <strong>IRN:</strong> <span style={{ fontFamily:'monospace' }}>{savedInvoice.irn}</span>
                </div>
              )}
              {savedInvoice.eway_bill_no && (
                <div style={{ background:'rgba(56,189,248,0.12)', border:'1px solid rgba(56,189,248,0.3)', padding:'0.4rem 0.75rem', borderRadius:'6px', color:'#38bdf8' }}>
                  <strong>E-Way Bill No:</strong> <span style={{ fontFamily:'monospace', fontWeight:700 }}>{savedInvoice.eway_bill_no}</span>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {error && (
        <div style={{ background:'rgba(239,68,68,0.15)', border:'1px solid rgba(239,68,68,0.3)', borderRadius:'8px', padding:'0.75rem 1rem', marginBottom:'1.5rem', color:'#f87171', fontSize:'0.875rem', display:'flex', alignItems:'center', gap:'0.5rem' }}>
          <AlertCircle size={18}/><span>{error}</span>
        </div>
      )}
      {success && !savedInvoice && (
        <div style={{ background:'rgba(16,185,129,0.15)', border:'1px solid rgba(16,185,129,0.3)', borderRadius:'8px', padding:'0.75rem 1rem', marginBottom:'1.5rem', color:'#34d399', fontSize:'0.875rem', display:'flex', alignItems:'center', gap:'0.5rem' }}>
          <CheckCircle2 size={18}/><span>{success}</span>
        </div>
      )}

      <form onSubmit={handleSubmit}>
        {/* ── Header Fields ── */}
        <div className="glass-panel" style={{ padding:'1.5rem', marginBottom:'1.5rem', position:'relative', zIndex:50 }}>
          <div className="form-grid-3" style={{ marginBottom:'1rem' }}>
            {/* 1. Party */}
            <SearchSelect
              id="sale-party-select"
              label="Buyer / Party (Sundry Debtor)"
              endpoint="/accounts"
              queryParams={{ is_party:'true' }}
              value={party}
              onChange={handlePartyChange}
              onAfterSelect={() => focusById('entry-date')}
              placeholder="Type customer name..."
              getOptionSubtext={o => `[${o.group_name}] GST: ${o.gst_number || 'N/A'} · Limit: ₹${fmtN(o.credit_limit || 0)}`}
              required
            />
            {/* 2. Invoice Date */}
            <div className="form-group">
              <label className="form-label" htmlFor="entry-date">Invoice Date *</label>
              <input
                id="entry-date"
                type="date"
                className="form-input"
                value={entryDate}
                onChange={e => setEntryDate(e.target.value)}
                onKeyDown={onEnter('voucher-no')}
                required
              />
            </div>
            {/* 3. Invoice No */}
            <div className="form-group">
              <label className="form-label" htmlFor="voucher-no">Invoice No *</label>
              <input
                id="voucher-no"
                type="text"
                className="form-input"
                value={voucherNo}
                onChange={e => setVoucherNo(e.target.value)}
                onKeyDown={onEnter('sale-agent-select')}
                required
              />
            </div>
          </div>

          <div className="form-grid-2">
            {/* 4. Agent */}
            <SearchSelect
              id="sale-agent-select"
              label="Agent / Broker (optional)"
              endpoint="/agents"
              createEndpoint="/agents"
              createEntityName="Agent"
              allowCreate
              value={agent}
              onChange={setAgent}
              onAfterSelect={() => focusById('sale-order-select')}
              placeholder="Search or type to create agent..."
              getOptionSubtext={o => o.commission_pct ? `Commission: ${o.commission_pct}%` : ''}
            />
            {/* 5. Sale Order */}
            <div className="form-group">
              <label className="form-label">Against Sale Order (optional)</label>
              <select
                className="form-input"
                value={saleOrder?.id || ''}
                onChange={e => handleOrderChange(e.target.value)}
                onKeyDown={onEnter('sale-transporter-select')}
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

        {/* ── Transporter Details ── */}
        <div className="glass-panel" style={{ padding:'1.5rem', marginBottom:'1.5rem', position:'relative', zIndex:40 }}>
          <h3 style={{ fontSize:'0.95rem', fontWeight:600, marginBottom:'1rem', display:'flex', alignItems:'center', gap:'0.5rem', color:'var(--text-muted)' }}>
            <Truck size={16}/> Transporter Details (for e-way bill)
          </h3>
          <div className="form-grid-3">
            {/* 6. Transporter */}
            <SearchSelect
              id="sale-transporter-select"
              label="Transporter (optional)"
              endpoint="/transporters"
              createEndpoint="/transporters"
              createEntityName="Transporter"
              allowCreate
              value={transporter}
              onChange={(t) => {
                setTransporter(t);
                if (t?.vehicle_number && !shipVehicle) setShipVehicle(t.vehicle_number);
              }}
              onAfterSelect={() => focusById('sale-vehicle-no')}
              placeholder="Search or type to create transporter..."
              getOptionSubtext={o => `Vehicle: ${o.vehicle_number || 'N/A'} · ${o.phone || ''}`}
            />
            {/* 7. Vehicle No */}
            <div className="form-group">
              <label className="form-label">Vehicle No. (this shipment)</label>
              <input
                id="sale-vehicle-no"
                type="text"
                className="form-input"
                value={shipVehicle}
                onChange={e => setShipVehicle(e.target.value)}
                onKeyDown={onEnter('sale-lr-no')}
                placeholder="e.g. GJ05 AB 1234"
              />
            </div>
            {/* 8. LR No → goes to first item row */}
            <div className="form-group">
              <label className="form-label">LR / GR Number</label>
              <input
                id="sale-lr-no"
                type="text"
                className="form-input"
                value={lrNumber}
                onChange={e => setLrNumber(e.target.value)}
                onKeyDown={onEnter('sale-item-select-0')}
                placeholder="e.g. LR-20240701-001"
              />
            </div>
          </div>
        </div>

        {/* ── Line Items Table ── */}
        <div className="glass-panel" style={{ padding:'1.5rem', marginBottom:'1.5rem' }}>
          <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:'1rem' }}>
            <h3 style={{ fontSize:'1rem', fontWeight:600 }}>Sales Items</h3>
            <button type="button" onClick={addLine} className="btn btn-secondary btn-sm" id="add-sale-line-btn">
              <Plus size={16}/><span>Add Line</span>
            </button>
          </div>
          <div className="table-container">
            <table className="custom-table responsive-table" id="sale-lines-table" style={{ borderCollapse:'collapse', width:'100%' }}>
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
                  <th style={{ width:'6%', textAlign:'center', padding:'0.65rem 0.5rem' }}>HSN</th>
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
                          id={`sale-item-select-${idx}`}
                          endpoint="/items"
                          value={line.item}
                          onChange={itemObj => updateLine(idx, 'item', itemObj)}
                          onAfterSelect={() => focusById(`sale-qty-input-${idx}`)}
                          placeholder="Search item..."
                          getOptionSubtext={o => `${o.unit} · HSN: ${o.hsn_code || 'N/A'} · GST: ${o.gst_rate}%`}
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
                          id={`sale-qty-input-${idx}`}
                          type="number" step="0.01" min="0" className="form-input"
                          style={inputStyle}
                          placeholder="0"
                          value={line.qty}
                          onChange={e => updateLine(idx, 'qty', e.target.value)}
                          onKeyDown={onEnter(`sale-rate-input-${idx}`)}
                          required
                        />
                      </td>
                      {/* Rate */}
                      <td className="td-rate" data-label="Rate (₹)" style={{ padding:'0.25rem 0.25rem', verticalAlign:'middle', position:'relative' }}>
                        <input
                          id={`sale-rate-input-${idx}`}
                          type="number" step="0.01" min="0" className="form-input"
                          style={line._rateOverridden
                            ? { ...inputStyle, borderColor:'#34d399', background:'rgba(16,185,129,0.08)' }
                            : inputStyle}
                          placeholder="0.00"
                          value={line.rate}
                          onChange={e => updateLine(idx, 'rate', e.target.value)}
                          onKeyDown={onEnter(`sale-disc-pct-${idx}`)}
                          required
                        />
                        {line._rateOverridden && (
                          <Tag size={10} style={{ position:'absolute', top:'50%', right:'8px', transform:'translateY(-50%)', color:'#34d399', pointerEvents:'none' }} title="Party-rate master" />
                        )}
                      </td>
                      {/* Disc % */}
                      <td className="td-disc-pct" data-label="Disc %" style={{ padding:'0.25rem 0.25rem', verticalAlign:'middle' }}>
                        <input
                          id={`sale-disc-pct-${idx}`}
                          type="number" step="0.01" min="0" max="100" className="form-input"
                          style={inputStyle}
                          placeholder="0"
                          value={line.discount_pct}
                          onChange={e => updateLine(idx, 'discount_pct', e.target.value)}
                          onKeyDown={onEnter(`sale-disc-amt-${idx}`)}
                        />
                      </td>
                      {/* Disc Amt */}
                      <td className="td-disc-amt" data-label="Disc Amt" style={{ padding:'0.25rem 0.25rem', verticalAlign:'middle' }}>
                        <input
                          id={`sale-disc-amt-${idx}`}
                          type="number" step="0.01" min="0" className="form-input"
                          style={inputStyle}
                          placeholder="0.00"
                          value={line.discount_amt}
                          onChange={e => updateLine(idx, 'discount_amt', e.target.value)}
                          onKeyDown={onEnter(`sale-freight-${idx}`)}
                        />
                      </td>
                      {/* Freight */}
                      <td className="td-freight" data-label="Freight" style={{ padding:'0.25rem 0.25rem', verticalAlign:'middle' }}>
                        <input
                          id={`sale-freight-${idx}`}
                          type="number" step="0.01" min="0" className="form-input"
                          style={inputStyle}
                          placeholder="0.00"
                          value={line.freight}
                          onChange={e => updateLine(idx, 'freight', e.target.value)}
                          onKeyDown={onEnter(`sale-tcs-${idx}`)}
                        />
                      </td>
                      {/* TCS % */}
                      <td className="td-tcs" data-label="TCS %" style={{ padding:'0.25rem 0.25rem', verticalAlign:'middle' }}>
                        <input
                          id={`sale-tcs-${idx}`}
                          type="number" step="0.01" min="0" className="form-input"
                          style={inputStyle}
                          placeholder="0"
                          value={line.tcs_rate}
                          onChange={e => updateLine(idx, 'tcs_rate', e.target.value)}
                          onKeyDown={onEnter(`sale-sgst-${idx}`)}
                        />
                      </td>
                      {/* HSN */}
                      <td className="td-hsn" data-label="HSN" style={{ padding:'0.25rem 0.5rem', textAlign:'center', verticalAlign:'middle' }}>
                        <span style={{ fontSize:'0.72rem', color:'var(--text-muted)', fontFamily:'monospace' }}>
                          {line.item?.hsn_code || '—'}
                        </span>
                      </td>
                      {/* SGST % */}
                      <td className="td-sgst" data-label="SGST %" style={{ padding:'0.25rem 0.25rem', verticalAlign:'middle' }}>
                        <input
                          id={`sale-sgst-${idx}`}
                          type="number" step="0.1" min="0" className="form-input"
                          style={inputStyle}
                          placeholder="0"
                          value={line.sgst_rate}
                          onChange={e => updateLine(idx, 'sgst_rate', e.target.value)}
                          onKeyDown={onEnter(`sale-cgst-${idx}`)}
                        />
                      </td>
                      {/* CGST % */}
                      <td className="td-cgst" data-label="CGST %" style={{ padding:'0.25rem 0.25rem', verticalAlign:'middle' }}>
                        <input
                          id={`sale-cgst-${idx}`}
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

        {/* ── Credit Limit Warning ── */}
        {creditWarning && (
          <div id="credit-limit-warning" style={{
            background:'rgba(251,146,60,0.12)', border:'2px solid rgba(251,146,60,0.5)',
            borderRadius:'10px', padding:'1rem 1.25rem', marginBottom:'1.5rem',
          }}>
            <div style={{ display:'flex', alignItems:'flex-start', gap:'0.75rem' }}>
              <ShieldAlert size={22} style={{ color:'#fb923c', flexShrink:0, marginTop:'2px' }}/>
              <div style={{ flex:1 }}>
                <div style={{ fontWeight:700, color:'#fb923c', marginBottom:'0.3rem', fontSize:'0.95rem' }}>
                  Credit Limit Exceeded
                </div>
                <div style={{ color:'var(--text)', fontSize:'0.875rem', marginBottom:'0.75rem' }}>
                  This sale will take <strong>{creditWarning.party_name}</strong>'s outstanding balance to{' '}
                  <strong style={{ color:'#fb923c' }}>₹ {fmtN(creditWarning.projected)}</strong>, which exceeds
                  their credit limit of <strong>₹ {fmtN(creditWarning.limit)}</strong>.
                  {creditStatus && (
                    <span style={{ color:'var(--text-muted)', display:'block', marginTop:'0.2rem', fontSize:'0.82rem' }}>
                      Current outstanding: ₹ {fmtN(creditStatus.outstanding_balance)} · This invoice: ₹ {fmtN(grandTotal)}
                    </span>
                  )}
                </div>
                <label style={{ display:'flex', alignItems:'center', gap:'0.6rem', cursor:'pointer', fontSize:'0.875rem', fontWeight:500 }}>
                  <input
                    id="credit-limit-override-checkbox"
                    type="checkbox"
                    checked={creditOverrideOk}
                    onChange={e => setCreditOverrideOk(e.target.checked)}
                    style={{ width:'16px', height:'16px', accentColor:'#fb923c', cursor:'pointer' }}
                  />
                  I understand this exceeds the credit limit — proceed anyway
                </label>
              </div>
            </div>
          </div>
        )}

        {/* ── Totals & Narration ── */}
        <div className="transaction-grid">
          <div className="glass-panel" style={{ padding:'1.5rem' }}>
            <div className="form-group">
              <label className="form-label" htmlFor="narration">
                Voucher Narration / Terms
                <span style={{ fontSize:'0.7rem', color:'var(--text-muted)', marginLeft:'0.5rem' }}>(Enter to save)</span>
              </label>
              <textarea
                id="narration"
                className="form-textarea"
                rows={2}
                value={narration}
                onChange={e => setNarration(e.target.value)}
                onKeyDown={(e) => {
                  // Plain Enter OR Ctrl+Enter — both save
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSubmit(e);
                  }
                }}
                placeholder="e.g. Grey fabric sales bill. Terms: 30 days credit. (Shift+Enter for new line)"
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
            <div className="total-row"><span>Subtotal (Taxable)</span><span>₹ {fmtN(subtotal)}</span></div>
            {totalSGST > 0 && <div className="total-row"><span>Output SGST Payable</span><span>+ ₹ {fmtN(totalSGST)}</span></div>}
            {totalCGST > 0 && <div className="total-row"><span>Output CGST Payable</span><span>+ ₹ {fmtN(totalCGST)}</span></div>}
            {totalIGST > 0 && <div className="total-row"><span>Output IGST Payable</span><span>+ ₹ {fmtN(totalIGST)}</span></div>}
            {totalTCS  > 0 && <div className="total-row" style={{ color:'#a78bfa' }}><span>TCS Payable</span><span>+ ₹ {fmtN(totalTCS)}</span></div>}
            <div className="total-row grand-total">
              <span>Grand Total</span><span>₹ {fmtN(grandTotal)}</span>
            </div>
            {advToApply > 0 && (
              <>
                <div className="total-row" style={{ color:'#34d399' }}>
                  <span>Less: Advance Adjustment</span><span>− ₹ {fmtN(advToApply)}</span>
                </div>
                <div className="total-row" style={{ borderTop:'1px solid var(--border)', fontWeight:700, paddingTop:'0.5rem' }}>
                  <span>Net Receivable</span><span style={{ color:'#34d399' }}>₹ {fmtN(netReceivable)}</span>
                </div>
              </>
            )}

            {creditStatus?.has_limit && !creditWarning && grandTotal > 0 && (
              <div style={{ marginTop:'0.5rem', padding:'0.4rem 0.6rem', background:'rgba(16,185,129,0.1)', borderRadius:'6px', fontSize:'0.78rem', color:'#34d399', display:'flex', alignItems:'center', gap:'0.4rem' }}>
                <CheckCircle2 size={12}/>
                Within credit limit (₹ {fmtN(creditStatus.available_credit)} remaining)
              </div>
            )}

            <button
              ref={submitBtnRef}
              type="submit"
              className="btn btn-primary"
              style={{ marginTop:'1rem', width:'100%', opacity: (creditWarning && !creditOverrideOk) ? 0.5 : 1 }}
              disabled={loading || (creditWarning !== null && !creditOverrideOk)}
              id="save-sale-btn"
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

      {savedInvoice?.irn && <IrnBanner invoice={savedInvoice} />}

      {/* Invoice Printable View Modal */}
      {showModalId && (
        <InvoiceViewModal
          journalEntryId={showModalId}
          onClose={() => setShowModalId(null)}
        />
      )}

      {cancelModalInvoiceId && (
        <CancelBillModal
          invoiceId={cancelModalInvoiceId}
          onClose={() => setCancelModalInvoiceId(null)}
          onSuccess={(res) => {
            setSuccess(`✅ ${res.message}`);
            if (savedInvoice?.id === cancelModalInvoiceId) {
              setSavedInvoice((prev) => prev ? { ...prev, irn_status: 'CANCELLED', cancelled_at: new Date().toISOString() } : null);
            }
          }}
        />
      )}
    </div>
  );
};
