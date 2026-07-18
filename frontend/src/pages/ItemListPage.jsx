import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Search, Package, Edit } from 'lucide-react';
import api from '../services/api';

export const ItemListPage = () => {
  const [items, setItems] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchItems();
  }, [search]);

  const fetchItems = async () => {
    setLoading(true);
    try {
      const res = await api.get('/items', { params: { search } });
      setItems(res.data);
    } catch (err) {
      console.error('Fetch items error:', err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Item Master</h1>
          <p className="page-subtitle">Raw yarn, grey fabric, chemicals & inventory items</p>
        </div>
        <Link to="/items/new" className="btn btn-primary" id="create-item-btn">
          <Plus size={18} />
          <span>New Item</span>
        </Link>
      </div>

      <div className="glass-panel" style={{ padding: '1.25rem', marginBottom: '1.5rem' }}>
        <div style={{ position: 'relative' }}>
          <Search className="search-icon" size={16} />
          <input
            type="text"
            className="form-input"
            style={{ paddingLeft: '2.25rem' }}
            placeholder="Search items by name..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            id="item-search-input"
          />
        </div>
      </div>

      <div className="glass-panel table-container">
        <table className="custom-table" id="items-table">
          <thead>
            <tr>
              <th>Item Name</th>
              <th>Group</th>
              <th>Unit</th>
              <th>HSN Code</th>
              <th>GST Rate</th>
              <th>Opening Stock</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={7} style={{ textAlign: 'center', padding: '2rem' }}>
                  Loading inventory items...
                </td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={7} style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>
                  No items found. Click 'New Item' to create one.
                </td>
              </tr>
            ) : (
              items.map((item) => (
                <tr key={item.id}>
                  <td style={{ fontWeight: 600 }}>{item.name}</td>
                  <td>{item.group_name}</td>
                  <td><span className="badge badge-info">{item.unit}</span></td>
                  <td>{item.hsn_code || '-'}</td>
                  <td><span className="badge badge-warning">{item.gst_rate !== undefined ? item.gst_rate : 5}%</span></td>
                  <td style={{ fontFamily: 'JetBrains Mono, monospace' }}>
                    {Number(item.opening_stock).toLocaleString('en-IN')} {item.unit}
                  </td>
                  <td>
                    <Link to={`/items/${item.id}`} className="btn btn-secondary btn-sm" id={`edit-item-${item.id}`}>
                      <Edit size={14} />
                      <span>Edit</span>
                    </Link>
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
