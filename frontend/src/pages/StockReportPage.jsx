import React, { useState, useEffect } from 'react';
import { Package, Building2, Search, ArrowUpRight, ArrowDownLeft } from 'lucide-react';
import api from '../services/api';

export const StockReportPage = () => {
  const [stockList, setStockList] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [selectedDept, setSelectedDept] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchDepartments();
  }, []);

  useEffect(() => {
    fetchStock();
  }, [selectedDept]);

  const fetchDepartments = async () => {
    try {
      const res = await api.get('/inventory/departments');
      setDepartments(res.data);
    } catch (err) {
      console.error(err);
    }
  };

  const fetchStock = async () => {
    setLoading(true);
    try {
      const params = {};
      if (selectedDept) params.department_id = selectedDept;
      const res = await api.get('/inventory/stock', { params });
      setStockList(res.data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const filteredStock = stockList.filter((s) =>
    s.itemName.toLowerCase().includes(search.toLowerCase()) ||
    s.groupName.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
        <div>
          <h1 style={{ fontSize: '1.6rem', fontWeight: 700 }}>Current Inventory Stock</h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
            Live computed stock balances per item & department (No cached columns)
          </p>
        </div>
      </div>

      <div className="glass-panel" style={{ padding: '1.25rem', marginBottom: '1.5rem', display: 'flex', gap: '1rem', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ position: 'relative', flex: 1, minWidth: '240px' }}>
          <Search className="search-icon" size={16} />
          <input
            type="text"
            className="form-input"
            style={{ paddingLeft: '2.25rem' }}
            placeholder="Search stock by item or group..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <Building2 size={18} style={{ color: 'var(--accent-primary)' }} />
          <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Department Filter:</label>
          <select
            className="form-select"
            style={{ width: '180px', padding: '0.45rem 0.75rem' }}
            value={selectedDept}
            onChange={(e) => setSelectedDept(e.target.value)}
          >
            <option value="">All Departments (Total)</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="glass-panel table-container">
        <table className="custom-table">
          <thead>
            <tr>
              <th>Item Name</th>
              <th>Group</th>
              <th>Unit</th>
              <th style={{ textAlign: 'right' }}>Opening Stock</th>
              <th style={{ textAlign: 'right' }}>Total In (Purch + Prod In)</th>
              <th style={{ textAlign: 'right' }}>Total Out (Sale + Prod Out)</th>
              <th style={{ textAlign: 'right' }}>Live Current Stock</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={7} style={{ textAlign: 'center', padding: '2rem' }}>
                  Calculating live inventory stock...
                </td>
              </tr>
            ) : filteredStock.length === 0 ? (
              <tr>
                <td colSpan={7} style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>
                  No inventory items found.
                </td>
              </tr>
            ) : (
              filteredStock.map((s) => (
                <tr key={s.itemId}>
                  <td style={{ fontWeight: 600 }}>{s.itemName}</td>
                  <td style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>{s.groupName}</td>
                  <td><span className="badge badge-info">{s.unit}</span></td>
                  <td style={{ textAlign: 'right', fontFamily: 'JetBrains Mono, monospace' }}>
                    {s.openingStock.toLocaleString('en-IN', { minimumFractionDigits: 2 })} {s.unit}
                  </td>
                  <td style={{ textAlign: 'right', fontFamily: 'JetBrains Mono, monospace', color: 'var(--success)' }}>
                    +{s.totalIn.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </td>
                  <td style={{ textAlign: 'right', fontFamily: 'JetBrains Mono, monospace', color: 'var(--danger)' }}>
                    -{s.totalOut.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </td>
                  <td style={{ textAlign: 'right', fontFamily: 'JetBrains Mono, monospace', fontWeight: 700, fontSize: '0.95rem', color: s.currentStock < 0 ? 'var(--danger)' : 'var(--accent-primary)' }}>
                    {s.currentStock.toLocaleString('en-IN', { minimumFractionDigits: 2 })} {s.unit}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
