import { useEffect, useMemo, useState } from 'react';
import { Factory, LayoutDashboard, ShoppingCart, Warehouse, FlaskConical, Scissors, Users, PackageCheck, Truck, LogOut } from 'lucide-react';
import factoryApi from '../../services/factoryApi';
import PortalSwitcher from '../../components/common/PortalSwitcher';

const NAV_ITEMS = [
  { label: 'Dashboard', icon: LayoutDashboard, permissionRole: null },
  { label: 'Buyer PO', icon: ShoppingCart, role: 'merchandiser' },
  { label: 'Materials', icon: Warehouse, role: 'store' },
  { label: 'Lab', icon: FlaskConical, role: 'lab_coordinator' },
  { label: 'Cutting', icon: Scissors, role: 'cutting' },
  { label: 'Production', icon: Users, role: 'production' },
  { label: 'Packing', icon: PackageCheck, role: 'packing' },
  { label: 'Dispatch', icon: Truck, role: 'dispatch' },
];

export default function FactoryShell() {
  const [user, setUser] = useState(null);
  const [dashboard, setDashboard] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const token = localStorage.getItem('factory_erp_token');
    if (!token) {
      window.location.hash = '/factory/login';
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
      setError(requestError.response?.data?.message || 'Unable to load the Factory portal');
    }).finally(() => setLoading(false));
  }, []);

  const roles = user?.factory_roles || [];
  const navItems = useMemo(() => NAV_ITEMS.filter((item) => {
    if (!item.role) return true;
    return roles.includes(item.role) || roles.includes('factory_admin') || roles.includes('management');
  }), [roles]);

  const logout = () => {
    localStorage.removeItem('factory_erp_token');
    delete factoryApi.defaults.headers.common.Authorization;
    window.location.hash = '/';
  };

  if (loading) return <main className="min-h-screen bg-base flex items-center justify-center text-text-secondary">Loading Factory...</main>;
  if (error) return <main className="min-h-screen bg-base flex items-center justify-center p-4"><div className="card text-center"><p className="text-error mb-4">{error}</p><a className="btn-primary" href="#/factory/login">Sign in again</a></div></main>;

  const pipeline = dashboard?.poPipeline || {};

  return (
    <div className="min-h-screen bg-base flex">
      <aside className="hidden md:flex w-60 shrink-0 flex-col border-r border-border bg-card p-4">
        <div className="flex items-center gap-3 px-2 mb-6">
          <div className="h-9 w-9 rounded-xl bg-accent flex items-center justify-center text-black"><Factory size={18} /></div>
          <div><p className="font-semibold text-text-primary">G.I.E-INV</p><p className="text-xs text-text-secondary">Factory</p></div>
        </div>
        <nav className="space-y-1" aria-label="Factory navigation">
          {navItems.map(({ label, icon: Icon }) => (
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
      <main className="flex-1 p-4 md:p-8">
        <header className="page-header">
          <div><h1 className="page-title">Factory dashboard</h1><p className="text-sm text-text-secondary">{user?.name}</p></div>
          <div className="flex gap-2"><PortalSwitcher /><button type="button" onClick={logout} className="btn-ghost md:hidden text-error"><LogOut size={15} /> Logout</button></div>
        </header>
        <section className="grid grid-cols-2 xl:grid-cols-4 gap-3 mt-5" aria-label="Factory summary">
          {[
            ['Active POs', pipeline.ordered || 0],
            ['Delayed POs', dashboard.delayedPos || 0],
            ['Lab pending', dashboard.labPending || 0],
            ['Low accessories', dashboard.lowAccessories || 0],
          ].map(([label, value]) => (
            <div key={label} className="card stat-card"><p className="text-text-secondary text-xs uppercase tracking-wide">{label}</p><p className="text-2xl font-bold text-text-primary mt-2">{value}</p></div>
          ))}
        </section>
        <section className="card mt-4">
          <h2 className="text-sm font-semibold text-text-primary">Production pipeline</h2>
          {Object.keys(pipeline).length ? (
            <div className="grid grid-cols-2 md:grid-cols-7 gap-2 mt-4">
              {Object.entries(pipeline).map(([stage, value]) => (
                <div key={stage} className="rounded-lg bg-elevated border border-border p-3 text-center">
                  <p className="text-xs text-text-secondary">{stage}</p><p className="text-lg font-semibold text-text-primary">{value}</p>
                </div>
              ))}
            </div>
          ) : (
            <div className="py-8 text-center text-text-secondary">No production data yet</div>
          )}
        </section>
      </main>
    </div>
  );
}
