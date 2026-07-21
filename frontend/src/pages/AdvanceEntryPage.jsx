import React, { useState, useEffect, useCallback } from 'react';
import { SearchSelect } from '../components/SearchSelect';
import { Save, ArrowUpCircle, CheckCircle2, AlertCircle, RefreshCw } from 'lucide-react';
import api from '../services/api';

const fmt = (n) => Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 });

export const AdvanceEntryPage = () => {
  const [party, setParty]           = useState(null);
  const [cashBank, setCashBank]     = useState(null);
  const [saleOrder, setSaleOrder]   = useState(null);
  const [amount, setAmount]         = useState('');
  const [entryDate, setEntryDate]   = useState(new Date().toISOString().slice(0, 10));
  const [remarks, setRemarks]       = useState('');
  const [loading, setLoading]       = useState(false);
  const [error, setError]           = useState('');
  const [success, setSuccess]       = useState('');

  const [advances, setAdvances]       = useState([]);
  const [saleOrders, setSaleOrders]   = useState([]);

  const loadAdvances = useCallback(async () => {
    if (!party) { setAdvances([]); return; }
    try {
      const res = await api.get('/advances', { params: { party_id: party.id } });
      setAdvances(res.data);
    } catch { setAdvances([]); }
  }, [party]);

  const loadSaleOrders = useCallback(async () => {
    if (!party) { setSaleOrders([]); return; }
    try {
      const res = await api.get('/orders/sale', { params: { party_id: party.id, status: 'open' } });
      setSaleOrders(res.data);
    } catch { setSaleOrders([]); }
  }, [party]);

  useEffect(() => { loadAdvances(); loadSaleOrders(); }, [loadAdvances, loadSaleOrders]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(''); setSuccess('');
    if (!party)    { setError('Please select a Party.'); return; }
    if (!cashBank) { setError('Please select a Cash/Bank account.'); return; }
    if (!amount || parseFloat(amount) <= 0) { setError('Enter a valid advance amount.'); return; }

    setLoading(true);
    try {
      const res = await api.post('/advances', {
        party_id:            party.id,
        cash_bank_account_id: cashBank.id,
        sale_order_id:       saleOrder?.id || null,
        amount:              parseFloat(amount),
        entry_date:          entryDate,
        remarks,
      });
      setSuccess(`Advance of ₹ ${fmt(res.data.amount)} posted as ${res.data.voucher_no}`);
      setAmount(''); setRemarks(''); setSaleOrder(null);
      loadAdvances();
      setTimeout(() => setSuccess(''), 4000);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to post advance.');
    } finally { setLoading(false); }
  };

  const totalOutstanding = advances.reduce((s, a) => s + (a.amount - a.adjusted_amount), 0);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Advance Entry <span style={{ fontStyle:'italic', fontWeight:400, fontSize:'1rem', color:'var(--text-muted)' }}>(Upar Entry)</span></h1>
          <p className="page-subtitle">Record advance received from customer before the final invoice</p>
        </div>
      </div>

      {error   && <div style={{ background:'rgba(239,68,68,0.15)', border:'1px solid rgba(239,68,68,0.3)', borderRadius:'8px', padding:'0.75rem 1rem', marginBottom:'1rem', color:'#f87171', display:'flex', gap:'0.5rem' }}><AlertCircle size={18}/><span>{error}</span></div>}
      {success && <div style={{ background:'rgba(16,185,129,0.15)', border:'1px solid rgba(16,185,129,0.3)', borderRadius:'8px', padding:'0.75rem 1rem', marginBottom:'1rem', color:'#34d399', display:'flex', gap:'0.5rem' }}><CheckCircle2 size={18}/><span>{success}</span></div>}

      <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:'1.5rem' }}>
        {/* Entry Form */}
        <div className="glass-panel" style={{ padding:'1.5rem' }}>
          <h3 style={{ fontSize:'1rem', fontWeight:600, marginBottom:'1.25rem', display:'flex', alignItems:'center', gap:'0.5rem' }}>
            <ArrowUpCircle size={18} style={{ color:'var(--accent)' }}/> Post Advance
          </h3>
          <form onSubmit={handleSubmit}>
            <div style={{ display:'flex', flexDirection:'column', gap:'1rem', position:'relative', zIndex:50 }}>
              <SearchSelect
                id="adv-party-select"
                label="Customer / Party *"
                endpoint="/accounts"
                queryParams={{ is_party:'true' }}
                value={party}
                onChange={p => { setParty(p); setSaleOrder(null); }}
                placeholder="Search customer..."
                required
              />

              {/* Sale Order (optional) */}
              <div className="form-group">
                <label className="form-label">Against Sale Order (optional)</label>
                <select
                  className="form-input"
                  value={saleOrder?.id || ''}
                  onChange={e => {
                    const found = saleOrders.find(o => String(o.id) === e.target.value);
                    setSaleOrder(found || null);
                  }}
                  id="adv-sale-order-select"
                >
                  <option value="">— No specific order —</option>
                  {saleOrders.map(o => (
                    <option key={o.id} value={o.id}>{o.order_no} · ₹ {fmt(o.order_value)}</option>
                  ))}
                </select>
              </div>

              <SearchSelect
                id="adv-cashbank-select"
                label="Cash / Bank Account *"
                endpoint="/accounts"
                queryParams={{ group_name: 'Cash-in-Hand,Bank Accounts' }}
                value={cashBank}
                onChange={setCashBank}
                placeholder="Search cash or bank..."
                getOptionSubtext={o => o.group_name}
                required
              />

              <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:'1rem' }}>
                <div className="form-group">
                  <label className="form-label">Date *</label>
                  <input type="date" className="form-input" value={entryDate} onChange={e => setEntryDate(e.target.value)} required />
                </div>
                <div className="form-group">
                  <label className="form-label">Advance Amount (₹) *</label>
                  <input
                    id="adv-amount-input"
                    type="number" step="0.01" className="form-input"
                    value={amount}
                    onChange={e => setAmount(e.target.value)}
                    placeholder="0.00" required
                  />
                </div>
              </div>

              <div className="form-group">
                <label className="form-label">Remarks</label>
                <input type="text" className="form-input" value={remarks} onChange={e => setRemarks(e.target.value)} placeholder="e.g. Advance for SO-0001" />
              </div>

              <div style={{ padding:'0.75rem', background:'rgba(16,185,129,0.08)', borderRadius:'8px', fontSize:'0.85rem', color:'var(--text-muted)' }}>
                <strong>Journal Posting:</strong> Dr. {cashBank?.name || 'Cash/Bank'} &nbsp;|&nbsp; Cr. {party?.name || 'Party'}
              </div>

              <button type="submit" className="btn btn-primary" disabled={loading} id="save-advance-btn">
                <Save size={18}/> <span>{loading ? 'Posting...' : 'Post Advance'}</span>
              </button>
            </div>
          </form>
        </div>

        {/* Outstanding Advances for Party */}
        <div className="glass-panel" style={{ padding:'1.5rem' }}>
          <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:'1rem' }}>
            <h3 style={{ fontSize:'1rem', fontWeight:600 }}>
              {party ? `Advances for ${party.name}` : 'Select a party to view advances'}
            </h3>
            {party && <button className="btn btn-secondary btn-sm" onClick={loadAdvances}><RefreshCw size={14}/></button>}
          </div>

          {party && (
            <>
              {totalOutstanding > 0 && (
                <div style={{ background:'rgba(16,185,129,0.1)', border:'1px solid rgba(16,185,129,0.3)', borderRadius:'8px', padding:'0.75rem 1rem', marginBottom:'1rem', display:'flex', justifyContent:'space-between', alignItems:'center' }}>
                  <span style={{ color:'var(--text-muted)', fontSize:'0.875rem' }}>Total Outstanding Advance</span>
                  <strong style={{ color:'#34d399', fontSize:'1.1rem' }}>₹ {fmt(totalOutstanding)}</strong>
                </div>
              )}
              <div className="table-container">
                <table className="custom-table">
                  <thead>
                    <tr>
                      <th>Voucher</th>
                      <th>Order</th>
                      <th>Date</th>
                      <th>Amount</th>
                      <th>Adjusted</th>
                      <th>Available</th>
                    </tr>
                  </thead>
                  <tbody>
                    {advances.length === 0 ? (
                      <tr><td colSpan={6} style={{ textAlign:'center', color:'var(--text-muted)', padding:'1.5rem' }}>No advances found for this party.</td></tr>
                    ) : advances.map(a => (
                      <tr key={a.id}>
                        <td style={{ fontFamily:'monospace', fontSize:'0.8rem' }}>{a.voucher_no || '—'}</td>
                        <td style={{ fontSize:'0.8rem' }}>{a.order_no || '—'}</td>
                        <td style={{ fontSize:'0.8rem' }}>{new Date(a.entry_date).toLocaleDateString('en-IN')}</td>
                        <td style={{ fontFamily:'monospace' }}>₹ {fmt(a.amount)}</td>
                        <td style={{ fontFamily:'monospace', color:'var(--text-muted)' }}>₹ {fmt(a.adjusted_amount)}</td>
                        <td style={{ fontFamily:'monospace', fontWeight:700, color: a.available > 0 ? '#34d399' : 'var(--text-muted)' }}>
                          ₹ {fmt(a.available)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
