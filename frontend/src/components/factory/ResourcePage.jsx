import { useCallback, useEffect, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import DataTable from '../../components/common/DataTable';
import Modal from '../../components/common/Modal';
import Pagination from '../../components/common/Pagination';
import { factoryErrorMessage, factoryFieldErrors } from './errorMessages';
import StatusBadge from './StatusBadge';

const PAGE_SIZE = 20;

const initialForm = (fields) => Object.fromEntries(fields.map((field) => [field.name, field.defaultValue ?? '']));

export default function ResourcePage({ resource }) {
  const [rows, setRows] = useState([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(initialForm(resource.fields));
  const [fieldErrors, setFieldErrors] = useState({});
  const [selected, setSelected] = useState(null);
  const [history, setHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState('');
  const [drawerTab, setDrawerTab] = useState('details');
  const [versionConflict, setVersionConflict] = useState(false);

  const loadRows = useCallback(async (nextPage = 1) => {
    setLoading(true);
    setError('');
    try {
      const result = await resource.list({ page: nextPage, limit: PAGE_SIZE, search });
      setRows(result.items);
      setTotal(result.total);
      setPage(nextPage);
    } catch (requestError) {
      setError(factoryErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, [resource, search]);

  useEffect(() => {
    const timer = setTimeout(() => loadRows(1), 250);
    return () => clearTimeout(timer);
  }, [search, resource.key, loadRows]);

  const openNew = () => {
    setEditing(null);
    setForm(initialForm(resource.fields));
    setFieldErrors({});
    setError('');
    setVersionConflict(false);
    setModalOpen(true);
  };

  const openEdit = (row) => {
    setEditing(row);
    setForm(Object.fromEntries(resource.fields.map((field) => [
      field.name,
      row[field.name] ?? field.defaultValue ?? '',
    ])));
    setFieldErrors({});
    setError('');
    setVersionConflict(false);
    setModalOpen(true);
  };

  const openDetails = async (row) => {
    setSelected(row);
    setDrawerTab('details');
    setHistory([]);
    setHistoryError('');
    if (!resource.history) return;
    setHistoryLoading(true);
    try {
      const result = await resource.history(row);
      setHistory(result);
    } catch (requestError) {
      setHistoryError(factoryErrorMessage(requestError));
    } finally {
      setHistoryLoading(false);
    }
  };

  const submit = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setFieldErrors({});
    try {
      if (editing) await resource.update(editing, form);
      else await resource.create(form);
      setModalOpen(false);
      await loadRows(editing ? page : 1);
    } catch (requestError) {
      setError(factoryErrorMessage(requestError));
      setFieldErrors(factoryFieldErrors(requestError));
      setVersionConflict(requestError?.response?.status === 409 && requestError?.response?.data?.code === 'VERSION_CONFLICT');
    } finally {
      setSaving(false);
    }
  };

  const archive = async (row) => {
    if (!resource.archive || !window.confirm(`Archive ${resource.label(row)}?`)) return;
    setError('');
    try {
      await resource.archive(row);
      await loadRows(page);
    } catch (requestError) {
      setError(factoryErrorMessage(requestError));
    }
  };

  return (
    <section>
      <header className="page-header">
        <div>
          <h1 className="page-title">{resource.title}</h1>
          <p className="text-sm text-text-secondary">{total} records · live Factory API</p>
        </div>
        {resource.canCreate && (
          <button type="button" className="btn-primary min-h-11" onClick={openNew}>
            <Plus size={16} /> Add {resource.singular}
          </button>
        )}
      </header>

      <div className="card mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <label className="relative block flex-1">
          <Search size={16} className="pointer-events-none absolute left-3 top-3 text-text-muted" />
          <input
            className="input-field pl-9"
            aria-label={`Search ${resource.title.toLowerCase()}`}
            placeholder="Search code, name, or reference"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
        {resource.filters?.map((filter) => (
          <label key={filter.name}>
            <span className="sr-only">{filter.label}</span>
            <select className="input-field min-h-11" value={filter.value} onChange={filter.onChange}>
              {filter.options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </label>
        ))}
      </div>

      {error && <div role="alert" className="mb-4 rounded-lg border border-error/30 bg-error/10 p-3 text-error">{error}</div>}
      <DataTable
        columns={[
          ...resource.columns,
          {
            key: '_actions',
            header: 'Actions',
            render: (_, row) => (
              <div className="flex flex-wrap gap-2">
                <button type="button" className="btn-ghost min-h-11" onClick={(event) => { event.stopPropagation(); openDetails(row); }}>Details</button>
                {resource.canEdit?.(row) && <button type="button" className="btn-ghost min-h-11" onClick={(event) => { event.stopPropagation(); openEdit(row); }}>Edit</button>}
                {resource.archive && resource.canEdit?.(row) && <button type="button" className="btn-ghost min-h-11 text-error" onClick={(event) => { event.stopPropagation(); archive(row); }}>Archive</button>}
              </div>
            ),
          },
        ]}
        data={rows}
        loading={loading}
        emptyMsg={resource.emptyMessage || 'No Factory records match this search.'}
        onRowClick={openDetails}
      />
      <Pagination page={page} total={total} limit={PAGE_SIZE} onChange={(nextPage) => loadRows(nextPage)} />

      <Modal open={modalOpen} onClose={() => !saving && setModalOpen(false)} title={`${editing ? 'Edit' : 'Add'} ${resource.singular}`} size="lg">
        <form className="space-y-4" onSubmit={submit}>
          {resource.fields.map((field) => (
            <label key={field.name} className="block">
              <span className="label">{field.label}</span>
              {field.type === 'select' ? (
                <select
                  className="input-field"
                  value={form[field.name]}
                  required={field.required}
                  onChange={(event) => setForm({ ...form, [field.name]: event.target.value })}
                >
                  <option value="">Select {field.label.toLowerCase()}</option>
                  {field.options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
              ) : field.type === 'boolean' ? (
                <input type="checkbox" checked={Boolean(form[field.name])} onChange={(event) => setForm({ ...form, [field.name]: event.target.checked })} />
              ) : field.type === 'textarea' || field.type === 'json' ? (
                <textarea
                  className="input-field min-h-28"
                  value={field.type === 'json' && typeof form[field.name] !== 'string' ? JSON.stringify(form[field.name] || {}, null, 2) : form[field.name]}
                  required={field.required}
                  onChange={(event) => {
                    if (field.type !== 'json') return setForm({ ...form, [field.name]: event.target.value });
                    try {
                      setForm({ ...form, [field.name]: JSON.parse(event.target.value) });
                      setFieldErrors({ ...fieldErrors, [field.name]: '' });
                    } catch {
                      setForm({ ...form, [field.name]: event.target.value });
                      setFieldErrors({ ...fieldErrors, [field.name]: 'Enter valid JSON.' });
                    }
                  }}
                />
              ) : (
                <input
                  className="input-field"
                  type={field.type || 'text'}
                  min={field.min}
                  max={field.max}
                  required={field.required}
                  value={form[field.name]}
                  onChange={(event) => setForm({ ...form, [field.name]: field.type === 'number' ? Number(event.target.value) : event.target.value })}
                />
              )}
              {fieldErrors[field.name] && <span className="mt-1 block text-sm text-error">{fieldErrors[field.name]}</span>}
            </label>
          ))}
          {error && <p role="alert" className="text-sm text-error">{error}</p>}
          {versionConflict && (
            <div className="rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm text-text-primary">
              <p>This record changed while you were editing it. Reload before continuing.</p>
              <button type="button" className="btn-secondary mt-2 min-h-11" onClick={() => { setModalOpen(false); setVersionConflict(false); loadRows(page); }}>Reload latest version</button>
            </div>
          )}
          {Object.values(fieldErrors).some(Boolean) && <p role="alert" className="text-sm text-error">Correct the field errors before saving.</p>}
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-secondary min-h-11" onClick={() => setModalOpen(false)} disabled={saving}>Cancel</button>
            <button type="submit" className="btn-primary min-h-11" disabled={saving || Object.values(fieldErrors).some(Boolean)}>
              {saving ? 'Saving...' : 'Save'}
            </button>
          </div>
        </form>
      </Modal>

      {selected && (
        <div className="fixed inset-0 z-40 flex justify-end bg-black/60" role="dialog" aria-modal="true" aria-label={`${resource.singular} details`}>
          <button className="absolute inset-0 cursor-default" aria-label="Close details" onClick={() => setSelected(null)} />
          <aside className="relative z-10 flex h-full w-full max-w-2xl flex-col overflow-y-auto border-l border-border bg-card p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div><h2 className="text-lg font-semibold text-text-primary">{resource.label(selected)}</h2><p className="text-sm text-text-secondary">{resource.title}</p></div>
              <button type="button" className="btn-secondary min-h-11" onClick={() => setSelected(null)}>Close</button>
            </div>
            <div className="my-4 flex gap-2 border-b border-border">
              <button type="button" className={`min-h-11 px-3 ${drawerTab === 'details' ? 'border-b-2 border-accent text-text-primary' : 'text-text-secondary'}`} onClick={() => setDrawerTab('details')}>Details</button>
              <button type="button" className={`min-h-11 px-3 ${drawerTab === 'history' ? 'border-b-2 border-accent text-text-primary' : 'text-text-secondary'}`} onClick={() => setDrawerTab('history')}>History</button>
            </div>
            {drawerTab === 'details' ? (
              <dl className="grid gap-3 sm:grid-cols-2">
                {resource.columns.filter((column) => column.key !== '_actions').map((column) => (
                  <div key={column.key} className="rounded-lg border border-border p-3">
                    <dt className="text-xs text-text-secondary">{column.header}</dt>
                    <dd className="mt-1 break-words text-sm text-text-primary">
                      {column.render ? column.render(selected[column.key], selected) : String(selected[column.key] ?? '—')}
                    </dd>
                  </div>
                ))}
              </dl>
            ) : (
              <div className="space-y-3">
                {historyLoading && <p className="text-text-secondary">Loading history...</p>}
                {historyError && <p role="alert" className="text-error">{historyError}</p>}
                {!historyLoading && !historyError && !history.length && <p className="text-text-secondary">No history recorded.</p>}
                {history.map((entry) => (
                  <div key={entry._id} className="rounded-lg border border-border p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium text-text-primary">{entry.action}</span>
                      <StatusBadge status={entry.after?.status || 'RECORDED'} />
                    </div>
                    <p className="mt-1 text-xs text-text-secondary">{entry.createdAt ? new Date(entry.createdAt).toLocaleString() : ''}</p>
                    {entry.reason && <p className="mt-2 text-sm text-text-secondary">{entry.reason}</p>}
                  </div>
                ))}
              </div>
            )}
          </aside>
        </div>
      )}
    </section>
  );
}
