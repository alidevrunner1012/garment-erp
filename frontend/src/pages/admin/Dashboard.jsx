import { useEffect, useState } from 'react';
import { reportsAPI, shortagesAPI } from '../../services/api';
import StatCard from '../../components/common/StatCard';
import { ShoppingBag, Package, AlertTriangle, ClipboardList, TrendingUp, Layers } from 'lucide-react';
import { fmt } from '../../utils/helpers';
import { StatusBadge } from '../../components/common/Badge';
import Spinner from '../../components/common/Spinner';

export default function AdminDashboard() {
  const [stats, setStats] = useState(null);
  const [weekly, setWeekly] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    reportsAPI.dashboard().then(({ data }) => {
      setStats(data.stats);
      setWeekly(data.weeklyOrders || []);
    }).finally(() => setLoading(false));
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
