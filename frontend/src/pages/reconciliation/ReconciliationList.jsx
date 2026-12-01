import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ClipboardCheck, Plus, RefreshCw, ScanLine } from 'lucide-react';
import toast from 'react-hot-toast';
import DataTable from '../../components/common/DataTable';
import Modal from '../../components/common/Modal';
import Pagination from '../../components/common/Pagination';
import StatCard from '../../components/common/StatCard';
import { StatusBadge } from '../../components/common/Badge';
import { useAuth } from '../../context/AuthContext';
import { productsAPI, racksAPI, reconciliationsAPI, variantsAPI } from '../../services/api';
import { fmt } from '../../utils/helpers';

const EMPTY = { type: 'full', rack_id: '', zone: '', category: '', brand: '', variant_barcodes: '', blind_count: true, freeze_picking: false, notes: '' };
const TYPES = [
  ['full', 'Full warehouse'], ['rack', 'Rack'], ['zone', 'Zone'], ['category', 'Category'], ['brand', 'Brand'], ['custom', 'Selected SKUs'],
];

export default function ReconciliationList() {
  const { user } = useAuth();
  const admin = user?.role === 'admin';
  const [rows, setRows] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const [analytics, setAnalytics] = useState(null);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [racks, setRacks] = useState([]);
  const [meta, setMeta] = useState({ categories: [], brands: [] });
  const LIMIT = 20;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await reconciliationsAPI.list({ page, limit: LIMIT, ...(status ? { status } : {}) });
      setRows(data.reconciliations || []);
      setTotal(data.total || 0);
    } catch (e) { toast.error(e.message); }
    finally { setLoading(false); }
  }, [page, status]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const timer = window.setInterval(load, 5000);
    return () => window.clearInterval(timer);
  }, [load]);
  useEffect(() => {
    reconciliationsAPI.analytics().then(({ data }) => setAnalytics(data)).catch((e) => toast.error(e.message));
  }, []);
  useEffect(() => {
    Promise.all([racksAPI.getAll(), productsAPI.getMeta()])
      .then(([rackRes, metaRes]) => {
        setRacks(rackRes.data.racks || []);
        setMeta({ categories: metaRes.data.categories || [], brands: metaRes.data.brands || [] });
      }).catch((e) => toast.error(e.message));
  }, []);

  const start = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      const scope = {};
      if (form.type === 'rack') scope.rack_id = form.rack_id;
      if (form.type === 'zone') scope.zone = form.zone;
      if (form.type === 'category') scope.category = form.category;
      if (form.type === 'brand') scope.brand = form.brand;
      if (form.type === 'custom') {
        const barcodes = form.variant_barcodes.split(/[\s,;]+/).map((value) => value.trim()).filter(Boolean);
        if (!barcodes.length) throw new Error('Enter one or more SKU barcodes');
        const variants = await Promise.all(barcodes.map(async (barcode) => {
          const { data } = await variantsAPI.getByBarcode(barcode);
          return data.variant._id;
        }));
        scope.variant_ids = [...new Set(variants)];
      }
      const { data } = await reconciliationsAPI.create({
        type: form.type,
        scope,
        blind_count: form.blind_count,
        freeze_picking: form.freeze_picking,
        notes: form.notes,
      });
      toast.success(`${data.audit.audit_number} started`);
      if (data.pending_order_count) toast(`Warning: ${data.pending_order_count} pending or picking order(s) touch this scope.`);
      setOpen(false);
      setForm(EMPTY);
      load();
    } catch (e) { toast.error(e.message); }
    finally { setSaving(false); }
  };

  const columns = [
    { key: 'audit_number', header: 'Audit', render: (value, row) => <Link className="mono text-accent font-bold" to={`/${user.role}/reconciliations/${row._id}`}>{value}</Link> },
    { key: 'type', header: 'Scope', render: (value) => <span className="capitalize">{value}</span> },
    { key: 'status', header: 'Status', render: (value) => <StatusBadge status={value} /> },
    { key: 'live_progress', header: 'Progress', render: (progress, row) => <span className="mono">{fmt.number(progress?.counted_skus ?? row.summary?.counted_skus)} / {fmt.number(row.summary?.sku_count)} SKUs · {fmt.number(progress?.counted_units ?? row.summary?.counted_units)} units</span> },
    { key: 'summary', header: 'Accuracy', render: (summary) => `${Number(summary?.accuracy || 0).toFixed(1)}%` },
    { key: 'summary', header: 'Loss value', render: (summary) => <span className="text-error">{fmt.currency(summary?.loss_value)}</span> },
    { key: 'started_at', header: 'Started', render: (value) => fmt.dateTime(value) },
    { key: 'started_by', header: 'Started by', render: (value) => value?.name || '—' },
  ];

  return (
    <div className="space-y-5 animate-fade-in">
      <div className="page-header">
        <div>
          <h1 className="page-title">Warehouse Reconciliation</h1>
          <p className="text-xs text-text-secondary mt-1">Physical stock audits, variances and adjustment history</p>
        </div>
        <div className="flex gap-2">
          <button onClick={load} className="btn-secondary" disabled={loading}><RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh</button>
          {admin && <button onClick={() => setOpen(true)} className="btn-primary"><Plus size={14} /> Start New Reconciliation</button>}
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard label="Audits" value={fmt.number(total)} icon={ClipboardCheck} />
        <StatCard label="Open audits" value={analytics?.open_audits?.length ?? '—'} icon={ScanLine} />
        <StatCard label="Critical variances" value={analytics?.critical_variances ?? '—'} icon={AlertTriangle} accent />
        <StatCard label="Last audit accuracy" value={`${Number(analytics?.last_audit?.summary?.accuracy || 0).toFixed(1)}%`} icon={ClipboardCheck} />
      </div>

      <div className="flex flex-wrap gap-2 items-center">
        <label className="text-xs text-text-secondary">Status</label>
        <select className="input-field w-48" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}>
          <option value="">All statuses</option>
          {['in_progress', 'paused', 'under_review', 'completed', 'cancelled'].map((value) => <option value={value} key={value}>{value.replace('_', ' ')}</option>)}
        </select>
      </div>

      <DataTable columns={columns} data={rows} loading={loading} emptyMsg="No reconciliation audits have been started." />
      <Pagination page={page} total={total} limit={LIMIT} onChange={setPage} />

      <Modal open={open} onClose={() => setOpen(false)} title="Start New Reconciliation" size="lg">
        <form className="space-y-4" onSubmit={start}>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="label">Audit scope</label>
              <select className="input-field" value={form.type} onChange={(event) => setForm((value) => ({ ...value, type: event.target.value }))}>
                {TYPES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </div>
            {form.type === 'rack' && <div><label className="label">Rack *</label><select className="input-field" required value={form.rack_id} onChange={(event) => setForm((value) => ({ ...value, rack_id: event.target.value }))}><option value="">Select rack</option>{racks.map((rack) => <option key={rack._id} value={rack._id}>{rack.rack_code} — {rack.location_desc}</option>)}</select></div>}
            {form.type === 'zone' && <div><label className="label">Zone *</label><select className="input-field" required value={form.zone} onChange={(event) => setForm((value) => ({ ...value, zone: event.target.value }))}><option value="">Select zone</option>{[...new Set(racks.map((rack) => rack.zone).filter(Boolean))].map((zone) => <option key={zone}>{zone}</option>)}</select></div>}
            {form.type === 'category' && <div><label className="label">Category *</label><select className="input-field" required value={form.category} onChange={(event) => setForm((value) => ({ ...value, category: event.target.value }))}><option value="">Select category</option>{meta.categories.map((value) => <option key={value}>{value}</option>)}</select></div>}
            {form.type === 'brand' && <div><label className="label">Brand *</label><select className="input-field" required value={form.brand} onChange={(event) => setForm((value) => ({ ...value, brand: event.target.value }))}><option value="">Select brand</option>{meta.brands.map((value) => <option key={value}>{value}</option>)}</select></div>}
          </div>
          {form.type === 'custom' && <div><label className="label">SKU barcodes *</label><textarea className="input-field min-h-24 mono" placeholder="Enter barcodes separated by commas or new lines" value={form.variant_barcodes} onChange={(event) => setForm((value) => ({ ...value, variant_barcodes: event.target.value }))} /></div>}
          <div className="flex flex-wrap gap-5">
            <label className="flex items-center gap-2 text-sm text-text-secondary"><input type="checkbox" checked={form.blind_count} onChange={(event) => setForm((value) => ({ ...value, blind_count: event.target.checked }))} /> Blind count (hide expected stock)</label>
            <label className="flex items-center gap-2 text-sm text-text-secondary"><input type="checkbox" checked={form.freeze_picking} onChange={(event) => setForm((value) => ({ ...value, freeze_picking: event.target.checked }))} /> Freeze picking for in-scope SKUs</label>
          </div>
          <div className="rounded-lg border border-warning/20 bg-warning/5 p-3 text-xs text-warning">Pending and active picks that overlap this scope will be reported before the audit starts.</div>
          <div><label className="label">Notes</label><textarea className="input-field min-h-20" maxLength={2000} value={form.notes} onChange={(event) => setForm((value) => ({ ...value, notes: event.target.value }))} /></div>
          <div className="flex justify-end gap-2"><button type="button" className="btn-secondary" onClick={() => setOpen(false)}>Cancel</button><button type="submit" className="btn-primary" disabled={saving}>{saving ? 'Creating snapshot…' : 'Start audit'}</button></div>
        </form>
      </Modal>
    </div>
  );
}
