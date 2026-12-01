import { useMemo, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { factoryMasterApi } from '../../services/factoryApi';
import ResourcePage from '../../components/factory/ResourcePage';
import { factoryErrorMessage } from '../../components/factory/errorMessages';

const MASTER_RESOURCES = [
  ['supplier', 'Suppliers'],
  ['unit', 'Units'],
  ['colour', 'Colours'],
  ['size_set', 'Size sets'],
  ['fabric_quality', 'Fabric qualities'],
  ['accessory', 'Accessory items'],
  ['stitching_line', 'Lines'],
  ['worker', 'Workers'],
  ['defect', 'Defect catalogue'],
  ['packing_template', 'Packing templates'],
  ['holiday', 'Holidays'],
];

const genericResource = (kind, title) => ({
  key: `master-${kind}`,
  title,
  singular: title.replace(/s$/, ''),
  canCreate: true,
  list: (params) => factoryMasterApi.masters.list(kind, params),
  create: (payload) => factoryMasterApi.masters.create(kind, payload),
  update: (row, payload) => factoryMasterApi.masters.update(kind, row._id, { ...payload, expected_version: row.__v }),
  archive: (row) => factoryMasterApi.masters.archive(kind, row._id, row.__v),
  history: async (row) => (await factoryMasterApi.history('FacFactoryMaster', row._id)).items,
  label: (row) => `${row.code} · ${row.name || title}`,
  canEdit: (row) => !row.is_deleted,
  columns: [
    { key: 'code', header: 'Code' },
    { key: 'name', header: 'Name' },
    { key: 'config', header: 'Configuration', render: (value) => Object.keys(value || {}).length ? JSON.stringify(value) : '—' },
    { key: 'updatedAt', header: 'Updated', render: (value) => value ? new Date(value).toLocaleDateString() : '—' },
  ],
  fields: [
    { name: 'code', label: 'Code', required: true },
    { name: 'name', label: 'Name' },
    { name: 'config', label: 'Configuration (JSON)', type: 'json', defaultValue: {} },
  ],
});

const buyerResource = {
  key: 'buyers',
  title: 'Buyers',
  singular: 'Buyer',
  canCreate: true,
  list: (params) => factoryMasterApi.buyers.list(params),
  create: (payload) => factoryMasterApi.buyers.create(payload),
  update: (row, payload) => factoryMasterApi.buyers.update(row._id, { ...payload, expected_version: row.__v }),
  archive: (row) => factoryMasterApi.buyers.archive(row._id, row.__v),
  history: async (row) => (await factoryMasterApi.history('FacBuyer', row._id)).items,
  label: (row) => `${row.code} · ${row.name}`,
  canEdit: (row) => !row.is_deleted,
  columns: [
    { key: 'code', header: 'Code' },
    { key: 'name', header: 'Name' },
    { key: 'gstin', header: 'GSTIN' },
    { key: 'credit_days', header: 'Credit days' },
  ],
  fields: [
    { name: 'code', label: 'Buyer code', required: true },
    { name: 'name', label: 'Buyer name', required: true },
    { name: 'gstin', label: 'GSTIN' },
    { name: 'credit_days', label: 'Credit days', type: 'number', min: 0, defaultValue: 0 },
    { name: 'default_packing_template_id', label: 'Default packing template ID' },
    { name: 'is_internal', label: 'Internal buyer', type: 'boolean', defaultValue: false },
  ],
};

const articleResource = {
  key: 'articles',
  title: 'Articles',
  singular: 'Article',
  canCreate: true,
  list: (params) => factoryMasterApi.articles.list(params),
  create: (payload) => factoryMasterApi.articles.create(payload),
  update: (row, payload) => factoryMasterApi.articles.update(row._id, { ...payload, expected_version: row.__v }),
  archive: (row) => factoryMasterApi.articles.archive(row._id, row.__v),
  history: async (row) => (await factoryMasterApi.history('FacArticle', row._id)).items,
  label: (row) => `${row.article_no} · ${row.description}`,
  canEdit: (row) => !row.is_deleted,
  columns: [
    { key: 'article_no', header: 'Article' },
    { key: 'description', header: 'Description' },
    { key: 'category', header: 'Category' },
    { key: 'unit', header: 'Unit' },
    { key: 'hsn', header: 'HSN' },
  ],
  fields: [
    { name: 'article_no', label: 'Article number', required: true },
    { name: 'description', label: 'Description', required: true },
    { name: 'hsn', label: 'HSN' },
    { name: 'category', label: 'Category', required: true },
    { name: 'unit', label: 'Unit', required: true },
    { name: 'warehouse_product_id', label: 'Linked warehouse product ID' },
  ],
};

const parseCsv = (text, kind) => {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (quoted && character === '"' && text[index + 1] === '"') {
      field += '"';
      index += 1;
    } else if (character === '"') {
      quoted = !quoted;
    } else if (character === ',' && !quoted) {
      row.push(field);
      field = '';
    } else if ((character === '\n' || character === '\r') && !quoted) {
      if (character === '\r' && text[index + 1] === '\n') index += 1;
      row.push(field);
      if (row.some((cell) => cell.trim())) rows.push(row);
      row = [];
      field = '';
    } else {
      field += character;
    }
  }
  if (quoted) throw new Error('CSV contains an unclosed quoted field.');
  row.push(field);
  if (row.some((cell) => cell.trim())) rows.push(row);
  if (rows.length < 2) throw new Error('CSV must include a header and at least one data row.');

  const headers = rows[0].map((header) => header.trim().toLowerCase());
  const requiredColumn = kind === 'articles' ? 'article_no' : 'code';
  if (!headers.includes(requiredColumn)) throw new Error(`CSV must include a ${requiredColumn} column.`);
  return rows.slice(1).map((cells) => {
    const source = Object.fromEntries(headers.map((header, index) => [header, cells[index] || '']));
    if (kind === 'buyers') {
      if (source.credit_days && !/^\d+$/.test(source.credit_days)) throw new Error(`Invalid credit_days for buyer ${source.code || '(blank)'}.`);
      if (source.is_internal && !['true', 'false'].includes(source.is_internal.toLowerCase())) throw new Error(`is_internal must be true or false for buyer ${source.code || '(blank)'}.`);
      return {
        code: source.code,
        name: source.name,
        gstin: source.gstin,
        credit_days: source.credit_days === '' ? undefined : Number(source.credit_days),
        is_internal: source.is_internal === '' ? undefined : source.is_internal.toLowerCase() === 'true',
      };
    }
    if (kind === 'articles') {
      return {
        article_no: source.article_no,
        description: source.description,
        hsn: source.hsn,
        category: source.category,
        unit: source.unit,
      };
    }
    let config = {};
    if (source.config?.trim()) {
      try { config = JSON.parse(source.config); } catch { throw new Error(`Invalid JSON in config for code ${source.code || '(blank)'}.`); }
      if (!config || Array.isArray(config) || typeof config !== 'object') throw new Error(`Config for ${source.code || '(blank)'} must be a JSON object.`);
    }
    return { code: source.code, name: source.name, config };
  });
};

