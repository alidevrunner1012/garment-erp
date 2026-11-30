import { useEffect, useState } from 'react';
import { ArrowLeft } from 'lucide-react';

export default function CustomerLogin() {
  const [csrf, setCsrf] = useState('');
  const [form, setForm] = useState({ email_or_mobile: '', password: '' });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    fetch('/api/v1/customer/auth/csrf', { credentials: 'same-origin' })
      .then((response) => response.json())
      .then((data) => setCsrf(data.csrfToken));
  }, []);

  const submit = async (event) => {
    event.preventDefault();
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/v1/customer/auth/login', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
        body: JSON.stringify(form),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Login unavailable');
      window.location.hash = '/customer';
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="min-h-screen bg-base flex items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <a href="#/" className="inline-flex items-center gap-2 text-sm text-text-secondary mb-6"><ArrowLeft size={16} /> Portals</a>
        <div className="card">
          <h1 className="text-xl font-bold text-text-primary text-center">Customer login</h1>
          <form onSubmit={submit} className="mt-6 space-y-4">
            {error && <p className="text-sm text-error">{error}</p>}
            <div><label className="label" htmlFor="customer-login">Email or mobile</label><input id="customer-login" className="input-field" value={form.email_or_mobile} onChange={(event) => setForm({ ...form, email_or_mobile: event.target.value })} /></div>
            <div><label className="label" htmlFor="customer-password">Password</label><input id="customer-password" type="password" className="input-field" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} /></div>
            <button type="submit" className="btn-primary w-full justify-center" disabled={loading}>{loading ? 'Signing in...' : 'Sign in'}</button>
          </form>
        </div>
      </div>
    </main>
  );
}
