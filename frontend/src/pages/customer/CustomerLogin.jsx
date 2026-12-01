import { useEffect, useState } from 'react';
import { ArrowLeft } from 'lucide-react';

export default function CustomerLogin() {
  const [csrf, setCsrf] = useState('');
  const [form, setForm] = useState({ email_or_mobile: '', password: '' });
  const [registration, setRegistration] = useState({
    company_name: '',
    contact_person: '',
    mobile: '',
    email: '',
    billing_address: '',
    shipping_address: '',
    password: '',
  });
  const [mode, setMode] = useState('login');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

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
    setMessage('');
    try {
    const isRegistration = mode === 'register';
    const endpoint = isRegistration ? 'register' : mode === 'forgot' ? 'forgot' : 'login';
    const body = isRegistration
      ? registration
      : mode === 'forgot'
        ? { email_or_mobile: form.email_or_mobile }
        : form;
    const response = await fetch(`/api/v1/customer/auth/${endpoint}`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
      body: JSON.stringify(body),
      });
      const data = await response.json();
    if (!response.ok) throw new Error(data.message || 'Customer request failed');
    if (mode === 'login') window.location.hash = '/customer';
    else if (isRegistration) {
      setMode('login');
      setMessage('Registration submitted. Your account is pending staff approval.');
    } else {
      setMode('login');
      setMessage(data.message);
    }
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
          <h1 className="text-xl font-bold text-text-primary text-center">
            {mode === 'register' ? 'Request a customer account' : mode === 'forgot' ? 'Reset password' : 'Customer login'}
          </h1>
          <form onSubmit={submit} className="mt-6 space-y-4">
            {error && <p className="text-sm text-error">{error}</p>}
            {message && <p role="status" className="text-sm text-success">{message}</p>}
            {mode === 'register' ? (
              <>
                {[
                  ['company_name', 'Company name'],
                  ['contact_person', 'Contact person'],
                  ['mobile', 'Mobile'],
                  ['email', 'Email'],
                  ['billing_address', 'Billing address'],
                  ['shipping_address', 'Shipping address'],
                  ['password', 'Password (10+ characters)'],
                ].map(([key, label]) => (
                  <div key={key}>
                    <label className="label" htmlFor={`register-${key}`}>{label}</label>
                    <input
                      id={`register-${key}`}
                      className="input-field"
                      type={key === 'password' ? 'password' : 'text'}
                      value={registration[key]}
                      onChange={(event) => setRegistration({ ...registration, [key]: event.target.value })}
                      required
                      minLength={key === 'password' ? 10 : undefined}
                    />
                  </div>
                ))}
              </>
            ) : (
              <>
                <div><label className="label" htmlFor="customer-login">Email or mobile</label><input id="customer-login" className="input-field" value={form.email_or_mobile} onChange={(event) => setForm({ ...form, email_or_mobile: event.target.value })} required /></div>
                {mode === 'login' && <div><label className="label" htmlFor="customer-password">Password</label><input id="customer-password" type="password" className="input-field" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} required /></div>}
              </>
            )}
            <button type="submit" className="btn-primary w-full justify-center" disabled={loading || !csrf}>
              {loading ? 'Please wait...' : mode === 'register' ? 'Submit registration' : mode === 'forgot' ? 'Send reset link' : 'Sign in'}
            </button>
          </form>
          <div className="mt-4 flex flex-wrap justify-center gap-4 text-sm">
            {mode !== 'login' && <button type="button" className="text-text-secondary hover:text-accent" onClick={() => setMode('login')}>Back to login</button>}
            {mode === 'login' && <button type="button" className="text-text-secondary hover:text-accent" onClick={() => { setError(''); setMessage(''); setMode('forgot'); }}>Forgot password?</button>}
            {mode === 'login' && <button type="button" className="text-text-secondary hover:text-accent" onClick={() => { setError(''); setMessage(''); setMode('register'); }}>Request an account</button>}
          </div>
        </div>
      </div>
    </main>
  );
}
