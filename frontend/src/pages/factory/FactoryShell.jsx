import { useEffect, useMemo, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { Factory, LayoutDashboard, ShoppingCart, Warehouse, FlaskConical, Scissors, Users, PackageCheck, Truck, LogOut } from 'lucide-react';
import factoryApi from '../../services/factoryApi';
import PortalSwitcher from '../../components/common/PortalSwitcher';

const NAV_ITEMS = [
  { label: 'Dashboard', path: '/factory', icon: LayoutDashboard, end: true },
  { label: 'Masters', path: '/factory/masters', icon: Factory, role: 'merchandiser' },
  { label: 'Buyer PO', path: '/factory/buyer-po', icon: ShoppingCart, role: 'merchandiser' },
  { label: 'BOM & Planning', path: '/factory/planning', icon: ShoppingCart, role: 'merchandiser' },
  { label: 'Materials', path: '/factory/materials', icon: Warehouse, roles: ['store', 'quality', 'cutting', 'factory_admin', 'management'] },
  { label: 'Lab', path: '/factory/lab', icon: FlaskConical, roles: ['lab_coordinator', 'quality', 'factory_admin', 'management'] },
  { label: 'Cutting', path: '/factory/cutting', icon: Scissors, role: 'cutting' },
  { label: 'Production', icon: Users, role: 'production' },
  { label: 'Packing', icon: PackageCheck, role: 'packing' },
  { label: 'Dispatch', icon: Truck, role: 'dispatch' },
];

export default function FactoryShell() {
  const [user, setUser] = useState(null);
  const [dashboard, setDashboard] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const navigate = useNavigate();

  useEffect(() => {
    const token = localStorage.getItem('factory_erp_token');
    if (!token) {
      navigate('/factory/login', { replace: true });
      return;
    }
    factoryApi.defaults.headers.common.Authorization = `Bearer ${token}`;
    Promise.all([
      factoryApi.get('/v1/factory/auth/me'),
      factoryApi.get('/v1/factory/dashboard'),
    ]).then(([me, response]) => {
      setUser(me.data.user);
      setDashboard(response.data.dashboard);
    }).catch((requestError) => {
      setError(requestError.response?.data?.message || requestError.message || 'Unable to load the Factory portal');
    }).finally(() => setLoading(false));
  }, [navigate]);

  const roles = user?.factory_roles || [];
  const navItems = useMemo(() => NAV_ITEMS.filter((item) => {
    const allowedRoles = item.roles || (item.role ? [item.role] : []);
    if (!allowedRoles.length) return true;
    return allowedRoles.some((role) => roles.includes(role)) || roles.includes('factory_admin') || roles.includes('management');
  }), [roles]);

  const logout = () => {
    localStorage.removeItem('factory_erp_token');
    delete factoryApi.defaults.headers.common.Authorization;
    navigate('/');
  };

  if (loading) return <main className="min-h-screen bg-base flex items-center justify-center text-text-secondary">Loading Factory...</main>;
  if (error) return <main className="min-h-screen bg-base flex items-center justify-center p-4"><div className="card text-center"><p role="alert" className="text-error mb-4">{error}</p><NavLink className="btn-primary" to="/factory/login">Sign in again</NavLink></div></main>;

  return (
    <div className="min-h-screen bg-base md:flex">
      <aside className="hidden md:flex md:w-60 shrink-0 flex-col border-r border-border bg-card p-4">
        <div className="flex items-center gap-3 px-2 mb-6">
          <div className="h-9 w-9 rounded-xl bg-accent flex items-center justify-center text-black"><Factory size={18} /></div>
          <div><p className="font-semibold text-text-primary">G.I.E-INV</p><p className="text-xs text-text-secondary">Factory</p></div>
        </div>
        <nav className="space-y-1" aria-label="Factory navigation">
          {navItems.map(({ label, path, icon: Icon, end }) => path ? (
            <NavLink
              key={label}
              to={path}
              end={end}
              className={({ isActive }) => `w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-colors ${isActive ? 'bg-elevated text-text-primary' : 'text-text-secondary hover:bg-elevated hover:text-text-primary'}`}
            >
              <Icon size={17} /> {label}
            </NavLink>
          ) : (
            <button key={label} type="button" className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm text-text-secondary hover:bg-elevated hover:text-text-primary">
              <Icon size={17} /> {label}
            </button>
          ))}
        </nav>
        <div className="mt-auto space-y-2">
          <PortalSwitcher />
          <button type="button" onClick={logout} className="btn-ghost w-full justify-start text-error"><LogOut size={15} /> Logout</button>
        </div>
      </aside>
      <main className="min-w-0 flex-1 p-4 md:p-8">
        <header className="page-header">
          <div><p className="text-xs uppercase tracking-wide text-text-muted">{user?.name} · Factory</p></div>
          <div className="hidden md:flex gap-2"><PortalSwitcher /><button type="button" onClick={logout} className="btn-ghost text-error"><LogOut size={15} /> Logout</button></div>
        </header>
        <nav className="mb-4 flex gap-2 overflow-x-auto pb-2 md:hidden" aria-label="Factory navigation">
          {navItems.map(({ label, path, icon: Icon, end }) => path ? (
            <NavLink
              key={label}
              to={path}
              end={end}
              className={({ isActive }) => `flex min-h-11 shrink-0 items-center gap-2 rounded-lg px-3 text-sm ${isActive ? 'bg-elevated text-text-primary' : 'border border-border text-text-secondary'}`}
            >
              <Icon size={16} /> {label}
            </NavLink>
          ) : (
            <button key={label} type="button" className="flex min-h-11 shrink-0 items-center gap-2 rounded-lg border border-border px-3 text-sm text-text-secondary">
              <Icon size={16} /> {label}
            </button>
          ))}
        </nav>
        <Outlet context={{ user, dashboard, roles, navigate }} />
      </main>
    </div>
  );
}
