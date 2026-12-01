import { useEffect, useState, useCallback } from 'react';
import { variantsAPI, productsAPI, racksAPI } from '../../services/api';
import DataTable from '../../components/common/DataTable';
import Modal from '../../components/common/Modal';
import Pagination from '../../components/common/Pagination';
import { StockBadge } from '../../components/common/Badge';
import { Plus, Search, Pencil, Package } from 'lucide-react';
import { availableStock, debounce, fmt } from '../../utils/helpers';
import toast from 'react-hot-toast';

const EMPTY_FORM = { product_id: '', color: '', size: '', barcode: '', stock: 0, low_stock_threshold: 10, rack_id: '' };

export default function VariantManagement() {
  const [variants, setVariants] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [products, setProducts] = useState([]);
  const [racks, setRacks] = useState([]);
  const [filterProduct, setFilterProduct] = useState('');
  const [modal, setModal] = useState(false);
  const [stockModal, setStockModal] = useState(null);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [stockVal, setStockVal] = useState('');
  const [stockReason, setStockReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');
  const LIMIT = 30;

  useEffect(() => {
    productsAPI.getAll({ limit: 500 }).then(({ data }) => setProducts(data.products));
    racksAPI.getAll().then(({ data }) => setRacks(data.racks));
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = { page, limit: LIMIT };
      if (filterProduct) params.product_id = filterProduct;
      const { data } = await variantsAPI.getAll(params);
      setVariants(data.variants);
      setTotal(data.total);
    } catch (e) { toast.error(e.message); }
    finally { setLoading(false); }
  }, [page, filterProduct]);

  useEffect(() => { load(); }, [load]);

  const openCreate = () => { setEditing(null); setForm(EMPTY_FORM); setModal(true); };
  const openEdit = (v) => {
    setEditing(v);
    setForm({
      product_id: v.product_id?._id || v.product_id,
      color: v.color,
      size: v.size,
      barcode: v.barcode,
      stock: v.stock,
      low_stock_threshold: v.low_stock_threshold,
      rack_id: v.rack_id?._id || v.rack_id || '',
    });
    setModal(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.product_id || !form.color || !form.size || !form.barcode) return toast.error('Required fields missing');
    setSaving(true);
    try {
      if (editing) {
        await variantsAPI.update(editing._id, form);
        toast.success('Variant updated');
      } else {
        await variantsAPI.create(form);
        toast.success('Variant created');
      }
      setModal(false);
      load();
    } catch (e) { toast.error(e.message); }
    finally { setSaving(false); }
  };

  const handleAdjustStock = async () => {
    if (stockVal === '' || isNaN(Number(stockVal))) return toast.error('Enter valid stock');
    setSaving(true);
    try {
      if (!stockReason.trim()) return toast.error('A reason is required');
      await variantsAPI.adjustStock(stockModal._id, Number(stockVal), stockReason.trim());
      toast.success('Stock updated');
      setStockModal(null);
      load();
    } catch (e) { toast.error(e.message); }
    finally { setSaving(false); }
  };

  const cols = [
    {
      key: 'product_id', header: 'Product',
      render: (p) => (
        <div>
          <div className="mono text-accent text-xs">{p?.style_code}</div>
          <div className="text-xs text-text-secondary truncate max-w-36">{p?.style_name}</div>
        </div>
      ),
    },
    { key: 'color', header: 'Color', render: (v) => <span className="font-medium">{v}</span> },
    { key: 'size', header: 'Size', render: (v) => <span className="mono font-semibold text-text-primary">{v}</span> },
    { key: 'barcode', header: 'Barcode', render: (v) => <span className="mono text-xs text-text-secondary">{v}</span> },
    {
      key: 'stock', header: 'Stock / Avail',
      render: (s, row) => (
        <div className="flex items-center gap-2">
          <span className="mono text-xs text-text-secondary">{s} / </span>
          <StockBadge available={availableStock(row)} threshold={row.low_stock_threshold} />
        </div>
      ),
    },
    { key: 'reserved_stock', header: 'Reserved', render: (v) => <span className="mono text-xs text-warning">{v || 0}</span> },
    { key: 'rack_id', header: 'Rack', render: (r) => r ? <span className="mono text-xs text-info">{r.rack_code}</span> : <span className="text-text-muted text-xs">—</span> },
    {
      key: '_id', header: 'Actions',
      render: (_, row) => (
        <div className="flex gap-1">
          <button onClick={(e) => { e.stopPropagation(); openEdit(row); }} className="btn-ghost py-1 px-2 text-xs">
            <Pencil size={12} />
          </button>
          <button onClick={(e) => { e.stopPropagation(); setStockModal(row); setStockVal(String(row.stock)); setStockReason(''); }} className="btn-ghost py-1 px-2 text-xs" title="Adjust stock">
            <Package size={12} />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4 animate-fade-in">
      <div className="page-header">
        <h1 className="page-title">Variant / SKU Management</h1>
        <button onClick={openCreate} className="btn-primary"><Plus size={14} /> Add Variant</button>
      </div>

      {/* Filters */}
      <div className="flex gap-3">
        <select className="input-field w-56" value={filterProduct} onChange={(e) => { setFilterProduct(e.target.value); setPage(1); }}>
          <option value="">All Products</option>
          {products.map(p => <option key={p._id} value={p._id}>{p.style_code} — {p.style_name}</option>)}
        </select>
      </div>

      <DataTable columns={cols} data={variants} loading={loading} emptyMsg="No variants found" />
      <Pagination page={page} total={total} limit={LIMIT} onChange={setPage} />

      {/* Create/Edit Modal */}
      <Modal open={modal} onClose={() => setModal(false)} title={editing ? 'Edit Variant' : 'Add Variant'}>
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="label">Product *</label>
            <select className="input-field" value={form.product_id}
              onChange={(e) => setForm(f => ({ ...f, product_id: e.target.value }))} disabled={!!editing}>
              <option value="">Select product...</option>
              {products.filter(p => p.active).map(p => (
                <option key={p._id} value={p._id}>{p.style_code} — {p.style_name}</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className="label">Color *</label>
              <input className="input-field" placeholder="e.g. Black" value={form.color}
                onChange={(e) => setForm(f => ({ ...f, color: e.target.value }))} />
            </div>
            <div>
              <label className="label">Size *</label>
              <input className="input-field" placeholder="e.g. M" value={form.size}
                onChange={(e) => setForm(f => ({ ...f, size: e.target.value }))} />
            </div>
            <div>
              <label className="label">Barcode *</label>
              <input className="input-field mono" placeholder="Unique barcode" value={form.barcode}
                onChange={(e) => setForm(f => ({ ...f, barcode: e.target.value }))} disabled={!!editing} />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className="label">Initial Stock</label>
              <input className="input-field" type="number" min="0" value={form.stock}
                onChange={(e) => setForm(f => ({ ...f, stock: Number(e.target.value) }))} />
            </div>
            <div>
              <label className="label">Low Stock Alert</label>
              <input className="input-field" type="number" min="0" value={form.low_stock_threshold}
                onChange={(e) => setForm(f => ({ ...f, low_stock_threshold: Number(e.target.value) }))} />
            </div>
            <div>
              <label className="label">Rack</label>
              <select className="input-field" value={form.rack_id}
                onChange={(e) => setForm(f => ({ ...f, rack_id: e.target.value }))}>
                <option value="">No rack</option>
                {racks.map(r => <option key={r._id} value={r._id}>{r.rack_code} — {r.location_desc}</option>)}
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModal(false)} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="btn-primary">
              {saving ? 'Saving...' : editing ? 'Update' : 'Create'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Stock Adjust Modal */}
      <Modal open={!!stockModal} onClose={() => setStockModal(null)} title="Adjust Stock" size="sm">
        {stockModal && (
          <div className="space-y-4">
            <div className="card-elevated text-sm">
              <div className="mono text-accent">{stockModal.product_id?.style_code}</div>
              <div className="text-text-primary font-medium">{stockModal.color} / {stockModal.size}</div>
              <div className="text-text-secondary mt-1">Current stock: <span className="text-text-primary font-semibold">{stockModal.stock}</span></div>
              <div className="text-text-secondary">Reserved: <span className="text-warning font-semibold">{stockModal.reserved_stock}</span></div>
            </div>
            <div>
              <label className="label">New Stock Quantity</label>
              <input className="input-field mono text-lg" type="number" min="0" value={stockVal}
                onChange={(e) => setStockVal(e.target.value)} autoFocus />
            </div>
            <div>
              <label className="label">Reason *</label>
              <textarea className="input-field min-h-20" value={stockReason} onChange={(e) => setStockReason(e.target.value)} maxLength={1000} />
            </div>
            <div className="flex justify-end gap-2">
              <button onClick={() => setStockModal(null)} className="btn-secondary">Cancel</button>
              <button onClick={handleAdjustStock} disabled={saving} className="btn-primary">
                {saving ? 'Updating...' : 'Update Stock'}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
