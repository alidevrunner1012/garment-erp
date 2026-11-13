import { useEffect, useState, useCallback } from 'react';
import { ordersAPI } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import DataTable from '../../components/common/DataTable';
import Modal from '../../components/common/Modal';
import Pagination from '../../components/common/Pagination';
import { StatusBadge } from '../../components/common/Badge';
import { Search, ChevronDown, Eye, XCircle, RefreshCw } from 'lucide-react';
import { fmt, debounce } from '../../utils/helpers';
import toast from 'react-hot-toast';

const STATUS_OPTIONS = ['', 'pending', 'picking', 'picked', 'verification', 'partial', 'verified', 'completed', 'cancelled'];

function OrderDetailModal({ orderId, open, onClose }) {
  const [order, setOrder] = useState(null);
  const [items, setItems] = useState([]);
  const [timeline, setTimeline] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!open || !orderId) return;
    setLoading(true);
    ordersAPI.getOne(orderId).then(({ data }) => {
      setOrder(data.order);
      setItems(data.items);
      setTimeline(data.timeline || []);
    }).catch(e => toast.error(e.message))
      .finally(() => setLoading(false));
  }, [orderId, open]);

  return (
    <Modal open={open} onClose={onClose} title={order ? `Order — ${order.order_number}` : 'Order Details'} size="lg">
      {loading
        ? <div className="flex justify-center py-12"><div className="w-6 h-6 border-2 border-border border-t-accent rounded-full animate-spin" /></div>
        : order && (
          <div className="space-y-5">
            {/* Order header */}
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div className="space-y-2">
                <div><span className="text-text-muted">Customer:</span> <span className="text-text-primary font-semibold">{order.customer_id?.name}</span></div>
                <div><span className="text-text-muted">Phone:</span> <span className="mono">{order.customer_id?.phone}</span></div>
                {order.customer_id?.gst && <div><span className="text-text-muted">GST:</span> <span className="mono text-xs">{order.customer_id.gst}</span></div>}
              </div>
              <div className="space-y-2">
                <div><span className="text-text-muted">Salesman:</span> <span className="text-text-primary">{order.salesman_id?.name}</span></div>
                <div><span className="text-text-muted">Status:</span> <StatusBadge status={order.status} /></div>
                <div><span className="text-text-muted">Created:</span> <span className="text-xs">{fmt.dateTime(order.createdAt)}</span></div>
              </div>
            </div>

            <div className="divider" />

            {/* Items */}
            <div>
              <h3 className="text-xs font-semibold text-text-secondary uppercase tracking-wider mb-3">Order Items — {items.length} SKUs</h3>
              <div className="space-y-2">
                {items.map(item => {
                  const v = item.variant_id;
                  const p = v?.product_id;
                  const isShort = item.status === 'short';
                  const isPicked = item.status === 'picked';
                  return (
                    <div key={item._id} className={`flex items-center justify-between p-3 rounded-xl border ${
                      isShort ? 'bg-error/5 border-error/20' : isPicked ? 'bg-success/5 border-success/20' : 'bg-elevated border-border'
                    }`}>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="mono text-accent text-xs">{p?.style_code}</span>
                          <span className="text-sm font-medium text-text-primary">{p?.style_name}</span>
                        </div>
                        <div className="text-xs text-text-secondary mt-0.5">
                          {v?.color} / <span className="mono font-bold">{v?.size}</span>
                          {v?.rack_id && <span className="ml-2 text-info mono">📍 {v.rack_id.rack_code}</span>}
                        </div>
                      </div>
                      <div className="flex items-center gap-4 text-sm text-right">
                        <div>
                          <div className="text-xs text-text-muted">Ordered</div>
                          <div className="mono font-bold text-text-primary">{item.ordered_qty}</div>
                        </div>
                        <div>
                          <div className="text-xs text-text-muted">Picked</div>
                          <div className={`mono font-bold ${isPicked ? 'text-success' : isShort ? 'text-error' : 'text-text-muted'}`}>
                            {item.picked_qty}
                          </div>
                        </div>
                        {isShort && (
                          <div>
                            <div className="text-xs text-text-muted">Short</div>
                            <div className="mono font-bold text-error">{item.ordered_qty - item.picked_qty}</div>
                          </div>
                        )}
                        <StatusBadge status={item.status} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div>
              <h3 className="text-xs font-semibold text-text-secondary uppercase tracking-wider mb-3">Order Life</h3>
              <div className="space-y-2">{timeline.map(ev=><div key={ev._id} className="flex items-center gap-3 text-xs"><div className="w-2 h-2 rounded-full bg-accent"/><div className="flex-1"><span className="font-semibold text-text-primary">{ev.event}</span><span className="text-text-muted ml-2">{ev.actor_id?.name || 'System'}</span></div><span className="text-text-muted">{fmt.dateTime(ev.timestamp)}</span></div>)}</div>
            </div>

            {order.notes && (
              <div className="p-3 rounded-lg bg-elevated border border-border text-sm">
                <span className="text-text-muted">Notes: </span>{order.notes}
              </div>
            )}
          </div>
        )
      }
    </Modal>
  );
}

export default function OrderHistory() {
  const { user } = useAuth();
  const [orders, setOrders] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [detailId, setDetailId] = useState(null);
  const LIMIT = 25;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = { page, limit: LIMIT };
      if (status) params.status = status;
      if (search) params.search = search;
      const { data } = await ordersAPI.getAll(params);
      setOrders(data.orders);
      setTotal(data.total);
    } catch (e) { toast.error(e.message); }
    finally { setLoading(false); }
  }, [page, status, search]);

  useEffect(() => { load(); }, [load]);

  const handleCancel = async (id, orderNum) => {
    if (!window.confirm(`Cancel order ${orderNum}? Stock will be released.`)) return;
    try {
      await ordersAPI.cancel(id);
      toast.success('Order cancelled');
      load();
    } catch (e) { toast.error(e.message); }
  };

  const isAdmin = ['admin', 'manager'].includes(user?.role);

  const cols = [
    {
      key: 'order_number', header: 'Order #',
      render: (v) => <span className="mono text-accent font-semibold text-xs">{v}</span>,
    },
    {
      key: 'customer_id', header: 'Customer',
      render: (c) => <div>
        <div className="font-medium text-text-primary text-sm">{c?.name}</div>
        <div className="text-xs text-text-muted mono">{c?.phone}</div>
      </div>,
    },
    ...(isAdmin ? [{
      key: 'salesman_id', header: 'Salesman',
      render: (s) => <span className="text-xs text-text-secondary">{s?.name}</span>,
    }] : []),
    { key: 'total_items', header: 'SKUs', render: (v) => <span className="mono">{v}</span> },
    { key: 'total_qty', header: 'Qty', render: (v) => <span className="mono font-semibold">{v}</span> },
    { key: 'status', header: 'Status', render: (v) => <StatusBadge status={v} /> },
    { key: 'createdAt', header: 'Date', render: (v) => <span className="text-xs text-text-secondary">{fmt.dateTime(v)}</span> },
    {
      key: '_id', header: '',
      render: (id, row) => (
        <div className="flex gap-1">
          <button onClick={() => setDetailId(id)} className="btn-ghost py-1 px-2 text-xs">
            <Eye size={12} />
          </button>
          {isAdmin && ['pending', 'picking'].includes(row.status) && (
            <button onClick={(e) => { e.stopPropagation(); handleCancel(id, row.order_number); }} className="btn-ghost py-1 px-2 text-xs hover:text-error">
              <XCircle size={12} />
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4 animate-fade-in">
      <div className="page-header">
        <h1 className="page-title">{isAdmin ? 'All Orders' : 'My Orders'}</h1>
        <button onClick={load} className="btn-secondary"><RefreshCw size={13} /> Refresh</button>
      </div>

      {/* Filters */}
      <div className="flex gap-3 flex-wrap">
        <div className="relative w-56">
          <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
          <input className="input-field pl-8" placeholder="Search order #..." onChange={debounce((e) => { setSearch(e.target.value); setPage(1); }, 400)} />
        </div>
        <select className="input-field w-40" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
          {STATUS_OPTIONS.map(s => <option key={s} value={s}>{s ? s.charAt(0).toUpperCase() + s.slice(1) : 'All Status'}</option>)}
        </select>
      </div>

      <DataTable columns={cols} data={orders} loading={loading} emptyMsg="No orders found" />
      <Pagination page={page} total={total} limit={LIMIT} onChange={setPage} />

      <OrderDetailModal orderId={detailId} open={!!detailId} onClose={() => setDetailId(null)} />
    </div>
  );
}
