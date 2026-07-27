import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import { DateRangeFilter } from '../components/DateRangeFilter';
import {
  AlertCircle, Users, ArrowUpRight, ArrowDownLeft, ExternalLink,
  ChevronDown, ChevronRight, FileText
} from 'lucide-react';

export const OutstandingPage = () => {
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate]     = useState('');
  const [activeTab, setActiveTab] = useState('all'); // 'all' | 'debtors' | 'creditors'
  const [showSettled, setShowSettled] = useState(false);
  const [report, setReport]     = useState(null);
  const [loading, setLoading]   = useState(true);
  const [error, setError]       = useState('');

  // Bill-wise state: expandedParties = Set of party IDs expanded;
  // billsMap = { partyId: [] }
  const [expandedParties, setExpandedParties] = useState(new Set());
  const [billsMap, setBillsMap]               = useState({});
  const [billsLoading, setBillsLoading]       = useState({});

  const fetchOutstanding = async () => {
    try {
      setLoading(true);
      setError('');
      const params = { type: activeTab };
      if (fromDate) params.from_date = fromDate;
      if (toDate)   params.to_date   = toDate;

      const res = await api.get('/reports/outstanding', { params });
      setReport(res.data);
      setExpandedParties(new Set());
      setBillsMap({});
    } catch (err) {
      console.error(err);
      setError(err.response?.data?.error || 'Failed to fetch Outstanding report.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchOutstanding(); }, [fromDate, toDate, activeTab]);

  const fetchPartyBills = async (partyId, partyType, includeSettledVal = showSettled) => {
    setBillsLoading((prev) => ({ ...prev, [partyId]: true }));
    try {
      const billType = partyType === 'debtor' ? 'debtor' : 'creditor';
      const params = { party_id: partyId, type: billType, include_settled: includeSettledVal ? 'true' : 'false' };
      if (toDate) params.as_of_date = toDate;
      const res = await api.get('/reports/outstanding-bills', { params });
      setBillsMap((prev) => ({ ...prev, [partyId]: res.data }));
    } catch {
      setBillsMap((prev) => ({ ...prev, [partyId]: [] }));
    } finally {
      setBillsLoading((prev) => ({ ...prev, [partyId]: false }));
    }
  };

  // Toggle bill-wise expansion for a party
  const toggleParty = async (partyId, partyType) => {
    const next = new Set(expandedParties);
    if (next.has(partyId)) {
      next.delete(partyId);
      setExpandedParties(next);
      return;
    }
    next.add(partyId);
    setExpandedParties(next);

    // Fetch bills if not already loaded
    if (!billsMap[partyId]) {
      await fetchPartyBills(partyId, partyType, showSettled);
    }
  };

  const handleToggleSettled = (checked) => {
    setShowSettled(checked);
    // Re-fetch bills for expanded parties with updated include_settled setting
    expandedParties.forEach((partyId) => {
      const isDebtor = report?.debtors?.some((p) => p.id === partyId);
      const partyType = isDebtor ? 'debtor' : 'creditor';
      fetchPartyBills(partyId, partyType, checked);
    });
  };

  const formatCurrency = (amt) =>
    `₹${Number(amt).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const fmtDate = (d) => new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });

  // Renders the expandable bill rows for a party
  const BillRows = ({ partyId, accentColor }) => {
    if (billsLoading[partyId]) {
      return (
        <tr>
          <td colSpan={7} style={{ padding: '0.75rem 1rem 0.75rem 3rem', color: 'var(--text-muted)', fontSize: '0.85rem', fontStyle: 'italic' }}>
            Loading bill-wise breakdown...
          </td>
        </tr>
      );
    }
    const allBills = billsMap[partyId] || [];
    const bills = showSettled
      ? allBills
      : allBills.filter((b) => !b.is_settled && b.amount_due > 0);

    if (bills.length === 0) {
      return (
        <tr>
          <td colSpan={7} style={{ padding: '0.75rem 1rem 0.75rem 3rem', color: 'var(--text-muted)', fontSize: '0.85rem', fontStyle: 'italic' }}>
            No individual bills found.
          </td>
        </tr>
      );
    }
    return bills.map((bill) => {
      const isSettled = bill.is_settled || bill.amount_due <= 0;
      return (
        <tr
          key={bill.invoice_entry_id}
          style={{
            background: isSettled ? 'rgba(0,0,0,0.06)' : 'rgba(0,0,0,0.12)',
            fontSize: '0.82rem',
            opacity: isSettled ? 0.8 : 1,
          }}
        >
          <td style={{ padding: '0.5rem 0.75rem 0.5rem 3rem', borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
            <div style={{ display: 'inline-flex', alignItems: 'center', flexWrap: 'wrap', gap: '0.35rem' }}>
              <FileText size={12} style={{ opacity: 0.5 }} />
              <span>{bill.voucher_no}</span>
              {isSettled && (
                <span
                  style={{
                    padding: '0.1rem 0.4rem',
                    borderRadius: '4px',
                    fontSize: '0.68rem',
                    fontWeight: 600,
                    background: 'rgba(16, 185, 129, 0.15)',
                    color: '#34d399',
                    border: '1px solid rgba(16, 185, 129, 0.3)',
                    letterSpacing: '0.02em',
                  }}
                >
                  Settled
                </span>
              )}
            </div>
          </td>
          <td style={{ padding: '0.5rem 0.75rem', borderBottom: '1px solid rgba(255,255,255,0.04)', color: 'var(--text-muted)' }}>
            {fmtDate(bill.entry_date)}
          </td>
          <td colSpan={2} style={{ padding: '0.5rem 0.75rem', borderBottom: '1px solid rgba(255,255,255,0.04)', color: 'var(--text-secondary)', fontStyle: 'italic', fontSize: '0.8rem' }}>
            {bill.narration || '—'}
          </td>
          <td style={{ padding: '0.5rem 0.75rem', textAlign: 'right', borderBottom: '1px solid rgba(255,255,255,0.04)', color: 'var(--text-muted)' }}>
            {formatCurrency(bill.invoice_amount)}
          </td>
          <td style={{ padding: '0.5rem 0.75rem', textAlign: 'right', borderBottom: '1px solid rgba(255,255,255,0.04)', color: 'var(--text-muted)' }}>
            {bill.paid_amount > 0 ? `− ${formatCurrency(bill.paid_amount)}` : '—'}
          </td>
          <td style={{ padding: '0.5rem 0.75rem', textAlign: 'right', borderBottom: '1px solid rgba(255,255,255,0.04)', fontWeight: 700, color: isSettled ? 'var(--text-muted)' : accentColor }}>
            {formatCurrency(bill.amount_due)}
          </td>
        </tr>
      );
    });
  };

  const PartyTable = ({ parties, partyType, accentColor, totalLabel, totalAmount }) => (
    <div className="glass-panel" style={{ marginBottom: '1.5rem', overflow: 'hidden' }}>
      <div style={{
        padding: '1rem',
        background: partyType === 'debtor' ? 'rgba(16, 185, 129, 0.1)' : 'rgba(245, 158, 11, 0.1)',
        borderBottom: '1px solid var(--border-color)',
        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
      }}>
        <h3 style={{ fontSize: '1.1rem', fontWeight: 600, color: accentColor }}>
          {partyType === 'debtor' ? 'Sundry Debtors (People who owe you)' : 'Sundry Creditors (People you owe)'}
        </h3>
        <span style={{ fontWeight: 700 }}>Total: {formatCurrency(totalAmount)}</span>
      </div>

      <div className="table-container">
        <table className="custom-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr style={{ background: 'rgba(0, 0, 0, 0.2)', fontSize: '0.75rem', textTransform: 'uppercase' }}>
            <th style={{ padding: '0.85rem 1rem', textAlign: 'left' }}>Party Name</th>
            <th style={{ padding: '0.85rem 1rem', textAlign: 'left' }}>Group</th>
            <th style={{ padding: '0.85rem 1rem', textAlign: 'left' }}>Phone</th>
            <th style={{ padding: '0.85rem 1rem', textAlign: 'right' }}>Credit Limit</th>
            <th style={{ padding: '0.85rem 1rem', textAlign: 'right' }}>Bill Amt</th>
            <th style={{ padding: '0.85rem 1rem', textAlign: 'right' }}>Paid</th>
            <th style={{ padding: '0.85rem 1rem', textAlign: 'right' }}>{partyType === 'debtor' ? 'Receivable' : 'Payable'} Balance</th>
            <th style={{ padding: '0.85rem 1rem', textAlign: 'center', width: '80px' }}>Ledger</th>
          </tr>
        </thead>
        <tbody>
          {parties.length === 0 ? (
            <tr>
              <td colSpan={8} style={{ padding: '1.5rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                No balances found.
              </td>
            </tr>
          ) : (
            parties.map((p) => {
              const isExpanded = expandedParties.has(p.id);
              return (
                <React.Fragment key={p.id}>
                  {/* Party summary row */}
                  <tr
                    style={{ borderBottom: isExpanded ? 'none' : '1px solid var(--border-color)', cursor: 'pointer' }}
                    onClick={() => toggleParty(p.id, partyType)}
                  >
                    <td style={{ padding: '0.85rem 1rem', fontWeight: 500 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        {isExpanded
                          ? <ChevronDown size={15} style={{ color: accentColor, flexShrink: 0 }} />
                          : <ChevronRight size={15} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />}
                        <Link
                          to={`/accounts/${p.id}/ledger`}
                          style={{ color: 'var(--text-primary)' }}
                          onClick={(e) => e.stopPropagation()}
                        >
                          {p.name}
                        </Link>
                      </div>
                    </td>
                    <td style={{ padding: '0.85rem 1rem', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>{p.group_name}</td>
                    <td style={{ padding: '0.85rem 1rem', fontSize: '0.85rem', color: 'var(--text-muted)' }}>{p.phone || '-'}</td>
                    <td style={{ padding: '0.85rem 1rem', textAlign: 'right', fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                      {p.credit_limit ? formatCurrency(p.credit_limit) : 'No limit'}
                    </td>
                    <td colSpan={2} style={{ padding: '0.85rem 1rem', textAlign: 'right', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                      (expand for bill-wise)
                    </td>
                    <td style={{ padding: '0.85rem 1rem', textAlign: 'right', fontWeight: 700, color: accentColor }}>
                      {formatCurrency(p.balance)} {p.side}
                    </td>
                    <td style={{ padding: '0.85rem 1rem', textAlign: 'center' }} onClick={(e) => e.stopPropagation()}>
                      <Link to={`/accounts/${p.id}/ledger`} className="btn btn-secondary btn-sm" style={{ padding: '0.2rem 0.5rem' }}>
                        <ExternalLink size={14} />
                      </Link>
                    </td>
                  </tr>

                  {/* Bill-wise expanded rows */}
                  {isExpanded && (
                    <>
                      <tr style={{ background: 'rgba(0,0,0,0.06)' }}>
                        <td style={{ padding: '0.4rem 0.75rem 0.4rem 3rem', fontSize: '0.7rem', textTransform: 'uppercase', color: 'var(--text-muted)', letterSpacing: '0.04em', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                          Invoice
                        </td>
                        <td style={{ padding: '0.4rem 0.75rem', fontSize: '0.7rem', textTransform: 'uppercase', color: 'var(--text-muted)', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                          Date
                        </td>
                        <td colSpan={2} style={{ padding: '0.4rem 0.75rem', fontSize: '0.7rem', textTransform: 'uppercase', color: 'var(--text-muted)', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                          Narration
                        </td>
                        <td style={{ padding: '0.4rem 0.75rem', fontSize: '0.7rem', textTransform: 'uppercase', color: 'var(--text-muted)', textAlign: 'right', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                          Bill Amt
                        </td>
                        <td style={{ padding: '0.4rem 0.75rem', fontSize: '0.7rem', textTransform: 'uppercase', color: 'var(--text-muted)', textAlign: 'right', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                          Paid
                        </td>
                        <td colSpan={2} style={{ padding: '0.4rem 0.75rem', fontSize: '0.7rem', textTransform: 'uppercase', color: 'var(--text-muted)', textAlign: 'right', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                          Due
                        </td>
                      </tr>
                      <BillRows partyId={p.id} accentColor={accentColor} />
                      <tr style={{ borderBottom: '2px solid var(--border-color)' }}>
                        <td colSpan={8} style={{ padding: '0' }} />
                      </tr>
                    </>
                  )}
                </React.Fragment>
              );
            })
          )}
        </tbody>
      </table>
      </div>
    </div>
  );

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
        <div>
          <h1 style={{ fontSize: '1.6rem', fontWeight: 700 }}>Outstanding Report</h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
            Track Receivables &amp; Payables — click any party to expand bill-wise breakdown
          </p>
        </div>
      </div>

      <DateRangeFilter
        fromDate={fromDate}
        toDate={toDate}
        onChange={({ fromDate: f, toDate: t }) => { setFromDate(f); setToDate(t); }}
        onReset={() => { setFromDate(''); setToDate(''); }}
      >
        <label
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.5rem',
            cursor: 'pointer',
            userSelect: 'none',
            fontSize: '0.85rem',
            fontWeight: 500,
            color: showSettled ? 'var(--text-primary)' : 'var(--text-muted)',
            padding: '0.35rem 0.75rem',
            borderRadius: '20px',
            background: showSettled ? 'rgba(99, 102, 241, 0.15)' : 'rgba(255, 255, 255, 0.04)',
            border: showSettled ? '1px solid rgba(99, 102, 241, 0.4)' : '1px solid var(--border-color)',
            transition: 'all 0.2s ease',
          }}
        >
          <input
            type="checkbox"
            checked={showSettled}
            onChange={(e) => handleToggleSettled(e.target.checked)}
            style={{ accentColor: 'var(--accent-primary)', cursor: 'pointer' }}
          />
          <span>Show Settled Bills</span>
        </label>
      </DateRangeFilter>

      {loading ? (
        <div className="glass-panel" style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-muted)' }}>
          Calculating party-wise balances...
        </div>
      ) : error ? (
        <div className="glass-panel" style={{ padding: '2rem', color: 'var(--danger)', display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <AlertCircle size={24} />
          <span>{error}</span>
        </div>
      ) : report ? (
        <>
          {/* Summary KPIs */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem', marginBottom: '1.5rem' }}>
            <div
              className="glass-panel"
              style={{ padding: '1.25rem', borderLeft: '4px solid var(--success)', cursor: 'pointer', opacity: activeTab === 'creditors' ? 0.6 : 1 }}
              onClick={() => setActiveTab('debtors')}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '0.25rem' }}>Total Receivables (Debtors)</div>
                  <div style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--success)' }}>{formatCurrency(report.total_receivable)}</div>
                  <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginTop: '0.25rem' }}>{report.debtors.length} parties owe money</div>
                </div>
                <ArrowUpRight size={32} style={{ color: 'var(--success)', opacity: 0.8 }} />
              </div>
            </div>

            <div
              className="glass-panel"
              style={{ padding: '1.25rem', borderLeft: '4px solid var(--warning)', cursor: 'pointer', opacity: activeTab === 'debtors' ? 0.6 : 1 }}
              onClick={() => setActiveTab('creditors')}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '0.25rem' }}>Total Payables (Creditors)</div>
                  <div style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--warning)' }}>{formatCurrency(report.total_payable)}</div>
                  <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginTop: '0.25rem' }}>{report.creditors.length} parties you owe</div>
                </div>
                <ArrowDownLeft size={32} style={{ color: 'var(--warning)', opacity: 0.8 }} />
              </div>
            </div>

            <div className="glass-panel" style={{ padding: '1.25rem' }}>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '0.25rem' }}>Net Position</div>
              <div style={{ fontSize: '1.5rem', fontWeight: 700, color: report.net_outstanding >= 0 ? 'var(--success)' : 'var(--danger)' }}>
                {formatCurrency(Math.abs(report.net_outstanding))} {report.net_outstanding >= 0 ? 'Dr (Net Receivable)' : 'Cr (Net Payable)'}
              </div>
            </div>
          </div>

          {/* Filter Tabs */}
          <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem' }}>
            <button className={`btn ${activeTab === 'all' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setActiveTab('all')}>All Parties</button>
            <button className={`btn ${activeTab === 'debtors' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setActiveTab('debtors')}>Sundry Debtors (Receivables)</button>
            <button className={`btn ${activeTab === 'creditors' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setActiveTab('creditors')}>Sundry Creditors (Payables)</button>
          </div>

          {/* Debtors Table */}
          {(activeTab === 'all' || activeTab === 'debtors') && (
            <PartyTable
              parties={report.debtors}
              partyType="debtor"
              accentColor="var(--success)"
              totalAmount={report.total_receivable}
            />
          )}

          {/* Creditors Table */}
          {(activeTab === 'all' || activeTab === 'creditors') && (
            <PartyTable
              parties={report.creditors}
              partyType="creditor"
              accentColor="var(--warning)"
              totalAmount={report.total_payable}
            />
          )}
        </>
      ) : null}
    </div>
  );
};
