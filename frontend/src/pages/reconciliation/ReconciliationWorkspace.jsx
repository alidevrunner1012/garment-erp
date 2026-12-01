import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AlertTriangle, Check, ChevronLeft, ClipboardCheck, Download, Pause, Play, Printer, RefreshCw, RotateCcw, ScanLine, Send, Volume2 } from 'lucide-react';
import toast from 'react-hot-toast';
import DataTable from '../../components/common/DataTable';
import Modal from '../../components/common/Modal';
import Pagination from '../../components/common/Pagination';
import StatCard from '../../components/common/StatCard';
import { StatusBadge } from '../../components/common/Badge';
import Spinner from '../../components/common/Spinner';
import { useAuth } from '../../context/AuthContext';
import { productsAPI, reconciliationsAPI } from '../../services/api';
import { fmt } from '../../utils/helpers';

const REASONS = ['Suspected theft/loss', 'Damaged', 'Miscount/data entry error', 'Misplaced - found elsewhere', 'Supplier/inbound error', 'Sample/giveaway', 'Other'];
const queueKey = (id) => `reconciliation-scan-queue-${id}`;

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export default function ReconciliationWorkspace() {
  const { id } = useParams();
  const { user } = useAuth();
  const admin = user?.role === 'admin';
  const inputRef = useRef(null);
  const queueRef = useRef([]);
  const queueOwnerRef = useRef(id);
  const [audit, setAudit] = useState(null);
  const [scans, setScans] = useState([]);
  const [unknownScans, setUnknownScans] = useState([]);
  const [comments, setComments] = useState([]);
  const [racks, setRacks] = useState([]);
  const [meta, setMeta] = useState({ categories: [], brands: [] });
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState({ status: '', severity: '', rack_id: '', brand: '', category: '', search: '' });
  const [loading, setLoading] = useState(true);
  const [barcode, setBarcode] = useState('');
  const [lastScan, setLastScan] = useState(null);
  const [rackContext, setRackContext] = useState('');
  const [countValue, setCountValue] = useState('');
  const [feedback, setFeedback] = useState('');
  const [queue, setQueue] = useState(() => {
    try { return JSON.parse(localStorage.getItem(queueKey(id)) || '[]'); } catch { return []; }
  });
  const [queueAuditId, setQueueAuditId] = useState(id);
  const [selected, setSelected] = useState({});
  const [applyOpen, setApplyOpen] = useState(false);
  const [evidence, setEvidence] = useState(null);
  const [commentText, setCommentText] = useState('');
  const [printRows, setPrintRows] = useState(null);
  const [printing, setPrinting] = useState(false);

  const loadAudit = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      const { data } = await reconciliationsAPI.get(id);
      setAudit(data.audit);
      setScans(data.scans || []);
      setUnknownScans(data.unknown_scans || []);
      setComments(data.comments || []);
      setRacks(data.racks || []);
    } catch (e) { toast.error(e.message); }
    finally { if (!quiet) setLoading(false); }
  }, [id]);

  const loadItems = useCallback(async () => {
    if (!audit) return;
    try {
      const params = { page, limit: 50, sort: 'variance', ...Object.fromEntries(Object.entries(filters).filter(([, value]) => value)) };
      const { data } = await reconciliationsAPI.items(id, params);
      setItems(data.items || []);
      setTotal(data.total || 0);
    } catch (e) { toast.error(e.message); }
  }, [audit, filters, id, page]);

  useEffect(() => { loadAudit(); }, [loadAudit]);
  useEffect(() => {
    queueOwnerRef.current = id;
    setQueueAuditId(id);
    let saved = [];
    try { saved = JSON.parse(localStorage.getItem(queueKey(id)) || '[]'); } catch { saved = []; }
    queueRef.current = saved;
    setQueue(saved);
    setAudit(null);
    setSelected({});
  }, [id]);
  useEffect(() => {
    productsAPI.getMeta().then(({ data }) => setMeta({ categories: data.categories || [], brands: data.brands || [] })).catch((e) => toast.error(e.message));
  }, []);
  useEffect(() => { loadItems(); }, [loadItems]);
  useEffect(() => {
    if (!audit || !['in_progress', 'paused'].includes(audit.status)) return undefined;
    const timer = window.setInterval(() => { loadAudit(true); loadItems(); }, 5000);
    return () => window.clearInterval(timer);
  }, [audit, loadAudit, loadItems]);
  useEffect(() => {
    if (queueAuditId !== id) return;
    queueRef.current = queue;
    localStorage.setItem(queueKey(id), JSON.stringify(queue));
  }, [id, queue, queueAuditId]);
  useEffect(() => {
    if (admin && audit?.status === 'in_progress') inputRef.current?.focus();
  }, [admin, audit?.status]);

  const flushQueue = useCallback(async () => {
    const pending = queueRef.current;
    if (queueOwnerRef.current !== id || !navigator.onLine || !pending.length || audit?.status !== 'in_progress') return;
    try {
      const batch = pending.slice(0, 200);
      const { data } = await reconciliationsAPI.scan(id, batch);
      if (data.rack_context) setRackContext(data.rack_context);
      setQueue((current) => current.filter((entry) => !batch.some((sent) => sent.scan_id === entry.scan_id)));
      loadAudit(true);
      loadItems();
    } catch (e) {
      if (navigator.onLine) toast.error(`Pending scans could not sync: ${e.message}`);
    }
  }, [audit?.status, id, loadAudit, loadItems]);
  useEffect(() => {
    window.addEventListener('online', flushQueue);
    flushQueue();
    return () => window.removeEventListener('online', flushQueue);
  }, [flushQueue, queue]);

  const playTone = (success) => {
    try {
      const context = new window.AudioContext();
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.value = success ? 880 : 220;
      gain.gain.value = 0.045;
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start();
      oscillator.stop(context.currentTime + 0.09);
      oscillator.onended = () => context.close();
    } catch { /* Audio may be unavailable on some handheld browsers. */ }
  };

  const recordScan = async (event) => {
    event.preventDefault();
    const value = barcode.trim();
    if (!value) return;
    const scan = { barcode: value, scan_id: crypto.randomUUID(), qty: 1, source: 'scanner', rack_code_context: rackContext };
    setBarcode('');
    try {
      if (!navigator.onLine) throw new Error('offline');
      const { data } = await reconciliationsAPI.scan(id, [scan]);
      const result = data.results?.[0];
      if (result?.rack_context) {
        setRackContext(result.rack_context);
        setFeedback('success');
        setLastScan({ ...result, rack_label: true });
        playTone(true);
      } else {
        setLastScan(result);
        setFeedback(result?.unknown || result?.out_of_scope ? 'error' : 'success');
        playTone(!result?.unknown && !result?.out_of_scope);
        if (result?.unknown) toast.error(`Unknown barcode saved: ${value}`);
        else if (result?.out_of_scope) toast.error('This SKU is outside the audit scope; it was logged but not counted.');
        else setCountValue(String(result.counted_qty));
      }
      loadAudit(true);
      loadItems();
    } catch (e) {
      if (!navigator.onLine || e.message === 'offline' || /network|timeout/i.test(e.message)) {
        setQueue((current) => [...current, scan]);
        setLastScan({ barcode: value, counted_qty: 'Pending sync' });
        setFeedback('success');
        toast('Scan queued for sync');
      } else {
        setLastScan({ barcode: value, error: e.message });
        setFeedback('error');
        toast.error(e.message);
      }
      playTone(false);
    } finally {
      inputRef.current?.focus();
      window.setTimeout(() => setFeedback(''), 350);
    }
  };

  const undo = async () => {
    if (queue.length) {
      setQueue((current) => current.slice(0, -1));
      toast.success('Pending scan removed from the offline queue');
      inputRef.current?.focus();
      return;
    }
    try { await reconciliationsAPI.undo(id); toast.success('Last scan undone'); await loadAudit(true); await loadItems(); }
    catch (e) { toast.error(e.message); }
    inputRef.current?.focus();
  };

  const setCount = async () => {
    if (!lastScan?.item_id || !Number.isInteger(Number(countValue)) || Number(countValue) < 0) return toast.error('Scan a known SKU in this audit and enter a valid quantity');
    try {
      await reconciliationsAPI.setCount(id, lastScan.item_id, Number(countValue));
      toast.success('Physical count saved');
      await loadAudit(true);
      await loadItems();
    } catch (e) { toast.error(e.message); }
  };

  const perform = async (action) => {
    try {
      if (action === 'pause') await reconciliationsAPI.pause(id);
      if (action === 'resume') await reconciliationsAPI.resume(id);
      if (action === 'submit') await reconciliationsAPI.submit(id);
      if (action === 'cancel') {
        if (!window.confirm('Cancel this reconciliation? Existing scan history will be retained.')) return;
        await reconciliationsAPI.cancel(id);
      }
      toast.success(action === 'submit' ? 'Audit submitted for review' : `Audit ${action}d`);
      await loadAudit();
      await loadItems();
    } catch (e) { toast.error(e.message); }
  };

  const toggleSelected = (item) => {
    setSelected((current) => {
      const next = { ...current };
      if (next[item._id]) delete next[item._id];
      else next[item._id] = { item_id: item._id, decision: 'adjust', reason_code: '', remarks: '', variance_qty: item.variance_qty, variance_value: item.variance_value, sku: item.variant_id?.barcode };
      return next;
    });
  };
  const updateSelection = (itemId, key, value) => setSelected((current) => ({ ...current, [itemId]: { ...current[itemId], [key]: value } }));
  const apply = async () => {
    const lines = Object.values(selected);
    if (lines.some((line) => !line.reason_code)) return toast.error('A reason code is required for every selected line');
    try {
      const { data } = await reconciliationsAPI.apply(id, lines);
      toast.success(data.completed ? 'Adjustments applied; audit completed' : 'Selected lines processed. Remaining variances are still pending.');
      setSelected({});
      setApplyOpen(false);
      await loadAudit();
      await loadItems();
    } catch (e) { toast.error(e.message); }
  };

  const recount = async () => {
    try {
      const ids = Object.keys(selected);
      const result = await reconciliationsAPI.recount(id, ids.length ? ids : undefined);
      toast.success(`${result.data.recount_count} SKU(s) sent to recount`);
      setSelected({});
      await loadAudit();
      await loadItems();
    } catch (e) { toast.error(e.message); }
  };
  const completeReview = async () => {
    if (!window.confirm('Complete this audit without stock adjustments?')) return;
    try {
      await reconciliationsAPI.apply(id, []);
      toast.success('Audit completed');
      await loadAudit();
    } catch (e) { toast.error(e.message); }
  };

  const showEvidence = async (item) => {
    try { const { data } = await reconciliationsAPI.evidence(id, item._id); setEvidence(data); }
    catch (e) { toast.error(e.message); }
  };
  const exportCsv = async () => {
    try { const { data } = await reconciliationsAPI.export(id); downloadBlob(data, `${audit.audit_number}.csv`); }
    catch (e) { toast.error(e.message); }
  };
  const addComment = async (event) => {
    event.preventDefault();
    if (!commentText.trim()) return;
    try {
      await reconciliationsAPI.comment(id, commentText.trim());
      setCommentText('');
      await loadAudit(true);
    } catch (e) { toast.error(e.message); }
  };

  const columns = useMemo(() => [
    ...(admin && audit?.status === 'under_review' ? [{
      key: '_id', header: 'Select', render: (_, item) => ['short', 'excess', 'not_counted'].includes(item.status)
        ? <input aria-label="Select variance" type="checkbox" checked={Boolean(selected[item._id])} onChange={() => toggleSelected(item)} />
        : null,
    }] : []),
    { key: 'product_id', header: 'SKU / Style', render: (product, item) => <div><div className="mono text-accent text-xs">{product?.style_code} · {item.variant_id?.barcode}</div><div className="text-xs text-text-secondary">{product?.style_name}</div></div> },
    { key: 'variant_id', header: 'Variant', render: (variant) => `${variant?.color || '—'} / ${variant?.size || '—'}` },
    { key: 'rack_id', header: 'Rack', render: (rack) => rack?.rack_code || '—' },
    { key: 'expected_qty', header: 'Expected', render: (value) => audit?.blind_count && ['in_progress', 'paused'].includes(audit.status) ? 'Hidden' : fmt.number(value) },
    { key: 'counted_qty', header: 'Counted', render: (value) => fmt.number(value) },
    { key: 'variance_qty', header: 'Variance', render: (value, item) => <span className={value < 0 ? 'text-error font-bold' : value > 0 ? 'text-info font-bold' : ''}>{item.status === 'not_counted' ? 'Not counted' : `${value > 0 ? '+' : ''}${fmt.number(value)}`}</span> },
    { key: 'variance_value', header: 'Value impact', render: (value) => <span className={value < 0 ? 'text-error' : ''}>{fmt.currency(value)}</span> },
    { key: 'status', header: 'Status', render: (value) => <StatusBadge status={value} /> },
    { key: 'severity', header: 'Severity', render: (value) => <span className="capitalize">{value}</span> },
    { key: 'flags', header: 'Flags', render: (value = []) => <div className="flex flex-wrap gap-1">{value.map((flag) => <span key={flag} className="badge border border-warning/20 bg-warning/10 text-warning">{flag}</span>)}</div> },
    { key: 'adjustment_decision', header: 'Adjustment', render: (value, item) => item.adjusted ? <div className="text-xs"><div className="font-semibold capitalize">{value}</div><div className="text-text-muted">{item.reason_code} · {item.adjusted_by?.name || 'Admin'}</div></div> : '—' },
    { key: '_id', header: 'Evidence', render: (_, item) => <button className="btn-ghost px-2 py-1 text-xs" onClick={() => showEvidence(item)}>View</button> },
  ], [admin, audit?.blind_count, audit?.status, selected]);

  const selectedNet = Object.values(selected).reduce((sum, line) => {
    return sum + (line.decision === 'adjust' ? line.variance_qty || 0 : 0);
  }, 0);
  const selectedValue = Object.values(selected).reduce((sum, line) => {
    return sum + (line.decision === 'adjust' ? line.variance_value || 0 : 0);
  }, 0);

  if (loading && !audit) return <div className="flex justify-center py-20"><Spinner size="lg" /></div>;
  if (!audit) return <div className="card text-center py-12"><p className="text-text-secondary">Reconciliation not found or unavailable.</p><Link className="btn-secondary mt-4 inline-flex" to={`/${user.role}/reconciliations`}>Back to audits</Link></div>;

  const summary = audit.summary || {};
  const countedSkus = audit.live_progress?.counted_skus ?? summary.counted_skus ?? summary.matched_skus + summary.short_skus + summary.excess_skus;
  const printReport = async () => {
    setPrinting(true);
    try {
      const first = await reconciliationsAPI.items(id, { page: 1, limit: 200, sort: 'variance' });
      const all = [...(first.data.items || [])];
      const pages = Math.ceil((first.data.total || 0) / 200);
      for (let start = 2; start <= pages; start += 5) {
        const responses = await Promise.all(Array.from({ length: Math.min(5, pages - start + 1) }, (_, index) =>
          reconciliationsAPI.items(id, { page: start + index, limit: 200, sort: 'variance' })));
        responses.forEach((response) => all.push(...(response.data.items || [])));
      }
      setPrintRows(all);
      window.setTimeout(() => {
        window.print();
        setPrintRows(null);
        setPrinting(false);
      }, 400);
    } catch (e) {
      setPrinting(false);
      toast.error(e.message);
    }
  };

  return (
    <div className="space-y-5 animate-fade-in">
      <div className="page-header print:hidden">
        <div>
          <Link className="text-xs text-text-secondary inline-flex items-center gap-1 mb-2" to={`/${user.role}/reconciliations`}><ChevronLeft size={14} /> All reconciliations</Link>
          <h1 className="page-title">{audit.audit_number}</h1>
          <p className="text-xs text-text-secondary mt-1 capitalize">{audit.type} scope · Started {fmt.dateTime(audit.started_at)} · {audit.started_by?.name || 'Admin'}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <StatusBadge status={audit.status} />
          <button onClick={exportCsv} className="btn-secondary"><Download size={14} /> CSV</button>
          <button onClick={printReport} className="btn-secondary" disabled={printing}><Printer size={14} /> {printing ? 'Preparing report…' : 'Print report'}</button>
          {admin && audit.status === 'in_progress' && <button onClick={() => perform('pause')} className="btn-secondary"><Pause size={14} /> Pause</button>}
          {admin && audit.status === 'paused' && <button onClick={() => perform('resume')} className="btn-secondary"><Play size={14} /> Resume</button>}
          {admin && ['in_progress', 'paused'].includes(audit.status) && <button onClick={() => perform('submit')} className="btn-primary"><Send size={14} /> Submit for review</button>}
          {admin && ['in_progress', 'paused', 'under_review'].includes(audit.status) && <button onClick={() => perform('cancel')} className="btn-secondary text-error">Cancel</button>}
        </div>
      </div>

      <section className="print:break-inside-avoid">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <StatCard label="Expected units" value={audit.blind_count && ['in_progress', 'paused'].includes(audit.status) ? 'Hidden' : fmt.number(summary.expected_units)} icon={ClipboardCheck} />
          <StatCard label="Counted units" value={fmt.number(audit.live_progress?.counted_units ?? summary.counted_units)} icon={ScanLine} />
          <StatCard label="SKU coverage" value={`${fmt.number(countedSkus)} / ${fmt.number(summary.sku_count)}`} icon={Check} />
          <StatCard label="Inventory accuracy" value={`${Number(summary.accuracy || 0).toFixed(1)}%`} icon={Check} accent />
          <StatCard label="Short SKUs" value={fmt.number(summary.short_skus)} icon={AlertTriangle} />
          <StatCard label="Excess SKUs" value={fmt.number(summary.excess_skus)} icon={AlertTriangle} />
          <StatCard label="Not counted" value={fmt.number(summary.not_counted)} icon={ScanLine} />
          <StatCard label="Unknown barcodes" value={fmt.number(audit.live_progress?.unknown_barcodes ?? summary.unknown_barcodes)} icon={AlertTriangle} />
          <StatCard label="Net variance units" value={fmt.number(summary.variance_units)} icon={RefreshCw} />
          <StatCard label="Net variance value" value={fmt.currency(summary.variance_value)} icon={RefreshCw} />
          <StatCard label="Total loss value" value={fmt.currency(summary.loss_value)} icon={AlertTriangle} accent={summary.loss_value > 0} />
          <StatCard label="Devices / syncing" value={queue.length ? `${queue.length} pending` : 'Synced'} icon={Volume2} />
        </div>
      </section>

      {audit.freeze_picking && ['in_progress', 'paused', 'under_review'].includes(audit.status) && <div className="border border-warning/30 bg-warning/10 text-warning rounded-xl p-3 text-sm">Picking is frozen for SKUs in this reconciliation until it is completed or cancelled.</div>}

      {!admin && unknownScans.length > 0 && <div className="card"><h2 className="section-title text-error mb-2">Unknown barcodes ({audit.live_progress?.unknown_barcodes || unknownScans.length})</h2><div className="space-y-2">{unknownScans.map((scan) => <div key={scan._id} className="flex justify-between border-b border-border py-2 text-xs"><span className="mono text-error">{scan.barcode}</span><span className="text-text-muted">{scan.scanned_by?.name} · {fmt.dateTime(scan.scanned_at)}</span></div>)}</div></div>}

      {admin && audit.status === 'in_progress' && (
        <div className="card space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div><h2 className="section-title">Live scan</h2><p className="text-xs text-text-muted mt-1">Scanner input is ready for continuous barcode + Enter operation.</p></div>
            <span className={`badge ${queue.length ? 'bg-warning/10 text-warning border border-warning/20' : 'bg-success/10 text-success border border-success/20'}`}>{queue.length ? `${queue.length} pending sync` : 'All scans synced'}</span>
          </div>
          <form onSubmit={recordScan} className="flex gap-2">
            <input ref={inputRef} autoComplete="off" autoFocus className={`input-field mono text-lg flex-1 border-2 ${feedback === 'success' ? 'border-success bg-success/5' : feedback === 'error' ? 'border-error bg-error/5' : ''}`} value={barcode} onChange={(event) => setBarcode(event.target.value)} placeholder="Scan barcode and press Enter" />
            <button type="submit" className="btn-primary">Scan</button>
          </form>
          {rackContext && <div className="flex items-center justify-between rounded-lg bg-info/10 border border-info/20 p-2 text-sm"><span>Rack context: <strong className="mono">{rackContext}</strong></span><button className="btn-ghost py-1 px-2 text-xs" onClick={() => setRackContext('')}>Clear rack</button></div>}
          {lastScan && <div className={`rounded-xl border p-4 ${feedback === 'error' ? 'border-error/30 bg-error/5' : 'border-success/30 bg-success/5'}`}>
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="mono text-accent text-sm">{lastScan.barcode}</p>
                <p className="text-lg font-bold text-text-primary">{lastScan.variant?.product_id?.style_code || (lastScan.rack_label ? `Rack ${lastScan.rack_context}` : lastScan.out_of_scope ? 'SKU outside audit scope' : lastScan.error ? 'Scan error' : 'Unknown barcode')}</p>
                <p className="text-sm text-text-secondary">{lastScan.variant ? `${lastScan.variant.product_id?.style_name || ''} · ${lastScan.variant.color} / ${lastScan.variant.size} · Rack ${lastScan.variant.rack_id?.rack_code || '—'}` : lastScan.unknown ? 'This barcode has been recorded for review.' : lastScan.error || ''}</p>
              </div>
              <div className="text-right"><div className="text-4xl font-black text-text-primary">{lastScan.counted_qty ?? (lastScan.rack_label ? 'RACK' : '—')}</div><div className="text-xs text-text-muted">count so far</div></div>
            </div>
            {lastScan.variant && !audit.blind_count && Number.isFinite(lastScan.expected_qty) && <p className="text-xs text-text-muted mt-2">Expected on-hand: {fmt.number(lastScan.expected_qty)}</p>}
            {lastScan.variant && <div className="flex gap-2 items-end mt-3 print:hidden">
              <div><label className="label">Set physical quantity</label><input className="input-field w-36 mono" type="number" min="0" value={countValue} onChange={(event) => setCountValue(event.target.value)} /></div>
              <button onClick={setCount} className="btn-secondary">Save quantity</button>
              {audit.blind_count && <div className="text-xs text-text-muted pb-2">Expected on-hand hidden during blind count</div>}
            </div>}
          </div>}
          <div className="flex flex-wrap justify-between gap-3">
            <button onClick={undo} className="btn-secondary"><RotateCcw size={14} /> Undo last scan</button>
            <div className="text-xs text-text-secondary">Units scanned: <strong className="mono">{fmt.number(audit.live_progress?.counted_units ?? summary.counted_units)}{queue.length ? ` + ${queue.length} unsynced` : ''}</strong> · Coverage: <strong>{fmt.number(countedSkus)} / {fmt.number(summary.sku_count)} SKUs</strong></div>
          </div>
          <div>
            <h3 className="text-sm font-semibold text-text-primary mb-2">Recent scans</h3>
            <div className="max-h-48 overflow-auto divide-y divide-border">
              {scans.length ? scans.slice(0, 12).map((scan) => <div key={scan._id} className="py-2 flex justify-between text-xs"><span className="mono text-text-primary">{scan.barcode} · {scan.variant_id?.color} {scan.variant_id?.size}</span><span className="text-text-muted">{scan.scanned_by?.name} · {fmt.dateTime(scan.scanned_at)}</span></div>) : <p className="text-xs text-text-muted py-3">No scans recorded yet.</p>}
            </div>
            {unknownScans.length > 0 && <div><h3 className="text-sm font-semibold text-error mb-2">Unknown barcodes ({audit.live_progress?.unknown_barcodes || unknownScans.length})</h3><div className="max-h-32 overflow-auto divide-y divide-border">{unknownScans.map((scan) => <div key={scan._id} className="py-2 flex justify-between text-xs"><span className="mono text-error">{scan.barcode}</span><span className="text-text-muted">{scan.scanned_by?.name} · {fmt.dateTime(scan.scanned_at)}</span></div>)}</div></div>}
          </div>
        </div>
      )}

      <section className="card print:break-before-page print:border-0 print:p-0">
        <div className="flex flex-wrap justify-between gap-3 mb-4 print:hidden">
          <div><h2 className="section-title">{audit.status === 'under_review' || audit.status === 'completed' ? 'Variance review' : 'Audit items'}</h2><p className="text-xs text-text-muted mt-1">{total} SKU records · sorted by variance value</p></div>
          <div className="flex flex-wrap gap-2">
            <select className="input-field w-36" value={filters.status} onChange={(event) => { setFilters((value) => ({ ...value, status: event.target.value })); setPage(1); }}><option value="">All statuses</option>{['not_counted', 'matched', 'short', 'excess'].map((value) => <option key={value} value={value}>{value.replace('_', ' ')}</option>)}</select>
            <select className="input-field w-32" value={filters.severity} onChange={(event) => { setFilters((value) => ({ ...value, severity: event.target.value })); setPage(1); }}><option value="">All severities</option>{['low', 'medium', 'high', 'critical'].map((value) => <option key={value}>{value}</option>)}</select>
            <select className="input-field w-32" value={filters.rack_id} onChange={(event) => { setFilters((value) => ({ ...value, rack_id: event.target.value })); setPage(1); }}><option value="">All racks</option>{racks.map((rack) => <option key={rack._id} value={rack._id}>{rack.rack_code}</option>)}</select>
            <select className="input-field w-36" value={filters.brand} onChange={(event) => { setFilters((value) => ({ ...value, brand: event.target.value })); setPage(1); }}><option value="">All brands</option>{meta.brands.map((brand) => <option key={brand}>{brand}</option>)}</select>
            <select className="input-field w-36" value={filters.category} onChange={(event) => { setFilters((value) => ({ ...value, category: event.target.value })); setPage(1); }}><option value="">All categories</option>{meta.categories.map((category) => <option key={category}>{category}</option>)}</select>
            <input className="input-field w-40" placeholder="Search SKU/style" value={filters.search} onChange={(event) => { setFilters((value) => ({ ...value, search: event.target.value })); setPage(1); }} />
          </div>
        </div>
        {admin && audit.status === 'under_review' && <div className="flex gap-2 mb-3 print:hidden">
          <button className="btn-secondary" onClick={recount}><RotateCcw size={14} /> Recount selected / variances</button>
          <button className="btn-primary" onClick={() => setApplyOpen(true)} disabled={!Object.keys(selected).length}>Review & apply ({Object.keys(selected).length})</button>
          {!summary.short_skus && !summary.excess_skus && !summary.not_counted && <button className="btn-primary" onClick={completeReview}>Complete audit</button>}
        </div>}
        <DataTable columns={columns} data={printRows || items} loading={loading} emptyMsg="No items match these filters." />
        {!printRows && <Pagination page={page} total={total} limit={50} onChange={setPage} />}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 print:hidden">
        <div className="card">
          <h2 className="section-title mb-3">Rack-wise progress and variance</h2>
          {racks.length ? <div className="space-y-2">{racks.map((rack) => <div key={rack._id || 'unassigned'} className="flex items-center justify-between text-sm border-b border-border py-2"><span className="mono">{rack.rack_code || 'Unassigned'}</span><span className="text-text-secondary">{fmt.number(rack.counted)} / {fmt.number(rack.sku_count)} counted</span><span className="text-error">{fmt.currency(rack.variance_value)}</span></div>)}</div> : <p className="text-sm text-text-muted">Rack progress will appear once items are assigned to racks.</p>}
        </div>
        <div className="card">
          <h2 className="section-title mb-3">Review comments</h2>
          <div className="space-y-2 max-h-48 overflow-auto mb-3">{comments.map((comment) => <div key={comment._id} className="rounded-lg bg-elevated p-2.5"><div className="flex justify-between text-xs"><strong>{comment.user_id?.name} · {comment.user_id?.role}</strong><span className="text-text-muted">{fmt.dateTime(comment.created_at)}</span></div><p className="text-sm mt-1">{comment.text}</p></div>)}{!comments.length && <p className="text-sm text-text-muted">No review comments.</p>}</div>
          <form onSubmit={addComment} className="flex gap-2"><input className="input-field flex-1" value={commentText} onChange={(event) => setCommentText(event.target.value)} placeholder="Add a review comment…" maxLength={2000} /><button className="btn-secondary" type="submit" disabled={!commentText.trim()}>Comment</button></form>
        </div>
      </div>

      <Modal open={applyOpen} onClose={() => setApplyOpen(false)} title="Confirm variance decisions" size="xl">
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3"><StatCard label="Net units impact" value={fmt.number(selectedNet)} /><StatCard label="Net value impact" value={fmt.currency(selectedValue)} /></div>
          <p className="text-sm text-text-secondary">Stock changes are applied as deltas. Lines are processed in resumable batches; a failed batch leaves prior committed lines marked done.</p>
          <div className="max-h-[45vh] overflow-auto space-y-3">{Object.values(selected).map((line) => {
            return <div key={line.item_id} className="border border-border rounded-xl p-3 grid grid-cols-1 md:grid-cols-4 gap-3">
              <div><div className="mono text-accent text-xs">{line.sku || line.item_id}</div><div className="text-xs mt-1">Variance {fmt.number(line.variance_qty)} · {fmt.currency(line.variance_value)}</div></div>
              <select className="input-field" value={line.decision} onChange={(event) => updateSelection(line.item_id, 'decision', event.target.value)}><option value="adjust">Adjust stock</option><option value="ignore">Ignore adjustment</option></select>
              <select className="input-field" value={line.reason_code} onChange={(event) => updateSelection(line.item_id, 'reason_code', event.target.value)}><option value="">Reason required</option>{REASONS.map((reason) => <option key={reason}>{reason}</option>)}</select>
              <input className="input-field" value={line.remarks} onChange={(event) => updateSelection(line.item_id, 'remarks', event.target.value)} placeholder="Remarks" maxLength={1000} />
            </div>;
          })}</div>
          <div className="flex justify-end gap-2"><button className="btn-secondary" onClick={() => setApplyOpen(false)}>Back</button><button className="btn-primary" onClick={apply}>Confirm and apply</button></div>
        </div>
      </Modal>

      <Modal open={Boolean(evidence)} onClose={() => setEvidence(null)} title="SKU evidence" size="xl">
        {evidence && <div className="space-y-4">
          <div className="card-elevated"><div className="mono text-accent">{evidence.item.product_id?.style_code} · {evidence.item.variant_id?.barcode}</div><div className="text-sm">{evidence.item.variant_id?.color} / {evidence.item.variant_id?.size}</div><p className="text-xs text-text-muted mt-1">Evidence only; this view does not infer a cause for any variance.</p></div>
          {[['Stock ledger (90 days)', evidence.ledger, (row) => `${row.type} · ${row.qty_change > 0 ? '+' : ''}${row.qty_change} · ${row.reason} · ${row.user_id?.name || 'System'} · ${fmt.dateTime(row.created_at)}`], ['Pick logs', evidence.picks, (row) => `${row.order_id?.order_number || 'Order'} · ${row.picked_qty} picked by ${row.picker_id?.name || '—'} · ${fmt.dateTime(row.timestamp)}`], ['Existing pick shortages', evidence.shortages, (row) => `${row.shortage_qty} units · ${row.reason || 'No reason recorded'}`], ['Previous audit variances', evidence.previousAudits, (row) => `${row.reconciliation_id?.audit_number || 'Audit'} · ${row.variance_qty} units (${row.status})`]].map(([title, data, render]) => <div key={title}><h3 className="text-sm font-semibold mb-2">{title}</h3>{data.length ? <div className="space-y-1">{data.map((row) => <div key={row._id} className="text-xs text-text-secondary border-b border-border py-1.5">{render(row)}</div>)}</div> : <p className="text-xs text-text-muted">No records found.</p>}</div>)}
        </div>}
      </Modal>

      <div className="hidden print:block mt-12">
        <h2 className="text-lg font-bold">Reconciliation sign-off</h2>
        <div className="grid grid-cols-2 gap-12 mt-12"><div className="border-t border-black pt-2">Counted by / Date</div><div className="border-t border-black pt-2">Reviewed by / Date</div></div>
        <div className="border-t border-black mt-12 pt-2 w-1/2">Approved by / Date</div>
      </div>
    </div>
  );
}
