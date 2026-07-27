import React, { useState, useEffect } from 'react';
import { NavLink, Outlet, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { 
  LayoutDashboard, 
  BookOpen, 
  Package, 
  ShoppingCart, 
  TrendingUp, 
  LogOut, 
  Shield,
  Layers,
  Scale,
  PieChart,
  FileText,
  Clock,
  Factory,
  PackageCheck,
  Building2,
  Landmark,
  Banknote,
  CreditCard,
  ClipboardList,
  ArrowUpCircle,
  UserCheck,
  Receipt,
  Tag,
  Truck,
  Menu,
  X,
} from 'lucide-react';

export const Layout = () => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  // Close sidebar drawer automatically when navigating to a new route
  useEffect(() => {
    setIsSidebarOpen(false);
  }, [location.pathname]);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <div className="app-layout">
      {/* Mobile Backdrop Overlay */}
      <div 
        className={`sidebar-overlay ${isSidebarOpen ? 'active' : ''}`} 
        onClick={() => setIsSidebarOpen(false)}
        aria-hidden="true"
      />

      <aside className={`sidebar ${isSidebarOpen ? 'open' : ''}`}>
        <div className="sidebar-brand">
          <div className="brand-icon">T</div>
          <div>
            <div className="brand-text">Textile ERP</div>
            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Phase 6: GST &amp; Orders</div>
          </div>
        </div>

        <div className="nav-section-title">Navigation</div>
        <NavLink to="/dashboard" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
          <LayoutDashboard size={18} />
          <span>Dashboard</span>
        </NavLink>

        <div className="nav-section-title">Masters</div>
        <NavLink to="/accounts" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
          <BookOpen size={18} />
          <span>Accounts</span>
        </NavLink>
        <NavLink to="/items" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
          <Package size={18} />
          <span>Item Master</span>
        </NavLink>
        <NavLink to="/item-groups" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
          <Layers size={18} />
          <span>Item Group Master</span>
        </NavLink>
        <NavLink to="/inventory/departments" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
          <Building2 size={18} />
          <span>Department Master</span>
        </NavLink>
        <NavLink to="/agents" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
          <UserCheck size={18} />
          <span>Agent Master</span>
        </NavLink>
        <NavLink to="/masters/party-rates" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
          <Tag size={18} />
          <span>Party-wise Rates</span>
        </NavLink>
        <NavLink to="/masters/transporters" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
          <Truck size={18} />
          <span>Transporter Master</span>
        </NavLink>

        <div className="nav-section-title">Inventory &amp; Production</div>
        <NavLink to="/inventory/production" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
          <Factory size={18} />
          <span>Produce Finished Goods</span>
        </NavLink>
        <NavLink to="/inventory/stock" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
          <PackageCheck size={18} />
          <span>Current Stock</span>
        </NavLink>
        <NavLink to="/inventory/boms" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
          <Layers size={18} />
          <span>Item BOM Ratios</span>
        </NavLink>

        <div className="nav-section-title">Transactions</div>
        <NavLink to="/transactions/purchase" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
          <ShoppingCart size={18} />
          <span>Credit Purchase</span>
        </NavLink>
        <NavLink to="/transactions/sale" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
          <TrendingUp size={18} />
          <span>Credit Sale</span>
        </NavLink>

        <div className="nav-section-title">Cash Book</div>
        <NavLink to="/transactions/cash-receipt" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
          <Banknote size={18} />
          <span>Cash Receipt</span>
        </NavLink>
        <NavLink to="/transactions/cash-payment" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
          <CreditCard size={18} />
          <span>Cash Payment</span>
        </NavLink>

        <div className="nav-section-title">Bank Book</div>
        <NavLink to="/transactions/bank-receipt" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
          <Landmark size={18} />
          <span>Bank Receipt</span>
        </NavLink>
        <NavLink to="/transactions/bank-payment" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
          <Building2 size={18} />
          <span>Bank Payment</span>
        </NavLink>

        <div className="nav-section-title">Reports</div>
        <NavLink to="/reports/trial-balance" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
          <Scale size={18} />
          <span>Trial Balance</span>
        </NavLink>
        <NavLink to="/reports/profit-loss" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
          <PieChart size={18} />
          <span>Profit & Loss</span>
        </NavLink>
        <NavLink to="/reports/balance-sheet" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
          <FileText size={18} />
          <span>Balance Sheet</span>
        </NavLink>
        <NavLink to="/reports/outstanding" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
          <Clock size={18} />
          <span>Outstanding Report</span>
        </NavLink>
        <NavLink to="/reports/gstr1" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
          <Receipt size={18} />
          <span>GSTR-1 Summary</span>
        </NavLink>
        <NavLink to="/reports/agent-commission" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
          <TrendingUp size={18} />
          <span>Agent Commission</span>
        </NavLink>
        <NavLink to="/reports/cash-book" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
          <Banknote size={18} />
          <span>Cash Book</span>
        </NavLink>
        <NavLink to="/reports/bank-book" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
          <Landmark size={18} />
          <span>Bank Book</span>
        </NavLink>

        <div className="nav-section-title">Orders &amp; Advances</div>
        <NavLink to="/orders/sale" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
          <ClipboardList size={18} />
          <span>Sale Orders</span>
        </NavLink>
        <NavLink to="/orders/purchase" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
          <ClipboardList size={18} />
          <span>Purchase Orders</span>
        </NavLink>
        <NavLink to="/advances" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
          <ArrowUpCircle size={18} />
          <span>Advances (Upar Entry)</span>
        </NavLink>

        <div style={{ marginTop: 'auto', paddingTop: '1rem', borderTop: '1px solid var(--border-color)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', padding: '0.5rem', marginBottom: '0.5rem' }}>
            <Shield size={18} style={{ color: 'var(--accent-primary)' }} />
            <div>
              <div style={{ fontSize: '0.85rem', fontWeight: 600 }}>{user?.name}</div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', textTransform: 'capitalize' }}>
                Role: {user?.role}
              </div>
            </div>
          </div>
          <button 
            onClick={handleLogout} 
            className="btn btn-secondary btn-sm" 
            style={{ width: '100%', justifyContent: 'flex-start' }}
            id="logout-btn"
          >
            <LogOut size={16} />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      <main className="main-content">
        <header className="header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <button 
              className="mobile-menu-btn" 
              id="mobile-menu-toggle"
              onClick={() => setIsSidebarOpen(!isSidebarOpen)}
              aria-label="Toggle Navigation Menu"
            >
              {isSidebarOpen ? <X size={20} /> : <Menu size={20} />}
            </button>
            <div style={{ fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
              Single Ledger Engine • Live Synced
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
            <span className="badge badge-success">Postgres Connected</span>
          </div>
        </header>

        <div className="page-container">
          <Outlet />
        </div>
      </main>
    </div>
  );
};

