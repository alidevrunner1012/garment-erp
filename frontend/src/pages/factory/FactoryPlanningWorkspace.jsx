import { useCallback, useEffect, useMemo, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import DataTable from '../../components/common/DataTable';
import Modal from '../../components/common/Modal';
import Pagination from '../../components/common/Pagination';
import StatusBadge from '../../components/factory/StatusBadge';
import useIdempotentSubmit from '../../components/factory/useIdempotentSubmit';
import { factoryErrorMessage } from '../../components/factory/errorMessages';
import { factoryMasterApi } from '../../services/factoryApi';
import factoryApi from '../../services/factoryApi';

const PAGE_SIZE = 20;
const masterTitle = (row) => row?.name || row?.code || '';
const sizesFor = (set) => {
  const sizes = set?.config?.sizes || set?.config?.size_list || [];
  return Array.isArray(sizes) ? sizes.map(String) : [];
};

function BomForm({ articles, fabricQualities, accessories, sizeSets, onSave, onClose, busy }) {
  const [articleId, setArticleId] = useState('');
  const [version, setVersion] = useState(1);
  const [fabric, setFabric] = useState([]);
  const [accessoryRows, setAccessoryRows] = useState([]);
  const [error, setError] = useState('');

  const updateFabric = (index, update) => setFabric((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, ...update } : row));
  const updateAccessory = (index, update) => setAccessoryRows((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, ...update } : row));

  return (
    <form className="space-y-4" onSubmit={(event) => {
      event.preventDefault();
      const payload = {
        article_id: articleId,
        version: Number(version),
        fabric_consumption: fabric.map((row) => ({
          fabric_quality_id: row.fabric_quality_id,
          wastage_percent: Number(row.wastage_percent || 0),
          consumption_by_size: row.sizes.map((size) => ({ size, quantity_base: Number(row.quantities[size] || 0) })),
        })),
        accessories: accessoryRows.map((row) => ({ accessory_item_id: row.accessory_item_id, quantity_per_piece_base: Number(row.quantity_per_piece_base) })),
      };
      if (!payload.article_id || !Number.isSafeInteger(payload.version) || payload.version < 1) return setError('Choose an article and a positive BOM version.');
      if (payload.fabric_consumption.some((row) => !row.fabric_quality_id || !row.consumption_by_size.length || row.consumption_by_size.some((entry) => !Number.isFinite(entry.quantity_base) || entry.quantity_base <= 0))) {
        return setError('Each fabric entry needs a quality and positive base-unit consumption for its sizes.');
      }
      if (payload.accessories.some((row) => !row.accessory_item_id || !Number.isFinite(row.quantity_per_piece_base) || row.quantity_per_piece_base <= 0)) {
        return setError('Each accessory entry needs an item and positive base-unit consumption.');
      }
      onSave(payload).catch((requestError) => setError(factoryErrorMessage(requestError)));
    }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <label><span className="label">Article</span><select className="input-field" required value={articleId} onChange={(event) => setArticleId(event.target.value)}><option value="">Select article</option>{articles.map((article) => <option key={article._id} value={article._id}>{article.article_no} · {article.description}</option>)}</select></label>
        <label><span className="label">Version</span><input className="input-field" type="number" min="1" step="1" required value={version} onChange={(event) => setVersion(event.target.value)} /></label>
      </div>
      <section className="space-y-3 rounded-xl border border-border p-3">
        <div className="flex items-center justify-between gap-2"><h3 className="font-semibold text-text-primary">Fabric consumption (base units)</h3><button type="button" className="btn-secondary min-h-11" onClick={() => setFabric((current) => [...current, { fabric_quality_id: '', wastage_percent: '', sizes: [], quantities: {} }])}>Add fabric</button></div>
        {fabric.map((row, index) => (
          <div key={index} className="space-y-3 rounded-lg bg-elevated p-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <label><span className="label">Fabric quality</span><select className="input-field" value={row.fabric_quality_id} onChange={(event) => updateFabric(index, { fabric_quality_id: event.target.value })}><option value="">Select quality</option>{fabricQualities.map((item) => <option key={item._id} value={item._id}>{item.code} · {masterTitle(item)}</option>)}</select></label>
              <label><span className="label">Wastage (%)</span><input className="input-field" type="number" min="0" max="100" step="0.01" value={row.wastage_percent} onChange={(event) => updateFabric(index, { wastage_percent: event.target.value })} /></label>
              <label className="sm:col-span-2"><span className="label">Size set</span><select className="input-field" value={row.size_set_id || ''} onChange={(event) => {
                  const sizes = sizesFor(sizeSets.find((set) => set._id === event.target.value));
                  updateFabric(index, { size_set_id: event.target.value, sizes, quantities: Object.fromEntries(sizes.map((size) => [size, row.quantities[size] || ''])) });
              }}><option value="">Choose to load configured sizes</option>{sizeSets.map((set) => <option key={set._id} value={set._id}>{set.code} · {masterTitle(set)}</option>)}</select></label>
            </div>
            {row.sizes.length > 0 && <div className="grid gap-2 sm:grid-cols-3">{row.sizes.map((size) => <label key={size}><span className="label">{size} consumption (base units)</span><input className="input-field" type="number" min="0" step="any" value={row.quantities[size] ?? ''} onChange={(event) => updateFabric(index, { quantities: { ...row.quantities, [size]: event.target.value } })} /></label>)}</div>}
            <button type="button" className="btn-ghost min-h-11 text-error" onClick={() => setFabric((current) => current.filter((_, rowIndex) => rowIndex !== index))}>Remove fabric row</button>
          </div>
        ))}
      </section>
      <section className="space-y-3 rounded-xl border border-border p-3">
        <div className="flex items-center justify-between gap-2"><h3 className="font-semibold text-text-primary">Accessories (base units per piece)</h3><button type="button" className="btn-secondary min-h-11" onClick={() => setAccessoryRows((current) => [...current, { accessory_item_id: '', quantity_per_piece_base: '' }])}>Add accessory</button></div>
        {accessoryRows.map((row, index) => <div key={index} className="grid items-end gap-3 sm:grid-cols-3">
          <label className="sm:col-span-2"><span className="label">Accessory item</span><select className="input-field" value={row.accessory_item_id} onChange={(event) => updateAccessory(index, { accessory_item_id: event.target.value })}><option value="">Select item</option>{accessories.map((item) => <option key={item._id} value={item._id}>{item.code} · {masterTitle(item)}</option>)}</select></label>
          <label><span className="label">Qty per piece</span><input className="input-field" type="number" min="0" step="any" value={row.quantity_per_piece_base} onChange={(event) => updateAccessory(index, { quantity_per_piece_base: event.target.value })} /></label>
          <button type="button" className="btn-ghost min-h-11 text-error sm:col-span-3" onClick={() => setAccessoryRows((current) => current.filter((_, rowIndex) => rowIndex !== index))}>Remove accessory row</button>
        </div>)}
      </section>
      {error && <p role="alert" className="text-sm text-error">{error}</p>}
      <div className="flex justify-end gap-2 border-t border-border pt-3"><button type="button" className="btn-secondary min-h-11" onClick={onClose} disabled={busy}>Cancel</button><button type="submit" className="btn-primary min-h-11" disabled={busy}>{busy ? 'Saving...' : 'Create BOM version'}</button></div>
    </form>
  );
}

