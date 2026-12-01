import { useEffect, useState } from 'react';
import { LogOut } from 'lucide-react';
import PortalSwitcher from '../../components/common/PortalSwitcher';

export default function OfficeShell() {
  const [sources, setSources] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const token = localStorage.getItem('office_erp_token');
    if (!token) {
      window.location.hash = '/office/login';
      return;
    }
    fetch('/api/v1/office/overview', { headers: { Authorization: `Bearer ${token}` } })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.message || 'Unable to load Office');
        setSources(data.sources || []);
      })
      .catch((requestError) => setError(requestError.message))
      .finally(() => setLoading(false));
  }, []);

  const logout = () => {
    localStorage.removeItem('office_erp_token');
    window.location.hash = '/';
  };

  if (loading) return <main className="min-h-screen bg-base flex items-center justify-center text-text-secondary">Loading Office...</main>;
  if (error) return <main className="min-h-screen bg-base flex items-center justify-center p-4"><div className="card text-error">{error}</div></main>;

  return (
    <main className="min-h-screen bg-base p-4 md:p-8">
      <header className="mx-auto max-w-6xl flex items-center justify-between">
        <div><h1 className="page-title">Office overview</h1><p className="text-sm text-text-secondary">Read-only cross-portal reporting</p></div>
        <div className="flex gap-2">
          <PortalSwitcher />
          <button type="button" onClick={logout} className="btn-ghost text-error"><LogOut size={15} /> Logout</button>
        </div>
      </header>
      <section className="mx-auto mt-6 max-w-6xl grid grid-cols-1 md:grid-cols-3 gap-4">
        {sources.map((source) => (
          <article key={source.source} className="card">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-text-primary capitalize">{source.source}</h2>
              <span className={`badge border ${source.status === 'live' ? 'bg-success/10 text-success border-success/20' : 'bg-error/10 text-error border-error/20'}`}>{source.status}</span>
            </div>
            <p className="mt-2 text-xs text-text-muted">As of {source.as_of}</p>
            {source.data ? (
              <dl className="mt-4 grid grid-cols-2 gap-3">
                {Object.entries(source.data).map(([key, value]) => (
                  <div key={key}><dt className="text-xs text-text-secondary">{key.replace(/([A-Z])/g, ' $1')}</dt><dd className="text-lg font-semibold text-text-primary">{value}</dd></div>
                ))}
              </dl>
            ) : <p className="mt-4 text-sm text-text-secondary">Unavailable</p>}
          </article>
        ))}
      </section>
    </main>
  );
}
