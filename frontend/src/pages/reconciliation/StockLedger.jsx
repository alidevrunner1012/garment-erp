import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import DataTable from '../../components/common/DataTable';
import Pagination from '../../components/common/Pagination';
import { stockLedgerAPI, variantsAPI } from '../../services/api';
import { fmt } from '../../utils/helpers';

const TYPES = ['OPENING_BALANCE', 'PICK_DEDUCT', 'MANUAL_ADJUST', 'RECON_ADJUST', 'INBOUND'];

export default function StockLedger() {
  const [entries, setEntries] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [barcode, setBarcode] = useState('');
  const [userIdInput, setUserIdInput] = useState('');
  const [filters, setFilters] = useState({ type: '', user_id: '', from: '', to: '' });
  const [loading, setLoading] = useState(true);
  const [variantId, setVariantId] = useState('');
  const LIMIT = 50;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await stockLedgerAPI.list({ page, limit: LIMIT, ...(variantId ? { variant_id: variantId } : {}), ...Object.fromEntries(Object.entries(filters).filter(([, value]) => value)) });
      setEntries(data.entries || []);
      setTotal(data.total || 0);
    } catch (e) { toast.error(e.message); }
    finally { setLoading(false); }
  }, [filters, page, variantId]);
  useEffect(() => { load(); }, [load]);

  const searchSku = async (event) => {
    event.preventDefault();
    if (userIdInput && !/^[a-f\d]{24}$/i.test(userIdInput)) return toast.error('Enter a valid user ID');
    if (barcode.trim()) {
      try {
        const { data } = await variantsAPI.getByBarcode(barcode.trim());
        setVariantId(data.variant._id);
      } catch (e) { return toast.error(e.message); }
    } else setVariantId('');
    setFilters((value) => ({ ...value, user_id: userIdInput.trim() }));
    setPage(1);
  };
  const columns = [
    { key: 'created_at', header: 'Date', render: (value) => fmt.dateTime(value) },
    { key: 'variant_id', header: 'SKU', render: (variant) => <div><div className="mono text-accent">{variant?.barcode || '—'}</div><div className="text-xs text-text-secondary">{variant?.color} / {variant?.size}</div></div> },
    { key: 'type', header: 'Movement', render: (value) => <span className="text-xs font-semibold">{value?.replaceAll('_', ' ')}</span> },
    { key: 'qty_change', header: 'Change', render: (value) => <span className={`mono font-bold ${value < 0 ? 'text-error' : 'text-success'}`}>{value > 0 ? '+' : ''}{fmt.number(value)}</span> },
    { key: 'stock_before', header: 'Before', render: (value) => fmt.number(value) },
    { key: 'stock_after', header: 'After', render: (value) => fmt.number(value) },
    { key: 'reason', header: 'Reason / Reference', render: (value, row) => <div className="max-w-64"><div>{value || '—'}</div><div className="text-[10px] text-text-muted">{row.ref_type}</div></div> },
    { key: 'user_id', header: 'By', render: (value) => value?.name || 'System' },
  ];

  return (
    <div className="space-y-4 animate-fade-in">
      <div className="page-header"><div><h1 className="page-title">Stock Ledger</h1><p className="text-xs text-text-secondary mt-1">Immutable, chronological inventory movement trail</p></div><span className="badge border border-success/20 bg-success/10 text-success">Read only</span></div>
      <div className="card">
        <form className="flex flex-wrap gap-3 items-end" onSubmit={searchSku}>
          <div><label className="label">SKU barcode</label><input className="input-field w-48 mono" value={barcode} onChange={(event) => setBarcode(event.target.value)} placeholder="Any SKU" /></div>
          <div><label className="label">Movement type</label><select className="input-field w-48" value={filters.type} onChange={(event) => { setFilters((value) => ({ ...value, type: event.target.value })); setPage(1); }}><option value="">All movement types</option>{TYPES.map((type) => <option key={type}>{type}</option>)}</select></div>
          <div><label className="label">User ID</label><input className="input-field w-48 mono" value={userIdInput} onChange={(event) => setUserIdInput(event.target.value)} placeholder="Filter by user ID" /></div>
          <div><label className="label">From</label><input className="input-field" type="date" value={filters.from} onChange={(event) => { setFilters((value) => ({ ...value, from: event.target.value })); setPage(1); }} /></div>
          <div><label className="label">To</label><input className="input-field" type="date" value={filters.to} onChange={(event) => { setFilters((value) => ({ ...value, to: event.target.value })); setPage(1); }} /></div>
          <button type="submit" className="btn-secondary">Apply filters</button>
          {variantId && <button type="button" className="btn-ghost" onClick={() => { setVariantId(''); setBarcode(''); }}>Clear SKU</button>}
        </form>
      </div>
      <DataTable columns={columns} data={entries} loading={loading} emptyMsg="No stock ledger entries match these filters." />
      <Pagination page={page} total={total} limit={LIMIT} onChange={setPage} />
    </div>
  );
}
