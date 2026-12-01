import { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import { useOutletContext } from 'react-router-dom';
import DataTable from '../../components/common/DataTable';
import Modal from '../../components/common/Modal';
import Pagination from '../../components/common/Pagination';
import EditableGrid from '../../components/factory/EditableGrid';
import StatusBadge from '../../components/factory/StatusBadge';
import useIdempotentSubmit from '../../components/factory/useIdempotentSubmit';
import { factoryErrorMessage } from '../../components/factory/errorMessages';
import { factoryMasterApi } from '../../services/factoryApi';
import factoryApi from '../../services/factoryApi';

const PAGE_SIZE = 20;
const money = (paise) => `₹${(Number(paise || 0) / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const masterTitle = (row) => row?.name || row?.code || '';
const getSizeSetSizes = (set) => {
  const sizes = set?.config?.sizes || set?.config?.size_list || [];
  return Array.isArray(sizes) ? sizes.map(String) : [];
};

const lineFromPO = (line) => {
  const quantities = {};
  const colours = [...new Set(line.matrix.map((entry) => entry.colour))];
  const sizes = [...new Set(line.matrix.map((entry) => entry.size))];
  for (const entry of line.matrix) {
    quantities[entry.colour] = { ...quantities[entry.colour], [entry.size]: entry.quantity };
  }
  return {
    article_id: line.article_id?._id || line.article_id,
    rate: String(Number(line.rate_per_piece_paise || 0) / 100),
    colours,
    sizes,
    quantities,
  };
};

const emptyLine = () => ({ article_id: '', rate: '', colours: [], sizes: [], quantities: {} });

function POForm({ initial, mode = 'create', buyers, articles, colours, sizeSets, onSave, onClose, onReload, busy, conflict }) {
  const [buyerId, setBuyerId] = useState(initial?.buyer_id?._id || initial?.buyer_id || '');
  const [buyerPoNo, setBuyerPoNo] = useState(initial?.buyer_po_no || '');
  const [poDate, setPoDate] = useState(initial?.po_date || new Date().toISOString().slice(0, 10));
  const [deliveryDate, setDeliveryDate] = useState(initial?.delivery_date || '');
  const [paymentTerms, setPaymentTerms] = useState(initial?.payment_terms || '');
  const [instructions, setInstructions] = useState(initial?.buyer_instructions || '');
  const [reason, setReason] = useState('');
  const [lines, setLines] = useState(initial?.lines?.length ? initial.lines.map(lineFromPO) : [emptyLine()]);
  const [error, setError] = useState('');

  const updateLine = (index, update) => setLines((current) => current.map((line, lineIndex) => lineIndex === index ? { ...line, ...update } : line));
  const setLineColours = (index, selectedColours) => {
    const line = lines[index];
    const quantities = Object.fromEntries(selectedColours.map((colour) => [colour, { ...(line.quantities[colour] || {}) }]));
    updateLine(index, { colours: selectedColours, quantities });
  };
  const setLineSizes = (index, selectedSizes) => {
    const line = lines[index];
    const quantities = Object.fromEntries(line.colours.map((colour) => [
      colour,
      Object.fromEntries(selectedSizes.map((size) => [size, line.quantities[colour]?.[size] ?? 0])),
    ]));
    updateLine(index, { sizes: selectedSizes, quantities });
  };

  const submit = (event) => {
    event.preventDefault();
    setError('');
    try {
      const payloadLines = lines.map((line) => {
        const article = articles.find((item) => item._id === line.article_id);
        const rate = Math.round(Number(line.rate) * 100);
        const matrix = line.colours.flatMap((colour) => line.sizes.map((size) => ({
          colour,
          size,
          quantity: Number(line.quantities[colour]?.[size] || 0),
        })));
        if (!article || !Number.isSafeInteger(rate) || rate < 0 || !matrix.length) throw new Error('Each line needs an article, a non-negative rate, at least one colour and size.');
        return { article_id: article._id, description: article.description, hsn: article.hsn || '', rate_per_piece_paise: rate, matrix };
      });
      const request = {
        buyer_id: buyerId,
        buyer_po_no: buyerPoNo.trim(),
        po_date: poDate,
        delivery_date: deliveryDate,
        payment_terms: paymentTerms,
        buyer_instructions: instructions,
        lines: payloadLines,
      };
      if (initial) {
        if (!reason.trim()) {
          setError('A change reason is required.');
          return;
        }
        onSave({ lines: payloadLines, reason: reason.trim(), expected_version: initial.__v }).catch((saveError) => setError(factoryErrorMessage(saveError)));
      } else {
        onSave(request).catch((saveError) => setError(factoryErrorMessage(saveError)));
      }
    } catch (validationError) {
      setError(validationError.message);
    }
  };

  return (
    <form className="space-y-4" onSubmit={submit}>
      {!initial && (
        <div className="grid gap-3 sm:grid-cols-2">
          <label><span className="label">Buyer</span><select className="input-field" required value={buyerId} onChange={(event) => setBuyerId(event.target.value)}><option value="">Select buyer</option>{buyers.map((buyer) => <option key={buyer._id} value={buyer._id}>{buyer.code} · {buyer.name}</option>)}</select></label>
          <label><span className="label">Buyer PO number</span><input className="input-field" required value={buyerPoNo} onChange={(event) => setBuyerPoNo(event.target.value)} /></label>
          <label><span className="label">PO date</span><input className="input-field" type="date" required value={poDate} onChange={(event) => setPoDate(event.target.value)} /></label>
          <label><span className="label">Delivery date</span><input className="input-field" type="date" required value={deliveryDate} onChange={(event) => setDeliveryDate(event.target.value)} /></label>
          <label><span className="label">Payment terms</span><input className="input-field" value={paymentTerms} onChange={(event) => setPaymentTerms(event.target.value)} /></label>
          <label className="sm:col-span-2"><span className="label">Buyer instructions</span><textarea className="input-field min-h-20" value={instructions} onChange={(event) => setInstructions(event.target.value)} /></label>
        </div>
      )}
      {initial && <div className="rounded-lg border border-border p-3 text-sm text-text-secondary">{mode === 'draft' ? `Editing draft ${initial.po_number}` : `Amending ${initial.po_number}`} · buyer PO {initial.buyer_po_no}. Only line quantities and rates are revised.</div>}

      <div className="space-y-4">
        {lines.map((line, index) => {
          const selectedSet = sizeSets.find((set) => getSizeSetSizes(set).join('|') === line.sizes.join('|'));
          return (
            <section key={index} className="rounded-xl border border-border p-4">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h3 className="font-semibold text-text-primary">Article line {index + 1}</h3>
                {lines.length > 1 && <button type="button" className="btn-ghost min-h-11 text-error" onClick={() => setLines((current) => current.filter((_, lineIndex) => lineIndex !== index))}>Remove</button>}
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <label><span className="label">Article</span><select className="input-field" required value={line.article_id} onChange={(event) => updateLine(index, { article_id: event.target.value })}><option value="">Select article</option>{articles.map((article) => <option key={article._id} value={article._id}>{article.article_no} · {article.description}</option>)}</select></label>
                <label><span className="label">Rate per piece (₹)</span><input className="input-field" type="number" min="0" step="0.01" required value={line.rate} onChange={(event) => updateLine(index, { rate: event.target.value })} /></label>
                <label><span className="label">Size set</span><select className="input-field" value={selectedSet?._id || ''} onChange={(event) => { const set = sizeSets.find((item) => item._id === event.target.value); setLineSizes(index, getSizeSetSizes(set)); }}><option value="">Select a configured size set</option>{sizeSets.map((set) => <option key={set._id} value={set._id}>{set.code} · {masterTitle(set)}</option>)}</select></label>
              </div>
              <div className="mt-3">
                <p className="label">Colours</p>
                <div className="flex flex-wrap gap-3">{colours.map((colour) => {
                  const value = masterTitle(colour);
                  return <label key={colour._id} className="flex min-h-11 items-center gap-2 text-sm text-text-secondary"><input type="checkbox" checked={line.colours.includes(value)} onChange={(event) => setLineColours(index, event.target.checked ? [...line.colours, value] : line.colours.filter((item) => item !== value))} />{value}</label>;
                })}</div>
              </div>
              {line.colours.length > 0 && line.sizes.length > 0 && (
                <div className="mt-3"><EditableGrid colours={line.colours} sizes={line.sizes} value={line.quantities} onChange={(quantities) => updateLine(index, { quantities })} /></div>
              )}
            </section>
          );
        })}
        <button type="button" className="btn-secondary min-h-11" onClick={() => setLines((current) => [...current, emptyLine()])}><Plus size={16} /> Add article line</button>
      </div>
      {initial && <label className="block"><span className="label">{mode === 'draft' ? 'Draft edit reason' : 'Amendment reason'}</span><textarea className="input-field min-h-20" required value={reason} onChange={(event) => setReason(event.target.value)} /></label>}
      {error && <p role="alert" className="text-sm text-error">{error}</p>}
      {conflict && <div role="alert" className="rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm"><p>This PO changed in another session. Reload the latest version before retrying.</p><button type="button" className="btn-secondary mt-2 min-h-11" onClick={onReload}>Reload latest PO</button></div>}
      <div className="flex justify-end gap-2 border-t border-border pt-3">
        <button type="button" className="btn-secondary min-h-11" onClick={onClose} disabled={busy}>Cancel</button>
        <button type="submit" className="btn-primary min-h-11" disabled={busy || conflict}>{busy ? 'Saving...' : mode === 'draft' ? 'Save draft changes' : mode === 'amend' ? 'Submit amendment' : 'Create Buyer PO'}</button>
      </div>
    </form>
  );
}

function TransitionForm({ action, onSubmit, onClose, busy, canOverride }) {
  const [reason, setReason] = useState('');
  const [overrideReason, setOverrideReason] = useState('');
  const [error, setError] = useState('');
  return (
    <form className="space-y-4" onSubmit={(event) => {
      event.preventDefault();
      if (!reason.trim()) return setError('A reason is required.');
      if (action === 'cancel' && canOverride && !overrideReason.trim()) return setError('An override reason is required.');
      onSubmit({ reason: reason.trim(), override_reason: overrideReason.trim() }).catch((requestError) => setError(factoryErrorMessage(requestError)));
    }}>
      <label className="block"><span className="label">Reason</span><textarea className="input-field min-h-24" required value={reason} onChange={(event) => setReason(event.target.value)} /></label>
      {action === 'cancel' && canOverride && <label className="block"><span className="label">Management override reason</span><textarea className="input-field min-h-20" required value={overrideReason} onChange={(event) => setOverrideReason(event.target.value)} /></label>}
      {error && <p role="alert" className="text-sm text-error">{error}</p>}
      <div className="flex justify-end gap-2"><button type="button" className="btn-secondary min-h-11" onClick={onClose} disabled={busy}>Back</button><button type="submit" className="btn-primary min-h-11" disabled={busy}>{busy ? 'Saving...' : action === 'cancel' ? 'Confirm cancellation' : action === 'hold' ? 'Place on hold' : 'Resume PO'}</button></div>
    </form>
  );
}

export default function FactoryPOWorkspace() {
  const { roles } = useOutletContext();
  const isManagement = roles.includes('management') || roles.includes('factory_admin');
  const canManage = roles.includes('merchandiser') || roles.includes('factory_admin');
  const [section, setSection] = useState('orders');
  const [pos, setPos] = useState([]);
  const [buyers, setBuyers] = useState([]);
  const [articles, setArticles] = useState([]);
  const [colours, setColours] = useState([]);
  const [sizeSets, setSizeSets] = useState([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState(null);
  const [modal, setModal] = useState(null);
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [detail, setDetail] = useState(null);
  const idempotent = useIdempotentSubmit();

  const loadReferences = useCallback(async () => {
    try {
      const [buyerResult, articleResult, colourResult, sizeResult] = await Promise.all([
        factoryMasterApi.buyers.list({ page: 1, limit: 100 }),
        factoryMasterApi.articles.list({ page: 1, limit: 100 }),
        factoryMasterApi.masters.list('colour', { page: 1, limit: 100 }),
        factoryMasterApi.masters.list('size_set', { page: 1, limit: 100 }),
      ]);
      setBuyers(buyerResult.items);
      setArticles(articleResult.items);
      setColours(colourResult.items);
      setSizeSets(sizeResult.items);
    } catch (requestError) {
      setError(factoryErrorMessage(requestError));
    }
  }, []);

  const loadRows = useCallback(async (nextPage = 1) => {
    setLoading(true);
    setError('');
    try {
      const result = await factoryApi.get('/v1/factory/pos', { params: { page: nextPage, limit: PAGE_SIZE, search, status: section === 'approvals' ? undefined : status || undefined } }).then(({ data }) => data);
      setPos(result.pos);
      setTotal(result.total);
      setPage(nextPage);
    } catch (requestError) {
      setError(factoryErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, [search, status, section]);

  useEffect(() => { loadReferences(); }, [loadReferences]);
  useEffect(() => {
    const timer = setTimeout(() => loadRows(1), 250);
    return () => clearTimeout(timer);
  }, [loadRows]);

  const openDetails = async (row, approvalMode = false) => {
    setError('');
    try {
      const result = await factoryApi.get(`/v1/factory/pos/${row._id}/tracking`).then(({ data }) => data);
      setSelected(result.po);
      setDetail({ ...result, approvalMode });
    } catch (requestError) {
      setError(factoryErrorMessage(requestError));
    }
  };

  const closeDetails = () => { setSelected(null); setDetail(null); };
  const reloadLatestPO = () => {
    setModal(null);
    loadRows(page);
    if (selected) openDetails(selected, detail?.approvalMode);
  };
  const openCreate = () => { idempotent.open(); setConflict(false); setModal({ type: 'create' }); };
  const openDraftEdit = () => { idempotent.open(); setConflict(false); setModal({ type: 'draft' }); };
  const openAmend = () => { idempotent.open(); setConflict(false); setModal({ type: 'amend' }); };

  const savePO = async (payload) => {
    setBusy(true);
    setError('');
    setConflict(false);
    try {
      const saved = await idempotent.submit((key) => modal.type === 'create'
        ? factoryApi.post('/v1/factory/pos', payload, { headers: { 'Idempotency-Key': key } }).then(({ data }) => data.po)
        : factoryApi.post(`/v1/factory/pos/${selected._id}/${modal.type}`, payload, { headers: { 'Idempotency-Key': key } }).then(({ data }) => data.po));
      setModal(null);
      await loadRows(modal.type === 'create' ? 1 : page);
      await openDetails(saved);
    } catch (requestError) {
      setConflict(requestError?.response?.status === 409 && requestError?.response?.data?.code === 'VERSION_CONFLICT');
      throw requestError;
    } finally {
      setBusy(false);
    }
  };

  const runAction = async (action, payload = {}) => {
    setBusy(true);
    setError('');
    try {
      if (action === 'confirm') await factoryApi.post(`/v1/factory/pos/${selected._id}/confirm`);
      else if (action === 'hold') await factoryApi.post(`/v1/factory/pos/${selected._id}/hold`, payload);
      else if (action === 'resume') await factoryApi.post(`/v1/factory/pos/${selected._id}/resume`, payload);
      else await factoryApi.post(`/v1/factory/pos/${selected._id}/cancel`, payload);
      setModal(null);
      await loadRows(page);
      await openDetails(selected, detail?.approvalMode);
    } catch (requestError) {
      setError(factoryErrorMessage(requestError));
      throw requestError;
    } finally {
      setBusy(false);
    }
  };

  const columns = useMemo(() => [
    { key: 'po_number', header: 'Factory PO' },
    { key: 'buyer_po_no', header: 'Buyer PO' },
    { key: 'buyer_id', header: 'Buyer', render: (buyer) => buyer?.name || buyer?.code || '—' },
    { key: 'delivery_date', header: 'Delivery' },
    { key: 'total_quantity', header: 'Pieces' },
    { key: 'total_value_paise', header: 'PO value', render: money },
    { key: 'status', header: 'Status', render: (value) => <StatusBadge status={value} /> },
  ], []);

  return (
    <section>
      <header className="page-header">
        <div><h1 className="page-title">{section === 'approvals' ? 'Management approval inbox' : 'Buyer purchase orders'}</h1><p className="text-sm text-text-secondary">{section === 'approvals' ? 'Review PO confirmation, amendments, and overrides here.' : 'Server-paginated · totals and eligibility calculated by the API'}</p></div>
        {canManage && section === 'orders' && <button type="button" className="btn-primary min-h-11" onClick={openCreate}><Plus size={16} /> Create PO</button>}
      </header>
      <div className="mb-4 flex gap-2">
        <button type="button" className={`min-h-11 rounded-lg px-3 text-sm ${section === 'orders' ? 'bg-accent text-black' : 'border border-border text-text-secondary'}`} onClick={() => setSection('orders')}>Buyer POs</button>
        {isManagement && <button type="button" className={`min-h-11 rounded-lg px-3 text-sm ${section === 'approvals' ? 'bg-accent text-black' : 'border border-border text-text-secondary'}`} onClick={() => setSection('approvals')}>Approvals</button>}
      </div>
      <div className="card mb-4 flex flex-col gap-3 sm:flex-row">
        <label className="relative flex-1"><Search size={16} className="absolute left-3 top-3 text-text-muted" /><input className="input-field pl-9" aria-label="Search Buyer POs" placeholder="Search factory or buyer PO" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
        {section === 'orders' && <select className="input-field min-h-11 sm:w-56" aria-label="Filter by status" value={status} onChange={(event) => setStatus(event.target.value)}><option value="">All statuses</option>{['DRAFT', 'CONFIRMED', 'IN_PRODUCTION', 'PARTIALLY_DISPATCHED', 'COMPLETED', 'CLOSED', 'ON_HOLD', 'CANCELLED'].map((value) => <option key={value}>{value}</option>)}</select>}
      </div>
      {error && <p role="alert" className="mb-3 text-sm text-error">{error}</p>}
      <DataTable columns={[
        ...columns,
        { key: '_actions', header: 'Actions', render: (_, row) => <button type="button" className="btn-secondary min-h-11" onClick={(event) => { event.stopPropagation(); openDetails(row, section === 'approvals'); }}>Open</button> },
      ]} data={pos} loading={loading} emptyMsg={section === 'approvals' ? 'No POs are waiting for review.' : 'No Buyer POs match the current filters.'} onRowClick={(row) => openDetails(row, section === 'approvals')} />
      <Pagination page={page} total={total} limit={PAGE_SIZE} onChange={(nextPage) => loadRows(nextPage)} />

      {modal?.type === 'create' && <Modal open onClose={() => !busy && setModal(null)} title="Create Buyer PO" size="full"><POForm buyers={buyers} articles={articles} colours={colours} sizeSets={sizeSets} onSave={savePO} onClose={() => setModal(null)} onReload={reloadLatestPO} busy={busy || idempotent.pending} conflict={conflict} /></Modal>}
      {(modal?.type === 'draft' || modal?.type === 'amend') && selected && <Modal open onClose={() => !busy && setModal(null)} title={`${modal.type === 'draft' ? 'Edit draft' : 'Amend'} ${selected.po_number}`} size="full"><POForm mode={modal.type} initial={selected} buyers={buyers} articles={articles} colours={colours} sizeSets={sizeSets} onSave={savePO} onClose={() => setModal(null)} onReload={reloadLatestPO} busy={busy || idempotent.pending} conflict={conflict} /></Modal>}
      {modal?.type === 'transition' && <Modal open onClose={() => !busy && setModal(null)} title={`${modal.action === 'cancel' ? 'Cancel' : modal.action === 'hold' ? 'Hold' : 'Resume'} Buyer PO`}><TransitionForm action={modal.action} busy={busy} canOverride={modal.action === 'cancel' && isManagement} onClose={() => setModal(null)} onSubmit={(payload) => runAction(modal.action, payload)} /></Modal>}

      {selected && detail && (
        <div className="fixed inset-0 z-40 flex justify-end bg-black/60" role="dialog" aria-modal="true" aria-label={`Buyer PO ${selected.po_number}`}>
          <button type="button" className="absolute inset-0 cursor-default" aria-label="Close Buyer PO detail" onClick={closeDetails} />
          <aside className="relative z-10 flex h-full w-full max-w-3xl flex-col overflow-y-auto border-l border-border bg-card p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div><h2 className="text-xl font-semibold text-text-primary">{selected.po_number}</h2><p className="text-sm text-text-secondary">{selected.buyer_id?.name} · buyer PO {selected.buyer_po_no}</p></div>
              <button type="button" className="btn-secondary min-h-11" onClick={closeDetails}>Close</button>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-3"><StatusBadge status={selected.status} /><span className="text-sm text-text-secondary">{selected.total_quantity} pieces · {money(selected.total_value_paise)}</span><span className="text-sm text-text-secondary">Delivery {selected.delivery_date}</span></div>
            {error && <p role="alert" className="mt-3 text-sm text-error">{error}</p>}
            <div className="my-4 flex flex-wrap gap-2 border-b border-border pb-3">
              {detail.approvalMode && isManagement && selected.status === 'DRAFT' && <button type="button" className="btn-primary min-h-11" disabled={busy} onClick={() => runAction('confirm')}>Confirm PO</button>}
              {canManage && !detail.approvalMode && selected.status === 'DRAFT' && <button type="button" className="btn-secondary min-h-11" onClick={openDraftEdit}>Edit draft</button>}
              {detail.approvalMode && isManagement && !['CANCELLED', 'COMPLETED', 'CLOSED'].includes(selected.status) && <button type="button" className="btn-secondary min-h-11" onClick={openAmend}>Review amendment</button>}
              {detail.approvalMode && isManagement && !['CANCELLED', 'COMPLETED', 'CLOSED'].includes(selected.status) && <button type="button" className="btn-secondary min-h-11 text-error" onClick={() => setModal({ type: 'transition', action: 'cancel' })}>Override / cancel</button>}
              {canManage && !detail.approvalMode && selected.status !== 'ON_HOLD' && !['CANCELLED', 'COMPLETED', 'CLOSED'].includes(selected.status) && <button type="button" className="btn-secondary min-h-11" onClick={() => setModal({ type: 'transition', action: 'hold' })}>Hold</button>}
              {canManage && !detail.approvalMode && selected.status === 'ON_HOLD' && <button type="button" className="btn-secondary min-h-11" onClick={() => setModal({ type: 'transition', action: 'resume' })}>Resume</button>}
              {canManage && !detail.approvalMode && !['CANCELLED', 'COMPLETED', 'CLOSED'].includes(selected.status) && <button type="button" className="btn-secondary min-h-11 text-error" onClick={() => setModal({ type: 'transition', action: 'cancel' })}>Cancel PO</button>}
            </div>
            <section className="space-y-3">
              <h3 className="font-semibold text-text-primary">Colour × size order and server totals</h3>
              {selected.lines.map((line) => (
                <div key={line._id} className="rounded-lg border border-border p-3">
                  <div className="flex flex-wrap justify-between gap-2"><strong className="text-text-primary">{line.article_id?.article_no || line.article_id}</strong><span className="text-sm text-text-secondary">{line.ordered_quantity} pcs · {money(line.line_total_paise)}</span></div>
                  <p className="mt-1 text-xs text-text-secondary">Rate {money(line.rate_per_piece_paise)} · {line.description}</p>
                  <div className="mt-2 overflow-x-auto"><table className="table-base"><thead><tr><th>Colour</th><th>Size</th><th>Quantity</th></tr></thead><tbody>{line.matrix.map((cell, index) => <tr key={`${cell.colour}-${cell.size}-${index}`}><td>{cell.colour}</td><td>{cell.size}</td><td>{cell.quantity}</td></tr>)}</tbody></table></div>
                </div>
              ))}
            </section>
            <section className="mt-5">
              <h3 className="font-semibold text-text-primary">Stage funnel</h3>
              <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">{(detail.stages || []).map((stage) => <div key={stage._id} className="rounded-lg border border-border p-3 text-sm"><p className="font-medium text-text-primary">{stage.colour} / {stage.size}</p><p className="text-text-secondary">Ordered {stage.ordered} · Cut {stage.cut_ok} · Stitch {stage.stitch_ok} · QC {stage.qc_pass} · Packed {stage.packed} · Dispatched {stage.dispatched}</p></div>)}</div>
            </section>
            <section className="mt-5">
              <h3 className="font-semibold text-text-primary">Planned vs actual milestones</h3>
              <div className="mt-2 overflow-x-auto"><table className="table-base"><thead><tr><th>Milestone</th><th>Planned</th><th>Actual</th><th>Status</th></tr></thead><tbody>{Object.entries(selected.planned_milestones || {}).map(([milestone, planned]) => {
                const actual = detail.actuals?.[milestone];
                return <tr key={milestone}><td>{milestone.replaceAll('_', ' ')}</td><td>{planned}</td><td>{actual ? new Date(actual).toLocaleDateString() : '—'}</td><td>{actual ? new Date(actual).toISOString().slice(0, 10) <= planned ? 'On time' : 'Delayed' : new Date(`${planned}T23:59:59`) < new Date() ? 'Delayed' : 'Pending'}</td></tr>;
              })}</tbody></table></div>
            </section>
            {selected.revisions?.length > 0 && <section className="mt-5"><h3 className="font-semibold text-text-primary">Revision history and diff</h3><div className="mt-2 space-y-2">{selected.revisions.map((revision, index) => {
              const after = selected.revisions[index + 1]?.snapshot || selected;
              const quantityDelta = Number(after.total_quantity || 0) - Number(revision.snapshot?.total_quantity || 0);
              const valueDelta = Number(after.total_value_paise || 0) - Number(revision.snapshot?.total_value_paise || 0);
              return <div key={revision.revision} className="rounded-lg border border-border p-3 text-sm"><p className="font-medium text-text-primary">Revision {revision.revision} · {revision.reason}</p><p className="text-text-secondary">Before: {revision.snapshot?.total_quantity || 0} pcs · {money(revision.snapshot?.total_value_paise)}</p><p className="text-text-secondary">Change: {quantityDelta >= 0 ? '+' : ''}{quantityDelta} pcs · {valueDelta >= 0 ? '+' : ''}{money(Math.abs(valueDelta))} {valueDelta < 0 ? 'decrease' : 'increase'}</p></div>;
            })}</div></section>}
            <section className="mt-5"><h3 className="font-semibold text-text-primary">History</h3><div className="mt-2 space-y-2">{(detail.history || []).map((entry) => <div key={entry._id} className="rounded-lg border border-border p-3 text-sm"><p className="font-medium text-text-primary">{entry.action}</p><p className="text-text-secondary">{new Date(entry.createdAt).toLocaleString()} {entry.reason ? `· ${entry.reason}` : ''}</p></div>)}</div></section>
          </aside>
        </div>
      )}
    </section>
  );
}
