import { useEffect, useState } from 'react';
import { reportsAPI, ordersAPI } from '../../services/api';
import StatCard from '../../components/common/StatCard';
import { ShoppingBag, Package, AlertTriangle, ClipboardList, TrendingUp, Layers } from 'lucide-react';
import { fmt } from '../../utils/helpers';
import { StatusBadge } from '../../components/common/Badge';
import Spinner from '../../components/common/Spinner';
import ReconciliationDashboardCards from '../../components/common/ReconciliationDashboardCards';
import RecentShortages from '../../components/common/RecentShortages';
import StockIntegrityAlert from '../../components/common/StockIntegrityAlert';

export default function AdminDashboard() {
  const [stats, setStats] = useState(null);
  const [weekly, setWeekly] = useState([]);
  const [loading, setLoading] = useState(true);
  const [orders, setOrders] = useState([]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const [dash, ord] = await Promise.all([reportsAPI.dashboard(), ordersAPI.getAll({ limit: 8 })]);
        if (active) {
          setStats(dash.data.stats);
          setWeekly(dash.data.weeklyOrders || []);
          setOrders(ord.data.orders || []);
        }
      } catch (error) {
        if (active) console.error(error);
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    const timer = setInterval(load, 30000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  if (loading) return <div className="flex justify-center py-20"><Spinner size="lg" /></div>;

  const maxQty = Math.max(...weekly.map(w => w.qty || 0), 1);

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="page-header">
        <div>
          <h1 className="page-title">Dashboard</h1>
          <p className="text-xs text-text-secondary mt-0.5">{fmt.dateTime(new Date())}</p>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Total Orders" value={fmt.number(stats?.totalOrders)} icon={ClipboardList} />
        <StatCard label="Today's Orders" value={stats?.todayOrders} icon={ShoppingBag} accent />
        <StatCard label="Pending / Picking" value={stats?.pendingOrders} icon={TrendingUp} />
        <StatCard label="Total SKUs" value={fmt.number(stats?.totalVariants)} icon={Layers} />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <StatCard
          label="Low Stock SKUs"
          value={stats?.lowStockCount}
          icon={Package}
          sub="Below threshold"
          accent={stats?.lowStockCount > 0}
        />
        <StatCard
          label="Unresolved Shortages"
          value={stats?.unresolvedShortages}
          icon={AlertTriangle}
          sub={`${fmt.number(stats?.totalShortageQty)} units short`}
          accent={stats?.unresolvedShortages > 0}
        />
      </div>

      <ReconciliationDashboardCards role="admin" />
      <StockIntegrityAlert />
      <RecentShortages role="admin" />

      {/* Order lifecycle */}
      <div className="card">
        <div className="flex items-center justify-between mb-4"><h2 className="section-title">Order Lifecycle</h2><a href="/admin/gate-verification" className="btn-secondary text-xs">Gate Verification</a></div>
        <div className="space-y-2">{orders.map(o => <div key={o._id} className="flex items-center justify-between gap-3 p-2.5 rounded-lg bg-elevated border border-border"><div className="min-w-0"><span className="mono text-accent text-xs font-bold">{o.order_number}</span><span className="text-xs text-text-secondary ml-2 truncate">{o.customer_id?.name}</span></div><StatusBadge status={o.status}/></div>)}{!orders.length&&<p className="text-sm text-text-muted">No orders yet.</p>}</div>
      </div>

      {/* Weekly chart */}
      {weekly.length > 0 && (
        <div className="card">
          <h2 className="section-title mb-4">Orders — Last 7 Days</h2>
          <div className="flex items-end gap-2 h-32">
            {weekly.map((d) => (
              <div key={d._id} className="flex-1 flex flex-col items-center gap-1">
                <span className="text-[9px] text-text-muted mono">{d.qty}</span>
                <div
                  className="w-full bg-accent/20 hover:bg-accent/40 rounded-t transition-all"
                  style={{ height: `${(d.qty / maxQty) * 100}%`, minHeight: '4px' }}
                  title={`${d._id}: ${d.count} orders, ${d.qty} qty`}
                />
                <span className="text-[9px] text-text-muted">{d._id?.slice(5)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
