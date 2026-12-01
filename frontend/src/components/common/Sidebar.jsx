import { NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { X } from 'lucide-react';
import {
  LayoutDashboard, Package, Layers, BarChart3, AlertTriangle, Users, Image,
  MapPin, ClipboardCheck, ShoppingCart, History, ListTodo, ClipboardList, FileText, LogOut, Warehouse, PackagePlus, ScanSearch, ScrollText, Truck,
} from 'lucide-react';

const NAV = {
  admin: [
    { to: '/admin', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/admin/products', label: 'Products', icon: Package },
    { to: '/admin/product-photos', label: 'Product Photos', icon: Image },
    { to: '/admin/variants', label: 'Variants / SKU', icon: Layers },
    { to: '/admin/stock', label: 'Stock View', icon: BarChart3 },
    { to: '/admin/reconciliations', label: 'Reconciliation', icon: ScanSearch },
    { to: '/admin/stock-ledger', label: 'Stock Ledger', icon: ScrollText },
    { to: '/admin/stock-in', label: 'Stock In / Add New Stock', icon: PackagePlus },
    { to: '/admin/gate-verification', label: 'Gate Verification', icon: ClipboardCheck },
    { to: '/admin/shortages', label: 'Shortages', icon: AlertTriangle },
    { to: '/admin/racks', label: 'Rack Master', icon: MapPin },
    { to: '/admin/users', label: 'Users', icon: Users },
    { to: '/admin/customer-accounts', label: 'Customer Accounts', icon: Users },
    { to: '/admin/shipments', label: 'Shipments', icon: Truck },
  ],
  manager: [
    { to: '/manager', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/manager/orders', label: 'Orders', icon: ClipboardList },
    { to: '/manager/stock', label: 'Stock View', icon: BarChart3 },
    { to: '/manager/reconciliations', label: 'Reconciliation', icon: ScanSearch },
    { to: '/manager/stock-ledger', label: 'Stock Ledger', icon: ScrollText },
    { to: '/manager/shortages', label: 'Shortages', icon: AlertTriangle },
    { to: '/manager/reports', label: 'Reports', icon: FileText },
    { to: '/manager/customer-accounts', label: 'Customer Accounts', icon: Users },
    { to: '/manager/shipments', label: 'Shipments', icon: Truck },
  ],
  salesman: [
    { to: '/salesman', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/salesman/catalogue', label: 'Catalogue', icon: ShoppingCart },
    { to: '/salesman/new-order', label: 'New Order', icon: ShoppingCart },
    { to: '/salesman/orders', label: 'My Orders', icon: History },
    { to: '/salesman/customer-accounts', label: 'Customer Accounts', icon: Users },
  ],
  picker: [
    { to: '/picker', label: 'Order Queue', icon: ListTodo, end: true },
  ],
};

const ROLE_LABEL = { admin: 'Admin', manager: 'Manager', salesman: 'Salesman', picker: 'Picker' };

export default function Sidebar({ open = false, onClose }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const links = NAV[user?.role] || [];

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <>
      {open && <button type="button" aria-label="Close navigation" className="sidebar-backdrop" onClick={onClose} />}
      <aside className={`app-sidebar w-60 min-h-screen bg-card border-r border-border flex flex-col ${open ? 'is-open' : ''}`}>
      {/* Logo */}
      <div className="px-5 py-5 border-b border-border">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 bg-accent rounded-lg flex items-center justify-center">
            <Warehouse size={16} className="text-black" />
          </div>
          <div>
            <div className="text-sm font-bold text-text-primary tracking-tight">Thread ERP</div>
            <div className="text-[10px] text-text-muted uppercase tracking-widest">Warehouse System</div>
          </div>
          <button type="button" onClick={onClose} className="sidebar-close btn-ghost p-1.5 ml-auto" aria-label="Close navigation">
            <X size={18} />
          </button>
        </div>
      </div>

      {/* User info */}
      <div className="px-4 py-3 border-b border-border">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-full bg-elevated border border-border flex items-center justify-center text-xs font-bold text-accent">
            {user?.name?.charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0">
            <div className="text-xs font-semibold text-text-primary truncate">{user?.name}</div>
            <div className="text-[10px] text-text-secondary">{ROLE_LABEL[user?.role]}</div>
          </div>
        </div>
      </div>

      {/* Nav */}
      <nav className="flex-1 px-3 py-3 space-y-0.5 overflow-y-auto">
        {links.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              `flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition-all duration-100 ${
                isActive
                  ? 'bg-accent/10 text-accent border border-accent/20'
                  : 'text-text-secondary hover:text-text-primary hover:bg-elevated'
              }`
            }
            onClick={onClose}
          >
            <Icon size={16} className="flex-shrink-0" />
            {label}
          </NavLink>
        ))}
      </nav>

      {/* Logout */}
      <div className="px-3 py-3 border-t border-border">
        <button
          onClick={handleLogout}
          className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium text-text-secondary hover:text-error hover:bg-error/5 transition-all"
        >
          <LogOut size={16} />
          Sign Out
        </button>
      </div>
      </aside>
    </>
  );
}
