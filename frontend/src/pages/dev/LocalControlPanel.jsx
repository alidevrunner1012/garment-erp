import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Clipboard, RefreshCw } from 'lucide-react';
import { useLocation } from 'react-router-dom';

const appUrl = (route) => `${window.location.pathname}#${route}`;

const fetchJson = async (url, options) => {
  const response = await fetch(url, { credentials: 'same-origin', ...options });
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || `Request failed (${response.status})`);
  return data;
};

const StatusBadge = ({ status }) => {
  const styles = {
    available: 'border-success/30 bg-success/10 text-success',
    setup_required: 'border-warning/30 bg-warning/10 text-warning',
    maintenance: 'border-info/30 bg-info/10 text-info',
    not_enabled: 'border-border bg-elevated text-text-muted',
  };
  return <span className={`badge border ${styles[status] || styles.not_enabled}`}>{status?.replace(/_/g, ' ') || 'unknown'}</span>;
};

export default function LocalControlPanel() {
  const location = useLocation();
  const isOutbox = location.pathname === '/dev/outbox';
  const [status, setStatus] = useState(null);
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      if (isOutbox) {
        const data = await fetchJson('/api/dev/outbox');
        setMessages(data.items);
      } else {
        setStatus(await fetchJson('/api/dev/status'));
      }
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, [isOutbox]);

  useEffect(() => { loadData(); }, [loadData]);

  const seedDemo = async () => {
    setSeeding(true);
    setError('');
    setNotice('');
    try {
      const result = await fetchJson('/api/dev/seed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reset: false }),
      });
      setNotice(result.output || 'Demo data is up to date.');
      await loadData();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSeeding(false);
    }
  };

  const copyCredentials = async ({ username, password }) => {
    try {
      await navigator.clipboard.writeText(`${username}\t${password}`);
      setNotice(`Copied credentials for ${username}.`);
    } catch (copyError) {
      setError(`Unable to copy credentials: ${copyError.message}`);
    }
  };

  return (
    <main className="min-h-screen bg-base px-4 py-8 text-text-primary">
      <div className="mx-auto max-w-6xl">
        <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div>
            <a href="#/" className="mb-3 inline-flex items-center gap-2 text-sm text-text-secondary"><ArrowLeft size={16} /> Portals</a>
            <h1 className="text-2xl font-bold">Local Control Panel</h1>
            <p className="mt-1 text-sm text-text-secondary">Development-only tools and locally stored demo data.</p>
          </div>
          <nav className="flex gap-2" aria-label="Local tools">
            <a className="btn-secondary" href={appUrl('/dev')}>Status</a>
            <a className="btn-secondary" href={appUrl('/dev/outbox')}>Email outbox</a>
          </nav>
        </header>

        {error && <div role="alert" className="mb-4 rounded-lg border border-error/30 bg-error/10 p-3 text-error">{error}</div>}
        {notice && <pre role="status" className="mb-4 max-h-40 overflow-auto rounded-lg border border-success/30 bg-success/10 p-3 text-xs text-success">{notice}</pre>}
        {loading ? (
          <p role="status" className="text-text-secondary">Loading local data...</p>
        ) : isOutbox ? (
          <section aria-label="Local email outbox" className="space-y-3">
            <h2 className="text-lg font-semibold">Development email outbox ({messages.length})</h2>
            {messages.length ? messages.map((message) => (
              <article key={message._id} className="card">
                <div className="flex flex-wrap justify-between gap-2">
                  <strong>{message.subject}</strong>
                  <span className="text-xs text-text-muted">{message.created_at ? new Date(message.created_at).toLocaleString() : ''}</span>
                </div>
                <p className="mt-1 text-sm text-text-secondary">To: {message.to}</p>
                <pre className="mt-3 whitespace-pre-wrap break-words text-sm">{message.text}</pre>
              </article>
            )) : <p className="card text-text-secondary">No local email messages yet.</p>}
          </section>
        ) : status && (
          <div className="space-y-6">
            <section aria-label="Portal health" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {Object.entries(status.portals || {}).map(([portal, details]) => (
                <article key={portal} className="card">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-semibold capitalize">{portal}</h2>
                    <StatusBadge status={details.status} />
                  </div>
                  {details.reason && <p className="mt-2 text-xs text-warning">{details.reason}</p>}
                </article>
              ))}
            </section>

            <section className="card" aria-label="Demo credentials">
              <div className="mb-3 flex items-center justify-between gap-3">
                <div><h2 className="font-semibold">Demo credentials</h2><p className="text-xs text-text-secondary">Shown only in the local development panel.</p></div>
                <button type="button" onClick={seedDemo} disabled={seeding} className="btn-primary">
                  <RefreshCw size={15} className={seeding ? 'animate-spin' : ''} />
                  {seeding ? 'Seeding...' : 'Re-seed demo data'}
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] text-left text-sm">
                  <thead><tr className="border-b border-border text-text-muted"><th className="py-2">Portal</th><th>Username</th><th>Password</th><th>Status</th><th>Actions</th></tr></thead>
                  <tbody>
                    {(status.credentials || []).map((account) => (
                      <tr key={`${account.portal}-${account.username}`} className="border-b border-border/60">
                        <td className="py-2 capitalize">{account.portal}</td><td>{account.username}</td><td>{account.password}</td><td>{account.status || 'active'}</td>
                        <td className="flex gap-2 py-2">
                          <button type="button" className="btn-ghost" onClick={() => copyCredentials(account)} aria-label={`Copy ${account.username} credentials`}><Clipboard size={15} /> Copy</button>
                          <a className="btn-ghost" href={appUrl(account.login)}>Open login</a>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="card" aria-label="Collection record counts">
              <h2 className="mb-3 font-semibold">Local collections</h2>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {(status.collections || []).map((collection) => (
                  <div key={collection.name} className="flex justify-between gap-3 rounded-lg bg-elevated px-3 py-2 text-sm">
                    <span className="break-all">{collection.name}</span>
                    <span className="shrink-0 text-text-secondary">{collection.records} ({collection.demo_records} demo)</span>
                  </div>
                ))}
              </div>
            </section>

            <section className="card overflow-x-auto" aria-label="Last audited module status">
              <h2 className="mb-3 font-semibold">Last check report · {status.generated_at || 'not generated'}</h2>
              {status.generated_at ? Object.entries(status.modules).map(([portal, modules]) => (
                <div key={portal} className="mb-4">
                  <h3 className="mb-2 font-medium capitalize">{portal}</h3>
                  <table className="w-full min-w-[560px] text-left text-xs">
                    <thead><tr className="border-b border-border text-text-muted"><th className="py-2">Module</th><th>UI</th><th>API</th><th>Rules</th><th>E2E</th></tr></thead>
                    <tbody>{modules.map((module) => (
                      <tr key={module.module} className="border-b border-border/60">
                        <td className="py-2">{module.module}</td><td>{module.ui}</td><td>{module.api}</td><td>{module.rules}</td><td>{module.e2e}</td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              )) : <p className="text-sm text-text-secondary">Run <code>npm run check</code> to generate the truth audit.</p>}
            </section>
          </div>
        )}
      </div>
    </main>
  );
}
