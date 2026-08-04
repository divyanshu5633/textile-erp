/**
 * CompanyListPage.jsx
 *
 * Company Master — list all companies, create new, edit existing.
 * Accessible at /companies
 */

import React, { useState } from 'react';
import { useCompany } from '../context/CompanyContext';
import { useNavigate } from 'react-router-dom';
import api from '../services/api';
import {
  Building2, Plus, Edit2, Check, ChevronRight,
  AlertCircle, Loader2, Calendar, MapPin, Hash,
} from 'lucide-react';

const EMPTY_FORM = {
  name: '',
  gstin: '',
  address: '',
  financial_year_start: '2026-04-01',
  financial_year_end:   '2027-03-31',
};

function formatDate(d) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function CompanyListPage() {
  const { companies, currentCompany, switchCompany, refetchCompanies } = useCompany();
  const navigate = useNavigate();

  const [showForm, setShowForm] = useState(false);
  const [editId,   setEditId]   = useState(null);
  const [form,     setForm]     = useState(EMPTY_FORM);
  const [saving,   setSaving]   = useState(false);
  const [error,    setError]    = useState('');

  const openNew = () => {
    setEditId(null);
    setForm(EMPTY_FORM);
    setError('');
    setShowForm(true);
  };

  const openEdit = (company) => {
    setEditId(company.id);
    setForm({
      name:                 company.name,
      gstin:                company.gstin  || '',
      address:              company.address || '',
      financial_year_start: company.financial_year_start?.slice(0, 10) || '2026-04-01',
      financial_year_end:   company.financial_year_end?.slice(0, 10)   || '2027-03-31',
    });
    setError('');
    setShowForm(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      if (editId) {
        await api.put(`/companies/${editId}`, form);
      } else {
        await api.post('/companies', form);
      }
      await refetchCompanies();
      setShowForm(false);
    } catch (err) {
      setError(err.response?.data?.error || err.message || 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const handleChange = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  return (
    <div style={{ maxWidth: 800, margin: '0 auto' }}>
      {/* Page Header */}
      <div className="page-header" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1 className="page-title" style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <Building2 size={24} style={{ color: 'var(--accent-primary)' }} />
            Company Master
          </h1>
          <p className="page-subtitle">Manage companies · Press F12 to switch active company</p>
        </div>
        <button id="company-new-btn" className="btn btn-primary" onClick={openNew}>
          <Plus size={16} /> New Company
        </button>
      </div>

      {/* Company Cards */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', marginBottom: '2rem' }}>
        {companies.length === 0 && (
          <div className="card" style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>
            No companies found. Click "New Company" to create one.
          </div>
        )}
        {companies.map((company) => {
          const isActive = company.id === currentCompany?.id;
          return (
            <div
              key={company.id}
              className="card"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '1rem',
                padding: '1.125rem 1.25rem',
                border: isActive
                  ? '1.5px solid var(--accent-primary)'
                  : '1px solid var(--border-color)',
                position: 'relative',
                transition: 'border-color 0.15s',
              }}
            >
              {/* Avatar */}
              <div style={{
                width: 48, height: 48, flexShrink: 0,
                borderRadius: '12px',
                background: isActive
                  ? 'linear-gradient(135deg, var(--accent-primary), var(--accent-secondary))'
                  : 'var(--bg-input)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontWeight: 800, fontSize: '1.25rem',
                color: isActive ? '#fff' : 'var(--text-secondary)',
                boxShadow: isActive ? '0 4px 12px rgba(99,102,241,0.3)' : 'none',
              }}>
                {company.name.charAt(0).toUpperCase()}
              </div>

              {/* Info */}
              <div style={{ flexGrow: 1, minWidth: 0 }}>
                <div style={{
                  fontWeight: 700, fontSize: '1rem',
                  color: isActive ? 'var(--accent-primary)' : 'var(--text-primary)',
                  display: 'flex', alignItems: 'center', gap: '0.5rem',
                }}>
                  {company.name}
                  {isActive && (
                    <span style={{
                      fontSize: '0.65rem', fontWeight: 600, padding: '2px 8px',
                      background: 'var(--accent-primary)', color: '#fff', borderRadius: '999px',
                      textTransform: 'uppercase', letterSpacing: '0.05em',
                    }}>Active</span>
                  )}
                </div>
                <div style={{ display: 'flex', gap: '1.25rem', marginTop: '4px', flexWrap: 'wrap' }}>
                  {company.gstin && (
                    <span style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                      <Hash size={11} /> {company.gstin}
                    </span>
                  )}
                  {company.address && (
                    <span style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                      <MapPin size={11} /> {company.address}
                    </span>
                  )}
                  {company.financial_year_start && (
                    <span style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                      <Calendar size={11} />
                      FY: {formatDate(company.financial_year_start)} — {formatDate(company.financial_year_end)}
                    </span>
                  )}
                </div>
              </div>

              {/* Actions */}
              <div style={{ display: 'flex', gap: '0.5rem', flexShrink: 0 }}>
                <button
                  id={`company-edit-${company.id}`}
                  className="btn btn-secondary btn-sm"
                  onClick={() => openEdit(company)}
                  title="Edit"
                >
                  <Edit2 size={14} />
                </button>
                {!isActive && (
                  <button
                    id={`company-select-${company.id}`}
                    className="btn btn-primary btn-sm"
                    onClick={() => switchCompany(company)}
                    title="Set as active"
                  >
                    <ChevronRight size={14} /> Switch
                  </button>
                )}
                {isActive && (
                  <div style={{
                    display: 'flex', alignItems: 'center', gap: '4px',
                    padding: '4px 10px', borderRadius: '8px',
                    background: 'rgba(99,102,241,0.1)',
                    color: 'var(--accent-primary)', fontSize: '0.78rem', fontWeight: 600,
                  }}>
                    <Check size={13} /> Selected
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Inline Form */}
      {showForm && (
        <div
          className="card"
          style={{ padding: '1.5rem', border: '1px solid var(--accent-primary)', marginTop: '1rem' }}
        >
          <h3 style={{ margin: '0 0 1.25rem', fontSize: '1rem', fontWeight: 700 }}>
            {editId ? 'Edit Company' : 'New Company'}
          </h3>

          {error && (
            <div className="alert alert-error" style={{ marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.875rem' }}>
              <AlertCircle size={15} /> {error}
            </div>
          )}

          <form onSubmit={handleSubmit} id="company-form">
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
              <div className="form-group" style={{ gridColumn: '1 / -1' }}>
                <label className="form-label">Company Name *</label>
                <input
                  id="company-name"
                  className="form-input"
                  required
                  value={form.name}
                  onChange={(e) => handleChange('name', e.target.value)}
                  placeholder="e.g. Shree Textiles Pvt. Ltd."
                />
              </div>

              <div className="form-group">
                <label className="form-label">GSTIN</label>
                <input
                  id="company-gstin"
                  className="form-input"
                  value={form.gstin}
                  onChange={(e) => handleChange('gstin', e.target.value.toUpperCase())}
                  placeholder="27AAAAA0000A1Z5"
                  maxLength={15}
                />
              </div>

              <div className="form-group">
                <label className="form-label">Address</label>
                <input
                  id="company-address"
                  className="form-input"
                  value={form.address}
                  onChange={(e) => handleChange('address', e.target.value)}
                  placeholder="City, State"
                />
              </div>

              <div className="form-group">
                <label className="form-label">Financial Year Start</label>
                <input
                  id="company-fy-start"
                  className="form-input"
                  type="date"
                  value={form.financial_year_start}
                  onChange={(e) => handleChange('financial_year_start', e.target.value)}
                />
              </div>

              <div className="form-group">
                <label className="form-label">Financial Year End</label>
                <input
                  id="company-fy-end"
                  className="form-input"
                  type="date"
                  value={form.financial_year_end}
                  onChange={(e) => handleChange('financial_year_end', e.target.value)}
                />
              </div>
            </div>

            <div style={{ display: 'flex', gap: '0.75rem', marginTop: '1.25rem' }}>
              <button
                type="submit"
                id="company-save-btn"
                className="btn btn-primary"
                disabled={saving}
              >
                {saving ? <Loader2 size={15} className="spin" /> : <Check size={15} />}
                {saving ? 'Saving…' : (editId ? 'Save Changes' : 'Create Company')}
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setShowForm(false)}
                disabled={saving}
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
