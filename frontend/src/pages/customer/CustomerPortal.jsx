import { useEffect, useState } from 'react';
import { ArrowLeft, LogOut, ShoppingBag } from 'lucide-react';

const api = '/api/v1/customer';

export default function CustomerPortal() {
  const [view, setView] = useState('catalogue');
  const [user, setUser] = useState(null);
  const [csrf, setCsrf] = useState('');
  const [catalogue, setCatalogue] = useState(null);
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    fetch(`${api}/auth/csrf`, { credentials: 'same-origin' })
      .then((response) => response.json())
      .then((data) => setCsrf(data.csrfToken))
      .catch(() => {});
    Promise.all([
      fetch(`${api}/auth/me`, { credentials: 'same-origin' }),
      fetch(`${api}/catalogue`, { credentials: 'same-origin' }),
    ]).then(async ([meResponse, catalogueResponse]) => {
      if (!meResponse.ok) {
        window.location.hash = '/customer/login';
        return;
      }
      const me = await meResponse.json();
      const items = await catalogueResponse.json();
      setUser(me.user);
      setCatalogue(items);
    }).catch((requestError) => setError(requestError.message))
      .finally(() => setLoading(false));
  }, []);

  const loadRequests = async () => {
    const response = await fetch(`${api}/requests`, { credentials: 'same-origin' });
    if (response.ok) setRequests((await response.json()).requests);
  };

  useEffect(() => {
    if (view === 'orders') loadRequests();
  }, [view]);

  const logout = async () => {
    await fetch(`${api}/auth/logout`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'X-CSRF-Token': csrf },
    });
    window.location.hash = '/';
  };

  if (loading) return <main className="min-h-screen bg-base flex items-center justify-center text-text-secondary">Loading catalogue...</main>;
  if (error) return <main className="min-h-screen bg-base flex items-center justify-center p-4"><div className="card text-error">{error}</div></main>;

  return (
    <main className="min-h-screen bg-base">
      <header className="border-b border-border bg-card">
        <div className="mx-auto max-w-6xl px-4 py-3 flex items-center justify-between">
          <a href="#/" className="text-text-secondary"><ArrowLeft size={20} /></a>
          <p className="font-semibold text-text-primary">{user?.company_name}</p>
          <button type="button" onClick={logout} className="btn-ghost" aria-label="Logout"><LogOut size={17} /></button>
        </div>
      </header>
      <nav className="border-b border-border px-4" aria-label="Customer navigation">
        <div className="mx-auto max-w-6xl flex gap-2">
          <button type="button" onClick={() => setView('catalogue')} className={`px-4 py-3 text-sm ${view === 'catalogue' ? 'border-b-2 border-accent text-text-primary' : 'text-text-secondary'}`}>Shop</button>
          <button type="button" onClick={() => setView('orders')} className={`px-4 py-3 text-sm ${view === 'orders' ? 'border-b-2 border-accent text-text-primary' : 'text-text-secondary'}`}>My orders</button>
        </div>
      </nav>
      <section className="mx-auto max-w-6xl p-4">
        {view === 'catalogue' ? (
          catalogue?.failClosed ? (
            <div className="card text-center text-text-secondary py-12">Saleable stock is not configured</div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {(catalogue?.items || []).map((item) => (
                <article key={item.product_id} className="card p-3">
                  <div className="aspect-[4/3] rounded-lg bg-elevated flex items-center justify-center text-text-muted">
                    {item.photos?.length ? <img src={item.photos[0]} alt={item.style_name} className="h-full w-full object-cover rounded-lg" /> : <ShoppingBag size={32} />}
                  </div>
                  <h2 className="mt-3 font-semibold text-text-primary">{item.style_name}</h2>
                  <p className="text-xs text-text-secondary">{item.style_code} · {item.brand}</p>
                  <div className="mt-3 space-y-1">
                    {item.variants.slice(0, 6).map((variant) => (
                      <div key={variant.variant_id} className="flex justify-between text-sm">
                        <span className="text-text-secondary">{variant.colour} / {variant.size}</span>
                        <span className="text-text-primary">{typeof variant.availability === 'number' ? `${variant.availability} available` : variant.availability}</span>
                      </div>
                    ))}
                  </div>
                </article>
              ))}
            </div>
          )
        ) : (
          <div className="space-y-3">
            {requests.length ? requests.map((request) => (
              <article key={request._id} className="card flex items-center justify-between">
                <div><p className="font-semibold text-text-primary">{request.request_no}</p><p className="text-sm text-text-secondary">{request.status}</p></div>
                <p className="text-sm text-text-secondary">{new Date(request.createdAt).toLocaleDateString()}</p>
              </article>
            )) : <div className="card text-center text-text-secondary py-12">No order requests</div>}
          </div>
        )}
      </section>
    </main>
  );
}
