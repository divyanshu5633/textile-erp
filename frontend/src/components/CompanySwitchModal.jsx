/**
 * CompanySwitchModal.jsx
 *
 * F12 "Change Company" modal — matches the old Tally-style company switcher.
 *
 * Features:
 *  - Shows all companies in a searchable list
 *  - Highlights the currently active company
 *  - Click to switch instantly
 *  - Keyboard: Up/Down arrows to navigate, Enter to select, Escape to close
 *  - Shows company GSTIN and financial year
 *  - "Manage Companies" link to /companies
 */

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useCompany } from '../context/CompanyContext';
import { Building2, Search, Check, ChevronRight, X, Plus } from 'lucide-react';

export function CompanySwitchModal() {
  const { companies, currentCompany, isSwitcherOpen, closeSwitcher, switchCompany } = useCompany();
  const navigate = useNavigate();

  const [query,          setQuery]          = useState('');
  const [highlightIndex, setHighlightIndex] = useState(0);
  const searchRef = useRef(null);
  const listRef   = useRef(null);

  const filtered = companies.filter((c) =>
    c.name.toLowerCase().includes(query.toLowerCase()) ||
    (c.gstin || '').toLowerCase().includes(query.toLowerCase())
  );

  // Reset query + highlight when opened
  useEffect(() => {
    if (isSwitcherOpen) {
      setQuery('');
      const idx = filtered.findIndex((c) => c.id === currentCompany?.id);
      setHighlightIndex(idx >= 0 ? idx : 0);
      setTimeout(() => searchRef.current?.focus(), 50);
    }
  }, [isSwitcherOpen]); // eslint-disable-line

  // Scroll highlighted item into view
  useEffect(() => {
    const item = listRef.current?.children[highlightIndex];
    item?.scrollIntoView({ block: 'nearest' });
  }, [highlightIndex]);

  const handleKeyDown = useCallback((e) => {
    if (!isSwitcherOpen) return;
    if (e.key === 'Escape') { closeSwitcher(); return; }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightIndex((i) => Math.min(i + 1, filtered.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (filtered[highlightIndex]) switchCompany(filtered[highlightIndex]);
    }
  }, [isSwitcherOpen, filtered, highlightIndex, closeSwitcher, switchCompany]);

  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleKeyDown]);

  if (!isSwitcherOpen) return null;

  const formatFY = (start, end) => {
    if (!start) return '';
    const s = new Date(start);
    const e = end ? new Date(end) : null;
    return `FY ${s.getFullYear()}–${e ? e.getFullYear() : ''}`;
  };

  return (
    <>
      {/* Backdrop */}
      <div
        style={{
          position: 'fixed', inset: 0,
          background: 'rgba(0,0,0,0.65)',
          backdropFilter: 'blur(4px)',
          zIndex: 9000,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
        onClick={closeSwitcher}
      >
        {/* Modal */}
        <div
          onClick={(e) => e.stopPropagation()}
          style={{
            background: 'var(--bg-card)',
            border: '1px solid var(--border-color)',
            borderRadius: '16px',
            width: '480px',
            maxWidth: '95vw',
            maxHeight: '80vh',
            display: 'flex',
            flexDirection: 'column',
            boxShadow: '0 25px 60px rgba(0,0,0,0.5)',
            overflow: 'hidden',
            animation: 'slideDown 0.18s ease',
          }}
        >
          {/* Header */}
          <div style={{
            padding: '1.25rem 1.5rem 1rem',
            borderBottom: '1px solid var(--border-color)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem',
            flexShrink: 0,
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
              <div style={{
                width: 36, height: 36,
                borderRadius: '10px',
                background: 'linear-gradient(135deg, var(--accent-primary), var(--accent-secondary))',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}>
                <Building2 size={18} color="#fff" />
              </div>
              <div>
                <div style={{ fontWeight: 700, fontSize: '1rem', letterSpacing: '-0.01em' }}>
                  Change Company
                </div>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                  Press F12 to toggle · ↑↓ navigate · Enter select
                </div>
              </div>
            </div>
            <button
              onClick={closeSwitcher}
              id="company-switcher-close"
              style={{
                background: 'none', border: 'none', cursor: 'pointer',
                color: 'var(--text-muted)', padding: '4px', borderRadius: '6px',
              }}
            >
              <X size={18} />
            </button>
          </div>

          {/* Search */}
          <div style={{ padding: '0.75rem 1.25rem', borderBottom: '1px solid var(--border-color)', flexShrink: 0 }}>
            <div style={{ position: 'relative' }}>
              <Search size={15} style={{
                position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)',
                color: 'var(--text-muted)', pointerEvents: 'none',
              }} />
              <input
                ref={searchRef}
                id="company-switcher-search"
                value={query}
                onChange={(e) => { setQuery(e.target.value); setHighlightIndex(0); }}
                placeholder="Search companies…"
                style={{
                  width: '100%', boxSizing: 'border-box',
                  paddingLeft: '32px', paddingRight: '10px',
                  paddingTop: '8px', paddingBottom: '8px',
                  background: 'var(--bg-input)',
                  border: '1px solid var(--border-color)',
                  borderRadius: '8px',
                  color: 'var(--text-primary)',
                  fontSize: '0.875rem',
                  outline: 'none',
                }}
              />
            </div>
          </div>

          {/* Company List */}
          <div
            ref={listRef}
            style={{
              overflowY: 'auto',
              flexGrow: 1,
              padding: '0.5rem',
            }}
          >
            {filtered.length === 0 && (
              <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.875rem' }}>
                No companies found
              </div>
            )}
            {filtered.map((company, idx) => {
              const isActive   = company.id === currentCompany?.id;
              const isHighlighted = idx === highlightIndex;
              return (
                <div
                  key={company.id}
                  id={`company-option-${company.id}`}
                  onClick={() => switchCompany(company)}
                  onMouseEnter={() => setHighlightIndex(idx)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.75rem',
                    padding: '0.75rem 0.875rem',
                    borderRadius: '10px',
                    cursor: 'pointer',
                    transition: 'background 0.12s',
                    background: isHighlighted
                      ? 'var(--bg-hover)'
                      : isActive
                        ? 'rgba(var(--accent-primary-rgb, 99,102,241), 0.08)'
                        : 'transparent',
                    border: isActive
                      ? '1px solid rgba(var(--accent-primary-rgb, 99,102,241), 0.25)'
                      : '1px solid transparent',
                    marginBottom: '2px',
                  }}
                >
                  {/* Company avatar */}
                  <div style={{
                    width: 40, height: 40, flexShrink: 0,
                    borderRadius: '10px',
                    background: isActive
                      ? 'linear-gradient(135deg, var(--accent-primary), var(--accent-secondary))'
                      : 'var(--bg-input)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontWeight: 700, fontSize: '1rem',
                    color: isActive ? '#fff' : 'var(--text-secondary)',
                  }}>
                    {company.name.charAt(0).toUpperCase()}
                  </div>

                  {/* Info */}
                  <div style={{ flexGrow: 1, minWidth: 0 }}>
                    <div style={{
                      fontWeight: isActive ? 700 : 500,
                      fontSize: '0.9rem',
                      color: isActive ? 'var(--accent-primary)' : 'var(--text-primary)',
                      whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                    }}>
                      {company.name}
                    </div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                      {[company.gstin, formatFY(company.financial_year_start, company.financial_year_end)]
                        .filter(Boolean)
                        .join(' · ')}
                    </div>
                  </div>

                  {/* Active check */}
                  {isActive && (
                    <div style={{
                      flexShrink: 0,
                      width: 22, height: 22,
                      borderRadius: '50%',
                      background: 'var(--accent-primary)',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                    }}>
                      <Check size={12} color="#fff" strokeWidth={3} />
                    </div>
                  )}
                  {!isActive && isHighlighted && (
                    <ChevronRight size={15} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
                  )}
                </div>
              );
            })}
          </div>

          {/* Footer */}
          <div style={{
            padding: '0.875rem 1.25rem',
            borderTop: '1px solid var(--border-color)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexShrink: 0,
          }}>
            <button
              id="company-manage-btn"
              onClick={() => { closeSwitcher(); navigate('/companies'); }}
              style={{
                display: 'flex', alignItems: 'center', gap: '6px',
                background: 'none', border: '1px solid var(--border-color)',
                borderRadius: '8px', padding: '6px 12px',
                color: 'var(--text-secondary)', cursor: 'pointer', fontSize: '0.8rem',
                fontWeight: 500,
              }}
            >
              <Plus size={14} />
              Manage Companies
            </button>
            <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
              {companies.length} {companies.length === 1 ? 'company' : 'companies'}
            </span>
          </div>
        </div>
      </div>

      <style>{`
        @keyframes slideDown {
          from { opacity: 0; transform: translateY(-12px) scale(0.97); }
          to   { opacity: 1; transform: translateY(0) scale(1); }
        }
      `}</style>
    </>
  );
}
