import { useEffect, useState, useCallback } from 'react';
import { variantsAPI } from '../../services/api';
import DataTable from '../../components/common/DataTable';
import Pagination from '../../components/common/Pagination';
import { StockBadge } from '../../components/common/Badge';
import { Filter, AlertTriangle } from 'lucide-react';
import { availableStock, debounce } from '../../utils/helpers';
import toast from 'react-hot-toast';
import Modal from '../../components/common/Modal';
import { Image as ImageIcon } from 'lucide-react';

export default function StockView() {
  const [variants, setVariants] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [color, setColor] = useState('');
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [imagePreview, setImagePreview] = useState(null);
  const LIMIT = 50;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = { page, limit: LIMIT };
      if (color) params.color = color;
      if (lowStockOnly) params.low_stock = 'true';
      const { data } = await variantsAPI.getAll(params);
      setVariants(data.variants);
      setTotal(data.total || data.count || data.variants?.length || 0);
    } catch (e) { toast.error(e.message); }
    finally { setLoading(false); }
  }, [page, color, lowStockOnly]);

  useEffect(() => { load(); }, [load]);

  const cols = [
    { key: 'product_id', header: 'Photo', render: (p) => p?.image ? <button onClick={() => setImagePreview(p.image)} className="block"><img src={p.image} alt={p.style_code || 'SKU'} className="w-11 h-11 rounded-lg object-cover border border-border hover:scale-105 transition-transform" /></button> : <div className="w-11 h-11 rounded-lg bg-elevated border border-border flex items-center justify-center"><ImageIcon size={14}/></div> },
    {
      key: 'product_id', header: 'Style Code',
      render: (p) => <span className="mono text-accent text-xs">{p?.style_code}</span>,
    },
    {
      key: 'product_id', header: 'Style / Brand',
      render: (p) => (
        <div>
          <div className="font-medium text-text-primary text-sm truncate max-w-44">{p?.style_name}</div>
          <div className="text-xs text-text-muted">{p?.brand}</div>
        </div>
      ),
    },
    { key: 'color', header: 'Color' },
    { key: 'size', header: 'Size', render: (v) => <span className="mono font-bold">{v}</span> },
    { key: 'barcode', header: 'Barcode', render: (v) => <span className="mono text-xs text-text-secondary">{v}</span> },
    {
      key: 'stock', header: 'Total Stock',
      render: (v) => <span className="mono font-semibold">{v}</span>,
    },
    {
      key: 'reserved_stock', header: 'Reserved',
      render: (v) => <span className={`mono text-sm font-semibold ${v > 0 ? 'text-warning' : 'text-text-muted'}`}>{v || 0}</span>,
    },
    {
      key: '_id', header: 'Available',
      render: (_, row) => <StockBadge available={availableStock(row)} threshold={row.low_stock_threshold} />,
    },
    {
      key: 'rack_id', header: 'Rack',
      render: (r) => r ? <span className="mono text-info text-xs">{r.rack_code}</span> : <span className="text-text-muted">—</span>,
    },
  ];

  return (
    <div className="space-y-4 animate-fade-in">
      <div className="page-header">
        <h1 className="page-title">Stock View</h1>
        <div className="flex items-center gap-2 text-xs text-text-secondary">
          Showing {variants.length} of {total} SKUs
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-3 items-center">
        <div className="flex items-center gap-2 text-xs text-text-secondary">
          <Filter size={12} /> Filters:
        </div>
        <input
          className="input-field w-40"
          placeholder="Filter by color..."
          onChange={debounce((e) => { setColor(e.target.value); setPage(1); }, 400)}
        />
        <button
          onClick={() => { setLowStockOnly(s => !s); setPage(1); }}
          className={`flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium transition-all ${
            lowStockOnly
              ? 'bg-warning/10 border-warning/30 text-warning'
              : 'bg-elevated border-border text-text-secondary hover:text-text-primary'
          }`}
        >
          <AlertTriangle size={12} />
          Low Stock Only
        </button>
      </div>

      <DataTable columns={cols} data={variants} loading={loading} emptyMsg="No variants found" />
      {!lowStockOnly && <Pagination page={page} total={total} limit={LIMIT} onChange={setPage} />}
    </div>
  );
}
