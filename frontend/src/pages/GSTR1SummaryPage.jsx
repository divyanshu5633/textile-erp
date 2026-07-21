import React, { useState } from 'react';
import { DateRangeFilter } from '../components/DateRangeFilter';
import { FileText, AlertCircle } from 'lucide-react';
import api from '../services/api';

const fmt  = (n) => Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 });
const fmtN = (n) => Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 0 });

export const GSTR1SummaryPage = () => {
  const today   = new Date().toISOString().slice(0, 10);
  const fyStart = new Date().getMonth() >= 3
    ? `${new Date().getFullYear()}-04-01`
    : `${new Date().getFullYear() - 1}-04-01`;

  const [fromDate, setFromDate] = useState(fyStart);
  const [toDate, setToDate]     = useState(today);
  const [report, setReport]     = useState(null);
  const [loading, setLoading]   = useState(false);
  const [error, setError]       = useState('');

  const loadReport = async () => {
    setLoading(true); setError('');
    try {
      const res = await api.get('/reports/gstr1-summary', {
        params: { from_date: fromDate, to_date: toDate },
      });
      setReport(res.data);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to load GSTR-1 summary.');
    } finally { setLoading(false); }
  };

  const thStyle = { textAlign:'right', fontSize:'0.8rem' };
  const tdNum   = { textAlign:'right', fontFamily:'monospace' };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">GSTR-1 Summary</h1>
          <p className="page-subtitle">Internal GST summary — taxable value, CGST, SGST, IGST grouped by month</p>
        </div>
      </div>

      {error && <div style={{ background:'rgba(239,68,68,0.15)', border:'1px solid rgba(239,68,68,0.3)', borderRadius:'8px', padding:'0.75rem 1rem', marginBottom:'1rem', color:'#f87171', display:'flex', gap:'0.5rem' }}><AlertCircle size={18}/><span>{error}</span></div>}

      <div className="glass-panel" style={{ padding:'1.5rem', marginBottom:'1.5rem' }}>
        <div style={{ display:'flex', alignItems:'center', gap:'0.5rem', marginBottom:'0.75rem' }}>
          <span style={{ fontSize:'0.8rem', color:'var(--text-muted)', padding:'0.25rem 0.75rem', background:'rgba(245,158,11,0.15)', color:'#fbbf24', borderRadius:'20px', fontWeight:600 }}>
            ⚠ Internal Use Only — Not Government XML Format
          </span>
        </div>
        <DateRangeFilter
          fromDate={fromDate} toDate={toDate}
          onFromDateChange={setFromDate} onToDateChange={setToDate}
          onApply={loadReport}
          loading={loading}
          label="GST Period"
        />
      </div>

      {report && (
        <>
          {/* Grand total cards */}
          <div style={{ display:'grid', gridTemplateColumns:'repeat(5, 1fr)', gap:'1rem', marginBottom:'1.5rem' }}>
            {[
              { label:'Taxable Value', value: report.totals.taxable_value, color:'var(--text-primary)' },
              { label:'CGST Collected', value: report.totals.cgst,          color:'#60a5fa' },
              { label:'SGST Collected', value: report.totals.sgst,          color:'#a78bfa' },
              { label:'IGST Collected', value: report.totals.igst,          color:'#f9a8d4' },
              { label:'Total Invoice',  value: report.totals.invoice_total, color:'#34d399' },
            ].map(c => (
              <div key={c.label} className="glass-panel" style={{ padding:'1rem', textAlign:'center' }}>
                <p style={{ color:'var(--text-muted)', fontSize:'0.75rem', marginBottom:'0.3rem' }}>{c.label}</p>
                <p style={{ fontSize:'1.1rem', fontWeight:700, fontFamily:'monospace', color:c.color }}>₹ {fmt(c.value)}</p>
              </div>
            ))}
          </div>

          <div className="glass-panel" style={{ padding:'1.5rem' }}>
            <h3 style={{ fontSize:'1rem', fontWeight:600, marginBottom:'1rem' }}>Month-wise GST Summary</h3>
            <div className="table-container">
              <table className="custom-table" id="gstr1-table">
                <thead>
                  <tr>
                    <th>Month</th>
                    <th style={thStyle}>Taxable Value (₹)</th>
                    <th style={thStyle}>CGST (₹)</th>
                    <th style={thStyle}>SGST (₹)</th>
                    <th style={thStyle}>IGST (₹)</th>
                    <th style={thStyle}>Total GST (₹)</th>
                    <th style={thStyle}>Invoice Total (₹)</th>
                  </tr>
                </thead>
                <tbody>
                  {report.months.length === 0 ? (
                    <tr><td colSpan={7} style={{ textAlign:'center', color:'var(--text-muted)', padding:'2rem' }}>No sale invoices in this period.</td></tr>
                  ) : report.months.map(m => (
                    <tr key={m.month_key}>
                      <td style={{ fontWeight:600 }}>{m.month_label}</td>
                      <td style={tdNum}>₹ {fmt(m.taxable_value)}</td>
                      <td style={{ ...tdNum, color:'#60a5fa' }}>₹ {fmt(m.cgst)}</td>
                      <td style={{ ...tdNum, color:'#a78bfa' }}>₹ {fmt(m.sgst)}</td>
                      <td style={{ ...tdNum, color:'#f9a8d4' }}>₹ {fmt(m.igst)}</td>
                      <td style={tdNum}>₹ {fmt(m.total_gst)}</td>
                      <td style={{ ...tdNum, fontWeight:700, color:'#34d399' }}>₹ {fmt(m.invoice_total)}</td>
                    </tr>
                  ))}
                </tbody>
                {report.months.length > 0 && (
                  <tfoot>
                    <tr style={{ borderTop:'2px solid var(--border)', fontWeight:700, background:'rgba(255,255,255,0.04)' }}>
                      <td>Total</td>
                      <td style={tdNum}>₹ {fmt(report.totals.taxable_value)}</td>
                      <td style={{ ...tdNum, color:'#60a5fa' }}>₹ {fmt(report.totals.cgst)}</td>
                      <td style={{ ...tdNum, color:'#a78bfa' }}>₹ {fmt(report.totals.sgst)}</td>
                      <td style={{ ...tdNum, color:'#f9a8d4' }}>₹ {fmt(report.totals.igst)}</td>
                      <td style={tdNum}>₹ {fmt(report.totals.total_gst)}</td>
                      <td style={{ ...tdNum, fontWeight:700, color:'#34d399' }}>₹ {fmt(report.totals.invoice_total)}</td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>

            <p style={{ fontSize:'0.75rem', color:'var(--text-muted)', marginTop:'1rem' }}>
              * This is an internal summary computed from the ledger. It is not the official GSTR-1 format required for government filing.
              The taxable value and GST amounts are derived from journal entries of type "Sale".
            </p>
          </div>
        </>
      )}

      {!report && !loading && (
        <div className="glass-panel" style={{ padding:'3rem', textAlign:'center', color:'var(--text-muted)' }}>
          <FileText size={40} style={{ opacity:0.3, marginBottom:'0.75rem' }}/>
          <p>Select a date range and click <strong>Apply</strong> to generate the GSTR-1 summary.</p>
        </div>
      )}
    </div>
  );
};
