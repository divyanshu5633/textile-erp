import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { PackageCheck, Save, AlertCircle, CheckCircle2, Factory, ArrowRight } from 'lucide-react';
import { SearchSelect } from '../components/SearchSelect';
import api from '../services/api';

export const ProductionEntryPage = () => {
  const navigate = useNavigate();

  const [items, setItems] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [finishedItemId, setFinishedItemId] = useState('');
  const [producedQty, setProducedQty] = useState(100);
  const [entryDate, setEntryDate] = useState(new Date().toISOString().slice(0, 10));
  const [voucherNo, setVoucherNo] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [narration, setNarration] = useState('');

  const [ratios, setRatios] = useState([]);
  const [stockMap, setStockMap] = useState({});

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(null);

  useEffect(() => {
    fetchInitialData();
  }, []);

  useEffect(() => {
    if (finishedItemId) {
      fetchItemBOMAndStock(finishedItemId);
    } else {
      setRatios([]);
    }
  }, [finishedItemId, departmentId]);

  const fetchInitialData = async () => {
    try {
      const [itemRes, deptRes, voucherRes] = await Promise.all([
        api.get('/items?limit=100'),
        api.get('/inventory/departments'),
        api.get('/inventory/production/next-voucher-no'),
      ]);

      setItems(itemRes.data);
      setDepartments(deptRes.data);
      if (voucherRes.data?.next_voucher_no) {
        setVoucherNo(voucherRes.data.next_voucher_no);
      }
      if (deptRes.data.length > 0) {
        setDepartmentId(String(deptRes.data[0].id));
      }
      if (itemRes.data.length > 0) {
        setFinishedItemId(String(itemRes.data[0].id));
      }
    } catch (err) {
      console.error(err);
    }
  };

  const fetchItemBOMAndStock = async (itemId) => {
    try {
      const [bomRes, stockRes] = await Promise.all([
        api.get('/inventory/consumption-ratios', { params: { finished_item_id: itemId } }),
        api.get('/inventory/stock', { params: { department_id: departmentId || undefined } }),
      ]);

      setRatios(bomRes.data);

      const map = {};
      stockRes.data.forEach((s) => {
        map[s.itemId] = s.currentStock;
      });
      setStockMap(map);
    } catch (err) {
      console.error(err);
    }
  };

  const selectedFinishedItem = items.find((i) => String(i.id) === String(finishedItemId));

  // Compute projected raw material consumptions
  const projectedConsumptions = ratios.map((r) => {
    const requiredQty = Math.round(r.qty_per_unit * (parseFloat(producedQty || 0)) * 10000) / 10000;
    const currentStock = stockMap[r.raw_item_id] !== undefined ? stockMap[r.raw_item_id] : 0;
    const remainingStock = Math.round((currentStock - requiredQty) * 10000) / 10000;
    const isShort = remainingStock < 0;

    return {
      ...r,
      requiredQty,
      currentStock,
      remainingStock,
      isShort,
    };
  });

  const hasShortage = projectedConsumptions.some((p) => p.isShort);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess(null);

    if (!finishedItemId || !producedQty || parseFloat(producedQty) <= 0) {
      setError('Please select a finished item and enter a positive produced quantity.');
      return;
    }

    if (ratios.length === 0) {
      setError('No consumption ratio (BOM) defined for this item. Set up BOM ratios first!');
      return;
    }

    setLoading(true);

    try {
      const payload = {
        entry_date: entryDate,
        voucher_no: voucherNo,
        finished_item_id: Number(finishedItemId),
        produced_qty: parseFloat(producedQty),
        department_id: departmentId ? Number(departmentId) : null,
        narration: narration || `Production run of ${producedQty} ${selectedFinishedItem?.unit || ''} ${selectedFinishedItem?.name || ''}`,
      };

      const res = await api.post('/inventory/production', payload);
      setSuccess(`Production entry posted! Physical stock updated (${res.data.produced_qty} ${selectedFinishedItem?.unit} produced).`);

      // Refresh next voucher & stock map
      setTimeout(() => {
        fetchInitialData();
        if (finishedItemId) fetchItemBOMAndStock(finishedItemId);
        setSuccess(null);
      }, 2000);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to post production entry.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ maxWidth: '900px', margin: '0 auto' }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Production Entry (Produce Finished Goods)</h1>
          <p className="page-subtitle">Convert raw materials into finished fabric/goods — Stock only, no financial journals</p>
        </div>
      </div>

      {error && (
        <div style={{ background: 'rgba(239, 68, 68, 0.15)', border: '1px solid rgba(239, 68, 68, 0.3)', padding: '0.75rem 1rem', borderRadius: '8px', color: '#f87171', marginBottom: '1.5rem', display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div style={{ background: 'rgba(16, 185, 129, 0.15)', border: '1px solid rgba(16, 185, 129, 0.3)', padding: '0.75rem 1rem', borderRadius: '8px', color: '#34d399', marginBottom: '1.5rem', display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
          <CheckCircle2 size={18} />
          <span>{success}</span>
        </div>
      )}

      <form onSubmit={handleSubmit}>
        <div className="glass-panel" style={{ padding: '1.5rem', marginBottom: '1.5rem' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '1rem', marginBottom: '1.25rem' }}>
            <div className="form-group">
              <label className="form-label" htmlFor="entry-date">Production Date *</label>
              <input
                id="entry-date"
                type="date"
                className="form-input"
                value={entryDate}
                onChange={(e) => setEntryDate(e.target.value)}
                required
              />
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="voucher-no">Voucher / Batch No *</label>
              <input
                id="voucher-no"
                type="text"
                className="form-input"
                value={voucherNo}
                onChange={(e) => setVoucherNo(e.target.value)}
                required
              />
            </div>

            <SearchSelect
              id="department-select"
              label="Department / Location"
              endpoint="/inventory/departments"
              createEndpoint="/inventory/departments"
              createEntityName="Department"
              allowCreate
              value={departments.find(d => String(d.id) === String(departmentId)) || (departmentId ? { id: departmentId, name: '' } : null)}
              onChange={(dept) => setDepartmentId(dept ? dept.id : '')}
              placeholder="Select or type to create Department..."
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '1rem' }}>
            <div className="form-group">
              <label className="form-label" htmlFor="finished-item">Finished Item to Produce *</label>
              <select
                id="finished-item"
                className="form-select"
                style={{ fontSize: '1.05rem', padding: '0.6rem 0.85rem' }}
                value={finishedItemId}
                onChange={(e) => setFinishedItemId(e.target.value)}
                required
              >
                {items.map((it) => (
                  <option key={it.id} value={it.id}>
                    {it.name} ({it.group_name})
                  </option>
                ))}
              </select>
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="produced-qty">
                Qty Produced ({selectedFinishedItem?.unit || 'Mtrs'}) *
              </label>
              <input
                id="produced-qty"
                type="number"
                step="0.01"
                className="form-input"
                style={{ fontSize: '1.05rem', padding: '0.6rem 0.85rem', fontWeight: 700 }}
                value={producedQty}
                onChange={(e) => setProducedQty(parseFloat(e.target.value || 0))}
                required
              />
            </div>
          </div>
        </div>

        {/* Projected Raw Consumption Preview Card */}
        <div className="glass-panel" style={{ padding: '1.5rem', marginBottom: '1.5rem', overflow: 'hidden' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
            <h3 style={{ fontSize: '1.1rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Factory size={20} style={{ color: 'var(--accent-primary)' }} />
              <span>Projected Raw Material Consumption (BOM Calculation)</span>
            </h3>
            {hasShortage && (
              <span className="badge badge-danger" style={{ background: 'rgba(239, 68, 68, 0.2)', color: '#f87171' }}>
                ⚠ Insufficient Raw Stock
              </span>
            )}
          </div>

          {ratios.length === 0 ? (
            <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>
              No consumption ratio defined for this finished item. Set up BOM ratio first!
            </div>
          ) : (
            <div className="table-container">
              <table className="custom-table">
                <thead>
                  <tr>
                    <th>Raw Component</th>
                    <th>Consumption Ratio</th>
                    <th style={{ textAlign: 'right' }}>Current Live Stock</th>
                    <th style={{ textAlign: 'right' }}>Raw Required</th>
                    <th style={{ textAlign: 'right' }}>Post-Production Stock</th>
                  </tr>
                </thead>
                <tbody>
                  {projectedConsumptions.map((p) => (
                    <tr key={p.raw_item_id} style={{ background: p.isShort ? 'rgba(239, 68, 68, 0.08)' : 'transparent' }}>
                      <td style={{ fontWeight: 600 }}>{p.raw_item_name}</td>
                      <td>{p.qty_per_unit} {p.raw_unit} / {selectedFinishedItem?.unit || 'unit'}</td>
                      <td style={{ textAlign: 'right', fontFamily: 'JetBrains Mono, monospace' }}>
                        {p.currentStock.toLocaleString('en-IN')} {p.raw_unit}
                      </td>
                      <td style={{ textAlign: 'right', fontFamily: 'JetBrains Mono, monospace', fontWeight: 700, color: 'var(--warning)' }}>
                        -{p.requiredQty.toLocaleString('en-IN')} {p.raw_unit}
                      </td>
                      <td style={{ textAlign: 'right', fontFamily: 'JetBrains Mono, monospace', fontWeight: 700, color: p.isShort ? 'var(--danger)' : 'var(--success)' }}>
                        {p.remainingStock.toLocaleString('en-IN')} {p.raw_unit}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '1rem' }}>
          <button
            type="submit"
            className="btn btn-primary"
            style={{ padding: '0.75rem 1.75rem', fontSize: '1rem', fontWeight: 600 }}
            disabled={loading || ratios.length === 0}
          >
            <PackageCheck size={20} />
            <span>{loading ? 'Posting Stock...' : 'Confirm & Produce Finished Goods'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
