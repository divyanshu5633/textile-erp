import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../services/api';
import { SearchSelect } from '../components/SearchSelect';
import {
  Landmark, CheckSquare, Square, AlertCircle, CheckCircle,
  Calculator, CalendarDays
} from 'lucide-react';

const ROUND2 = (n) => Math.round(n * 100) / 100;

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

export const BankReceiptPage = () => {
  const navigate = useNavigate();

  const [entryDate, setEntryDate]           = useState(new Date().toISOString().slice(0, 10));
  const [voucherNo, setVoucherNo]           = useState('');
  const [narration, setNarration]           = useState('');
  const [bankAccount, setBankAccount]       = useState(null);
  const [party, setParty]                   = useState(null);

  // Dynamic Payment Mode & Sub-fields
  const [paymentMode, setPaymentMode]       = useState('NEFT');
  const [refNo, setRefNo]                   = useState('');
  const [bankName, setBankName]             = useState('');
  const [chequeDate, setChequeDate]         = useState('');
  const [chequeStatus, setChequeStatus]     = useState('Pending Clearance');
  const [cardLast4, setCardLast4]           = useState('');
  const [cardApprovalCode, setCardApprovalCode] = useState('');

  const [bills, setBills]                   = useState([]);
  const [billsLoading, setBillsLoading]     = useState(false);
  const [selectedBills, setSelectedBills]     = useState({});

  const [amount, setAmount]                 = useState('');

  const [saving, setSaving]                 = useState(false);
  const [error, setError]                   = useState('');
  const [success, setSuccess]               = useState('');

  useEffect(() => {
    api.get('/transactions/next-voucher-no', { params: { voucher_type: 'Receipt' } })
      .then((r) => setVoucherNo(r.data.next_voucher_no ? r.data.next_voucher_no.replace('RCT', 'BR') : 'BR-0001'))
      .catch(() => setVoucherNo(`BR-${Date.now().toString().slice(-4)}`));
  }, []);

  useEffect(() => {
    if (!party) { setBills([]); setSelectedBills({}); return; }
    setBillsLoading(true);
    api.get('/transactions/open-bills', { params: { party_id: party.id, type: 'debtor' } })
      .then((r) => { setBills(r.data); setSelectedBills({}); })
      .catch(() => setBills([]))
      .finally(() => setBillsLoading(false));
  }, [party]);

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

  const fillFromBills = () => setAmount(String(ROUND2(allocTotal)));

  const handleSubmit = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    setError(''); setSuccess('');

    if (!bankAccount) return setError('Please select a Bank Account.');
    if (!party)       return setError('Please select a party.');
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
        voucher_type:         'Bank Receipt',
        mode:                 'bank',
        narration,
        cash_bank_account_id: bankAccount.id,
        party_id:             party.id,
        amount:               amt,
        payment_mode:         paymentMode,
        ref_no:               refNo || (paymentMode === 'Card' ? cardApprovalCode || cardLast4 : ''),
        bank_name:            bankName,
        cheque_date:         chequeDate || null,
        cheque_status:       paymentMode === 'Cheque' ? chequeStatus : null,
        card_last4:          cardLast4,
        card_approval_code:  cardApprovalCode,
        allocations,
      });
      setSuccess(`Bank Receipt ${voucherNo} posted successfully!`);
      setTimeout(() => navigate('/reports/outstanding'), 1500);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to post bank receipt.');
    } finally {
      setSaving(false);
    }
  };

  const fmtCurrency = (n) =>
    `₹${Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const fmtDate = (d) => new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });

  return (
    <div style={{ maxWidth: '900px' }}>
      <div style={{ marginBottom: '1.5rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.25rem' }}>
          <div style={{
            width: '2.5rem', height: '2.5rem', borderRadius: '0.75rem',
            background: 'linear-gradient(135deg, #3b82f6, #1d4ed8)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            <Landmark size={20} style={{ color: '#fff' }} />
          </div>
          <h1 style={{ fontSize: '1.6rem', fontWeight: 700 }}>Bank Receipt</h1>
          <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginLeft: '0.5rem' }}>
            Bank Book · Bank Accounts only
          </span>
        </div>
        <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', marginLeft: '3.25rem' }}>
          Record NEFT / RTGS / UPI / Cheque / Card received into bank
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
        <div className="glass-panel" style={{ padding: '1.5rem', marginBottom: '1rem' }}>
          <h3 style={{ fontSize: '0.85rem', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)', marginBottom: '1rem' }}>
            Bank Voucher Details
          </h3>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
            <div className="form-group">
              <label className="form-label">
                <CalendarDays size={14} style={{ display: 'inline', marginRight: '0.3rem' }} />
                Receipt Date <span style={{ color: 'var(--danger)' }}>*</span>
              </label>
              <input
                id="rcpt-date"
                type="date"
                className="form-input"
                value={entryDate}
                onChange={(e) => setEntryDate(e.target.value)}
                onKeyDown={onEnter('rcpt-voucher-no')}
                required
              />
            </div>
            <div className="form-group">
              <label className="form-label">Voucher No. <span style={{ color: 'var(--danger)' }}>*</span></label>
              <input
                id="rcpt-voucher-no"
                type="text"
                className="form-input"
                value={voucherNo}
                onChange={(e) => setVoucherNo(e.target.value)}
                onKeyDown={onEnter('bank-account')}
                required
                placeholder="BR-0001"
              />
            </div>
          </div>

          {/* Bank-only Account Select */}
          <SearchSelect
            id="bank-account"
            label="Bank Account (receiving into) *"
            endpoint="/accounts/cash-bank"
            queryParams={{ type: 'bank' }}
            value={bankAccount}
            onChange={setBankAccount}
            onAfterSelect={() => focusById('party-select')}
            placeholder="Select Bank account (e.g. HDFC / SBI)..."
            getOptionSubtext={(opt) => `[${opt.group_name}]`}
            required
          />

          <SearchSelect
            id="party-select"
            label="Party (Debtor — who paid) *"
            endpoint="/accounts"
            queryParams={{ is_party: 'true' }}
            value={party}
            onChange={(p) => { setParty(p); setSelectedBills({}); }}
            onAfterSelect={() => focusById('payment-mode-select')}
            placeholder="Search party..."
            getOptionSubtext={(opt) => opt.group_name}
            required
          />

          {/* Dynamic Payment Mode Selector */}
          <div className="form-group" style={{ marginBottom: '1rem' }}>
            <label className="form-label" htmlFor="payment-mode-select">Payment Mode *</label>
            <select
              id="payment-mode-select"
              className="form-select"
              value={paymentMode}
              onChange={(e) => setPaymentMode(e.target.value)}
              onKeyDown={onEnter(
                paymentMode === 'UPI' || paymentMode === 'NEFT' || paymentMode === 'RTGS' || paymentMode === 'IMPS' || paymentMode === 'Cheque' || paymentMode === 'DD'
                  ? 'bank-ref-no'
                  : 'card-last4'
              )}
            >
              <option value="UPI">UPI (GPay / PhonePe / Paytm)</option>
              <option value="NEFT">NEFT Transfer</option>
              <option value="RTGS">RTGS Transfer</option>
              <option value="IMPS">IMPS Instant Transfer</option>
              <option value="Cheque">Cheque</option>
              <option value="DD">DD (Demand Draft)</option>
              <option value="Card">Credit / Debit Card</option>
            </select>
          </div>

          {/* Dynamic Sub-Fields Based on Selected Mode */}
          {paymentMode === 'UPI' && (
            <div className="form-group">
              <label className="form-label" htmlFor="bank-ref-no">UPI Transaction ID</label>
              <input
                id="bank-ref-no"
                type="text"
                className="form-input"
                value={refNo}
                onChange={(e) => setRefNo(e.target.value)}
                onKeyDown={onEnter('rcpt-narration')}
                placeholder="e.g. 312345678901"
              />
            </div>
          )}

          {(paymentMode === 'NEFT' || paymentMode === 'RTGS') && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
              <div className="form-group">
                <label className="form-label" htmlFor="bank-ref-no">UTR Number</label>
                <input
                  id="bank-ref-no"
                  type="text"
                  className="form-input"
                  value={refNo}
                  onChange={(e) => setRefNo(e.target.value)}
                  onKeyDown={onEnter('bank-name-input')}
                  placeholder="e.g. UTR-N123456789"
                />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="bank-name-input">Remitter Bank Name</label>
                <input
                  id="bank-name-input"
                  type="text"
                  className="form-input"
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                  onKeyDown={onEnter('rcpt-narration')}
                  placeholder="e.g. HDFC Bank / ICICI Bank"
                />
              </div>
            </div>
          )}

          {paymentMode === 'IMPS' && (
            <div className="form-group">
              <label className="form-label" htmlFor="bank-ref-no">Transaction Reference No.</label>
              <input
                id="bank-ref-no"
                type="text"
                className="form-input"
                value={refNo}
                onChange={(e) => setRefNo(e.target.value)}
                onKeyDown={onEnter('rcpt-narration')}
                placeholder="e.g. IMPS-9876543210"
              />
            </div>
          )}

          {paymentMode === 'Cheque' && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: '1rem' }}>
              <div className="form-group">
                <label className="form-label" htmlFor="bank-ref-no">Cheque Number</label>
                <input
                  id="bank-ref-no"
                  type="text"
                  className="form-input"
                  value={refNo}
                  onChange={(e) => setRefNo(e.target.value)}
                  onKeyDown={onEnter('cheque-date-input')}
                  placeholder="e.g. 000123"
                />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="cheque-date-input">Cheque Date</label>
                <input
                  id="cheque-date-input"
                  type="date"
                  className="form-input"
                  value={chequeDate}
                  onChange={(e) => setChequeDate(e.target.value)}
                  onKeyDown={onEnter('bank-name-input')}
                />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="bank-name-input">Drawee Bank Name</label>
                <input
                  id="bank-name-input"
                  type="text"
                  className="form-input"
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                  onKeyDown={onEnter('cheque-status-select')}
                  placeholder="e.g. State Bank of India"
                />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="cheque-status-select">Status</label>
                <select
                  id="cheque-status-select"
                  className="form-select"
                  value={chequeStatus}
                  onChange={(e) => setChequeStatus(e.target.value)}
                  onKeyDown={onEnter('rcpt-narration')}
                >
                  <option value="Pending Clearance">Pending Clearance</option>
                  <option value="Cleared">Cleared</option>
                  <option value="Bounced">Bounced</option>
                </select>
              </div>
            </div>
          )}

          {paymentMode === 'DD' && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '1rem' }}>
              <div className="form-group">
                <label className="form-label" htmlFor="bank-ref-no">DD Number</label>
                <input
                  id="bank-ref-no"
                  type="text"
                  className="form-input"
                  value={refNo}
                  onChange={(e) => setRefNo(e.target.value)}
                  onKeyDown={onEnter('cheque-date-input')}
                  placeholder="e.g. DD-554433"
                />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="cheque-date-input">DD Date</label>
                <input
                  id="cheque-date-input"
                  type="date"
                  className="form-input"
                  value={chequeDate}
                  onChange={(e) => setChequeDate(e.target.value)}
                  onKeyDown={onEnter('bank-name-input')}
                />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="bank-name-input">Issuing Bank Name</label>
                <input
                  id="bank-name-input"
                  type="text"
                  className="form-input"
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                  onKeyDown={onEnter('rcpt-narration')}
                  placeholder="e.g. Bank of Baroda"
                />
              </div>
            </div>
          )}

          {paymentMode === 'Card' && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
              <div className="form-group">
                <label className="form-label" htmlFor="card-last4">Last 4 Digits</label>
                <input
                  id="card-last4"
                  type="text"
                  maxLength={4}
                  className="form-input"
                  value={cardLast4}
                  onChange={(e) => setCardLast4(e.target.value)}
                  onKeyDown={onEnter('card-approval-code')}
                  placeholder="e.g. 4321"
                />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="card-approval-code">Approval / Transaction Code</label>
                <input
                  id="card-approval-code"
                  type="text"
                  className="form-input"
                  value={cardApprovalCode}
                  onChange={(e) => setCardApprovalCode(e.target.value)}
                  onKeyDown={onEnter('rcpt-narration')}
                  placeholder="e.g. TXN-887766"
                />
              </div>
            </div>
          )}

          <div className="form-group" style={{ marginTop: '1rem' }}>
            <label className="form-label" htmlFor="rcpt-narration">Narration</label>
            <input
              id="rcpt-narration"
              type="text"
              className="form-input"
              value={narration}
              onChange={(e) => setNarration(e.target.value)}
              onKeyDown={onEnter('rcpt-amount')}
              placeholder="e.g. Bank receipt for invoice settlement..."
            />
          </div>
        </div>

        {/* Open Bills */}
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
                No outstanding bills found for this party. Bank receipt will be posted on account.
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
                          background: isSelected ? 'rgba(59,130,246,0.08)' : 'transparent',
                          cursor: 'pointer',
                        }}
                        onClick={() => handleBillToggle(bill)}
                      >
                        <td style={{ padding: '0.75rem', textAlign: 'center' }}>
                          {isSelected
                            ? <CheckSquare size={18} style={{ color: '#3b82f6' }} />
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
                              type="number" min="0.01" max={bill.amount_due} step="0.01"
                              className="form-input" style={{ width: '120px', padding: '0.4rem 0.6rem', textAlign: 'right' }}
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
              </table>
            )}
          </div>
        )}

        <div className="glass-panel" style={{ padding: '1.5rem' }}>
          <div style={{ display: 'flex', gap: '1rem', alignItems: 'flex-end' }}>
            <div className="form-group" style={{ flex: 1, marginBottom: 0 }}>
              <label className="form-label" style={{ fontSize: '1rem' }}>
                Bank Amount Received <span style={{ color: 'var(--danger)' }}>*</span>
                <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginLeft: '0.5rem' }}>(Enter to post)</span>
              </label>
              <div style={{ position: 'relative' }}>
                <span style={{ position: 'absolute', left: '0.9rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', fontSize: '1rem' }}>₹</span>
                <input
                  id="rcpt-amount"
                  type="number" min="0.01" step="0.01" className="form-input"
                  style={{ paddingLeft: '1.8rem', fontSize: '1.25rem', fontWeight: 700 }}
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  onKeyDown={onEnter(null, handleSubmit)}
                  required placeholder="0.00"
                />
              </div>
            </div>

            <div style={{ display: 'flex', gap: '0.75rem' }}>
              <button type="button" className="btn btn-secondary" onClick={() => navigate(-1)}>Cancel</button>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={saving}
                style={{ minWidth: '140px', background: 'linear-gradient(135deg, #3b82f6, #1d4ed8)' }}
              >
                {saving ? 'Posting...' : '✓ Post Bank Receipt'}
              </button>
            </div>
          </div>
        </div>
      </form>
    </div>
  );
};
