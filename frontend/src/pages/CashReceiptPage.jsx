import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../services/api';
import { SearchSelect } from '../components/SearchSelect';
import {
  Banknote, CheckSquare, Square, AlertCircle, CheckCircle,
  ChevronDown, ChevronUp, Calculator, CalendarDays
} from 'lucide-react';

const ROUND2 = (n) => Math.round(n * 100) / 100;

export const CashReceiptPage = () => {
  const navigate = useNavigate();

  // Form state
  const [entryDate, setEntryDate]           = useState(new Date().toISOString().slice(0, 10));
  const [voucherNo, setVoucherNo]           = useState('');
  const [narration, setNarration]           = useState('');
  const [cashBankAccount, setCashBankAccount] = useState(null);
  const [party, setParty]                   = useState(null);

  // Bills
  const [bills, setBills]                   = useState([]);  // open bills for the party
  const [billsLoading, setBillsLoading]     = useState(false);
  const [selectedBills, setSelectedBills]   = useState({}); // { billId: allocatedAmount }

  // Amount
  const [amount, setAmount]                 = useState('');
  const [amountMode, setAmountMode]         = useState('manual'); // 'manual' | 'from_bills'

  // Submission
  const [saving, setSaving]                 = useState(false);
  const [error, setError]                   = useState('');
  const [success, setSuccess]               = useState('');

  // ── Auto-load voucher number ──────────────────────────────────────────────
  useEffect(() => {
    api.get('/transactions/next-voucher-no', { params: { voucher_type: 'Receipt' } })
      .then((r) => setVoucherNo(r.data.next_voucher_no))
      .catch(() => {});
  }, []);

  // ── Fetch open bills when party changes ──────────────────────────────────
  useEffect(() => {
    if (!party) { setBills([]); setSelectedBills({}); return; }

    setBillsLoading(true);
    api.get('/transactions/open-bills', { params: { party_id: party.id, type: 'debtor' } })
      .then((r) => {
        setBills(r.data);
        setSelectedBills({});
      })
      .catch(() => setBills([]))
      .finally(() => setBillsLoading(false));
  }, [party]);

  // ── Computed totals ───────────────────────────────────────────────────────
  const allocTotal = Object.values(selectedBills).reduce((s, v) => s + (parseFloat(v) || 0), 0);

  const handleBillToggle = (bill) => {
    setSelectedBills((prev) => {
      if (prev[bill.id] !== undefined) {
        const next = { ...prev };
        delete next[bill.id];
        return next;
      }
      return { ...prev, [bill.id]: String(bill.amount_due) };
    });
  };

  const handleAllocChange = (billId, val) => {
    setSelectedBills((prev) => ({ ...prev, [billId]: val }));
  };

  const fillFromBills = () => {
    setAmount(String(ROUND2(allocTotal)));
    setAmountMode('from_bills');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (!cashBankAccount) return setError('Please select a Cash/Bank account.');
    if (!party)           return setError('Please select a party.');
    const amt = parseFloat(amount);
    if (!amt || amt <= 0) return setError('Amount must be positive.');

    const allocations = Object.entries(selectedBills)
      .map(([id, a]) => ({ invoice_entry_id: Number(id), amount: parseFloat(a) || 0 }))
      .filter((a) => a.amount > 0);

    const allocSum = allocations.reduce((s, a) => s + a.amount, 0);
    if (allocSum > amt + 0.01) {
      return setError(`Allocations total (₹${ROUND2(allocSum).toLocaleString('en-IN')}) exceeds amount received (₹${ROUND2(amt).toLocaleString('en-IN')}).`);
    }

    setSaving(true);
    try {
      await api.post('/transactions/receipt', {
        entry_date:           entryDate,
        voucher_no:           voucherNo,
        narration,
        cash_bank_account_id: cashBankAccount.id,
        party_id:             party.id,
        amount:               amt,
        allocations,
      });
      setSuccess(`Receipt ${voucherNo} posted successfully!`);
      setTimeout(() => navigate('/reports/outstanding'), 1500);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to post receipt.');
    } finally {
      setSaving(false);
    }
  };

  const fmtCurrency = (n) =>
    `₹${Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const fmtDate = (d) => new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });

  return (
    <div style={{ maxWidth: '900px' }}>
      {/* Header */}
      <div style={{ marginBottom: '1.5rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.25rem' }}>
          <div style={{
            width: '2.5rem', height: '2.5rem', borderRadius: '0.75rem',
            background: 'linear-gradient(135deg, #10b981, #059669)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            <Banknote size={20} style={{ color: '#fff' }} />
          </div>
          <h1 style={{ fontSize: '1.6rem', fontWeight: 700 }}>Cash / Bank Receipt</h1>
        </div>
        <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', marginLeft: '3.25rem' }}>
          Record money received from a party — selectively settle outstanding bills
        </p>
      </div>

      {success && (
        <div className="glass-panel" style={{ padding: '1rem', marginBottom: '1rem', display: 'flex', gap: '0.75rem', alignItems: 'center', borderLeft: '4px solid var(--success)', color: 'var(--success)' }}>
          <CheckCircle size={20} /><span>{success}</span>
        </div>
      )}
      {error && (
        <div className="glass-panel" style={{ padding: '1rem', marginBottom: '1rem', display: 'flex', gap: '0.75rem', alignItems: 'center', borderLeft: '4px solid var(--danger)', color: 'var(--danger)' }}>
          <AlertCircle size={20} /><span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit}>
        {/* ─ Voucher Details ─ */}
        <div className="glass-panel" style={{ padding: '1.5rem', marginBottom: '1rem' }}>
          <h3 style={{ fontSize: '0.85rem', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)', marginBottom: '1rem' }}>
            Voucher Details
          </h3>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
            <div className="form-group">
              <label className="form-label">
                <CalendarDays size={14} style={{ display: 'inline', marginRight: '0.3rem' }} />
                Receipt Date <span style={{ color: 'var(--danger)' }}>*</span>
              </label>
              <input type="date" className="form-input" value={entryDate} onChange={(e) => setEntryDate(e.target.value)} required />
            </div>
            <div className="form-group">
              <label className="form-label">Voucher No. <span style={{ color: 'var(--danger)' }}>*</span></label>
              <input type="text" className="form-input" value={voucherNo} onChange={(e) => setVoucherNo(e.target.value)} required placeholder="RCT-0001" />
            </div>
          </div>

          <SearchSelect
            id="cash-bank-account"
            label="Cash / Bank Account"
            endpoint="/accounts/cash-bank"
            value={cashBankAccount}
            onChange={setCashBankAccount}
            placeholder="Select Cash in Hand or Bank Account..."
            getOptionSubtext={(opt) => opt.group_name}
            required
          />

          <SearchSelect
            id="party-select"
            label="Party (Debtor — who is paying)"
            endpoint="/accounts"
            queryParams={{ is_party: 'true' }}
            value={party}
            onChange={(p) => { setParty(p); setSelectedBills({}); }}
            placeholder="Search party..."
            getOptionSubtext={(opt) => opt.group_name}
            required
          />

          <div className="form-group">
            <label className="form-label">Narration</label>
            <input type="text" className="form-input" value={narration} onChange={(e) => setNarration(e.target.value)} placeholder="e.g. Received cheque against invoice..." />
          </div>
        </div>

        {/* ─ Open Bills ─ */}
        {party && (
          <div className="glass-panel" style={{ padding: '1.5rem', marginBottom: '1rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
              <h3 style={{ fontSize: '0.85rem', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)' }}>
                Open / Outstanding Bills for {party.name}
              </h3>
              {Object.keys(selectedBills).length > 0 && (
                <button type="button" className="btn btn-secondary btn-sm" onClick={fillFromBills} style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <Calculator size={14} /> Fill Amount from Bills ({fmtCurrency(allocTotal)})
                </button>
              )}
            </div>

            {billsLoading ? (
              <div style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '1.5rem' }}>Loading open bills...</div>
            ) : bills.length === 0 ? (
              <div style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '1.5rem', fontStyle: 'italic' }}>
                No outstanding bills found for this party. Payment will be posted on account.
              </div>
            ) : (
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ fontSize: '0.75rem', textTransform: 'uppercase', color: 'var(--text-muted)', background: 'rgba(0,0,0,0.15)' }}>
                    <th style={{ padding: '0.6rem 0.75rem', textAlign: 'left', width: '40px' }}></th>
                    <th style={{ padding: '0.6rem 0.75rem', textAlign: 'left' }}>Voucher No.</th>
                    <th style={{ padding: '0.6rem 0.75rem', textAlign: 'left' }}>Date</th>
                    <th style={{ padding: '0.6rem 0.75rem', textAlign: 'right' }}>Bill Amount</th>
                    <th style={{ padding: '0.6rem 0.75rem', textAlign: 'right' }}>Already Paid</th>
                    <th style={{ padding: '0.6rem 0.75rem', textAlign: 'right', color: 'var(--success)' }}>Amount Due</th>
                    <th style={{ padding: '0.6rem 0.75rem', textAlign: 'right' }}>Settle Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {bills.map((bill) => {
                    const isSelected = selectedBills[bill.id] !== undefined;
                    return (
                      <tr
                        key={bill.id}
                        style={{
                          borderBottom: '1px solid var(--border-color)',
                          background: isSelected ? 'rgba(16,185,129,0.08)' : 'transparent',
                          cursor: 'pointer',
                          transition: 'background 0.15s',
                        }}
                        onClick={() => handleBillToggle(bill)}
                      >
                        <td style={{ padding: '0.75rem', textAlign: 'center' }}>
                          {isSelected
                            ? <CheckSquare size={18} style={{ color: 'var(--success)' }} />
                            : <Square size={18} style={{ color: 'var(--text-muted)' }} />}
                        </td>
                        <td style={{ padding: '0.75rem', fontWeight: 600, fontSize: '0.9rem' }}>{bill.voucher_no}</td>
                        <td style={{ padding: '0.75rem', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>{fmtDate(bill.entry_date)}</td>
                        <td style={{ padding: '0.75rem', textAlign: 'right', fontSize: '0.9rem' }}>{fmtCurrency(bill.invoice_amount)}</td>
                        <td style={{ padding: '0.75rem', textAlign: 'right', fontSize: '0.85rem', color: 'var(--text-muted)' }}>{fmtCurrency(bill.paid_amount)}</td>
                        <td style={{ padding: '0.75rem', textAlign: 'right', fontWeight: 700, color: 'var(--success)' }}>{fmtCurrency(bill.amount_due)}</td>
                        <td style={{ padding: '0.5rem 0.75rem', textAlign: 'right' }} onClick={(e) => e.stopPropagation()}>
                          {isSelected ? (
                            <input
                              type="number"
                              min="0.01"
                              max={bill.amount_due}
                              step="0.01"
                              className="form-input"
                              style={{ width: '120px', padding: '0.4rem 0.6rem', textAlign: 'right' }}
                              value={selectedBills[bill.id] ?? ''}
                              onChange={(e) => handleAllocChange(bill.id, e.target.value)}
                            />
                          ) : (
                            <span style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                {Object.keys(selectedBills).length > 0 && (
                  <tfoot>
                    <tr style={{ background: 'rgba(16,185,129,0.1)' }}>
                      <td colSpan={6} style={{ padding: '0.75rem', fontWeight: 600, textAlign: 'right' }}>Total Allocated:</td>
                      <td style={{ padding: '0.75rem', textAlign: 'right', fontWeight: 700, color: 'var(--success)' }}>
                        {fmtCurrency(allocTotal)}
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
            )}
          </div>
        )}

        {/* ─ Amount & Submit ─ */}
        <div className="glass-panel" style={{ padding: '1.5rem' }}>
          <div style={{ display: 'flex', gap: '1rem', alignItems: 'flex-end' }}>
            <div className="form-group" style={{ flex: 1, marginBottom: 0 }}>
              <label className="form-label" style={{ fontSize: '1rem' }}>
                Amount Received <span style={{ color: 'var(--danger)' }}>*</span>
              </label>
              <div style={{ position: 'relative' }}>
                <span style={{ position: 'absolute', left: '0.9rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', fontSize: '1rem' }}>₹</span>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  className="form-input"
                  style={{ paddingLeft: '1.8rem', fontSize: '1.25rem', fontWeight: 700 }}
                  value={amount}
                  onChange={(e) => { setAmount(e.target.value); setAmountMode('manual'); }}
                  required
                  placeholder="0.00"
                />
              </div>
              {allocTotal > 0 && Math.abs(allocTotal - parseFloat(amount || 0)) > 0.01 && (
                <div style={{ fontSize: '0.8rem', color: 'var(--warning)', marginTop: '0.3rem' }}>
                  ⚠ Allocated total {fmtCurrency(allocTotal)} differs from amount above.
                  Unallocated portion will be posted on account.
                </div>
              )}
            </div>

            <div style={{ display: 'flex', gap: '0.75rem' }}>
              <button type="button" className="btn btn-secondary" onClick={() => navigate(-1)}>Cancel</button>
              <button type="submit" className="btn btn-primary" disabled={saving} style={{ minWidth: '140px' }}>
                {saving ? 'Posting...' : '✓ Post Receipt'}
              </button>
            </div>
          </div>

          {/* Journal preview */}
          {cashBankAccount && party && parseFloat(amount) > 0 && (
            <div style={{ marginTop: '1.25rem', padding: '1rem', background: 'rgba(0,0,0,0.2)', borderRadius: '0.5rem', fontSize: '0.85rem' }}>
              <div style={{ fontWeight: 600, marginBottom: '0.5rem', color: 'var(--text-muted)', textTransform: 'uppercase', fontSize: '0.75rem', letterSpacing: '0.05em' }}>
                Journal Preview
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '0.25rem 0', borderBottom: '1px solid var(--border-color)' }}>
                <span>Dr. {cashBankAccount.name}</span>
                <span style={{ color: 'var(--success)', fontWeight: 700 }}>{fmtCurrency(parseFloat(amount) || 0)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '0.25rem 0' }}>
                <span style={{ paddingLeft: '1rem' }}>Cr. {party.name}</span>
                <span style={{ color: 'var(--danger)', fontWeight: 700 }}>{fmtCurrency(parseFloat(amount) || 0)}</span>
              </div>
            </div>
          )}
        </div>
      </form>
    </div>
  );
};
