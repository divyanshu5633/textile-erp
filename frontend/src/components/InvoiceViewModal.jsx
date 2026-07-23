import React, { useState, useEffect, useCallback } from 'react';
import { X, Printer, FileCheck, Truck, CheckCircle2, AlertCircle, RefreshCw, QrCode } from 'lucide-react';
import api from '../services/api';

const fmtN = (n) => Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 });

export const InvoiceViewModal = ({ invoiceId, onClose, onUpdate }) => {
  const [data, setData]       = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState('');
  const [actionMsg, setActionMsg] = useState('');

  // Actions loading
  const [generatingIrn, setGeneratingIrn]   = useState(false);
  const [generatingEway, setGeneratingEway] = useState(false);

  // Missing vehicle number inline edit
  const [vehicleInput, setVehicleInput] = useState('');
  const [savingVehicle, setSavingVehicle] = useState(false);

  const fetchInvoice = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get(`/transactions/${invoiceId}`);
      setData(res.data);
      if (res.data?.entry?.vehicle_number) {
        setVehicleInput(res.data.entry.vehicle_number);
      }
    } catch {
      setError('Failed to load invoice details.');
    } finally {
      setLoading(false);
    }
  }, [invoiceId]);

  useEffect(() => {
    if (invoiceId) fetchInvoice();
  }, [invoiceId, fetchInvoice]);

  const handleGenerateIrn = async () => {
    setActionMsg(''); setError('');
    setGeneratingIrn(true);
    try {
      const res = await api.post(`/transactions/sale/${invoiceId}/einvoice`);
      setActionMsg('✅ E-Invoice (IRN) generated successfully!');
      fetchInvoice();
      if (onUpdate) onUpdate();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to generate E-Invoice.');
    } finally {
      setGeneratingIrn(false);
    }
  };

  const handleSaveVehicle = async () => {
    if (!vehicleInput.trim()) {
      setError('Please enter a vehicle number.');
      return;
    }
    setSavingVehicle(true); setError('');
    try {
      await api.put(`/transactions/sale/${invoiceId}/transporter`, { vehicle_number: vehicleInput.trim() });
      setActionMsg('Vehicle number updated.');
      fetchInvoice();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to update vehicle number.');
    } finally {
      setSavingVehicle(false);
    }
  };

  const handleGenerateEway = async () => {
    setActionMsg(''); setError('');
    setGeneratingEway(true);
    try {
      const res = await api.post(`/transactions/sale/${invoiceId}/ewaybill`);
      setActionMsg('✅ E-Way Bill generated successfully!');
      fetchInvoice();
      if (onUpdate) onUpdate();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to generate E-Way Bill.');
    } finally {
      setGeneratingEway(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  if (!invoiceId) return null;

  const entry = data?.entry;
  const party = data?.party;
  const invLines = data?.invoice_lines || [];

  // Subtotals
  const subtotal = invLines.reduce((s, l) => s + parseFloat(l.taxable_amt || 0), 0);
  const totalSGST = invLines.reduce((s, l) => s + parseFloat(l.sgst_amt || 0), 0);
  const totalCGST = invLines.reduce((s, l) => s + parseFloat(l.cgst_amt || 0), 0);
  const totalIGST = invLines.reduce((s, l) => s + parseFloat(l.igst_amt || 0), 0);
  const totalTCS  = invLines.reduce((s, l) => s + parseFloat(l.tcs_amt || 0), 0);
  const grandTotal = subtotal + totalSGST + totalCGST + totalIGST + totalTCS;

  const hasVehicle = Boolean((entry?.vehicle_number || '').trim());

  return (
    <div style={{
      position:'fixed', top:0, left:0, right:0, bottom:0,
      background:'rgba(15,23,42,0.75)', backdropFilter:'blur(4px)',
      display:'flex', alignItems:'center', justifyContent:'center', zIndex:1000, padding:'1rem'
    }} className="modal-backdrop">
      <div style={{
        background:'var(--bg-card, #1e293b)', border:'1px solid var(--border-color, rgba(255,255,255,0.1))',
        borderRadius:'12px', width:'100%', maxWidth:'900px', maxHeight:'90vh', overflowY:'auto',
        boxShadow:'0 25px 50px -12px rgba(0,0,0,0.5)', display:'flex', flexDirection:'column'
      }} className="modal-content printable-invoice">

        {/* Modal Header */}
        <div style={{
          padding:'1rem 1.5rem', borderBottom:'1px solid var(--border-color, rgba(255,255,255,0.1))',
          display:'flex', justifyContent:'space-between', alignItems:'center', background:'rgba(0,0,0,0.2)'
        }} className="no-print">
          <div style={{ display:'flex', alignItems:'center', gap:'0.75rem' }}>
            <FileCheck size={20} style={{ color:'var(--accent, #38bdf8)' }}/>
            <h2 style={{ fontSize:'1.1rem', fontWeight:600, margin:0 }}>
              Sales Invoice #{entry?.voucher_no || ''}
            </h2>
          </div>
          <div style={{ display:'flex', alignItems:'center', gap:'0.5rem' }}>
            <button onClick={handlePrint} className="btn btn-secondary btn-sm" id="print-invoice-btn">
              <Printer size={15}/> Print Invoice
            </button>
            <button onClick={onClose} className="clear-btn" style={{ padding:'0.4rem' }}>
              <X size={20}/>
            </button>
          </div>
        </div>

        {/* Body content */}
        <div style={{ padding:'1.5rem', flex:1 }}>
          {loading ? (
            <div style={{ textAlign:'center', padding:'3rem', color:'var(--text-muted)' }}>Loading invoice details…</div>
          ) : error && !data ? (
            <div style={{ color:'var(--danger)', padding:'1.5rem', display:'flex', gap:'0.5rem' }}>
              <AlertCircle size={18}/><span>{error}</span>
            </div>
          ) : (
            <>
              {/* Feedback banners (screen only) */}
              {actionMsg && (
                <div style={{ background:'rgba(16,185,129,0.15)', border:'1px solid rgba(16,185,129,0.3)', borderRadius:'8px', padding:'0.75rem 1rem', marginBottom:'1rem', color:'#34d399', fontSize:'0.875rem', display:'flex', alignItems:'center', gap:'0.5rem' }} className="no-print">
                  <CheckCircle2 size={16}/><span>{actionMsg}</span>
                </div>
              )}
              {error && (
                <div style={{ background:'rgba(239,68,68,0.15)', border:'1px solid rgba(239,68,68,0.3)', borderRadius:'8px', padding:'0.75rem 1rem', marginBottom:'1rem', color:'#f87171', fontSize:'0.875rem', display:'flex', alignItems:'center', gap:'0.5rem' }} className="no-print">
                  <AlertCircle size={16}/><span>{error}</span>
                </div>
              )}

              {/* Government Compliance Actions Card (Screen view only) */}
              <div style={{
                background:'rgba(30, 41, 59, 0.7)', border:'1px solid var(--accent-primary, #6366f1)',
                borderRadius:'10px', padding:'1rem 1.25rem', marginBottom:'1.5rem'
              }} className="no-print" id="gov-compliance-card">
                <div style={{ fontSize:'0.9rem', fontWeight:700, marginBottom:'0.75rem', display:'flex', alignItems:'center', gap:'0.5rem', color:'#818cf8' }}>
                  <FileCheck size={18}/> GST Compliance Actions (E-Invoice &amp; E-Way Bill)
                </div>

                <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:'1rem' }}>
                  {/* E-Invoice Box */}
                  <div style={{ background:'rgba(0,0,0,0.2)', padding:'0.85rem', borderRadius:'8px', border:'1px solid rgba(255,255,255,0.06)' }}>
                    <div style={{ fontWeight:600, fontSize:'0.85rem', marginBottom:'0.4rem', color:'var(--text)' }}>
                      E-Invoice (IRN)
                    </div>
                    {entry?.irn ? (
                      <div>
                        <span className="badge badge-success" style={{ fontSize:'0.72rem', marginBottom:'0.4rem', display:'inline-block' }}>
                          ✓ IRN Generated
                        </span>
                        <div style={{ fontFamily:'monospace', fontSize:'0.75rem', color:'#34d399', wordBreak:'break-all', background:'rgba(0,0,0,0.3)', padding:'0.4rem', borderRadius:'4rem', border:'1px solid rgba(52,211,153,0.2)' }}>
                          {entry.irn}
                        </div>
                        <div style={{ fontSize:'0.75rem', color:'var(--text-muted)', marginTop:'0.3rem' }}>
                          Ack No: {entry.ack_no} · {entry.ack_date ? new Date(entry.ack_date).toLocaleDateString('en-IN') : ''}
                        </div>
                      </div>
                    ) : (
                      <div>
                        <p style={{ fontSize:'0.78rem', color:'var(--text-muted)', marginBottom:'0.6rem' }}>
                          Generate 64-character IRN string for GST e-invoicing compliance.
                        </p>
                        <button
                          id="btn-generate-einvoice"
                          onClick={handleGenerateIrn}
                          disabled={generatingIrn}
                          className="btn btn-primary btn-sm"
                          style={{ width:'100%' }}
                        >
                          <FileCheck size={14}/>
                          <span>{generatingIrn ? 'Generating IRN…' : 'Generate E-Invoice (IRN)'}</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {/* E-Way Bill Box */}
                  <div style={{ background:'rgba(0,0,0,0.2)', padding:'0.85rem', borderRadius:'8px', border:'1px solid rgba(255,255,255,0.06)' }}>
                    <div style={{ fontWeight:600, fontSize:'0.85rem', marginBottom:'0.4rem', color:'var(--text)' }}>
                      E-Way Bill
                    </div>
                    {entry?.eway_bill_no ? (
                      <div>
                        <span className="badge badge-success" style={{ fontSize:'0.72rem', marginBottom:'0.4rem', display:'inline-block' }}>
                          ✓ E-Way Bill Generated
                        </span>
                        <div style={{ fontFamily:'monospace', fontSize:'0.9rem', fontWeight:700, color:'#38bdf8', background:'rgba(0,0,0,0.3)', padding:'0.4rem', borderRadius:'4px', letterSpacing:'1px' }}>
                          {entry.eway_bill_no}
                        </div>
                        <div style={{ fontSize:'0.75rem', color:'var(--text-muted)', marginTop:'0.3rem' }}>
                          Valid until: {entry.eway_bill_valid_until ? new Date(entry.eway_bill_valid_until).toLocaleString('en-IN') : 'N/A'}
                        </div>
                      </div>
                    ) : (
                      <div>
                        {!hasVehicle ? (
                          <div>
                            <div style={{ fontSize:'0.78rem', color:'#fb923c', marginBottom:'0.5rem', display:'flex', alignItems:'center', gap:'0.3rem' }}>
                              <AlertCircle size={14}/> Vehicle number required for E-Way Bill
                            </div>
                            <div style={{ display:'flex', gap:'0.4rem', marginBottom:'0.4rem' }}>
                              <input
                                id="modal-vehicle-input"
                                type="text"
                                className="form-input"
                                style={{ fontSize:'0.8rem', padding:'0.3rem 0.5rem' }}
                                placeholder="Enter vehicle no. (e.g. GJ05 AB 1234)"
                                value={vehicleInput}
                                onChange={e => setVehicleInput(e.target.value)}
                              />
                              <button onClick={handleSaveVehicle} disabled={savingVehicle} className="btn btn-secondary btn-sm" id="btn-save-modal-vehicle">
                                Save
                              </button>
                            </div>
                          </div>
                        ) : (
                          <p style={{ fontSize:'0.78rem', color:'var(--text-muted)', marginBottom:'0.6rem' }}>
                            Vehicle: <strong style={{ color:'var(--text)' }}>{entry.vehicle_number}</strong>
                          </p>
                        )}
                        <button
                          id="btn-generate-ewaybill"
                          onClick={handleGenerateEway}
                          disabled={generatingEway}
                          className="btn btn-secondary btn-sm"
                          style={{ width:'100%', borderColor:'#38bdf8', color:'#38bdf8' }}
                        >
                          <Truck size={14}/>
                          <span>{generatingEway ? 'Generating E-Way Bill…' : 'Generate E-Way Bill'}</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Printable Invoice Card */}
              <div style={{ border:'1px solid var(--border-color, rgba(255,255,255,0.1))', borderRadius:'8px', padding:'1.5rem', background:'rgba(255,255,255,0.02)' }}>
                {/* Header */}
                <div style={{ display:'flex', justifyContent:'space-between', borderBottom:'2px solid var(--border-color, #334155)', paddingBottom:'1rem', marginBottom:'1rem' }}>
                  <div>
                    <h1 style={{ fontSize:'1.25rem', fontWeight:700, margin:0, color:'var(--text)' }}>TAX INVOICE</h1>
                    <div style={{ fontSize:'0.85rem', color:'var(--text-muted)', marginTop:'0.2rem' }}>TEXTILE FABRICS ERP CORP</div>
                    <div style={{ fontSize:'0.8rem', color:'var(--text-muted)' }}>GSTIN: 24AAACT1234F1Z9 · Surat, Gujarat</div>
                  </div>
                  <div style={{ textAlign:'right' }}>
                    <div style={{ fontSize:'1.1rem', fontWeight:700, color:'var(--accent, #38bdf8)' }}>
                      Invoice #{entry?.voucher_no}
                    </div>
                    <div style={{ fontSize:'0.85rem', color:'var(--text-muted)' }}>
                      Date: {entry?.entry_date ? new Date(entry.entry_date).toLocaleDateString('en-IN') : ''}
                    </div>
                  </div>
                </div>

                {/* IRN & E-Way Header Banner (if generated) */}
                {(entry?.irn || entry?.eway_bill_no) && (
                  <div style={{ background:'rgba(0,0,0,0.25)', border:'1px solid var(--border-color, rgba(255,255,255,0.1))', borderRadius:'6px', padding:'0.75rem 1rem', marginBottom:'1rem', display:'flex', justifyContent:'space-between', alignItems:'center' }}>
                    <div style={{ flex:1 }}>
                      {entry?.irn && (
                        <div style={{ marginBottom:'0.3rem' }}>
                          <span style={{ fontSize:'0.75rem', fontWeight:600, color:'var(--text-muted)' }}>IRN: </span>
                          <span style={{ fontFamily:'monospace', fontSize:'0.75rem', color:'#34d399', wordBreak:'break-all' }}>{entry.irn}</span>
                        </div>
                      )}
                      {entry?.eway_bill_no && (
                        <div>
                          <span style={{ fontSize:'0.75rem', fontWeight:600, color:'var(--text-muted)' }}>E-Way Bill No: </span>
                          <span style={{ fontFamily:'monospace', fontSize:'0.85rem', fontWeight:700, color:'#38bdf8' }}>{entry.eway_bill_no}</span>
                          <span style={{ fontSize:'0.75rem', color:'var(--text-muted)', marginLeft:'0.75rem' }}>
                            Valid Until: {entry.eway_bill_valid_until ? new Date(entry.eway_bill_valid_until).toLocaleDateString('en-IN') : ''}
                          </span>
                        </div>
                      )}
                    </div>
                    <div style={{ width:'50px', height:'50px', border:'1px border var(--border-color)', display:'flex', alignItems:'center', justifyContent:'center', color:'var(--text-muted)' }}>
                      <QrCode size={40}/>
                    </div>
                  </div>
                )}

                {/* Buyer & Transporter Info */}
                <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:'1.5rem', marginBottom:'1.5rem' }}>
                  <div>
                    <div style={{ fontSize:'0.75rem', textTransform:'uppercase', fontWeight:700, color:'var(--text-muted)', marginBottom:'0.3rem' }}>
                      Billed To (Customer)
                    </div>
                    <div style={{ fontWeight:600, fontSize:'0.95rem' }}>{party?.name || 'Customer'}</div>
                    <div style={{ fontSize:'0.82rem', color:'var(--text-muted)' }}>{party?.address || 'Surat, Gujarat'}</div>
                    <div style={{ fontSize:'0.82rem', color:'var(--text-muted)' }}>GSTIN: {party?.gst_number || 'URP'}</div>
                    {party?.phone && <div style={{ fontSize:'0.82rem', color:'var(--text-muted)' }}>Ph: {party.phone}</div>}
                  </div>
                  <div>
                    <div style={{ fontSize:'0.75rem', textTransform:'uppercase', fontWeight:700, color:'var(--text-muted)', marginBottom:'0.3rem' }}>
                      Transport &amp; Dispatch Details
                    </div>
                    <div style={{ fontSize:'0.85rem' }}>
                      Transporter: <strong>{entry?.transporter_name || 'Direct Delivery / N/A'}</strong>
                    </div>
                    <div style={{ fontSize:'0.85rem' }}>
                      Vehicle No: <strong>{entry?.vehicle_number || 'N/A'}</strong>
                    </div>
                    <div style={{ fontSize:'0.85rem' }}>
                      LR / GR No: <strong>{entry?.lr_number || 'N/A'}</strong>
                    </div>
                  </div>
                </div>

                {/* Items Table */}
                <table className="custom-table" style={{ width:'100%', marginBottom:'1rem' }}>
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Item Description</th>
                      <th>HSN</th>
                      <th style={{ textAlign:'right' }}>Qty</th>
                      <th style={{ textAlign:'right' }}>Rate (₹)</th>
                      <th style={{ textAlign:'right' }}>Disc</th>
                      <th style={{ textAlign:'right' }}>Freight</th>
                      <th style={{ textAlign:'right' }}>Taxable (₹)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {invLines.map((l, i) => (
                      <tr key={l.id || i}>
                        <td>{i + 1}</td>
                        <td style={{ fontWeight:500 }}>{l.item_name}</td>
                        <td style={{ fontFamily:'monospace', fontSize:'0.8rem' }}>{l.hsn_code || '—'}</td>
                        <td style={{ textAlign:'right' }}>{fmtN(l.qty)} {l.unit}</td>
                        <td style={{ textAlign:'right', fontFamily:'monospace' }}>₹ {fmtN(l.rate)}</td>
                        <td style={{ textAlign:'right', fontSize:'0.8rem' }}>
                          {l.discount_pct > 0 ? `${l.discount_pct}%` : (l.discount_amt > 0 ? `₹${l.discount_amt}` : '—')}
                        </td>
                        <td style={{ textAlign:'right', fontSize:'0.8rem' }}>{l.freight > 0 ? `₹${l.freight}` : '—'}</td>
                        <td style={{ textAlign:'right', fontFamily:'monospace', fontWeight:600 }}>₹ {fmtN(l.taxable_amt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                {/* Totals Summary */}
                <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-start' }}>
                  <div style={{ maxWidth:'400px', fontSize:'0.8rem', color:'var(--text-muted)' }}>
                    <strong>Narration:</strong> {entry?.narration || 'Sales bill'}
                    <div style={{ marginTop:'0.5rem' }}>Terms: Payment due in 30 days. E.&amp;O.E.</div>
                  </div>
                  <div style={{ width:'280px', fontSize:'0.85rem' }}>
                    <div style={{ display:'flex', justifyContent:'space-between', padding:'0.2rem 0' }}>
                      <span>Taxable Subtotal</span><span>₹ {fmtN(subtotal)}</span>
                    </div>
                    {totalSGST > 0 && (
                      <div style={{ display:'flex', justifyContent:'space-between', padding:'0.2rem 0' }}>
                        <span>SGST</span><span>+ ₹ {fmtN(totalSGST)}</span>
                      </div>
                    )}
                    {totalCGST > 0 && (
                      <div style={{ display:'flex', justifyContent:'space-between', padding:'0.2rem 0' }}>
                        <span>CGST</span><span>+ ₹ {fmtN(totalCGST)}</span>
                      </div>
                    )}
                    {totalIGST > 0 && (
                      <div style={{ display:'flex', justifyContent:'space-between', padding:'0.2rem 0' }}>
                        <span>IGST</span><span>+ ₹ {fmtN(totalIGST)}</span>
                      </div>
                    )}
                    {totalTCS > 0 && (
                      <div style={{ display:'flex', justifyContent:'space-between', padding:'0.2rem 0', color:'#a78bfa' }}>
                        <span>TCS</span><span>+ ₹ {fmtN(totalTCS)}</span>
                      </div>
                    )}
                    <div style={{ display:'flex', justifyContent:'space-between', padding:'0.5rem 0', borderTop:'2px solid var(--border-color, #334155)', fontWeight:700, fontSize:'1rem', color:'var(--accent, #38bdf8)' }}>
                      <span>Grand Total</span><span>₹ {fmtN(grandTotal)}</span>
                    </div>
                  </div>
                </div>

              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