export default function FactoryPlanningWorkspace() {
  const { roles } = useOutletContext();
  const canManage = roles.includes('merchandiser') || roles.includes('factory_admin');
  const [section, setSection] = useState('boms');
  const [articles, setArticles] = useState([]);
  const [fabricQualities, setFabricQualities] = useState([]);
  const [accessories, setAccessories] = useState([]);
  const [sizeSets, setSizeSets] = useState([]);
  const [pos, setPos] = useState([]);
  const [boms, setBoms] = useState([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [selectedBom, setSelectedBom] = useState(null);
  const [bomHistory, setBomHistory] = useState([]);
  const [poId, setPoId] = useState('');
  const [requirements, setRequirements] = useState(null);
  const [plan, setPlan] = useState(null);
  const [planTracking, setPlanTracking] = useState(null);
  const [deadlines, setDeadlines] = useState({ delayed: [], upcoming: [] });
  const idempotent = useIdempotentSubmit();

  const loadReferences = useCallback(async () => {
    try {
      const [articleResult, fabricResult, accessoryResult, sizeResult, poResult] = await Promise.all([
        factoryMasterApi.articles.list({ page: 1, limit: 100 }),
        factoryMasterApi.masters.list('fabric_quality', { page: 1, limit: 100 }),
        factoryMasterApi.masters.list('accessory', { page: 1, limit: 100 }),
        factoryMasterApi.masters.list('size_set', { page: 1, limit: 100 }),
        factoryApi.get('/v1/factory/pos', { params: { page: 1, limit: 100 } }).then(({ data }) => data),
      ]);
      setArticles(articleResult.items);
      setFabricQualities(fabricResult.items);
      setAccessories(accessoryResult.items);
      setSizeSets(sizeResult.items);
      setPos(poResult.pos);
      if (poResult.pos[0]) setPoId(poResult.pos[0]._id);
    } catch (requestError) {
      setError(factoryErrorMessage(requestError));
    }
  }, []);

  const loadBoms = useCallback(async (nextPage = 1) => {
    setLoading(true);
    setError('');
    try {
      const result = await factoryMasterApi.planning.listBoms({ page: nextPage, limit: PAGE_SIZE, search });
      setBoms(result.boms);
      setTotal(result.total);
      setPage(nextPage);
    } catch (requestError) {
      setError(factoryErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => { loadReferences(); }, [loadReferences]);
  useEffect(() => {
    const timer = setTimeout(() => loadBoms(1), 250);
    return () => clearTimeout(timer);
  }, [loadBoms]);

  const openBom = async (bom) => {
    setSelectedBom(bom);
    setBomHistory([]);
    setError('');
    try {
      const result = await factoryMasterApi.planning.bomHistory(bom._id, { page: 1, limit: 50 });
      setBomHistory(result.items);
    } catch (requestError) {
      setError(factoryErrorMessage(requestError));
    }
  };

  const createBom = async (payload) => {
    setSaving(true);
    setError('');
    try {
      await idempotent.submit((key) => factoryMasterApi.planning.createBom(payload, key));
      setModalOpen(false);
      await loadBoms(1);
    } finally {
      setSaving(false);
    }
  };

  const loadRequirements = async () => {
    if (!poId) return;
    setError('');
    try { setRequirements(await factoryMasterApi.planning.requirements(poId)); }
    catch (requestError) { setError(factoryErrorMessage(requestError)); }
  };

  const savePlan = async () => {
    if (!poId) return;
    setError('');
    setSaving(true);
    try {
      const result = await factoryMasterApi.planning.buildPlan({ po_id: poId });
      setPlan(result.plan);
      setPlanTracking(await factoryApi.get(`/v1/factory/pos/${poId}/tracking`).then(({ data }) => data));
    } catch (requestError) {
      setError(factoryErrorMessage(requestError));
    } finally {
      setSaving(false);
    }
  };

  const loadPlanTracking = useCallback(async () => {
    if (!poId) return;
    try {
      const tracking = await factoryApi.get(`/v1/factory/pos/${poId}/tracking`).then(({ data }) => data);
      setPlanTracking(tracking);
      setPlan(tracking.po?.planned_milestones || null);
    } catch (requestError) {
      setError(factoryErrorMessage(requestError));
    }
  }, [poId]);

  const loadDeadlines = useCallback(async () => {
    try { setDeadlines(await factoryApi.get('/v1/factory/planning/deadline-widgets').then(({ data }) => data)); }
    catch (requestError) { setError(factoryErrorMessage(requestError)); }
  }, []);
  useEffect(() => { if (section === 'planning') loadDeadlines(); }, [section, loadDeadlines]);
  useEffect(() => { if (section === 'planning') loadPlanTracking(); }, [section, loadPlanTracking]);

  const bomColumns = useMemo(() => [
    { key: 'article_id', header: 'Article', render: (article) => `${article?.article_no || ''} · ${article?.description || ''}` },
    { key: 'version', header: 'Version' },
    { key: 'fabric_consumption', header: 'Fabric lines', render: (items) => items?.length || 0 },
    { key: 'accessories', header: 'Accessory lines', render: (items) => items?.length || 0 },
    { key: 'createdAt', header: 'Created', render: (value) => value ? new Date(value).toLocaleDateString() : '—' },
    { key: '_actions', header: 'Actions', render: (_, bom) => <button type="button" className="btn-secondary min-h-11" onClick={(event) => { event.stopPropagation(); openBom(bom); }}>Details / history</button> },
  ], []);

  const labelFor = (id, rows) => {
    const item = rows.find((row) => row._id === id);
    return item ? `${item.code} · ${masterTitle(item)}` : id;
  };

  return (
    <section>
      <header className="page-header">
        <div><h1 className="page-title">BOM and planning</h1><p className="text-sm text-text-secondary">Versioned consumption, stock shortfalls, and planned vs actual milestones</p></div>
        {section === 'boms' && canManage && <button type="button" className="btn-primary min-h-11" onClick={() => { idempotent.open(); setModalOpen(true); }}>Create BOM version</button>}
      </header>
      <div className="mb-4 flex gap-2">
        {[['boms', 'BOMs'], ['requirements', 'Requirement calculator'], ['planning', 'T&A plan']].map(([value, title]) => <button type="button" key={value} className={`min-h-11 rounded-lg px-3 text-sm ${section === value ? 'bg-accent text-black' : 'border border-border text-text-secondary'}`} onClick={() => setSection(value)}>{title}</button>)}
      </div>
      {error && <p role="alert" className="mb-3 text-sm text-error">{error}</p>}

      {section === 'boms' && <>
        <div className="card mb-4"><label className="block"><span className="label">Search article number or description</span><input className="input-field" value={search} onChange={(event) => setSearch(event.target.value)} /></label></div>
        <DataTable columns={bomColumns} data={boms} loading={loading} emptyMsg="No BOM versions found." onRowClick={openBom} />
        <Pagination page={page} total={total} limit={PAGE_SIZE} onChange={(nextPage) => loadBoms(nextPage)} />
      </>}

      {section === 'requirements' && <>
        <div className="card mb-4 flex flex-wrap items-end gap-3">
          <label className="min-w-64 flex-1"><span className="label">Buyer PO</span><select className="input-field" value={poId} onChange={(event) => { setPoId(event.target.value); setRequirements(null); }}><option value="">Select PO</option>{pos.map((po) => <option key={po._id} value={po._id}>{po.po_number} · {po.buyer_po_no} · {po.status}</option>)}</select></label>
          <button type="button" className="btn-primary min-h-11" disabled={!poId} onClick={loadRequirements}>Calculate requirements</button>
        </div>
        {requirements && <>
          <div className="mb-4 grid gap-3 md:grid-cols-2">
            {[['Fabric requirements', requirements.fabric, fabricQualities], ['Accessory requirements', requirements.accessories, accessories]].map(([title, rows, masters]) => <section key={title} className="card"><h2 className="font-semibold text-text-primary">{title} · base units</h2><div className="mt-3 space-y-2">{Object.entries(rows || {}).map(([id, quantity]) => <div key={id} className="flex justify-between gap-3 text-sm"><span>{labelFor(id, masters)}</span><strong>{quantity}</strong></div>)}</div></section>)}
          </div>
            <section className="card"><h2 className="font-semibold text-text-primary">Required vs available stock</h2>{(() => {
              const rows = [
                ...Object.entries(requirements.fabric || {}).map(([itemId, required]) => ({ itemId, type: 'fabric', required })),
                ...Object.entries(requirements.accessories || {}).map(([itemId, required]) => ({ itemId, type: 'accessory', required })),
              ];
              return rows.length ? <div className="mt-3 overflow-x-auto"><table className="table-base"><thead><tr><th>Type</th><th>Item</th><th>Required</th><th>Available</th><th>Shortfall</th></tr></thead><tbody>{rows.map((row) => {
                const available = requirements.available?.[row.itemId] || 0;
                const shortfall = Math.max(0, row.required - available);
                return <tr key={`${row.type}-${row.itemId}`}><td>{row.type}</td><td>{labelFor(row.itemId, row.type === 'fabric' ? fabricQualities : accessories)}</td><td>{row.required}</td><td>{available}</td><td className={shortfall ? 'text-error' : ''}>{shortfall}</td></tr>;
              })}</tbody></table></div> : <p className="mt-3 text-sm text-text-secondary">The PO has no BOM consumption configured.</p>;
            })()}<p className="mt-3 text-xs text-text-secondary">Supplier PO generation from shortfalls is not available in the current API.</p></section>
        </>}
      </>}

      {section === 'planning' && <>
        <div className="card mb-4 flex flex-wrap items-end gap-3">
          <label className="min-w-64 flex-1"><span className="label">Buyer PO</span><select className="input-field" value={poId} onChange={(event) => { setPoId(event.target.value); setPlan(null); setPlanTracking(null); }}><option value="">Select PO</option>{pos.map((po) => <option key={po._id} value={po._id}>{po.po_number} · {po.buyer_po_no} · delivery {po.delivery_date}</option>)}</select></label>
          {canManage && <button type="button" className="btn-primary min-h-11" disabled={!poId || saving} onClick={savePlan}>{saving ? 'Saving...' : 'Build and save T&A plan'}</button>}
        </div>
        {(plan || planTracking?.po?.planned_milestones) && <section className="card mb-4"><h2 className="font-semibold text-text-primary">Planned vs actual</h2><p className="mt-1 text-xs text-text-secondary">Material inward and lab actual dates are not currently linked to POs in the API.</p><div className="mt-3 overflow-x-auto"><table className="table-base"><thead><tr><th>Milestone</th><th>Planned</th><th>Actual</th><th>Flag</th></tr></thead><tbody>{Object.entries(plan || planTracking.po.planned_milestones).map(([milestone, date]) => {
          const actual = planTracking?.actuals?.[milestone];
          const notTracked = ['fabric_in', 'lab_approval'].includes(milestone);
          const delayed = actual ? new Date(actual).toISOString().slice(0, 10) > date : new Date(`${date}T23:59:59`) < new Date();
          return <tr key={milestone}><td>{milestone.replaceAll('_', ' ')}</td><td>{date}</td><td>{actual ? new Date(actual).toLocaleDateString() : notTracked ? 'Not recorded' : '—'}</td><td><StatusBadge status={actual ? delayed ? 'DELAYED' : 'ON_TIME' : notTracked ? 'NOT_TRACKED' : delayed ? 'DELAYED' : 'PENDING'} /></td></tr>;
        })}</tbody></table></div></section>}
        <section className="card"><div className="flex items-center justify-between"><h2 className="font-semibold text-text-primary">PO delivery flags</h2><button type="button" className="btn-secondary min-h-11" onClick={loadDeadlines}>Refresh</button></div><div className="mt-3 grid gap-4 md:grid-cols-2"><div><h3 className="text-sm font-medium text-text-primary">Delayed ({deadlines.delayed?.length || 0})</h3>{deadlines.delayed?.map((po) => <p key={po._id} className="mt-2 text-sm text-error">{po.po_number} · due {po.delivery_date}</p>)}</div><div><h3 className="text-sm font-medium text-text-primary">Upcoming ({deadlines.upcoming?.length || 0})</h3>{deadlines.upcoming?.map((po) => <p key={po._id} className="mt-2 text-sm text-text-secondary">{po.po_number} · due {po.delivery_date}</p>)}</div></div></section>
      </>}

      {modalOpen && <Modal open onClose={() => !saving && setModalOpen(false)} title="Create versioned BOM" size="full"><BomForm articles={articles} fabricQualities={fabricQualities} accessories={accessories} sizeSets={sizeSets} busy={saving || idempotent.pending} onClose={() => setModalOpen(false)} onSave={(payload) => createBom(payload)} /></Modal>}
      {selectedBom && <div className="fixed inset-0 z-40 flex justify-end bg-black/60" role="dialog" aria-modal="true" aria-label="BOM details">
        <button type="button" className="absolute inset-0" aria-label="Close BOM details" onClick={() => setSelectedBom(null)} />
        <aside className="relative z-10 h-full w-full max-w-2xl overflow-y-auto border-l border-border bg-card p-5">
          <div className="flex justify-between gap-3"><div><h2 className="text-lg font-semibold text-text-primary">BOM version {selectedBom.version}</h2><p className="text-sm text-text-secondary">{selectedBom.article_id?.article_no} · {selectedBom.article_id?.description}</p></div><button type="button" className="btn-secondary min-h-11" onClick={() => setSelectedBom(null)}>Close</button></div>
          <section className="mt-5"><h3 className="font-semibold text-text-primary">Fabric consumption</h3>{(selectedBom.fabric_consumption || []).map((row, index) => <div key={index} className="mt-2 rounded-lg border border-border p-3"><p>{labelFor(String(row.fabric_quality_id), fabricQualities)} · wastage {row.wastage_percent}%</p>{row.consumption_by_size?.map((entry) => <p key={entry.size} className="text-sm text-text-secondary">{entry.size}: {entry.quantity_base} base units</p>)}</div>)}</section>
          <section className="mt-5"><h3 className="font-semibold text-text-primary">Accessory consumption</h3>{(selectedBom.accessories || []).map((row, index) => <p key={index} className="mt-2 text-sm text-text-secondary">{labelFor(String(row.accessory_item_id), accessories)} · {row.quantity_per_piece_base} base units per piece</p>)}</section>
          <section className="mt-5"><h3 className="font-semibold text-text-primary">Audit history</h3>{bomHistory.map((entry) => <div key={entry._id} className="mt-2 rounded-lg border border-border p-3 text-sm"><p className="font-medium text-text-primary">{entry.action}</p><p className="text-text-secondary">{new Date(entry.createdAt).toLocaleString()}</p></div>)}</section>
        </aside>
      </div>}
    </section>
  );
}
