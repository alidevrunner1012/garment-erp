import { useState } from 'react';
import { ArrowLeft } from 'lucide-react';

export default function OfficeLogin() {
  const [form, setForm] = useState({ username: '', password: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/v1/office/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Office login unavailable');
      localStorage.setItem('office_erp_token', data.token);
      window.location.hash = '/office';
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
          <h1 className="text-xl font-bold text-text-primary text-center">Office login</h1>
          <form onSubmit={submit} className="mt-6 space-y-4">
            {error && <p className="text-sm text-error">{error}</p>}
            <div><label className="label" htmlFor="office-username">Username</label><input id="office-username" className="input-field" autoComplete="username" value={form.username} onChange={(event) => setForm({ ...form, username: event.target.value })} /></div>
            <div><label className="label" htmlFor="office-password">Password</label><input id="office-password" type="password" className="input-field" autoComplete="current-password" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} /></div>
            <button type="submit" className="btn-primary w-full justify-center" disabled={loading}>{loading ? 'Signing in...' : 'Sign in'}</button>
          </form>
        </div>
      </div>
    </main>
  );
}
