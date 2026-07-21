import React, { useState } from 'react';
import { DateRangeFilter } from '../components/DateRangeFilter';
import { TrendingUp, AlertCircle, Percent } from 'lucide-react';
import api from '../services/api';

const fmt = (n) => Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 });

export const AgentCommissionPage = () => {
  const today    = new Date().toISOString().slice(0, 10);
  const fyStart  = new Date().getMonth() >= 3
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
      const res = await api.get('/agents/commission-report', {
        params: { from_date: fromDate, to_date: toDate },
      });
      setReport(res.data);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to load commission report.');
    } finally { setLoading(false); }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Agent Commission Report</h1>
          <p className="page-subtitle">Commission earned per agent/broker based on sales invoices</p>
        </div>
      </div>

      {error && <div style={{ background:'rgba(239,68,68,0.15)', border:'1px solid rgba(239,68,68,0.3)', borderRadius:'8px', padding:'0.75rem 1rem', marginBottom:'1rem', color:'#f87171', display:'flex', gap:'0.5rem' }}><AlertCircle size={18}/><span>{error}</span></div>}

      <div className="glass-panel" style={{ padding:'1.5rem', marginBottom:'1.5rem' }}>
        <DateRangeFilter
          fromDate={fromDate} toDate={toDate}
          onFromDateChange={setFromDate} onToDateChange={setToDate}
          onApply={loadReport}
          loading={loading}
          label="Report Period"
        />
      </div>

      {report && (
        <>
          {/* Summary cards */}
          <div style={{ display:'grid', gridTemplateColumns:'repeat(3, 1fr)', gap:'1rem', marginBottom:'1.5rem' }}>
            <div className="glass-panel" style={{ padding:'1.25rem', textAlign:'center' }}>
              <p style={{ color:'var(--text-muted)', fontSize:'0.8rem', marginBottom:'0.3rem' }}>Total Agents</p>
              <p style={{ fontSize:'2rem', fontWeight:700 }}>{report.agents.length}</p>
            </div>
            <div className="glass-panel" style={{ padding:'1.25rem', textAlign:'center' }}>
              <p style={{ color:'var(--text-muted)', fontSize:'0.8rem', marginBottom:'0.3rem' }}>Total Invoice Value</p>
              <p style={{ fontSize:'1.5rem', fontWeight:700, fontFamily:'monospace' }}>
                ₹ {fmt(report.agents.reduce((s, a) => s + a.total_invoice_value, 0))}
              </p>
            </div>
            <div className="glass-panel" style={{ padding:'1.25rem', textAlign:'center', background:'rgba(251,191,36,0.06)' }}>
              <p style={{ color:'var(--text-muted)', fontSize:'0.8rem', marginBottom:'0.3rem' }}>Total Commission Payable</p>
              <p style={{ fontSize:'1.5rem', fontWeight:700, fontFamily:'monospace', color:'#fbbf24' }}>
                ₹ {fmt(report.total_commission)}
              </p>
            </div>
          </div>

          <div className="glass-panel" style={{ padding:'1.5rem' }}>
            <h3 style={{ fontSize:'1rem', fontWeight:600, marginBottom:'1rem' }}>Agent-wise Breakdown</h3>
            <div className="table-container">
              <table className="custom-table" id="commission-report-table">
                <thead>
                  <tr>
                    <th>Agent / Broker</th>
                    <th style={{ textAlign:'right' }}>Invoices</th>
                    <th style={{ textAlign:'right' }}>Total Invoice Value (₹)</th>
                    <th style={{ textAlign:'right' }}>Commission %</th>
                    <th style={{ textAlign:'right' }}>Commission Amount (₹)</th>
                  </tr>
                </thead>
                <tbody>
                  {report.agents.length === 0 ? (
                    <tr><td colSpan={5} style={{ textAlign:'center', color:'var(--text-muted)', padding:'2rem' }}>No sales with agents found for this period.</td></tr>
                  ) : report.agents.map(a => (
                    <tr key={a.agent_id}>
                      <td>
                        <div style={{ display:'flex', alignItems:'center', gap:'0.5rem' }}>
                          <TrendingUp size={15} style={{ color:'var(--accent)' }}/>
                          <span style={{ fontWeight:600 }}>{a.agent_name}</span>
                        </div>
                      </td>
                      <td style={{ textAlign:'right' }}>{a.invoice_count}</td>
                      <td style={{ textAlign:'right', fontFamily:'monospace' }}>₹ {fmt(a.total_invoice_value)}</td>
                      <td style={{ textAlign:'right' }}>
                        <span style={{ display:'inline-flex', alignItems:'center', gap:'0.2rem', color:'#fbbf24', fontWeight:700 }}>
                          <Percent size={13}/>{a.commission_pct}
                        </span>
                      </td>
                      <td style={{ textAlign:'right', fontFamily:'monospace', fontWeight:700, color:'#fbbf24' }}>
                        ₹ {fmt(a.commission_amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                {report.agents.length > 0 && (
                  <tfoot>
                    <tr style={{ borderTop:'2px solid var(--border)', fontWeight:700 }}>
                      <td colSpan={2}>Grand Total</td>
                      <td style={{ textAlign:'right', fontFamily:'monospace' }}>₹ {fmt(report.agents.reduce((s, a) => s + a.total_invoice_value, 0))}</td>
                      <td></td>
                      <td style={{ textAlign:'right', fontFamily:'monospace', color:'#fbbf24' }}>₹ {fmt(report.total_commission)}</td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>
        </>
      )}

      {!report && !loading && (
        <div className="glass-panel" style={{ padding:'3rem', textAlign:'center', color:'var(--text-muted)' }}>
          <TrendingUp size={40} style={{ opacity:0.3, marginBottom:'0.75rem' }}/>
          <p>Select a date range and click <strong>Apply</strong> to generate the commission report.</p>
        </div>
      )}
    </div>
  );
};
