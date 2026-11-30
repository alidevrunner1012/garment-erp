import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Warehouse, Eye, EyeOff } from 'lucide-react';
import toast from 'react-hot-toast';

export default function Login() {
  const { login, user } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ username: '', password: '' });
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);

  if (user) { navigate(`/${user.role}`, { replace: true }); return null; }

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.username || !form.password) return toast.error('Enter username and password');
    setLoading(true);
    try {
      const u = await login(form.username.trim(), form.password);
      toast.success(`Welcome, ${u.name}!`);
      navigate(`/${u.role}`, { replace: true });
    } catch (err) {
      toast.error(err.message || 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  const quickLogin = (u, p) => setForm({ username: u, password: p });

  return (
    <div className="min-h-screen bg-base flex items-center justify-center p-4">
      {/* Background grid */}
      <div className="absolute inset-0 bg-[linear-gradient(rgba(37,40,64,0.3)_1px,transparent_1px),linear-gradient(90deg,rgba(37,40,64,0.3)_1px,transparent_1px)] bg-[size:40px_40px]" />
      <div className="absolute inset-0 bg-gradient-radial from-accent/5 via-transparent to-transparent" style={{ background: 'radial-gradient(ellipse at 50% 0%, rgba(245,158,11,0.06) 0%, transparent 60%)' }} />

      <div className="relative w-full max-w-sm">
        {/* Logo */}
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-14 h-14 bg-accent rounded-2xl shadow-lg shadow-accent/20 mb-4">
            <Warehouse size={28} className="text-black" />
          </div>
          <h1 className="text-2xl font-bold text-text-primary">Thread ERP</h1>
          <p className="text-sm text-text-secondary mt-1">Garment Warehouse System</p>
        </div>

        {/* Card */}
        <div className="card border-border-light shadow-2xl">
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="label">Username</label>
              <input
                className="input-field"
                placeholder="Enter your username"
                value={form.username}
                onChange={(e) => setForm(f => ({ ...f, username: e.target.value }))}
                autoFocus
                autoComplete="username"
              />
            </div>
            <div>
              <label className="label">Password</label>
              <div className="relative">
                <input
                  className="input-field pr-10"
                  type={showPw ? 'text' : 'password'}
                  placeholder="Enter your password"
                  value={form.password}
                  onChange={(e) => setForm(f => ({ ...f, password: e.target.value }))}
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-secondary"
                  onClick={() => setShowPw(s => !s)}
                >
                  {showPw ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
              </div>
            </div>
            <button type="submit" disabled={loading} className="btn-primary w-full justify-center py-2.5 mt-2">
              {loading ? 'Signing in...' : 'Sign In'}
            </button>
          </form>
        </div>

        {/* Quick login hints */}
        {!import.meta.env.PROD && (
        <div className="mt-4 card border-border/50 text-xs">
          <p className="text-text-muted mb-2 font-semibold uppercase tracking-wider">Demo Accounts</p>
          <div className="grid grid-cols-2 gap-1.5">
            {[['admin','admin123'],['manager1','manager123'],['salesman1','sales123'],['picker1','pick123']].map(([u, p]) => (
              <button
                key={u}
                onClick={() => quickLogin(u, p)}
                className="text-left px-2.5 py-1.5 rounded-lg bg-elevated hover:bg-border border border-border transition-colors"
              >
                <div className="text-text-primary font-medium">{u}</div>
                <div className="text-text-muted">{p}</div>
              </button>
            ))}
          </div>
        </div>
        )}
      </div>
    </div>
  );
}
