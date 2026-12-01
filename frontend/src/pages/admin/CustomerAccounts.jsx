import { useCallback, useEffect, useState } from 'react';
import { CheckCircle, RefreshCw } from 'lucide-react';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';

export default function CustomerAccounts() {
  const { user } = useAuth();
  const [customers, setCustomers] = useState([]);
  const [salesmen, setSalesmen] = useState([]);
  const [ownerAssignments, setOwnerAssignments] = useState({});
  const [priceAccess, setPriceAccess] = useState({});
  const [loading, setLoading] = useState(true);
  const [workingId, setWorkingId] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadCustomers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const requests = [api.get('/v1/customer/auth/staff/pending')];
      if (user?.role === 'admin') requests.push(api.get('/v1/customer/auth/staff/salesmen'));
      const [pendingResponse, salesmenResponse] = await Promise.all(requests);
      const data = pendingResponse.data;
      setCustomers(data.customers || []);
      setOwnerAssignments(Object.fromEntries((data.customers || []).map((customer) => [
        customer._id,
        customer.account_owner_salesman_id?._id || '',
      ])));
      if (salesmenResponse) setSalesmen(salesmenResponse.data.salesmen || []);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, [user?.role]);

  useEffect(() => { loadCustomers(); }, [loadCustomers]);

  const approve = async (customer) => {
    setWorkingId(customer._id);
    setError('');
    setNotice('');
    try {
      await api.post(`/v1/customer/auth/staff/${customer._id}/approve`, {
        can_view_prices: user?.role === 'admin' && Boolean(priceAccess[customer._id]),
      });
      setNotice(`${customer.company_name} is now active.`);
      await loadCustomers();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setWorkingId('');
    }
  };

  const assignOwner = async (customer) => {
    const ownerId = ownerAssignments[customer._id];
    if (!ownerId) return;
    setWorkingId(customer._id);
    setError('');
    setNotice('');
    try {
      await api.patch(`/v1/customer/auth/staff/${customer._id}/owner`, {
        account_owner_salesman_id: ownerId,
      });
      setNotice(`Account owner assigned for ${customer.company_name}.`);
      await loadCustomers();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setWorkingId('');
    }
  };

  const canApprove = user?.role === 'admin' || user?.role === 'salesman';

  return (
    <section>
      <header className="page-header">
        <div>
          <h1 className="page-title">Customer account approvals</h1>
          <p className="text-sm text-text-secondary">
            {user?.role === 'manager'
              ? 'Read-only view of pending customer registrations.'
              : user?.role === 'salesman'
                ? 'Review pending registrations assigned to you.'
                : 'Assign an account owner or approve a pending registration.'}
          </p>
        </div>
        <button type="button" className="btn-secondary" onClick={loadCustomers} disabled={loading}><RefreshCw size={15} /> Refresh</button>
      </header>
      {error && <div role="alert" className="mb-4 rounded-lg border border-error/30 bg-error/10 p-3 text-error">{error}</div>}
      {notice && <div role="status" className="mb-4 rounded-lg border border-success/30 bg-success/10 p-3 text-success">{notice}</div>}
      {loading ? <p className="text-text-secondary">Loading pending accounts...</p> : customers.length ? (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead><tr className="border-b border-border text-text-muted"><th className="py-2">Company</th><th>Contact</th><th>Email</th><th>Mobile</th><th>Account owner</th>{user?.role === 'admin' && <th>Price visibility</th>}{canApprove && <th>Action</th>}</tr></thead>
            <tbody>
              {customers.map((customer) => (
                <tr key={customer._id} className="border-b border-border/60">
                  <td className="py-3">{customer.company_name}</td><td>{customer.contact_person}</td><td>{customer.email}</td><td>{customer.mobile}</td>
                  <td className="py-3">
                    {user?.role === 'admin' ? (
                      <div className="flex items-center gap-2">
                        <select
                          className="input-field min-w-40"
                          aria-label={`Account owner for ${customer.company_name}`}
                          value={ownerAssignments[customer._id] || ''}
                          onChange={(event) => setOwnerAssignments({ ...ownerAssignments, [customer._id]: event.target.value })}
                        >
                          <option value="">Unassigned</option>
                          {salesmen.map((salesman) => (
                            <option key={salesman._id} value={salesman._id}>{salesman.name}</option>
                          ))}
                        </select>
                        <button
                          type="button"
                          className="btn-secondary"
                          onClick={() => assignOwner(customer)}
                          disabled={!ownerAssignments[customer._id] || ownerAssignments[customer._id] === customer.account_owner_salesman_id?._id || workingId === customer._id}
                        >
                          Assign
                        </button>
                      </div>
                    ) : customer.account_owner_salesman_id?.name || 'Unassigned'}
                  </td>
                  {user?.role === 'admin' && <td>
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={Boolean(priceAccess[customer._id])}
                        onChange={(event) => setPriceAccess({ ...priceAccess, [customer._id]: event.target.checked })}
                      />
                      Show customer prices
                    </label>
                  </td>}
                  {canApprove && <td>
                    <button type="button" className="btn-primary" onClick={() => approve(customer)} disabled={workingId === customer._id}>
                      <CheckCircle size={15} /> {workingId === customer._id ? 'Approving...' : 'Approve'}
                    </button>
                  </td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <div className="card text-center text-text-secondary">No pending customer accounts.</div>}
    </section>
  );
}
