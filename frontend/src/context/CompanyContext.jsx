/**
 * CompanyContext.jsx
 *
 * Provides:
 *  - currentCompany  — the active company object { id, name, gstin, ... }
 *  - companies       — full list fetched from /api/companies
 *  - switchCompany(company) — updates active company + persists to localStorage
 *  - isSwitcherOpen / openSwitcher / closeSwitcher — modal state
 *
 * Also registers a global F12 keydown listener to open the switcher,
 * matching the old Tally-style "Change Companies" workflow.
 */

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import api from '../services/api';

const CompanyContext = createContext(null);

const STORAGE_KEY = 'activeCompanyId';
const DEFAULT_COMPANY = { id: 1, name: 'Textile ERP Demo Co.' };

export function CompanyProvider({ children }) {
  const [companies, setCompanies]           = useState([]);
  const [currentCompany, setCurrentCompany] = useState(DEFAULT_COMPANY);
  const [isSwitcherOpen, setIsSwitcherOpen] = useState(false);
  const [loading, setLoading]               = useState(true);

  // ── Fetch company list ──────────────────────────────────────────────────────
  const fetchCompanies = useCallback(async () => {
    try {
      const { data } = await api.get('/companies');
      setCompanies(data);

      // Restore previously selected company
      const savedId = parseInt(localStorage.getItem(STORAGE_KEY) || '1', 10);
      const saved   = data.find((c) => c.id === savedId);
      setCurrentCompany(saved || data[0] || DEFAULT_COMPANY);
    } catch (err) {
      console.warn('CompanyContext: failed to load companies', err.message);
      setCurrentCompany(DEFAULT_COMPANY);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchCompanies();
  }, [fetchCompanies]);

  // ── F12 global hotkey ───────────────────────────────────────────────────────
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'F12') {
        e.preventDefault();
        setIsSwitcherOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // ── Actions ─────────────────────────────────────────────────────────────────
  const switchCompany = useCallback((company) => {
    setCurrentCompany(company);
    localStorage.setItem(STORAGE_KEY, String(company.id));
    setIsSwitcherOpen(false);
  }, []);

  const openSwitcher  = useCallback(() => setIsSwitcherOpen(true),  []);
  const closeSwitcher = useCallback(() => setIsSwitcherOpen(false), []);

  const value = {
    companies,
    currentCompany,
    isSwitcherOpen,
    loading,
    switchCompany,
    openSwitcher,
    closeSwitcher,
    refetchCompanies: fetchCompanies,
  };

  return (
    <CompanyContext.Provider value={value}>
      {children}
    </CompanyContext.Provider>
  );
}

export function useCompany() {
  const ctx = useContext(CompanyContext);
  if (!ctx) throw new Error('useCompany must be used inside <CompanyProvider>');
  return ctx;
}
