import { useEffect, useState } from 'react';
import { reportsAPI, pickAPI, shortagesAPI, variantsAPI, ordersAPI } from '../../services/api';
import StatCard from '../../components/common/StatCard';
import { StatusBadge, RoleBadge } from '../../components/common/Badge';
import {
  BarChart3, Package, AlertTriangle, Users, TrendingUp,
  ShoppingBag, ClipboardList, CheckCircle
} from 'lucide-react';
import { fmt } from '../../utils/helpers';
import Spinner from '../../components/common/Spinner';
import { Link } from 'react-router-dom';
import ReconciliationDashboardCards from '../../components/common/ReconciliationDashboardCards';
import RecentShortages from '../../components/common/RecentShortages';

export default function ManagerDashboard() {
  const [stats, setStats] = useState(null);
  const [weekly, setWeekly] = useState([]);
  const [pickerPerf, setPickerPerf] = useState([]);
  const [salesPerf, setSalesPerf] = useState([]);
  const [lowStock, setLowStock] = useState([]);
  const [shortageStats, setShortageStats] = useState(null);
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const [dashRes, pickRes, salesRes, lowRes, shortRes, ordRes] = await Promise.all([
          reportsAPI.dashboard(),
          pickAPI.performance(),
          reportsAPI.salesmanPerf(),
          variantsAPI.getAll({ low_stock: 'true' }),
          shortagesAPI.getStats(),
          ordersAPI.getAll({ limit: 8 }),
        ]);
        if (active) {
          setStats(dashRes.data.stats);
          setWeekly(dashRes.data.weeklyOrders || []);
          setPickerPerf(pickRes.data.performance || []);
          setSalesPerf(salesRes.data.performance || []);
          setLowStock((lowRes.data.variants || []).slice(0, 8));
          setShortageStats(shortRes.data.stats);
          setOrders(ordRes.data.orders || []);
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

  if (loading) return <div className="flex justify-center py-24"><Spinner size="lg" /></div>;

  const maxOrderQty = Math.max(...weekly.map(w => w.qty || 0), 1);

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="page-header">
        <div>
          <h1 className="page-title">Manager Dashboard</h1>
          <p className="text-xs text-text-secondary mt-0.5">{fmt.dateTime(new Date())}</p>
        </div>
        <Link to="/manager/reports" className="btn-secondary">
          <BarChart3 size={13} /> Day-End Reports
        </Link>
      </div>

      {/* Main stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Total Orders" value={fmt.number(stats?.totalOrders)} icon={ClipboardList} />
        <StatCard label="Today's Orders" value={stats?.todayOrders} icon={ShoppingBag} accent />
        <StatCard label="Pending / Picking" value={stats?.pendingOrders} icon={TrendingUp} />
        <StatCard label="Total SKUs" value={fmt.number(stats?.totalVariants)} icon={Package} />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <StatCard label="Low Stock SKUs" value={stats?.lowStockCount} icon={AlertTriangle} sub="Below threshold" accent={stats?.lowStockCount > 0} />
        <StatCard label="Unresolved Shortages" value={shortageStats?.unresolved} icon={AlertTriangle} sub={`${fmt.number(shortageStats?.total_qty)} units short`} accent={shortageStats?.unresolved > 0} />
      </div>

      <ReconciliationDashboardCards role="manager" />
      <RecentShortages role="manager" />

      <div className="card">
        <h2 className="section-title mb-4">Order Lifecycle</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">{orders.map(o=><div key={o._id} className="flex items-center justify-between gap-3 p-2.5 rounded-lg bg-elevated border border-border"><div><span className="mono text-accent text-xs font-bold">{o.order_number}</span><span className="text-xs text-text-secondary ml-2">{o.customer_id?.name}</span></div><StatusBadge status={o.status}/></div>)}</div>
      </div>

      {/* Weekly chart + Picker performance side by side */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Weekly orders chart */}
        {weekly.length > 0 && (
          <div className="card">
            <h2 className="section-title mb-4">Orders — Last 7 Days</h2>
            <div className="flex items-end gap-2 h-28">
              {weekly.map((d) => (
                <div key={d._id} className="flex-1 flex flex-col items-center gap-1">
                  <span className="text-[9px] text-text-muted mono">{d.qty}</span>
                  <div
                    className="w-full bg-accent/20 hover:bg-accent/50 rounded-t transition-all cursor-default"
                    style={{ height: `${(d.qty / maxOrderQty) * 100}%`, minHeight: '4px' }}
                    title={`${d._id}: ${d.count} orders, ${d.qty} qty`}
                  />
                  <span className="text-[9px] text-text-muted">{d._id?.slice(5)}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Picker Performance */}
        <div className="card">
          <h2 className="section-title mb-4 flex items-center gap-2">
            <Users size={14} className="text-accent" /> Picker Performance
          </h2>
          {pickerPerf.length === 0
            ? <p className="text-text-muted text-sm text-center py-6">No pick data yet</p>
            : (
              <div className="space-y-3">
                {pickerPerf.map((p, i) => (
                  <div key={p._id} className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <div className="w-6 h-6 rounded-full bg-elevated border border-border flex items-center justify-center text-[10px] font-bold text-text-secondary">
                        {i + 1}
                      </div>
                      <div>
                        <div className="text-sm font-medium text-text-primary">{p.picker_name}</div>
                        <div className="text-xs text-text-muted">{p.orders_count} orders</div>
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="mono font-bold text-text-primary">{fmt.number(p.total_qty_picked)}</div>
                      <div className="text-xs text-text-muted">pcs picked</div>
                    </div>
                  </div>
                ))}
              </div>
            )
          }
        </div>
      </div>

      {/* Salesman Performance + Low Stock */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Salesman Performance */}
        <div className="card">
          <h2 className="section-title mb-4 flex items-center gap-2">
            <TrendingUp size={14} className="text-accent" /> Salesman Performance
          </h2>
          {salesPerf.length === 0
            ? <p className="text-text-muted text-sm text-center py-6">No sales data yet</p>
            : (
              <div className="overflow-x-auto">
                <table className="table-base text-xs">
                  <thead>
                    <tr>
                      <th>Salesman</th>
                      <th>Orders</th>
                      <th>Qty</th>
                      <th>Completed</th>
                      <th>Partial</th>
                    </tr>
                  </thead>
                  <tbody>
                    {salesPerf.map(s => (
                      <tr key={s._id}>
                        <td>
                          <div className="font-medium text-text-primary">{s.name}</div>
                          <div className="text-text-muted">@{s.username}</div>
                        </td>
                        <td><span className="mono font-bold">{s.total_orders}</span></td>
                        <td><span className="mono">{fmt.number(s.total_qty)}</span></td>
                        <td><span className="badge bg-success/10 text-success border border-success/20">{s.completed}</span></td>
                        <td><span className="badge bg-warning/10 text-warning border border-warning/20">{s.partial}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          }
        </div>

        {/* Low Stock Alerts */}
        <div className="card">
          <h2 className="section-title mb-4 flex items-center gap-2">
            <AlertTriangle size={14} className="text-accent" /> Low Stock Alerts
            {lowStock.length > 0 && <span className="badge bg-error/10 text-error border border-error/20">{lowStock.length}</span>}
          </h2>
          {lowStock.length === 0
            ? (
              <div className="text-center py-6">
                <CheckCircle size={24} className="text-success mx-auto mb-2" />
                <p className="text-text-muted text-sm">All stock levels healthy</p>
              </div>
            )
            : (
              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {lowStock.map(v => {
                  const avail = Math.max(0, (v.stock || 0) - (v.reserved_stock || 0));
                  return (
                    <div key={v._id} className="flex items-center justify-between p-2.5 rounded-lg border border-border bg-elevated hover:border-border-light transition-colors">
                      <div>
                        <div className="text-xs font-medium text-text-primary">
                          <span className="mono text-accent">{v.product?.style_code}</span>
                          <span className="text-text-secondary ml-1.5">{v.color} / {v.size}</span>
                        </div>
                        {v.rack && <div className="text-[10px] text-info mono mt-0.5">📍 {v.rack.rack_code}</div>}
                        {v.short_picked_qty > 0 && <span className="badge bg-warning/10 text-warning border border-warning/20 mt-1">Short-picked: {v.short_picked_qty}</span>}
                      </div>
                      <div className="text-right">
                        <div className={`mono font-bold text-sm ${avail === 0 ? 'text-error' : 'text-warning'}`}>{avail}</div>
                        <div className="text-[10px] text-text-muted">available</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          }
        </div>
      </div>
    </div>
  );
}
