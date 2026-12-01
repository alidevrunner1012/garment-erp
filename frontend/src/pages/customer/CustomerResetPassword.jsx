import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';

export default function CustomerResetPassword() {
  const [searchParams] = useSearchParams();
  const [csrf, setCsrf] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [complete, setComplete] = useState(false);

  useEffect(() => {
    fetch('/api/v1/customer/auth/csrf', { credentials: 'same-origin' })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.message || 'Unable to start a secure session');
        setCsrf(data.csrfToken);
      })
      .catch((requestError) => setError(requestError.message));
  }, []);

  const submit = async (event) => {
    event.preventDefault();
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/v1/customer/auth/reset', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
        body: JSON.stringify({ token: searchParams.get('token'), password }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Password reset failed');
      setComplete(true);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="min-h-screen bg-base flex items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <a href="#/customer/login" className="mb-6 inline-flex items-center gap-2 text-sm text-text-secondary"><ArrowLeft size={16} /> Customer login</a>
        <section className="card">
          <h1 className="text-center text-xl font-bold text-text-primary">Reset customer password</h1>
          {error && <p role="alert" className="mt-4 text-sm text-error">{error}</p>}
          {complete ? (
            <div className="mt-4 text-center">
              <p role="status" className="text-success">Password updated. You can now sign in.</p>
              <a className="btn-primary mt-4 w-full justify-center" href="#/customer/login">Go to login</a>
            </div>
          ) : (
            <form onSubmit={submit} className="mt-5 space-y-4">
              <label className="block">
                <span className="label">New password</span>
                <input
                  type="password"
                  className="input-field"
                  minLength={10}
                  autoComplete="new-password"
                  required
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
              </label>
              <button type="submit" className="btn-primary w-full justify-center" disabled={loading || !csrf || !searchParams.get('token')}>
                {loading ? 'Updating...' : 'Update password'}
              </button>
            </form>
          )}
        </section>
      </div>
    </main>
  );
}
