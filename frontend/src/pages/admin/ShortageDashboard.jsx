import { useEffect, useState, useCallback } from 'react';
import { shortagesAPI } from '../../services/api';
import DataTable from '../../components/common/DataTable';
import Pagination from '../../components/common/Pagination';
import StatCard from '../../components/common/StatCard';
import { AlertTriangle, CheckCircle, RefreshCw } from 'lucide-react';
import { fmt, availableStock } from '../../utils/helpers';
import toast from 'react-hot-toast';
import Spinner from '../../components/common/Spinner';

export default function ShortageDashboard() {
  const [summary, setSummary] = useState([]);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [resolving, setResolving] = useState(null);
  const [tab, setTab] = useState('summary'); // 'summary' | 'list'
  const [shortages, setShortages] = useState([]);
  const [listPage, setListPage] = useState(1);
  const [listTotal, setListTotal] = useState(0);
  const LIMIT = 30;

  const loadSummary = useCallback(async () => {
    setLoading(true);
    try {
      const [summRes, statsRes] = await Promise.all([
        shortagesAPI.getSummary(),
        shortagesAPI.getStats(),
      ]);
      setSummary(summRes.data.summary);
      setStats(statsRes.data.stats);
    } catch (e) { toast.error(e.message); }
    finally { setLoading(false); }
  }, []);

  const loadList = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await shortagesAPI.getAll({ resolved: false, page: listPage, limit: LIMIT });
      setShortages(data.shortages);
      setListTotal(data.total);
    } catch (e) { toast.error(e.message); }
    finally { setLoading(false); }
  }, [listPage]);

  useEffect(() => { if (tab === 'summary') loadSummary(); else loadList(); }, [tab, loadSummary, loadList]);

  const handleResolve = async (id) => {
    if (!window.confirm('Mark this shortage as resolved?')) return;
    setResolving(id);
    try {
      await shortagesAPI.resolve(id);
      toast.success('Shortage resolved');
      loadList();
      loadSummary();
    } catch (e) { toast.error(e.message); }
    finally { setResolving(null); }
  };

  const summaryCols = [
    { key: 'style_code', header: 'Style Code', render: (v) => <span className="mono text-accent text-xs">{v}</span> },
    {
      key: 'style_name', header: 'Product',
      render: (v, row) => (
        <div>
          <div className="font-medium text-text-primary text-sm">{v}</div>
          <div className="text-xs text-text-muted">{row.brand}</div>
        </div>
      ),
    },
    { key: 'color', header: 'Color' },
    { key: 'size', header: 'Size', render: (v) => <span className="mono font-bold">{v}</span> },
    { key: 'barcode', header: 'Barcode', render: (v) => <span className="mono text-xs text-text-secondary">{v}</span> },
    {
      key: 'total_shortage', header: 'Total Short',
      render: (v) => <span className="mono font-bold text-error text-base">{v}</span>,
    },
    {
      key: 'affected_order_count', header: 'Orders Affected',
      render: (v) => <span className="badge bg-warning/10 text-warning border border-warning/20">{v} orders</span>,
    },
    {
      key: 'low_stock', header: 'Stock Status',
      render: (v) => v
        ? <span className="badge bg-warning/10 text-warning border border-warning/20">Low stock</span>
        : <span className="text-text-muted">—</span>,
    },
    {
      key: 'current_stock', header: 'Current Stock',
      render: (v, row) => {
        const avail = Math.max(0, (v || 0) - (row.reserved_stock || 0));
        return (
          <div className="text-xs mono">
            <span className="text-text-secondary">Stock: </span><span className="text-text-primary">{v}</span>
            <span className="text-text-muted"> / Avail: </span>
            <span className={avail === 0 ? 'text-error' : 'text-success'}>{avail}</span>
          </div>
        );
      },
    },
    { key: 'rack_code', header: 'Rack', render: (v) => v ? <span className="mono text-info text-xs">{v}</span> : <span className="text-text-muted">—</span> },
  ];

  const listCols = [
    { key: 'order_id', header: 'Order', render: (o) => <span className="mono text-xs text-accent">{o?.order_number}</span> },
    {
      key: 'variant_id', header: 'SKU',
      render: (v) => (
        <div className="text-xs">
          <div className="mono text-accent">{v?.product_id?.style_code}</div>
          <div className="text-text-secondary">{v?.color} / {v?.size}</div>
        </div>
      ),
    },
    {
      key: 'variant_id', header: 'Stock Status',
      render: (v) => {
        const available = Math.max(0, (v?.stock || 0) - (v?.reserved_stock || 0));
        return available <= (v?.low_stock_threshold ?? 10)
          ? <span className="badge bg-warning/10 text-warning border border-warning/20">Low stock</span>
          : <span className="text-text-muted">—</span>;
      },
    },
    { key: 'ordered_qty', header: 'Ordered', render: (v) => <span className="mono">{v}</span> },
    { key: 'picked_qty', header: 'Picked', render: (v) => <span className="mono text-success">{v}</span> },
    { key: 'shortage_qty', header: 'Short', render: (v) => <span className="mono font-bold text-error">{v}</span> },
    { key: 'created_at', header: 'Date', render: (v) => <span className="text-xs text-text-secondary">{fmt.date(v)}</span> },
    {
      key: '_id', header: '',
      render: (id) => (
        <button
          onClick={() => handleResolve(id)}
          disabled={resolving === id}
          className="btn-ghost py-1 px-2 text-xs text-success hover:bg-success/10"
        >
          <CheckCircle size={12} /> {resolving === id ? 'Saving...' : 'Resolve'}
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-5 animate-fade-in">
      <div className="page-header">
        <h1 className="page-title">Shortage Dashboard</h1>
        <button onClick={() => tab === 'summary' ? loadSummary() : loadList()} className="btn-secondary">
          <RefreshCw size={13} /> Refresh
        </button>
      </div>

      {/* Stats */}
      {stats && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard label="Total Shortages" value={stats.total} icon={AlertTriangle} />
          <StatCard label="Unresolved" value={stats.unresolved} icon={AlertTriangle} accent={stats.unresolved > 0} />
          <StatCard label="Resolved" value={stats.resolved} icon={CheckCircle} />
          <StatCard label="Total Short Qty" value={fmt.number(stats.total_qty)} icon={AlertTriangle} accent={stats.total_qty > 0} />
        </div>
      )}

      {/* Tabs */}
      <div className="flex gap-1 p-1 bg-elevated rounded-xl w-fit border border-border">
        {[['summary', 'SKU Summary'], ['list', 'Individual Records']].map(([key, label]) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${
              tab === key ? 'bg-card text-text-primary border border-border shadow-sm' : 'text-text-secondary hover:text-text-primary'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {loading
        ? <div className="flex justify-center py-16"><Spinner size="lg" /></div>
        : tab === 'summary'
        ? (
          <>
            {summary.length === 0
              ? (
                <div className="card text-center py-16">
                  <CheckCircle size={32} className="text-success mx-auto mb-3 opacity-60" />
                  <p className="text-text-secondary">No unresolved shortages. All clear!</p>
                </div>
              )
              : <DataTable columns={summaryCols} data={summary} loading={false} emptyMsg="No shortages" />
            }
          </>
        )
        : (
          <>
            <DataTable columns={listCols} data={shortages} loading={false} emptyMsg="No shortage records" />
            <Pagination page={listPage} total={listTotal} limit={LIMIT} onChange={setListPage} />
          </>
        )
      }
    </div>
  );
}
