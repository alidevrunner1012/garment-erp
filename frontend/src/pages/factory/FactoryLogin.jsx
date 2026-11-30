import { useEffect, useState } from 'react';
import { Eye, EyeOff, Factory, ArrowLeft } from 'lucide-react';
import toast from 'react-hot-toast';
import factoryApi from '../../services/factoryApi';

export default function FactoryLogin() {
  const [form, setForm] = useState({ username: '', password: '' });
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const token = localStorage.getItem('factory_erp_token');
    if (!token) return;
    factoryApi.defaults.headers.common.Authorization = `Bearer ${token}`;
    factoryApi.get('/v1/factory/auth/me')
      .then(() => { window.location.hash = '/factory'; })
      .catch(() => {});
  }, []);

  const submit = async (event) => {
    event.preventDefault();
    if (!form.username || !form.password) {
      toast.error('Enter username and password');
      return;
    }
    setLoading(true);
    try {
      const { data } = await factoryApi.post('/v1/factory/auth/login', form);
      localStorage.setItem('factory_erp_token', data.token);
      factoryApi.defaults.headers.common.Authorization = `Bearer ${data.token}`;
      toast.success(`Welcome, ${data.user.name}!`);
      window.location.hash = '/factory';
    } catch (error) {
      toast.error(error.response?.data?.message || 'Factory login failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="min-h-screen bg-base flex items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <a href="#/" className="inline-flex items-center gap-2 text-sm text-text-secondary hover:text-text-primary mb-6">
          <ArrowLeft size={16} /> Back to portals
        </a>
        <div className="text-center mb-8">
          <div className="inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-accent text-black shadow-lg shadow-accent/20">
            <Factory size={28} />
          </div>
          <h1 className="mt-4 text-2xl font-bold text-text-primary">Factory Portal</h1>
          <p className="mt-1 text-sm text-text-secondary">G.I.E-INV production workspace</p>
        </div>
        <div className="card border-border-light shadow-2xl">
          <form onSubmit={submit} className="space-y-4">
            <div>
              <label className="label" htmlFor="factory-username">Username</label>
              <input id="factory-username" className="input-field" autoComplete="username" autoFocus
                value={form.username} onChange={(event) => setForm({ ...form, username: event.target.value })} />
            </div>
            <div>
              <label className="label" htmlFor="factory-password">Password</label>
              <div className="relative">
                <input id="factory-password" className="input-field pr-10"
                  type={showPassword ? 'text' : 'password'} autoComplete="current-password"
                  value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} />
                <button type="button" aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-text-muted"
                  onClick={() => setShowPassword((visible) => !visible)}>
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>
            <button type="submit" className="btn-primary w-full justify-center" disabled={loading}>
              {loading ? 'Signing in...' : 'Sign in'}
            </button>
          </form>
        </div>
      </div>
    </main>
  );
}
