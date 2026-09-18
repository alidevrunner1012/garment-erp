import { useEffect, useState } from 'react';
import { ordersAPI } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { Link } from 'react-router-dom';
import { StatusBadge } from '../../components/common/Badge';
import { ShoppingCart, Plus, ClipboardList, CheckCircle, Clock } from 'lucide-react';
import { fmt } from '../../utils/helpers';
import Spinner from '../../components/common/Spinner';

export default function SalesmanDashboard() {
  const { user } = useAuth();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    ordersAPI.getAll({ limit: 10 }).then(({ data }) => {
      setOrders(data.orders || []);
    }).finally(() => setLoading(false));
  }, []);

  const stats = {
    total: orders.length,
    pending: orders.filter(o => ['pending', 'picking'].includes(o.status)).length,
    completed: orders.filter(o => o.status === 'completed').length,
  };

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header */}
      <div className="page-header">
        <div>
          <h1 className="page-title">Welcome, {user?.name?.split(' ')[0]}</h1>
          <p className="text-xs text-text-secondary mt-0.5">{fmt.dateTime(new Date())}</p>
        </div>
        <Link to="/salesman/new-order" className="btn-primary">
          <Plus size={14} /> New Order
        </Link>
      </div>

      {/* Quick stats */}
      <div className="grid grid-cols-3 gap-4">
        <div className="stat-card">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-text-secondary uppercase tracking-wider">My Orders</span>
            <ClipboardList size={16} className="text-text-muted" />
          </div>
          <span className="text-2xl font-bold text-text-primary">{stats.total}</span>
          <p className="text-xs text-text-muted">Recent 10</p>
        </div>
        <div className="stat-card">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-text-secondary uppercase tracking-wider">Pending</span>
            <Clock size={16} className="text-warning" />
          </div>
          <span className="text-2xl font-bold text-warning">{stats.pending}</span>
          <p className="text-xs text-text-muted">Being processed</p>
        </div>
        <div className="stat-card">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-text-secondary uppercase tracking-wider">Completed</span>
            <CheckCircle size={16} className="text-success" />
          </div>
          <span className="text-2xl font-bold text-success">{stats.completed}</span>
          <p className="text-xs text-text-muted">Fulfilled orders</p>
        </div>
      </div>

      {/* Quick actions */}
      <div className="grid grid-cols-2 gap-4">
        <Link to="/salesman/new-order" className="card border-accent/20 hover:border-accent/50 hover:bg-accent/5 transition-all group cursor-pointer">
          <div className="flex items-center gap-4">
            <div className="p-3 rounded-xl bg-accent/10 group-hover:bg-accent/20 transition-colors">
              <ShoppingCart size={22} className="text-accent" />
            </div>
            <div>
              <div className="font-bold text-text-primary">Create New Order</div>
              <div className="text-xs text-text-secondary mt-0.5">Search products, add to cart, submit</div>
            </div>
          </div>
        </Link>
        <Link to="/salesman/orders" className="card hover:border-border-light transition-all group cursor-pointer">
          <div className="flex items-center gap-4">
            <div className="p-3 rounded-xl bg-elevated group-hover:bg-border transition-colors">
              <ClipboardList size={22} className="text-text-secondary" />
            </div>
            <div>
              <div className="font-bold text-text-primary">View Orders</div>
              <div className="text-xs text-text-secondary mt-0.5">Track order status and history</div>
            </div>
          </div>
        </Link>
      </div>

      {/* Recent orders */}
      <div className="card">
        <h2 className="section-title mb-4">Recent Orders</h2>
        {loading
          ? <div className="flex justify-center py-8"><Spinner /></div>
          : orders.length === 0
          ? <p className="text-text-muted text-sm text-center py-8">No orders yet. Create your first order!</p>
          : (
            <div className="space-y-2">
              {orders.map(o => (
                <div key={o._id} className="flex items-center justify-between p-3 rounded-xl bg-elevated border border-border hover:border-border-light transition-all">
                  <div className="flex items-center gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="mono text-xs text-accent font-semibold">{o.order_number}</span>
                        <StatusBadge status={o.status} />
                      </div>
                      <div className="text-xs text-text-secondary mt-0.5">{o.customer_id?.name} · {o.total_items} SKUs · {o.total_qty} pcs</div>
                    </div>
                  </div>
                  <span className="text-xs text-text-muted">{fmt.timeAgo(o.createdAt)}</span>
                </div>
              ))}
            </div>
          )
        }
      </div>
    </div>
  );
}
