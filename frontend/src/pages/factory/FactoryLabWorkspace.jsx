import { useCallback, useEffect, useMemo, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import DataTable from '../../components/common/DataTable';
import Modal from '../../components/common/Modal';
import Pagination from '../../components/common/Pagination';
import StatusBadge from '../../components/factory/StatusBadge';
import QtyInput from '../../components/factory/QtyInput';
import useIdempotentSubmit from '../../components/factory/useIdempotentSubmit';
import { factoryErrorMessage } from '../../components/factory/errorMessages';
import { factoryMasterApi } from '../../services/factoryApi';

const PAGE_SIZE = 20;
const REPORT_FIELDS = [
  ['shrinkage_warp_percent', 'Shrinkage warp (%)'],
  ['shrinkage_weft_percent', 'Shrinkage weft (%)'],
  ['wash_fastness', 'Wash fastness'],
  ['rubbing_dry', 'Rubbing dry'],
  ['rubbing_wet', 'Rubbing wet'],
  ['perspiration', 'Perspiration'],
  ['light', 'Light fastness'],
  ['gsm_actual', 'Actual GSM'],
];
const toCm = (metres) => {
  const value = Number(metres);
  if (!Number.isFinite(value) || value <= 0 || !Number.isSafeInteger(Math.round(value * 100))) throw new Error('Sample quantity must be positive metres.');
  return Math.round(value * 100);
};
const dateText = (date) => date ? new Date(date).toLocaleString() : '—';

export default function FactoryLabWorkspace() {
  const { roles, user } = useOutletContext();
  const canEnter = roles.includes('lab_coordinator') || roles.includes('factory_admin');
  const canApprove = roles.includes('quality') || roles.includes('factory_admin');
  const allowed = canEnter || canApprove || roles.includes('management');
  const [labs, setLabs] = useState([]);
  const [lots, setLots] = useState([]);
  const [rolls, setRolls] = useState([]);
  const [articles, setArticles] = useState([]);
  const [selected, setSelected] = useState(null);
  const [drawerTab, setDrawerTab] = useState('details');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [sampleOpen, setSampleOpen] = useState(false);
  const [sampleForm, setSampleForm] = useState({ lot_id: '', roll_id: '', article_id: '', quantity_m: 20 });
  const [report, setReport] = useState({});
  const [decisionReason, setDecisionReason] = useState('');
  const [signedUrl, setSignedUrl] = useState('');
  const idempotent = useIdempotentSubmit();

  const loadReferences = useCallback(async () => {
    try {
      const [references, lotResult, rollResult] = await Promise.all([
        factoryMasterApi.materials.references(),
        factoryMasterApi.materials.lots({ page: 1, limit: 100 }),
        factoryMasterApi.materials.rolls({ page: 1, limit: 100 }),
      ]);
      setLots(lotResult.items);
      setRolls(rollResult.items);
      setArticles(references.articles);
    } catch (requestError) {
      setError(factoryErrorMessage(requestError));
    }
  }, []);

  const loadRows = useCallback(async (nextPage = 1) => {
    setLoading(true);
    setError('');
    try {
      const result = await factoryMasterApi.laboratory.list({
        page: nextPage,
        limit: PAGE_SIZE,
        search,
        status: statusFilter || undefined,
      });
      setLabs(result.labs);
      setTotal(result.total);
      setPage(nextPage);
    } catch (requestError) {
      setError(factoryErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter]);

  useEffect(() => { loadReferences(); }, [loadReferences]);
  useEffect(() => {
    const timer = setTimeout(() => loadRows(1), 200);
    return () => clearTimeout(timer);
  }, [loadRows]);

  useEffect(() => {
    if (!sampleForm.lot_id) return;
    factoryMasterApi.materials.rolls({ page: 1, limit: 100, lot_id: sampleForm.lot_id })
      .then((result) => setRolls(result.items))
      .catch((requestError) => setError(factoryErrorMessage(requestError)));
  }, [sampleForm.lot_id]);

  const visibleRolls = useMemo(() => rolls.filter((roll) => String(roll.lot_id?._id || roll.lot_id) === sampleForm.lot_id), [rolls, sampleForm.lot_id]);
  const openSampleForm = () => {
    setError('');
    setSampleForm({ lot_id: '', roll_id: '', article_id: articles[0]?._id || '', quantity_m: 20 });
    idempotent.open();
    setSampleOpen(true);
  };
  const requestSample = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const result = await idempotent.submit((key) => factoryMasterApi.laboratory.requestSample(
        sampleForm.lot_id,
        {
          roll_id: sampleForm.roll_id,
          article_id: sampleForm.article_id,
          lab_id: user._id,
          quantity_base: toCm(sampleForm.quantity_m),
        },
        key,
      ));
      setSampleOpen(false);
      setNotice(`Sample saved. Server lot balance: ${Number(result.lot.balance_base).toLocaleString()} cm (${(result.lot.balance_base / 100).toFixed(2)} m).`);
      await Promise.all([loadRows(1), loadReferences()]);
    } catch (requestError) {
      setError(factoryErrorMessage(requestError));
    } finally {
      setBusy(false);
    }
  };

  const openDetails = async (row) => {
    setError('');
    setSignedUrl('');
    setDecisionReason('');
    setDrawerTab('details');
    setReport({});
    try {
      const lab = await factoryMasterApi.laboratory.get(row._id);
      setSelected(lab);
      setReport(Object.fromEntries(REPORT_FIELDS.map(([key]) => [key, lab.report?.[key] ?? ''])));
    } catch (requestError) {
      setError(factoryErrorMessage(requestError));
    }
  };

  const reloadSelected = async () => {
    if (!selected) return;
    const [lab] = await Promise.all([
      factoryMasterApi.laboratory.get(selected._id),
      loadRows(page),
      loadReferences(),
    ]);
    setSelected(lab);
    setReport(Object.fromEntries(REPORT_FIELDS.map(([key]) => [key, lab.report?.[key] ?? ''])));
    setDecisionReason('');
    setSignedUrl('');
  };

  const transition = async (status, includeReport = false) => {
    setBusy(true);
    setError('');
    try {
      const payload = { status, reason: decisionReason.trim() };
      if (includeReport) payload.report = Object.fromEntries(Object.entries(report).map(([key, value]) => [key, Number(value)]));
      const lab = await factoryMasterApi.laboratory.transition(selected._id, payload);
      setSelected(lab);
      setNotice(`Lab status saved by the API: ${lab.status} · advisory ${lab.advisory}.`);
      await reloadSelected();
    } catch (requestError) {
      setError(factoryErrorMessage(requestError));
    } finally {
      setBusy(false);
    }
  };

  const uploadReport = async (event) => {
    const file = event.target.files?.[0];
    if (!file || !selected) return;
    setBusy(true);
    setError('');
    try {
      await factoryMasterApi.laboratory.uploadReport(selected._id, file);
      setNotice('PDF report uploaded to private Factory storage.');
      await reloadSelected();
    } catch (requestError) {
      setError(factoryErrorMessage(requestError));
    } finally {
      setBusy(false);
      event.target.value = '';
    }
  };

  const getSignedUrl = async () => {
    setError('');
    try {
      const result = await factoryMasterApi.laboratory.signedReportUrl(selected.file_id);
      setSignedUrl(result.url);
    } catch (requestError) {
      setError(factoryErrorMessage(requestError));
    }
  };

  const releaseBulk = async () => {
    if (!decisionReason.trim()) {
      setError('A reason is required to release fabric for bulk use.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await factoryMasterApi.laboratory.release(selected.lot_id._id, { reason: decisionReason.trim() });
      setNotice('Bulk fabric release recorded by Quality.');
      await reloadSelected();
    } catch (requestError) {
      setError(factoryErrorMessage(requestError));
    } finally {
      setBusy(false);
    }
  };

  const columns = useMemo(() => [
    { key: 'lot_id', header: 'Fabric lot', render: (lot) => lot?.lot_no || '—' },
    { key: 'roll_id', header: 'Roll', render: (roll) => roll?.roll_id || '—' },
    { key: 'article_id', header: 'Article', render: (article) => article?.article_no || String(article?._id || '—') },
    { key: 'sample_quantity_base', header: 'Sample', render: (value) => `${(Number(value || 0) / 100).toFixed(2)} m` },
    { key: 'status', header: 'Lab status', render: (value) => <StatusBadge status={value} /> },
    { key: 'advisory', header: 'Advisory', render: (value) => <StatusBadge status={value} /> },
    { key: 'updatedAt', header: 'Updated', render: dateText },
    { key: '_actions', header: 'History', render: (_, row) => <button className="btn-secondary min-h-11" type="button" onClick={(event) => { event.stopPropagation(); openDetails(row); }}>Details / history</button> },
  ], []);

  if (!allowed) return <section className="card"><h1 className="text-lg font-semibold text-text-primary">Laboratory or Quality access required</h1></section>;

  return (
    <section>
      <header className="page-header mb-4">
        <div><h1 className="page-title">Fabric lab workflow</h1><p className="text-sm text-text-secondary">Sample submission, report assessment, Quality approval, and explicit bulk release</p></div>
        {canEnter && <button className="btn-primary min-h-11" type="button" onClick={openSampleForm}>Request 20 m sample</button>}
      </header>
      {error && <p role="alert" className="mb-3 rounded-lg border border-error/30 bg-error/10 p-3 text-sm text-error">{error}</p>}
      {notice && <p role="status" className="mb-3 rounded-lg border border-success/30 bg-success/10 p-3 text-sm text-text-primary">{notice}</p>}
      <div className="card mb-4 flex flex-wrap items-end gap-3">
        <label className="min-w-64 flex-1"><span className="label">Search lot or status</span><input className="input-field min-h-11" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
        <label><span className="label">Status</span><select className="input-field min-h-11" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="">All statuses</option>{['SAMPLE_REQUESTED', 'SUBMITTED', 'REPORT_RECEIVED', 'QUALITY_REVIEW', 'APPROVED', 'REJECTED', 'RETEST'].map((status) => <option key={status} value={status}>{status.replaceAll('_', ' ')}</option>)}</select></label>
      </div>
      <DataTable columns={columns} data={labs} loading={loading} emptyMsg="No lab requests match the current filters." onRowClick={openDetails} />
      <Pagination page={page} total={total} limit={PAGE_SIZE} onChange={(nextPage) => loadRows(nextPage)} />

      {sampleOpen && <Modal open onClose={() => !busy && setSampleOpen(false)} title="Request 20 metre lab sample">
        <form className="space-y-3" onSubmit={requestSample}>
          <label className="block"><span className="label">Fabric lot</span><select className="input-field" required value={sampleForm.lot_id} onChange={(event) => setSampleForm({ ...sampleForm, lot_id: event.target.value, roll_id: '' })}><option value="">Select inward lot</option>{lots.map((lot) => <option key={lot._id} value={lot._id}>{lot.lot_no} · {lot.lab_status} · {(lot.balance_base / 100).toFixed(2)} m</option>)}</select></label>
          <label className="block"><span className="label">Roll</span><select className="input-field" required value={sampleForm.roll_id} onChange={(event) => setSampleForm({ ...sampleForm, roll_id: event.target.value })}><option value="">Select roll</option>{visibleRolls.map((roll) => <option key={roll._id} value={roll._id}>{roll.roll_id} · {(roll.balance_base / 100).toFixed(2)} m</option>)}</select></label>
          <label className="block"><span className="label">Article</span><select className="input-field" required value={sampleForm.article_id} onChange={(event) => setSampleForm({ ...sampleForm, article_id: event.target.value })}><option value="">Select article</option>{articles.map((article) => <option key={article._id} value={article._id}>{article.article_no} · {article.description}</option>)}</select></label>
          <QtyInput label="Sample length" value={sampleForm.quantity_m} onChange={(value) => setSampleForm({ ...sampleForm, quantity_m: value })} min={0.01} step={0.01} unit="m" />
          {error && <p role="alert" className="text-sm text-error">{error}</p>}
          <button className="btn-primary min-h-11 w-full" type="submit" disabled={busy || idempotent.pending}>{busy ? 'Saving...' : 'Record sample request'}</button>
        </form>
      </Modal>}

      {selected && <div className="fixed inset-0 z-40 flex justify-end bg-black/60" role="dialog" aria-modal="true" aria-label="Lab request details">
        <button className="absolute inset-0" aria-label="Close lab details" onClick={() => setSelected(null)} />
        <aside className="relative z-10 h-full w-full max-w-3xl overflow-y-auto border-l border-border bg-card p-5">
          <div className="flex items-start justify-between gap-3">
            <div><h2 className="text-lg font-semibold text-text-primary">{selected.lot_id?.lot_no || 'Lab request'}</h2><p className="text-sm text-text-secondary">{selected.roll_id?.roll_id} · {selected.article_id?.article_no} · {(selected.sample_quantity_base / 100).toFixed(2)} m</p></div>
            <button type="button" className="btn-secondary min-h-11" onClick={() => setSelected(null)}>Close</button>
          </div>
          <div className="my-4 flex gap-2 border-b border-border"><button type="button" className={`min-h-11 px-3 ${drawerTab === 'details' ? 'border-b-2 border-accent' : ''}`} onClick={() => setDrawerTab('details')}>Details</button><button type="button" className={`min-h-11 px-3 ${drawerTab === 'history' ? 'border-b-2 border-accent' : ''}`} onClick={() => setDrawerTab('history')}>Approval history</button></div>

          {drawerTab === 'details' ? <>
            <section className="card mb-4">
              <div className="flex flex-wrap gap-3"><StatusBadge status={selected.status} /><StatusBadge status={selected.advisory} /></div>
              <p className="mt-3 text-sm text-text-secondary">Bulk fabric: {selected.lot_id?.bulk_released ? 'released' : 'not released'} · lot balance {Number(selected.lot_id?.balance_base || 0).toLocaleString()} cm ({(Number(selected.lot_id?.balance_base || 0) / 100).toFixed(2)} m)</p>
              <p className="mt-2 text-sm text-text-secondary">Configured fabric-quality limits determine the advisory. Quality can approve only when all report values meet those limits.</p>
            </section>
            {selected.status === 'SUBMITTED' && canEnter && <section className="card mb-4 space-y-3">
              <h3 className="font-semibold text-text-primary">Enter external lab report</h3>
              <div className="grid gap-3 sm:grid-cols-2">{REPORT_FIELDS.map(([key, label]) => <label key={key}><span className="label">{label}</span><input className="input-field min-h-11" type="number" step="0.01" required value={report[key] ?? ''} onChange={(event) => setReport({ ...report, [key]: event.target.value })} /></label>)}</div>
              <label className="block"><span className="label">Report note</span><input className="input-field" value={decisionReason} onChange={(event) => setDecisionReason(event.target.value)} /></label>
              <button type="button" className="btn-primary min-h-11" disabled={busy} onClick={() => transition('REPORT_RECEIVED', true)}>Save report and calculate advisory</button>
            </section>}
            {selected.status === 'SAMPLE_REQUESTED' && canEnter && <button type="button" className="btn-primary min-h-11" disabled={busy} onClick={() => transition('SUBMITTED')}>Submit sample to external lab</button>}
            {selected.status === 'RETEST' && canEnter && <button type="button" className="btn-primary min-h-11" disabled={busy} onClick={() => transition('SUBMITTED')}>Submit retest</button>}
            {selected.status === 'REPORT_RECEIVED' && canApprove && <button type="button" className="btn-primary min-h-11" disabled={busy} onClick={() => transition('QUALITY_REVIEW')}>Start Quality review</button>}
            {selected.status === 'QUALITY_REVIEW' && canApprove && <section className="card mt-4 space-y-3">
              <h3 className="font-semibold text-text-primary">Quality decision</h3>
              <label className="block"><span className="label">Decision reason</span><input className="input-field" required value={decisionReason} onChange={(event) => setDecisionReason(event.target.value)} /></label>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="btn-primary min-h-11" disabled={busy || selected.advisory !== 'MEETS' || !decisionReason.trim()} onClick={() => transition('APPROVED')}>Approve</button>
                <button type="button" className="btn-secondary min-h-11" disabled={busy || !decisionReason.trim()} onClick={() => transition('REJECTED')}>Reject</button>
                <button type="button" className="btn-secondary min-h-11" disabled={busy || !decisionReason.trim()} onClick={() => transition('RETEST')}>Request retest</button>
              </div>
            </section>}

            {selected.report && <section className="card mt-4">
              <h3 className="font-semibold text-text-primary">Report values and configured limits</h3>
              <div className="mt-3 overflow-x-auto"><table className="table-base"><thead><tr><th>Metric</th><th>Actual</th><th>Acceptable range</th></tr></thead><tbody>{REPORT_FIELDS.map(([key, label]) => {
                const range = selected.lot_id?.fabric_quality_id?.config?.lab_limits?.[key];
                return <tr key={key}><td>{label}</td><td>{selected.report[key] ?? '—'}</td><td>{range ? `${range.min} – ${range.max}` : 'Not configured'}</td></tr>;
              })}</tbody></table></div>
            </section>}

            <section className="card mt-4 space-y-3">
              <h3 className="font-semibold text-text-primary">PDF report</h3>
              {canEnter && <label className="block"><span className="label">Upload signed report PDF</span><input className="input-field min-h-11" type="file" accept="application/pdf,.pdf" disabled={busy} onChange={uploadReport} /></label>}
              {selected.file_id && <button className="btn-secondary min-h-11" type="button" onClick={getSignedUrl}>Create secure view link</button>}
              {signedUrl && <a className="btn-ghost min-h-11" href={signedUrl} target="_blank" rel="noreferrer">View PDF (link expires in 5 minutes)</a>}
            </section>

            {selected.status === 'APPROVED' && !selected.lot_id?.bulk_released && canApprove && <section className="card mt-4 space-y-3">
              <h3 className="font-semibold text-text-primary">Explicit bulk release</h3>
              <label className="block"><span className="label">Release reason</span><input className="input-field" required value={decisionReason} onChange={(event) => setDecisionReason(event.target.value)} /></label>
              <button type="button" className="btn-primary min-h-11" disabled={busy || !decisionReason.trim()} onClick={releaseBulk}>Release lot for bulk use</button>
            </section>}
          </> : (
            <section className="space-y-3">{(selected.approval_history || []).map((entry, index) => <div key={`${entry.status}-${entry.createdAt}-${index}`} className="rounded-lg border border-border p-3"><div className="flex flex-wrap items-center justify-between gap-2"><strong className="text-text-primary">{entry.status}</strong><span className="text-xs text-text-secondary">{dateText(entry.createdAt)}</span></div>{entry.reason && <p className="mt-1 text-sm text-text-secondary">{entry.reason}</p>}</div>)}</section>
          )}
        </aside>
      </div>}
    </section>
  );
}
