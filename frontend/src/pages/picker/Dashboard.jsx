import { useEffect, useState, useCallback } from 'react';
import { ordersAPI, reconciliationsAPI } from '../../services/api';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { StatusBadge } from '../../components/common/Badge';
import { RefreshCw, ArrowRight, Clock, Package, AlertCircle } from 'lucide-react';
import { fmt } from '../../utils/helpers';
import Spinner from '../../components/common/Spinner';
import toast from 'react-hot-toast';

export default function PickerDashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all'); // all | pending | picking
  const [freezeAudits, setFreezeAudits] = useState([]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await ordersAPI.getPickerQueue();
      setOrders(data.orders);
    } catch (e) { toast.error(e.message); }
    finally { setLoading(false); }
  }, []);
  const loadFreeze = useCallback(async () => {
    try {
      const { data } = await reconciliationsAPI.pickerFreeze();
      setFreezeAudits(data.audits || []);
    } catch (e) { toast.error(e.message); }
  }, []);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    loadFreeze();
    const timer = window.setInterval(loadFreeze, 5000);
    return () => window.clearInterval(timer);
  }, [loadFreeze]);

  const filtered = orders.filter(o => {
    if (filter === 'pending') return o.status === 'pending';
    if (filter === 'picking') return o.status === 'picking';
    return true;
  });

  const pendingCount = orders.filter(o => o.status === 'pending').length;
  const pickingCount = orders.filter(o => o.status === 'picking').length;

  return (
    <div className="space-y-5 animate-fade-in">
      {/* Header */}
      <div className="page-header">
        <div>
          <h1 className="page-title">Order Queue</h1>
          <p className="text-xs text-text-secondary mt-0.5">Hello, {user?.name} — Pick orders by oldest first</p>
        </div>

        {freezeAudits.length > 0 && <div className="rounded-xl border border-warning/30 bg-warning/10 p-3 text-sm text-warning flex items-start gap-2"><AlertCircle size={16} className="mt-0.5 shrink-0" /><span>Picking is temporarily frozen for SKUs in {freezeAudits.join(', ')}. Orders containing those items cannot be submitted until the reconciliation is completed or cancelled.</span></div>}
        <button onClick={load} className="btn-secondary" disabled={loading}>
          <RefreshCw size={13} className={loading ? 'animate-spin' : ''} /> Refresh
        </button>
      </div>

      {/* Queue stats */}
      <div className="grid grid-cols-3 gap-4">
        <div className="stat-card border-warning/20">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-text-secondary uppercase tracking-wider">Pending</span>
            <Clock size={16} className="text-warning" />
          </div>
          <span className="text-2xl font-bold text-warning">{pendingCount}</span>
          <p className="text-xs text-text-muted">Waiting to be picked</p>
        </div>
        <div className="stat-card border-info/20">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-text-secondary uppercase tracking-wider">In Progress</span>
            <Package size={16} className="text-info" />
          </div>
          <span className="text-2xl font-bold text-info">{pickingCount}</span>
          <p className="text-xs text-text-muted">Actively being picked</p>
        </div>
        <div className="stat-card">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-text-secondary uppercase tracking-wider">Total Queue</span>
            <Package size={16} className="text-text-muted" />
          </div>
          <span className="text-2xl font-bold text-text-primary">{orders.length}</span>
          <p className="text-xs text-text-muted">Orders waiting</p>
        </div>
      </div>

      {/* Filter tabs */}
      <div className="flex gap-1 p-1 bg-elevated rounded-xl w-fit border border-border">
        {[['all', 'All'], ['pending', 'Pending'], ['picking', 'In Progress']].map(([key, label]) => (
          <button
            key={key}
            onClick={() => setFilter(key)}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${
              filter === key ? 'bg-card text-text-primary border border-border shadow-sm' : 'text-text-secondary hover:text-text-primary'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Order list */}
      {loading
        ? <div className="flex justify-center py-16"><Spinner size="lg" /></div>
        : filtered.length === 0
        ? (
          <div className="card text-center py-16">
            <Package size={32} className="text-text-muted mx-auto mb-3 opacity-40" />
            <p className="text-text-secondary font-medium">No orders in queue</p>
            <p className="text-xs text-text-muted mt-1">Check back soon or refresh</p>
          </div>
        )
        : (
          <div className="space-y-3">
            {filtered.map((order, idx) => (
              <div
                key={order._id}
                className={`card hover:border-accent/30 cursor-pointer transition-all group ${
                  order.status === 'picking' ? 'border-info/30 bg-info/5' : ''
                }`}
                onClick={() => navigate(`/picker/pick/${order._id}`)}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-4">
                    {/* Queue position */}
                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center font-bold text-sm flex-shrink-0 ${
                      order.status === 'picking' ? 'bg-info/20 text-info' : 'bg-accent/10 text-accent'
                    }`}>
                      {idx + 1}
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="mono text-accent font-bold text-sm">{order.order_number}</span>
                        <StatusBadge status={order.status} />
                      </div>
                      <div className="text-sm text-text-primary font-medium mt-0.5">{order.customer_id?.name}</div>
                      <div className="flex items-center gap-3 mt-1 text-xs text-text-secondary">
                        <span>📦 {order.total_items} SKUs</span>
                        <span>🧵 {order.total_qty} pieces</span>
                        <span>👤 {order.salesman_id?.name}</span>
                        <span>🕐 {fmt.timeAgo(order.createdAt)}</span>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    {order.status === 'picking' && order.assigned_picker && (
                      <span className="text-xs text-info">Being picked by {order.assigned_picker?.name}</span>
                    )}
                    <div className={`flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-semibold transition-all ${
                      order.status === 'picking'
                        ? 'bg-info/10 text-info group-hover:bg-info/20'
                        : 'bg-accent/10 text-accent group-hover:bg-accent/20'
                    }`}>
                      {order.status === 'picking' ? 'Continue' : 'Start Pick'}
                      <ArrowRight size={14} />
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )
      }
    </div>
  );
}
