import React, { useState, useEffect, useCallback } from 'react';
import { Plus, Save, Edit2, CheckCircle2, AlertCircle, UserCheck, X } from 'lucide-react';
import api from '../services/api';

const fmt = (n) => Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 });

export const AgentListPage = () => {
  const [agents, setAgents]   = useState([]);
  const [error, setError]     = useState('');
  const [success, setSuccess] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState(null); // agent being edited inline

  // Form state
  const [name, setName]             = useState('');
  const [commPct, setCommPct]       = useState('');
  const [phone, setPhone]           = useState('');
  const [loading, setLoading]       = useState(false);

  const loadAgents = useCallback(async () => {
    try { const res = await api.get('/agents'); setAgents(res.data); }
    catch { setError('Failed to load agents.'); }
  }, []);

  useEffect(() => { loadAgents(); }, [loadAgents]);

  const resetForm = () => { setName(''); setCommPct(''); setPhone(''); setShowForm(false); };

  const handleCreate = async (e) => {
    e.preventDefault();
    setError(''); setSuccess('');
    if (!name) { setError('Name is required.'); return; }
    setLoading(true);
    try {
      await api.post('/agents', { name: name.trim(), commission_pct: parseFloat(commPct || 0), phone });
      setSuccess(`Agent "${name}" created.`);
      resetForm(); loadAgents();
      setTimeout(() => setSuccess(''), 3000);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to create agent.');
    } finally { setLoading(false); }
  };

  const startEdit = (agent) => {
    setEditing({ ...agent, _commPct: String(agent.commission_pct), _phone: agent.phone || '' });
  };

  const saveEdit = async (id) => {
    setError('');
    try {
      await api.put(`/agents/${id}`, {
        name:           editing.name,
        commission_pct: parseFloat(editing._commPct || 0),
        phone:          editing._phone || null,
      });
      setSuccess('Agent updated.');
      setEditing(null); loadAgents();
      setTimeout(() => setSuccess(''), 3000);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to update agent.');
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Agent / Broker Master</h1>
          <p className="page-subtitle">Manage sales agents and their commission rates</p>
        </div>
        <button className="btn btn-primary" onClick={() => setShowForm(true)} id="new-agent-btn">
          <Plus size={18}/> <span>Add Agent</span>
        </button>
      </div>

      {error   && <div style={{ background:'rgba(239,68,68,0.15)', border:'1px solid rgba(239,68,68,0.3)', borderRadius:'8px', padding:'0.75rem 1rem', marginBottom:'1rem', color:'#f87171', display:'flex', gap:'0.5rem' }}><AlertCircle size={18}/><span>{error}</span></div>}
      {success && <div style={{ background:'rgba(16,185,129,0.15)', border:'1px solid rgba(16,185,129,0.3)', borderRadius:'8px', padding:'0.75rem 1rem', marginBottom:'1rem', color:'#34d399', display:'flex', gap:'0.5rem' }}><CheckCircle2 size={18}/><span>{success}</span></div>}

      {showForm && (
        <div className="glass-panel" style={{ padding:'1.5rem', marginBottom:'1.5rem' }}>
          <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:'1rem' }}>
            <h3 style={{ fontSize:'1rem', fontWeight:600 }}>New Agent</h3>
            <button className="clear-btn" onClick={resetForm}><X size={18}/></button>
          </div>
          <form onSubmit={handleCreate}>
            <div style={{ display:'grid', gridTemplateColumns:'2fr 1fr 1fr auto', gap:'1rem', alignItems:'end' }}>
              <div className="form-group" style={{ margin:0 }}>
                <label className="form-label">Agent / Broker Name *</label>
                <input id="agent-name-input" type="text" className="form-input" value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Ramesh Traders" required />
              </div>
              <div className="form-group" style={{ margin:0 }}>
                <label className="form-label">Commission % *</label>
                <input id="agent-comm-input" type="number" step="0.01" min="0" max="100" className="form-input" value={commPct} onChange={e => setCommPct(e.target.value)} placeholder="e.g. 2" required />
              </div>
              <div className="form-group" style={{ margin:0 }}>
                <label className="form-label">Phone</label>
                <input type="text" className="form-input" value={phone} onChange={e => setPhone(e.target.value)} placeholder="Optional" />
              </div>
              <button type="submit" className="btn btn-primary" disabled={loading} id="save-agent-btn">
                <Save size={16}/> {loading ? 'Saving...' : 'Save'}
              </button>
            </div>
          </form>
        </div>
      )}

      <div className="glass-panel" style={{ padding:'1.5rem' }}>
        <div className="table-container">
          <table className="custom-table">
            <thead>
              <tr>
                <th style={{ width:'5%' }}>#</th>
                <th>Agent / Broker Name</th>
                <th>Commission %</th>
                <th>Phone</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {agents.length === 0 ? (
                <tr><td colSpan={6} style={{ textAlign:'center', color:'var(--text-muted)', padding:'2rem' }}>No agents yet. Add one above.</td></tr>
              ) : agents.map(a => (
                <tr key={a.id}>
                  <td style={{ color:'var(--text-muted)' }}>{a.id}</td>
                  <td>
                    {editing?.id === a.id
                      ? <input className="form-input" value={editing.name} onChange={e => setEditing(v => ({ ...v, name: e.target.value }))} />
                      : <span style={{ fontWeight:600, display:'flex', alignItems:'center', gap:'0.4rem' }}><UserCheck size={15} style={{ color:'var(--accent)' }}/>{a.name}</span>
                    }
                  </td>
                  <td>
                    {editing?.id === a.id
                      ? <input type="number" step="0.01" className="form-input" style={{ width:'80px' }} value={editing._commPct} onChange={e => setEditing(v => ({ ...v, _commPct: e.target.value }))} />
                      : <span style={{ fontFamily:'monospace', color:'#fbbf24', fontWeight:700 }}>{a.commission_pct}%</span>
                    }
                  </td>
                  <td>
                    {editing?.id === a.id
                      ? <input className="form-input" value={editing._phone} onChange={e => setEditing(v => ({ ...v, _phone: e.target.value }))} />
                      : a.phone || <span style={{ color:'var(--text-muted)' }}>—</span>
                    }
                  </td>
                  <td>
                    <span style={{ background: a.is_active ? 'rgba(16,185,129,0.15)' : 'rgba(239,68,68,0.15)', color: a.is_active ? '#34d399' : '#f87171', padding:'0.2rem 0.6rem', borderRadius:'20px', fontSize:'0.75rem', fontWeight:600 }}>
                      {a.is_active ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td>
                    {editing?.id === a.id
                      ? <div style={{ display:'flex', gap:'0.4rem' }}>
                          <button className="btn btn-primary btn-sm" onClick={() => saveEdit(a.id)}><Save size={14}/></button>
                          <button className="btn btn-secondary btn-sm" onClick={() => setEditing(null)}><X size={14}/></button>
                        </div>
                      : <button className="btn btn-secondary btn-sm" onClick={() => startEdit(a)}><Edit2 size={14}/></button>
                    }
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
