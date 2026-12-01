import { useCallback, useEffect, useMemo, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import DataTable from '../../components/common/DataTable';
import Pagination from '../../components/common/Pagination';
import QtyInput from '../../components/factory/QtyInput';
import ScanInput from '../../components/factory/ScanInput';
import StatusBadge from '../../components/factory/StatusBadge';
import useIdempotentSubmit from '../../components/factory/useIdempotentSubmit';
import { factoryErrorMessage } from '../../components/factory/errorMessages';
import { factoryCuttingApi, factoryMasterApi } from '../../services/factoryApi';

const PAGE_SIZE = 20;
const cmFromMetres = (value) => {
  const metres = Number(value);
  if (!Number.isFinite(metres) || metres < 0) throw new Error('Enter a non-negative fabric length in metres.');
  return Math.round(metres * 100);
};
const metres = (centimetres) => `${(Number(centimetres || 0) / 100).toFixed(2)} m`;

const downloadPdf = (response, filename) => {
  const url = URL.createObjectURL(response.data);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export default function FactoryCuttingWorkspace() {
  const { roles } = useOutletContext();
  const canCut = roles.includes('cutting') || roles.includes('factory_admin');
  const allowed = canCut || roles.includes('management');
  const [tab, setTab] = useState('orders');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [result, setResult] = useState({ items: [], total: 0 });
  const [rolls, setRolls] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [selectedLay, setSelectedLay] = useState(null);
  const [selectedBundle, setSelectedBundle] = useState(null);
  const [trace, setTrace] = useState(null);
  const [cutOpen, setCutOpen] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [cutForm, setCutForm] = useState({
    po_item_id: '',
    roll_id: '',
    quantity: '',
    rejected_quantity: '0',
    layers: '1',
    ratio: '1:1',
    marker_no: '',
    marker_length_m: '',
    marker_width_cm: '',
    fabric_used_m: '',
    end_bits_m: '0',
    returned_m: '0',
    bundle_size: '20',
  });
  const [rejectForm, setRejectForm] = useState({ quantity: '', reason: '' });
  const idempotent = useIdempotentSubmit();

  const loadRows = useCallback(async (nextPage = 1) => {
    setLoading(true);
    setError('');
    try {
      const params = { page: nextPage, limit: PAGE_SIZE, search, status: statusFilter || undefined };
      const data = tab === 'orders'
        ? await factoryCuttingApi.orders(params)
        : tab === 'lays'
          ? await factoryCuttingApi.lays(params)
          : await factoryCuttingApi.bundles(params);
      setResult(data);
      setPage(nextPage);
    } catch (requestError) {
      setError(factoryErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, tab]);

  useEffect(() => {
    const timer = window.setTimeout(() => loadRows(1), 150);
    return () => window.clearTimeout(timer);
  }, [loadRows]);

  const loadRolls = async () => {
    try {
      const response = await factoryMasterApi.materials.rolls({ page: 1, limit: 100, status: 'APPROVED' });
      setRolls(response.items);
    } catch (requestError) {
      setError(factoryErrorMessage(requestError));
    }
  };

  useEffect(() => { loadRolls(); }, []);

  const orderItems = useMemo(() => (selectedOrder?.lines || []).flatMap((line) => (line.matrix || []).map((matrix) => {
    const balance = selectedOrder.stage_balances?.find((item) => String(item.po_item_id) === String(matrix._id));
    return {
      ...matrix,
      po_item_id: matrix._id,
      article_id: line.article_id?._id || line.article_id,
      article_no: line.article_id?.article_no || line.description,
      ordered: balance?.ordered ?? matrix.quantity,
      cut_ok: balance?.cut_ok || 0,
      cut_rej: balance?.cut_rej || 0,
    };
  })), [selectedOrder]);
  const selectedItem = orderItems.find((item) => item.po_item_id === cutForm.po_item_id);

  const openCutForm = async (order) => {
    setSelectedOrder(order);
    setSelectedLay(null);
    setCutForm((current) => ({ ...current, po_item_id: '', roll_id: '', quantity: '', fabric_used_m: '' }));
    idempotent.open();
    setCutOpen(true);
    await loadRolls();
  };

  const submitCut = async (event) => {
    event.preventDefault();
    if (!selectedOrder || !selectedItem) return;
    setBusy(true);
    setError('');
    try {
      const ratioParts = cutForm.ratio.split(':').map(Number);
      if (ratioParts.length !== 2 || ratioParts.some((value) => !Number.isSafeInteger(value) || value < 1)) {
        throw new Error('Marker ratio must use two positive integers, for example 1:1.');
      }
      const response = await idempotent.submit((key) => factoryCuttingApi.cut({
        po_id: selectedOrder._id,
        po_item_id: selectedItem.po_item_id,
        article_id: selectedItem.article_id,
        colour: selectedItem.colour,
        size: selectedItem.size,
        quantity: Number(cutForm.quantity),
        rejected_quantity: Number(cutForm.rejected_quantity),
        layers: Number(cutForm.layers),
        ratio: { numerator: ratioParts[0], denominator: ratioParts[1] },
        roll_ids: [cutForm.roll_id],
        marker_no: cutForm.marker_no,
        marker_length_cm: cutForm.marker_length_m ? cmFromMetres(cutForm.marker_length_m) : undefined,
        marker_width_cm: cutForm.marker_width_cm ? Number(cutForm.marker_width_cm) : undefined,
        fabric_used_base: cmFromMetres(cutForm.fabric_used_m),
        end_bits_base: cmFromMetres(cutForm.end_bits_m || 0),
        returned_base: cmFromMetres(cutForm.returned_m || 0),
        bundle_size: Number(cutForm.bundle_size),
      }, key));
      setCutOpen(false);
      setNotice(`Lay ${response.lay.lay_no} saved · ${response.bundles.length} bundles · ${response.lay.wastage_status === 'CHECKED' ? (response.lay.wastage_flag ? 'BOM wastage flag raised' : 'within BOM allowance') : 'BOM usage not configured'}.`);
      await Promise.all([loadRows(1), loadRolls()]);
    } catch (requestError) {
      setError(factoryErrorMessage(requestError));
    } finally {
      setBusy(false);
    }
  };

  const openLay = async (row) => {
    setError('');
    try {
      setSelectedLay(await factoryCuttingApi.getLay(row._id));
    } catch (requestError) {
      setError(factoryErrorMessage(requestError));
    }
  };

  const openBundle = async (row) => {
    setError('');
    try {
      setSelectedBundle(await factoryCuttingApi.getBundle(row._id));
    } catch (requestError) {
      setError(factoryErrorMessage(requestError));
    }
  };

  const printChallan = async (layId) => {
    try {
      const response = await factoryCuttingApi.challanPdf(layId);
      downloadPdf(response, `cutting-${layId}.pdf`);
    } catch (requestError) {
      setError(factoryErrorMessage(requestError));
    }
  };

  const printTicket = async (bundleId) => {
    try {
      const response = await factoryCuttingApi.bundleTicket(bundleId);
      downloadPdf(response, `bundle-${bundleId}.pdf`);
    } catch (requestError) {
      setError(factoryErrorMessage(requestError));
    }
  };

  const rejectBundle = async (event) => {
    event.preventDefault();
    if (!selectedBundle?.bundle) return;
    setBusy(true);
    setError('');
    try {
      await idempotent.submit((key) => factoryCuttingApi.rejectBundle(selectedBundle.bundle._id, {
        quantity: Number(rejectForm.quantity),
        reason: rejectForm.reason.trim(),
      }, key));
      setRejectOpen(false);
      setRejectForm({ quantity: '', reason: '' });
      setNotice('Cutting rejection recorded. The server reduced cut-ok balance and appended a rejection ledger entry.');
      await Promise.all([openBundle({ _id: selectedBundle.bundle._id }), loadRows(page)]);
    } catch (requestError) {
      setError(factoryErrorMessage(requestError));
    } finally {
      setBusy(false);
    }
  };

  const traceRoll = async () => {
    if (!cutForm.roll_id) return;
    setError('');
    try {
      setTrace(await factoryCuttingApi.traceRoll(cutForm.roll_id));
    } catch (requestError) {
      setError(factoryErrorMessage(requestError));
    }
  };

  const scanBundle = async (code) => {
    setError('');
    try {
      const matches = await factoryCuttingApi.bundles({ page: 1, limit: 10, search: code });
      const match = matches.items.find((bundle) => bundle.bundle_number === code);
      if (!match) {
        setError(`Bundle ${code} was not found.`);
        return false;
      }
      await openBundle(match);
      return true;
    } catch (requestError) {
      setError(factoryErrorMessage(requestError));
      return false;
    }
  };

  const orderColumns = [
    { key: 'po_number', header: 'Buyer PO' },
    { key: 'buyer_po_no', header: 'Buyer reference' },
    { key: 'buyer_id', header: 'Buyer', render: (buyer) => buyer?.name || '—' },
    { key: 'delivery_date', header: 'Delivery' },
    { key: 'status', header: 'Status', render: (status) => <StatusBadge status={status} /> },
    { key: '_actions', header: 'Action', render: (_, row) => <button className="btn-primary min-h-11" type="button" disabled={!canCut} onClick={(event) => { event.stopPropagation(); openCutForm(row); }}>Create lay</button> },
  ];
  const layColumns = [
    { key: 'lay_no', header: 'Lay / marker' },
    { key: 'po_id', header: 'Buyer PO', render: (po) => po?.po_number || '—' },
    { key: 'article_id', header: 'Article', render: (article) => article?.article_no || '—' },
    { key: 'colour', header: 'Colour' },
    { key: 'size', header: 'Size' },
    { key: 'cut_quantity', header: 'Cut OK', render: (quantity, row) => `${quantity} pcs · ${row.rejected_quantity} rejected` },
    { key: 'wastage_flag', header: 'BOM wastage', render: (flag, row) => row.wastage_status === 'CHECKED' ? (flag ? 'Flagged' : 'Within') : 'Not configured' },
    { key: '_actions', header: 'History / print', render: (_, row) => <div className="flex gap-2"><button className="btn-secondary min-h-11" type="button" onClick={(event) => { event.stopPropagation(); openLay(row); }}>Details</button><button className="btn-ghost min-h-11" type="button" onClick={(event) => { event.stopPropagation(); printChallan(row._id); }}>PDF</button></div> },
  ];
  const bundleColumns = [
    { key: 'bundle_number', header: 'Bundle QR / Code128' },
    { key: 'lay_id', header: 'Cutting lay', render: (lay) => lay?.lay_no || '—' },
    { key: 'po_id', header: 'Buyer PO', render: (po) => po?.po_number || '—' },
    { key: 'colour', header: 'Colour' },
    { key: 'size', header: 'Size' },
    { key: 'quantity', header: 'Quantity', render: (quantity, row) => `${quantity - row.rejected_quantity} good / ${row.rejected_quantity} rejected` },
    { key: 'status', header: 'Status', render: (status) => <StatusBadge status={status} /> },
    { key: '_actions', header: 'Actions', render: (_, row) => <div className="flex flex-wrap gap-1"><button className="btn-secondary min-h-11" type="button" onClick={(event) => { event.stopPropagation(); openBundle(row); }}>Details</button><button className="btn-ghost min-h-11" type="button" onClick={(event) => { event.stopPropagation(); printTicket(row._id); }}>Ticket PDF</button></div> },
  ];

  if (!allowed) return <section className="card"><h1 className="text-lg font-semibold">Cutting access required</h1></section>;

  return (
    <section>
      <header className="page-header mb-4">
        <div><h1 className="page-title">Cutting orders</h1><p className="text-sm text-text-secondary">Markers, lays, BOM wastage, QR/Code128 bundles, and roll-to-bundle traceability</p></div>
      </header>
      {error && <p role="alert" className="mb-3 rounded-lg border border-error/30 bg-error/10 p-3 text-sm text-error">{error}</p>}
      {notice && <p role="status" className="mb-3 rounded-lg border border-success/30 bg-success/10 p-3 text-sm">{notice}</p>}
      <nav className="mb-4 flex gap-2 overflow-x-auto pb-2" aria-label="Cutting sections">
        {[
          ['orders', 'Cutting orders'],
          ['lays', 'Markers and lays'],
          ['bundles', 'Bundles'],
          ['trace', 'Roll trace'],
        ].map(([key, label]) => <button key={key} type="button" className={`min-h-11 shrink-0 rounded-lg px-3 text-sm ${tab === key ? 'bg-accent text-black' : 'border border-border text-text-secondary'}`} onClick={() => { setTab(key); setSearch(''); setStatusFilter(''); setNotice(''); }}>{label}</button>)}
      </nav>

      {tab === 'trace' ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-4">
            <ScanInput onScan={scanBundle} />
            <section className="card space-y-3">
              <label className="block"><span className="label">Fabric roll</span><select className="input-field min-h-11" value={cutForm.roll_id} onChange={(event) => setCutForm({ ...cutForm, roll_id: event.target.value })}><option value="">Select roll</option>{rolls.map((roll) => <option key={roll._id} value={roll._id}>{roll.roll_id} · {roll.shade_band || 'no shade group'}</option>)}</select></label>
              <button type="button" className="btn-primary min-h-11" onClick={traceRoll} disabled={!cutForm.roll_id}>Trace roll to bundles</button>
            </section>
          </div>
          {trace && <section className="card"><h2 className="font-semibold">{trace.roll.roll_id} trace</h2><p className="text-sm text-text-secondary">Lot {trace.roll.lot_id?.lot_no} · {trace.bundles.length} bundles</p><div className="mt-3 space-y-2">{trace.movements.map((movement) => <p key={movement._id} className="rounded border border-border p-2 text-sm">{movement.movement_type} · {metres(Math.abs(movement.quantity_base))} · {movement.po_id || 'No PO link'}</p>)}{trace.bundles.map((bundle) => <button key={bundle._id} className="block min-h-11 w-full rounded border border-border p-2 text-left" type="button" onClick={() => openBundle(bundle)}>{bundle.bundle_number} · {bundle.lay_id?.lay_no} · {bundle.quantity} pcs</button>)}</div></section>}
        </div>
      ) : (
        <>
          <div className="card mb-4 flex flex-wrap items-end gap-3">
            <label className="min-w-64 flex-1"><span className="label">Search</span><input className="input-field min-h-11" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
            {tab !== 'lays' && <label className="min-w-48"><span className="label">Status</span><select className="input-field min-h-11" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="">All statuses</option>{(tab === 'orders' ? ['CONFIRMED', 'IN_PRODUCTION'] : ['OPEN', 'PARTIALLY_REJECTED', 'REJECTED']).map((status) => <option key={status} value={status}>{status.replaceAll('_', ' ')}</option>)}</select></label>}
          </div>
          <DataTable columns={tab === 'orders' ? orderColumns : tab === 'lays' ? layColumns : bundleColumns} data={result.items} loading={loading} emptyMsg={`No ${tab} match the current search.`} />
          <Pagination page={page} total={result.total} limit={PAGE_SIZE} onChange={(nextPage) => loadRows(nextPage)} />
        </>
      )}

      {cutOpen && selectedOrder && <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-3" role="dialog" aria-modal="true" aria-label="Create cutting lay">
        <section className="max-h-[95vh] w-full max-w-4xl overflow-y-auto rounded-xl border border-border bg-card p-5">
          <div className="mb-4 flex items-center justify-between gap-3"><h2 className="text-lg font-semibold">Create cutting lay · {selectedOrder.po_number}</h2><button className="btn-secondary min-h-11" type="button" disabled={busy} onClick={() => setCutOpen(false)}>Close</button></div>
          <form className="grid gap-3 sm:grid-cols-2" onSubmit={submitCut}>
            <label className="block sm:col-span-2"><span className="label">Article · colour · size</span><select className="input-field min-h-11" required value={cutForm.po_item_id} onChange={(event) => setCutForm({ ...cutForm, po_item_id: event.target.value })}><option value="">Select PO item</option>{orderItems.map((item) => <option key={item.po_item_id} value={item.po_item_id}>{item.article_no} · {item.colour} / {item.size} · {item.cut_ok}/{item.ordered} cut</option>)}</select></label>
            <label><span className="label">Approved fabric roll</span><select className="input-field min-h-11" required value={cutForm.roll_id} onChange={(event) => setCutForm({ ...cutForm, roll_id: event.target.value })}><option value="">Select inspected roll</option>{rolls.map((roll) => <option key={roll._id} value={roll._id}>{roll.roll_id} · {metres(roll.balance_base)} · {roll.shade_band || 'no shade group'}</option>)}</select></label>
            <label><span className="label">Marker number</span><input className="input-field min-h-11" value={cutForm.marker_no} onChange={(event) => setCutForm({ ...cutForm, marker_no: event.target.value })} /></label>
            <QtyInput label="Layers" min={1} required value={cutForm.layers} onChange={(value) => setCutForm({ ...cutForm, layers: value })} unit="layers" />
            <label><span className="label">Marker ratio (e.g. 1:1)</span><input className="input-field min-h-11" required value={cutForm.ratio} onChange={(event) => setCutForm({ ...cutForm, ratio: event.target.value })} /></label>
            <QtyInput label="Marker length" min={0.01} step={0.01} value={cutForm.marker_length_m} onChange={(value) => setCutForm({ ...cutForm, marker_length_m: value })} unit="m" />
            <QtyInput label="Marker width" min={0.01} step={0.01} value={cutForm.marker_width_cm} onChange={(value) => setCutForm({ ...cutForm, marker_width_cm: value })} unit="cm" />
            <QtyInput label="Good cut quantity" min={1} required value={cutForm.quantity} onChange={(value) => setCutForm({ ...cutForm, quantity: value })} unit="pcs" />
            <QtyInput label="Cut rejected quantity" min={0} value={cutForm.rejected_quantity} onChange={(value) => setCutForm({ ...cutForm, rejected_quantity: value })} unit="pcs" />
            <QtyInput label="Fabric used" min={0.01} step={0.01} required value={cutForm.fabric_used_m} onChange={(value) => setCutForm({ ...cutForm, fabric_used_m: value })} unit="m" />
            <QtyInput label="End bits" min={0} step={0.01} value={cutForm.end_bits_m} onChange={(value) => setCutForm({ ...cutForm, end_bits_m: value })} unit="m" />
            <QtyInput label="Fabric returned" min={0} step={0.01} value={cutForm.returned_m} onChange={(value) => setCutForm({ ...cutForm, returned_m: value })} unit="m" />
            <QtyInput label="Bundle size" min={1} max={1000} required value={cutForm.bundle_size} onChange={(value) => setCutForm({ ...cutForm, bundle_size: value })} unit="pcs" />
            {error && <p role="alert" className="sm:col-span-2 text-sm text-error">{error}</p>}
            {idempotent.conflict && <p role="alert" className="sm:col-span-2 text-sm text-error">Cutting quantities changed in another session. Reload the latest PO item and retry.</p>}
            <button type="submit" className="btn-primary min-h-11 sm:col-span-2" disabled={busy || idempotent.pending}>{busy ? 'Saving lay...' : 'Save lay and create bundles'}</button>
          </form>
        </section>
      </div>}

      {selectedLay && <div className="fixed inset-0 z-40 flex justify-end bg-black/60" role="dialog" aria-modal="true" aria-label="Cutting lay details"><aside className="h-full w-full max-w-3xl overflow-y-auto bg-card p-5"><div className="flex justify-between"><div><h2 className="text-lg font-semibold">{selectedLay.lay.lay_no}</h2><p>{selectedLay.lay.po_id?.po_number} · {selectedLay.lay.colour}/{selectedLay.lay.size}</p></div><button className="btn-secondary min-h-11" type="button" onClick={() => setSelectedLay(null)}>Close</button></div><div className="my-4 flex gap-2"><StatusBadge status={selectedLay.lay.wastage_status} /><StatusBadge status={selectedLay.lay.wastage_flag ? 'REJECTED' : 'APPROVED'} /></div><p>Cut {selectedLay.lay.cut_quantity} pcs · rejected {selectedLay.lay.rejected_quantity} pcs · marker {selectedLay.lay.marker_no || '—'}</p><p>Fabric used {metres(selectedLay.lay.fabric_used_base)} · returned {metres(selectedLay.lay.returned_base)} · BOM expected {selectedLay.lay.expected_fabric_base == null ? 'not configured' : metres(selectedLay.lay.expected_fabric_base)}</p><button className="btn-primary min-h-11 mt-3" type="button" onClick={() => printChallan(selectedLay.lay._id)}>Download cutting challan PDF</button><h3 className="mt-5 font-semibold">Bundles</h3>{selectedLay.bundles.map((bundle) => <button key={bundle._id} className="mt-2 block min-h-11 w-full rounded border border-border p-2 text-left" type="button" onClick={() => openBundle(bundle)}>{bundle.bundle_number} · {bundle.quantity} pcs</button>)}<h3 className="mt-5 font-semibold">Fabric movement history</h3>{selectedLay.movements.map((movement) => <p key={movement._id} className="mt-2 rounded border border-border p-2">{movement.movement_type} · {metres(Math.abs(movement.quantity_base))}</p>)}</aside></div>}

      {selectedBundle && <div className="fixed inset-0 z-40 flex justify-end bg-black/60" role="dialog" aria-modal="true" aria-label="Cutting bundle details"><aside className="h-full w-full max-w-2xl overflow-y-auto bg-card p-5"><div className="flex justify-between"><div><h2 className="text-lg font-semibold">{selectedBundle.bundle.bundle_number}</h2><p>{selectedBundle.bundle.po_id?.po_number} · {selectedBundle.bundle.colour}/{selectedBundle.bundle.size}</p></div><button className="btn-secondary min-h-11" type="button" onClick={() => setSelectedBundle(null)}>Close</button></div><p className="my-3">{selectedBundle.bundle.quantity - selectedBundle.bundle.rejected_quantity} good / {selectedBundle.bundle.rejected_quantity} rejected pcs · lay {selectedBundle.bundle.lay_id?.lay_no}</p><p className="mb-4">Roll trace: {(selectedBundle.bundle.roll_ids || []).map((roll) => roll.roll_id).join(', ') || '—'}</p><div className="flex flex-wrap gap-2"><button type="button" className="btn-primary min-h-11" onClick={() => printTicket(selectedBundle.bundle._id)}>Download Code128 ticket PDF</button>{canCut && <button type="button" className="btn-secondary min-h-11" onClick={() => { setRejectForm({ quantity: '', reason: '' }); idempotent.open(); setRejectOpen(true); }}>Record cutting rejection</button>}</div><h3 className="mt-5 font-semibold">History</h3>{selectedBundle.history.map((entry) => <div key={entry._id} className="mt-2 rounded border border-border p-3"><strong>{entry.stage}</strong><p>{entry.quantity} pcs · {entry.reason}</p></div>)}</aside></div>}

      {rejectOpen && selectedBundle && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3" role="dialog" aria-modal="true" aria-label="Reject cut bundle"><form className="w-full max-w-md space-y-3 rounded-xl border border-border bg-card p-5" onSubmit={rejectBundle}><h2 className="text-lg font-semibold">Cutting rejection · {selectedBundle.bundle.bundle_number}</h2><label className="block"><span className="label">Rejected quantity (pcs)</span><input className="input-field min-h-11" type="number" min="1" max={selectedBundle.bundle.quantity - selectedBundle.bundle.rejected_quantity} step="1" required value={rejectForm.quantity} onChange={(event) => setRejectForm({ ...rejectForm, quantity: event.target.value })} /></label><label className="block"><span className="label">Reason</span><textarea className="input-field min-h-20" required value={rejectForm.reason} onChange={(event) => setRejectForm({ ...rejectForm, reason: event.target.value })} /></label>{error && <p role="alert" className="text-sm text-error">{error}</p>}<div className="flex gap-2"><button className="btn-secondary min-h-11 flex-1" type="button" disabled={busy} onClick={() => setRejectOpen(false)}>Cancel</button><button className="btn-primary min-h-11 flex-1" type="submit" disabled={busy || idempotent.pending}>Record rejection</button></div></form></div>}
    </section>
  );
}