function MasterImport({ kind, onImported }) {
  const [rows, setRows] = useState([]);
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const selectFile = async (event) => {
    const file = event.target.files?.[0];
    setPreview(null);
    setRows([]);
    setError('');
    if (!file) return;
    try {
      setRows(parseCsv(await file.text(), kind));
    } catch (parseError) {
      setError(parseError.message);
    }
  };

  const runImport = async (dryRun) => {
    setBusy(true);
    setError('');
    try {
      const result = kind === 'buyers'
        ? await factoryMasterApi.buyers.import(rows, dryRun)
        : kind === 'articles'
          ? await factoryMasterApi.articles.import(rows, dryRun)
          : await factoryMasterApi.masters.import(kind, rows, dryRun);
      setPreview(result);
      if (!dryRun) onImported();
    } catch (requestError) {
      setError(factoryErrorMessage(requestError));
      const details = requestError?.response?.data?.details;
      if (Array.isArray(details)) setPreview({ rows: details, conflict_count: details.filter((row) => !row.ready).length });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card mb-4 space-y-3">
      <div>
        <h2 className="font-semibold text-text-primary">CSV import · dry-run first</h2>
        <p className="text-sm text-text-secondary">
          {kind === 'buyers' ? 'Columns: code, name, gstin, credit_days, is_internal.' : kind === 'articles' ? 'Columns: article_no, description, hsn, category, unit.' : 'Columns: code, name, config (JSON object).'}
          {' '}Existing and duplicate codes are rejected.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <input aria-label="Choose master CSV" className="input-field max-w-md" type="file" accept=".csv,text/csv" onChange={selectFile} />
        <button type="button" className="btn-secondary min-h-11" disabled={!rows.length || busy} onClick={() => runImport(true)}>Preview import</button>
        <button type="button" className="btn-primary min-h-11" disabled={!preview || preview.conflict_count > 0 || busy} onClick={() => runImport(false)}>
          {busy ? 'Working...' : `Import ${preview?.ready_count || ''} ready rows`}
        </button>
      </div>
      {error && <p role="alert" className="text-sm text-error">{error}</p>}
      {preview && (
        <div className="overflow-x-auto">
          <p className="mb-2 text-sm text-text-secondary">{preview.ready_count ?? 0} ready · {preview.conflict_count ?? 0} conflicts</p>
          <table className="table-base">
            <thead><tr><th>Line</th><th>Code</th><th>Result</th><th>Message</th></tr></thead>
            <tbody>{preview.rows.map((row) => (
              <tr key={`${row.line}-${row.code}`}><td>{row.line}</td><td>{row.code}</td><td>{row.ready ? 'Ready' : 'Conflict'}</td><td>{row.message || '—'}</td></tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export default function FactoryMasters() {
  const { roles } = useOutletContext();
  const canManage = roles.includes('merchandiser') || roles.includes('factory_admin');
  const [selected, setSelected] = useState('buyers');
  const [refreshKey, setRefreshKey] = useState(0);
  const resources = useMemo(() => new Map([
    ['buyers', buyerResource],
    ['articles', articleResource],
    ...MASTER_RESOURCES.map(([kind, title]) => [kind, genericResource(kind, title)]),
  ]), []);
  const resource = resources.get(selected);
  const activeResource = useMemo(() => canManage ? resource : {
    ...resource,
    canCreate: false,
    archive: null,
    canEdit: () => false,
  }, [canManage, resource]);

  return (
    <div key={refreshKey}>
      <header className="page-header mb-4">
        <div><h1 className="page-title">Factory masters</h1><p className="text-sm text-text-secondary">Live master data · audited updates and archive</p></div>
      </header>
      <div className="mb-4 flex gap-2 overflow-x-auto pb-2">
        {['buyers', 'articles', ...MASTER_RESOURCES.map(([kind]) => kind)].map((kind) => (
          <button key={kind} type="button" className={`min-h-11 shrink-0 rounded-lg px-3 text-sm ${selected === kind ? 'bg-accent text-black' : 'border border-border text-text-secondary'}`} onClick={() => setSelected(kind)}>
            {kind.replaceAll('_', ' ')}
          </button>
        ))}
      </div>
      {canManage && <MasterImport kind={selected} onImported={() => setRefreshKey((value) => value + 1)} />}
      <ResourcePage resource={activeResource} />
    </div>
  );
}
