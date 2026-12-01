import { useCallback, useEffect, useState } from 'react';
import { CheckCircle, RefreshCw } from 'lucide-react';
import api from '../../services/api';

export default function CustomerAccounts() {
  const [customers, setCustomers] = useState([]);
  const [priceAccess, setPriceAccess] = useState({});
  const [loading, setLoading] = useState(true);
  const [workingId, setWorkingId] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadCustomers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await api.get('/v1/customer/auth/staff/pending');
      setCustomers(data.customers || []);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadCustomers(); }, [loadCustomers]);

  const approve = async (customer) => {
    setWorkingId(customer._id);
    setError('');
    setNotice('');
    try {
      await api.post(`/v1/customer/auth/staff/${customer._id}/approve`, {
        can_view_prices: Boolean(priceAccess[customer._id]),
      });
      setNotice(`${customer.company_name} is now active.`);
      await loadCustomers();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setWorkingId('');
    }
  };

  return (
    <section>
      <header className="page-header">
        <div><h1 className="page-title">Customer account approvals</h1><p className="text-sm text-text-secondary">Review pending customer portal registrations.</p></div>
        <button type="button" className="btn-secondary" onClick={loadCustomers} disabled={loading}><RefreshCw size={15} /> Refresh</button>
      </header>
      {error && <div role="alert" className="mb-4 rounded-lg border border-error/30 bg-error/10 p-3 text-error">{error}</div>}
      {notice && <div role="status" className="mb-4 rounded-lg border border-success/30 bg-success/10 p-3 text-success">{notice}</div>}
      {loading ? <p className="text-text-secondary">Loading pending accounts...</p> : customers.length ? (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead><tr className="border-b border-border text-text-muted"><th className="py-2">Company</th><th>Contact</th><th>Email</th><th>Mobile</th><th>Price visibility</th><th>Action</th></tr></thead>
            <tbody>
              {customers.map((customer) => (
                <tr key={customer._id} className="border-b border-border/60">
                  <td className="py-3">{customer.company_name}</td><td>{customer.contact_person}</td><td>{customer.email}</td><td>{customer.mobile}</td>
                  <td>
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={Boolean(priceAccess[customer._id])}
                        onChange={(event) => setPriceAccess({ ...priceAccess, [customer._id]: event.target.checked })}
                      />
                      Show customer prices
                    </label>
                  </td>
                  <td>
                    <button type="button" className="btn-primary" onClick={() => approve(customer)} disabled={workingId === customer._id}>
                      <CheckCircle size={15} /> {workingId === customer._id ? 'Approving...' : 'Approve'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <div className="card text-center text-text-secondary">No pending customer accounts.</div>}
    </section>
  );
}
