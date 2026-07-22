import React from 'react';
import { Calendar, RefreshCw } from 'lucide-react';

export const DateRangeFilter = ({
  fromDate,
  toDate,
  onChange,
  onFromDateChange,
  onToDateChange,
  onReset,
  onApply,
  loading = false,
  label = 'Date Range Filter:',
  children,
}) => {
  const triggerChange = (newFrom, newTo) => {
    if (typeof onChange === 'function') {
      onChange({ fromDate: newFrom, toDate: newTo });
    } else {
      if (typeof onFromDateChange === 'function') onFromDateChange(newFrom);
      if (typeof onToDateChange === 'function') onToDateChange(newTo);
    }
  };

  const setPreset = (preset) => {
    const today = new Date();
    const currentYear = today.getFullYear();
    const currentMonth = today.getMonth(); // 0-indexed

    if (preset === 'all') {
      triggerChange('', '');
    } else if (preset === 'thisMonth') {
      const start = new Date(currentYear, currentMonth, 1).toISOString().slice(0, 10);
      const end = today.toISOString().slice(0, 10);
      triggerChange(start, end);
    } else if (preset === 'thisFY') {
      // Indian Financial Year: April 1 to March 31
      let fyStartYear = currentMonth >= 3 ? currentYear : currentYear - 1;
      const start = `${fyStartYear}-04-01`;
      const end = today.toISOString().slice(0, 10);
      triggerChange(start, end);
    }
  };

  return (
    <div className="glass-panel" style={{ padding: '1rem', marginBottom: '1.5rem', display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '1rem' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--text-secondary)', fontWeight: 500 }}>
          <Calendar size={18} style={{ color: 'var(--accent-primary)' }} />
          <span>{label}</span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>From:</label>
          <input
            type="date"
            className="form-control"
            style={{ width: '150px', padding: '0.4rem 0.6rem' }}
            value={fromDate || ''}
            onChange={(e) => triggerChange(e.target.value, toDate || '')}
          />
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>To:</label>
          <input
            type="date"
            className="form-control"
            style={{ width: '150px', padding: '0.4rem 0.6rem' }}
            value={toDate || ''}
            onChange={(e) => triggerChange(fromDate || '', e.target.value)}
          />
        </div>

        {onApply && (
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={onApply}
            disabled={loading}
          >
            {loading ? 'Applying...' : 'Apply Filter'}
          </button>
        )}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
        {children}
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => setPreset('thisMonth')}
        >
          This Month
        </button>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => setPreset('thisFY')}
        >
          This FY
        </button>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => setPreset('all')}
        >
          All Time
        </button>
        {onReset && (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={onReset}
            title="Reset Filters"
          >
            <RefreshCw size={14} />
          </button>
        )}
      </div>
    </div>
  );
};
