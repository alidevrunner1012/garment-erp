import { useEffect, useState, useCallback } from 'react';
import { productsAPI } from '../../services/api';
import DataTable from '../../components/common/DataTable';
import Modal from '../../components/common/Modal';
import Pagination from '../../components/common/Pagination';
import { Plus, Search, Pencil, ToggleLeft, ToggleRight } from 'lucide-react';
import { fmt, debounce } from '../../utils/helpers';
import toast from 'react-hot-toast';

const EMPTY = { style_code: '', style_name: '', category: '', brand: '', mrp: '', active: true };

export default function ProductMaster() {
  const [products, setProducts] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const LIMIT = 25;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await productsAPI.getAll({ search, page, limit: LIMIT });
      setProducts(data.products);
      setTotal(data.total);
    } catch (e) { toast.error(e.message); }
    finally { setLoading(false); }
  }, [search, page]);

  useEffect(() => { load(); }, [load]);

  const debouncedSearch = useCallback(debounce((v) => { setSearch(v); setPage(1); }, 400), []);

  const openCreate = () => { setEditing(null); setForm(EMPTY); setModal(true); };
  const openEdit = (p) => { setEditing(p); setForm({ ...p, mrp: p.mrp }); setModal(true); };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.style_code || !form.style_name || !form.category || !form.brand || !form.mrp) {
      return toast.error('All fields required');
    }
    setSaving(true);
    try {
      if (editing) {
        await productsAPI.update(editing._id, form);
        toast.success('Product updated');
      } else {
        await productsAPI.create(form);
        toast.success('Product created');
      }
      setModal(false);
      load();
    } catch (e) { toast.error(e.message); }
    finally { setSaving(false); }
  };

  const toggleActive = async (p) => {
    try {
      await productsAPI.update(p._id, { active: !p.active });
      toast.success(`Product ${p.active ? 'deactivated' : 'activated'}`);
      load();
    } catch (e) { toast.error(e.message); }
  };

  const cols = [
    { key: 'style_code', header: 'Style Code', render: (v) => <span className="mono text-accent">{v}</span> },
    { key: 'style_name', header: 'Style Name', render: (v) => <span className="font-medium text-text-primary">{v}</span> },
    { key: 'category', header: 'Category' },
    { key: 'brand', header: 'Brand' },
    { key: 'mrp', header: 'MRP', render: (v) => <span className="mono">{fmt.currency(v)}</span> },
    {
      key: 'active', header: 'Status',
      render: (v) => <span className={`badge ${v ? 'bg-success/10 text-success border border-success/20' : 'bg-error/10 text-error border border-error/20'}`}>{v ? 'Active' : 'Inactive'}</span>,
    },
    {
      key: '_id', header: 'Actions',
      render: (_, row) => (
        <div className="flex gap-1">
          <button onClick={(e) => { e.stopPropagation(); openEdit(row); }} className="btn-ghost py-1 px-2 text-xs">
            <Pencil size={12} />
          </button>
          <button onClick={(e) => { e.stopPropagation(); toggleActive(row); }} className="btn-ghost py-1 px-2 text-xs">
            {row.active ? <ToggleRight size={12} className="text-success" /> : <ToggleLeft size={12} />}
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4 animate-fade-in">
      <div className="page-header">
        <h1 className="page-title">Product Master</h1>
        <button onClick={openCreate} className="btn-primary">
          <Plus size={14} /> Add Product
        </button>
      </div>

      {/* Search */}
      <div className="relative w-72">
        <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
        <input
          className="input-field pl-8"
          placeholder="Search style, brand..."
          onChange={(e) => debouncedSearch(e.target.value)}
        />
      </div>

      <DataTable columns={cols} data={products} loading={loading} emptyMsg="No products found" />
      <Pagination page={page} total={total} limit={LIMIT} onChange={setPage} />

      {/* Modal */}
      <Modal open={modal} onClose={() => setModal(false)} title={editing ? 'Edit Product' : 'Add Product'}>
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label">Style Code *</label>
              <input className="input-field uppercase" placeholder="e.g. TS-001" value={form.style_code}
                onChange={(e) => setForm(f => ({ ...f, style_code: e.target.value.toUpperCase() }))}
                disabled={!!editing} />
            </div>
            <div>
              <label className="label">MRP (₹) *</label>
              <input className="input-field" type="number" min="0" placeholder="e.g. 599" value={form.mrp}
                onChange={(e) => setForm(f => ({ ...f, mrp: e.target.value }))} />
            </div>
          </div>
          <div>
            <label className="label">Style Name *</label>
            <input className="input-field" placeholder="e.g. Classic Round Neck Tee" value={form.style_name}
              onChange={(e) => setForm(f => ({ ...f, style_name: e.target.value }))} />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label">Category *</label>
              <input className="input-field" placeholder="e.g. T-Shirts" value={form.category}
                onChange={(e) => setForm(f => ({ ...f, category: e.target.value }))} />
            </div>
            <div>
              <label className="label">Brand *</label>
              <input className="input-field" placeholder="e.g. ThreadWorks" value={form.brand}
                onChange={(e) => setForm(f => ({ ...f, brand: e.target.value }))} />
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
    </div>
  );
}
