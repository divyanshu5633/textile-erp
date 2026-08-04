/**
 * CreditDebitNotePage.jsx
 *
 * GST-Compliant Credit Note & Debit Note Entry Screen
 * Allows issuing Credit Notes (reducing party receivable) or Debit Notes (increasing party receivable)
 * against an original Sale Invoice.
 */

import React, { useState, useEffect, useCallback } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { SearchSelect } from '../components/SearchSelect';
import {
  FileText, Plus, Trash2, Save, CheckCircle2, AlertCircle, RefreshCw, ArrowLeft, Layers
} from 'lucide-react';
import api from '../services/api';

const emptyLine = () => ({
  id: Date.now() + Math.random(),
  item: null,
  qty: 1,
  rate: 0,
  discount_pct: 0,
  discount_amt: 0,
  freight: 0,
  tcs_rate: 0,
  sgst_rate: 2.5,
  cgst_rate: 2.5,
  igst_rate: 0,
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

export function CreditDebitNotePage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const paramOrigId = searchParams.get('original_invoice_id');
  const paramNoteType = searchParams.get('note_type') || 'Credit Note';

  // ── Header fields ──────────────────────────────────────────────────────────
  const [noteType, setNoteType]           = useState(paramNoteType);
  const [entryDate, setEntryDate]         = useState(new Date().toISOString().slice(0, 10));
  const [voucherNo, setVoucherNo]         = useState('');
  const [narration, setNarration]         = useState('');
  const [originalInvoice, setOriginalInvoice] = useState(null);
  const [party, setParty]                 = useState(null);

  // ── Lines ──────────────────────────────────────────────────────────────────
  const [lines, setLines]                 = useState([emptyLine()]);

  // ── UI state ───────────────────────────────────────────────────────────────
  const [loading, setLoading]             = useState(false);
  const [loadingOrig, setLoadingOrig]     = useState(false);
  const [error, setError]                 = useState('');
  const [success, setSuccess]             = useState(null);
  const [savedNote, setSavedNote]         = useState(null);

  // ── Fetch next voucher number ──────────────────────────────────────────────
  const fetchNextVoucherNo = useCallback(async (type) => {
    try {
      const res = await api.get('/transactions/next-voucher-no', { params: { voucher_type: type } });
      if (res.data?.next_voucher_no) setVoucherNo(res.data.next_voucher_no);
    } catch {
      setVoucherNo(type === 'Credit Note' ? `CN-${Date.now().toString().slice(-4)}` : `DN-${Date.now().toString().slice(-4)}`);
    }
  }, []);

  useEffect(() => {
    fetchNextVoucherNo(noteType);
  }, [noteType, fetchNextVoucherNo]);

  // ── Load original invoice if passed in URL params ──────────────────────────
  useEffect(() => {
    if (!paramOrigId) return;

    const loadOriginal = async () => {
      setLoadingOrig(true);
      try {
        const { data } = await api.get(`/transactions/sale/${paramOrigId}`);
        const inv = data.entry;
        setOriginalInvoice({
          id: inv.id,
          voucher_no: inv.voucher_no,
          entry_date: inv.entry_date,
          party_name: data.party?.name,
          party_id: data.party?.id,
          grand_total: data.lines.reduce((s, l) => s + (parseFloat(l.debit_amount || 0)), 0),
        });

        if (data.party) {
          setParty({ id: data.party.id, name: data.party.name });
        }

        if (data.invoice_lines && data.invoice_lines.length > 0) {
          setLines(
            data.invoice_lines.map((l, idx) => ({
              id: Date.now() + idx,
              item: { id: l.item_id, name: l.item_name, hsn_code: l.hsn_code },
              qty: parseFloat(l.qty || 0),
              rate: parseFloat(l.rate || 0),
              discount_pct: parseFloat(l.discount_pct || 0),
              discount_amt: parseFloat(l.discount_amt || 0),
              freight: parseFloat(l.freight || 0),
              tcs_rate: parseFloat(l.tcs_rate || 0),
              sgst_rate: parseFloat(l.sgst_rate || 0),
              cgst_rate: parseFloat(l.cgst_rate || 0),
              igst_rate: parseFloat(l.igst_rate || 0),
            }))
          );
        }
      } catch (err) {
        setError(err.response?.data?.error || 'Failed to load original invoice details.');
      } finally {
        setLoadingOrig(false);
      }
    };

    loadOriginal();
  }, [paramOrigId]);

  // ── Line actions ───────────────────────────────────────────────────────────
  const addLine = () => setLines((prev) => [...prev, emptyLine()]);
  const removeLine = (index) => {
    if (lines.length > 1) setLines((prev) => prev.filter((_, i) => i !== index));
  };

  const updateLine = (index, field, val) => {
    setLines((prev) => {
      const copy = [...prev];
      if (field === 'item' && val && typeof val === 'object') {
        const gstRate  = val.gst_rate !== undefined ? parseFloat(val.gst_rate) : 5.0;
        const halfRate = Math.round((gstRate / 2) * 100) / 100;
        copy[index] = { ...copy[index], item: val, sgst_rate: halfRate, cgst_rate: halfRate, igst_rate: 0 };
      } else {
        copy[index] = { ...copy[index], [field]: val };
      }
      return copy;
    });
  };

  // ── Live calculations ──────────────────────────────────────────────────────
  let subtotal = 0, totalSGST = 0, totalCGST = 0, totalIGST = 0, totalTCS = 0;
  lines.forEach((line) => {
    const taxable = computeLineAmt(line);
    const sgst    = taxable * (parseFloat(line.sgst_rate || 0) / 100);
    const cgst    = taxable * (parseFloat(line.cgst_rate || 0) / 100);
    const igst    = taxable * (parseFloat(line.igst_rate || 0) / 100);
    const gst     = sgst + cgst + igst;
    const tcs     = (taxable + gst) * (parseFloat(line.tcs_rate || 0) / 100);
    subtotal  += taxable; totalSGST += sgst; totalCGST += cgst; totalIGST += igst; totalTCS += tcs;
  });
  const grandTotal = subtotal + totalSGST + totalCGST + totalIGST + totalTCS;

  // ── Submit Note ────────────────────────────────────────────────────────────
  const handleSubmit = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    setError(''); setSuccess(null);

    if (!originalInvoice) { setError('Please select or specify the Original Invoice being corrected.'); return; }
    if (!party) { setError('Please select a Party (customer).'); return; }
    if (lines.some((l) => !l.item)) { setError('Every line must have an Item selected.'); return; }
    if (grandTotal <= 0) { setError('Grand total must be greater than zero.'); return; }

    setLoading(true);
    try {
      const payload = {
        entry_date:           entryDate,
        voucher_no:           voucherNo,
        narration:            narration || `${noteType} against Invoice #${originalInvoice.voucher_no}`,
        original_invoice_id:  originalInvoice.id,
        party_id:             party.id,
        note_type:            noteType,
        lines: lines.map((l) => ({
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

      const res = await api.post('/transactions/credit-note', payload);
      setSavedNote(res.data);
      setSuccess(`✅ ${noteType} #${voucherNo} issued successfully against Invoice #${originalInvoice.voucher_no}!`);

      // Reset form
      setLines([emptyLine()]);
      setNarration('');
      fetchNextVoucherNo(noteType);
    } catch (err) {
      setError(err.response?.data?.error || `Failed to post ${noteType}.`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ maxWidth: '1000px', margin: '0 auto' }}>
      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <button
            className="btn btn-secondary btn-sm"
            onClick={() => navigate('/transactions/sale')}
            style={{ marginBottom: '0.5rem' }}
          >
            <ArrowLeft size={14} /> Back to Sales
          </button>
          <h1 className="page-title" style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <FileText size={24} style={{ color: noteType === 'Credit Note' ? 'var(--accent-primary)' : '#f59e0b' }} />
            {noteType} Entry
          </h1>
          <p className="page-subtitle">Post GST adjustment note against original sale invoice</p>
        </div>

        {/* Note Type Selector Pills */}
        <div style={{ display: 'flex', background: 'var(--bg-input)', padding: '4px', borderRadius: '10px', border: '1px solid var(--border-color)' }}>
          <button
            type="button"
            className="btn btn-sm"
            style={{
              background: noteType === 'Credit Note' ? 'var(--accent-primary)' : 'transparent',
              color: noteType === 'Credit Note' ? '#fff' : 'var(--text-muted)',
              borderRadius: '6px',
            }}
            onClick={() => setNoteType('Credit Note')}
            id="toggle-credit-note-btn"
          >
            Credit Note (Cr. Party)
          </button>
          <button
            type="button"
            className="btn btn-sm"
            style={{
              background: noteType === 'Debit Note' ? '#f59e0b' : 'transparent',
              color: noteType === 'Debit Note' ? '#fff' : 'var(--text-muted)',
              borderRadius: '6px',
            }}
            onClick={() => setNoteType('Debit Note')}
            id="toggle-debit-note-btn"
          >
            Debit Note (Dr. Party)
          </button>
        </div>
      </div>

      {savedNote && (
        <div
          style={{
            background: 'rgba(16, 185, 129, 0.15)',
            border: '1px solid #10b981',
            borderRadius: '12px',
            padding: '1.25rem 1.5rem',
            marginBottom: '1.5rem',
            display: 'flex',
            justify: 'space-between',
            alignItems: 'center',
          }}
          id="saved-note-confirmation-panel"
        >
          <div>
            <div style={{ fontWeight: 700, fontSize: '1rem', color: '#34d399' }}>
              {savedNote.note_type} #{savedNote.voucher_no} Issued
            </div>
            <div style={{ fontSize: '0.85rem', color: 'var(--text-primary)', marginTop: '2px' }}>
              Original Invoice: <strong>#{savedNote.original_invoice}</strong> · Amount: <strong>₹ {fmtN(savedNote.grand_total)}</strong>
            </div>
          </div>
          <button
            className="btn btn-secondary btn-sm"
            onClick={() => setSavedNote(null)}
          >
            Dismiss
          </button>
        </div>
      )}

      {error && (
        <div className="alert alert-error" style={{ marginBottom: '1.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <AlertCircle size={18} /> {error}
        </div>
      )}
      {success && !savedNote && (
        <div className="alert alert-success" style={{ marginBottom: '1.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <CheckCircle2 size={18} /> {success}
        </div>
      )}

      <form onSubmit={handleSubmit}>
        {/* Header Metadata Panel */}
        <div className="glass-panel" style={{ padding: '1.5rem', marginBottom: '1.5rem' }}>
          <div className="form-grid-3" style={{ marginBottom: '1rem' }}>
            {/* Note Voucher No */}
            <div className="form-group">
              <label className="form-label">{noteType} No. *</label>
              <input
                type="text"
                className="form-input"
                value={voucherNo}
                onChange={(e) => setVoucherNo(e.target.value)}
                required
                id="note-voucher-no"
              />
            </div>

            {/* Entry Date */}
            <div className="form-group">
              <label className="form-label">Note Date *</label>
              <input
                type="date"
                className="form-input"
                value={entryDate}
                onChange={(e) => setEntryDate(e.target.value)}
                required
                id="note-entry-date"
              />
            </div>

            {/* Original Invoice Indicator / Selector */}
            <div className="form-group">
              <label className="form-label">Original Sale Invoice *</label>
              {originalInvoice ? (
                <div
                  style={{
                    background: 'var(--bg-input)',
                    border: '1px solid var(--border-color)',
                    borderRadius: '8px',
                    padding: '6px 12px',
                    fontSize: '0.875rem',
                    display: 'flex',
                    justify: 'space-between',
                    alignItems: 'center',
                  }}
                >
                  <div>
                    <strong>#{originalInvoice.voucher_no}</strong> ({originalInvoice.party_name})
                  </div>
                  <button
                    type="button"
                    style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', fontSize: '0.75rem' }}
                    onClick={() => setOriginalInvoice(null)}
                  >
                    Change
                  </button>
                </div>
              ) : (
                <SearchSelect
                  id="search-original-invoice"
                  endpoint="/transactions/sale"
                  value={null}
                  onChange={(inv) => {
                    if (inv) {
                      setOriginalInvoice({
                        id: inv.id,
                        voucher_no: inv.voucher_no,
                        party_name: inv.party_name,
                        party_id: inv.party_id,
                      });
                      if (inv.party_id) setParty({ id: inv.party_id, name: inv.party_name });
                    }
                  }}
                  placeholder="Search invoice number..."
                  getOptionSubtext={(o) => `${o.entry_date?.slice(0, 10)} · ₹ ${fmtN(o.grand_total)}`}
                  required
                />
              )}
            </div>
          </div>

          <div className="form-grid-2">
            {/* Party */}
            <SearchSelect
              id="note-party-select"
              label="Party / Customer *"
              endpoint="/accounts"
              queryParams={{ is_party: 'true' }}
              value={party}
              onChange={setParty}
              placeholder="Search customer..."
              required
            />

            {/* Narration */}
            <div className="form-group">
              <label className="form-label">Narration / Reason for Adjustment</label>
              <input
                type="text"
                className="form-input"
                value={narration}
                onChange={(e) => setNarration(e.target.value)}
                placeholder="e.g. Rate difference credit, damaged goods return"
                id="note-narration"
              />
            </div>
          </div>
        </div>

        {/* Line Items Table */}
        <div className="glass-panel" style={{ padding: '1.5rem', marginBottom: '1.5rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
            <h3 style={{ fontSize: '0.95rem', fontWeight: 600, margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Layers size={16} /> Adjustment Items
            </h3>
            <button type="button" className="btn btn-secondary btn-sm" onClick={addLine} id="add-note-line-btn">
              <Plus size={14} /> Add Line
            </button>
          </div>

          <div style={{ overflowX: 'auto' }}>
            <table className="data-table" style={{ width: '100%', fontSize: '0.85rem' }}>
              <thead>
                <tr>
                  <th style={{ width: '30%' }}>Item Description *</th>
                  <th style={{ width: '10%' }}>Qty</th>
                  <th style={{ width: '12%' }}>Rate (₹)</th>
                  <th style={{ width: '10%' }}>SGST %</th>
                  <th style={{ width: '10%' }}>CGST %</th>
                  <th style={{ width: '15%' }}>Taxable Amt (₹)</th>
                  <th style={{ width: '8%' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {lines.map((line, idx) => {
                  const taxable = computeLineAmt(line);
                  return (
                    <tr key={line.id}>
                      <td>
                        <SearchSelect
                          id={`note-item-select-${idx}`}
                          endpoint="/items"
                          value={line.item}
                          onChange={(val) => updateLine(idx, 'item', val)}
                          placeholder="Select item..."
                          required
                        />
                      </td>
                      <td>
                        <input
                          type="number"
                          step="any"
                          className="form-input"
                          value={line.qty}
                          onChange={(e) => updateLine(idx, 'qty', e.target.value)}
                        />
                      </td>
                      <td>
                        <input
                          type="number"
                          step="any"
                          className="form-input"
                          value={line.rate}
                          onChange={(e) => updateLine(idx, 'rate', e.target.value)}
                        />
                      </td>
                      <td>
                        <input
                          type="number"
                          step="any"
                          className="form-input"
                          value={line.sgst_rate}
                          onChange={(e) => updateLine(idx, 'sgst_rate', e.target.value)}
                        />
                      </td>
                      <td>
                        <input
                          type="number"
                          step="any"
                          className="form-input"
                          value={line.cgst_rate}
                          onChange={(e) => updateLine(idx, 'cgst_rate', e.target.value)}
                        />
                      </td>
                      <td style={{ fontWeight: 600, verticalAlign: 'middle' }}>
                        ₹ {fmtN(taxable)}
                      </td>
                      <td style={{ verticalAlign: 'middle' }}>
                        {lines.length > 1 && (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => removeLine(idx)}
                            style={{ color: '#ef4444' }}
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Calculations Summary Footer */}
          <div
            style={{
              marginTop: '1.5rem',
              paddingTop: '1rem',
              borderTop: '1px solid var(--border-color)',
              display: 'flex',
              justify: 'flex-end',
            }}
          >
            <div style={{ width: '280px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem', marginBottom: '4px' }}>
                <span style={{ color: 'var(--text-muted)' }}>Subtotal:</span>
                <span>₹ {fmtN(subtotal)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem', marginBottom: '4px' }}>
                <span style={{ color: 'var(--text-muted)' }}>SGST + CGST:</span>
                <span>₹ {fmtN(totalSGST + totalCGST)}</span>
              </div>
              <div
                style={{
                  display: 'flex',
                  justify: 'space-between',
                  fontWeight: 700,
                  fontSize: '1.05rem',
                  color: noteType === 'Credit Note' ? 'var(--accent-primary)' : '#f59e0b',
                  paddingTop: '6px',
                  borderTop: '1px solid var(--border-color)',
                  marginTop: '4px',
                }}
              >
                <span>Total Adjustment:</span>
                <span>₹ {fmtN(grandTotal)}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Submit */}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '1rem' }}>
          <button
            type="submit"
            className="btn btn-primary"
            style={{
              background: noteType === 'Credit Note' ? 'var(--accent-primary)' : '#f59e0b',
              borderColor: noteType === 'Credit Note' ? 'var(--accent-primary)' : '#f59e0b',
            }}
            disabled={loading}
            id="submit-credit-note-btn"
          >
            {loading ? <RefreshCw size={16} className="spin" /> : <Save size={16} />}
            {loading ? 'Posting Note...' : `Issue ${noteType}`}
          </button>
        </div>
      </form>
    </div>
  );
}
