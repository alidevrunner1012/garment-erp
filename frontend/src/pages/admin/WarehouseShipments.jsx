import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RefreshCw, Truck } from 'lucide-react';
import api from '../../services/api';

const emptyForm = {
  shipment_no: '',
  lr_no: '',
  transporter: '',
  tracking_url: '',
  cartons: '',
};

const makeIdempotencyKey = () => {
  if (!globalThis.crypto?.randomUUID) throw new Error('Secure idempotency keys are unavailable in this browser.');
  return globalThis.crypto.randomUUID();
};

const nextStatuses = (status) => {
  if (status === 'PROCESSING') return [
    { value: 'PARTIALLY_DISPATCHED', label: 'Mark partially dispatched' },
    { value: 'DISPATCHED', label: 'Mark dispatched' },
  ];
  if (status === 'PARTIALLY_DISPATCHED') return [{ value: 'DISPATCHED', label: 'Complete dispatch' }];
  if (status === 'DISPATCHED') return [{ value: 'DELIVERED', label: 'Mark delivered' }];
  return [];
};

export default function WarehouseShipments() {
  const [orders, setOrders] = useState([]);
  const [shipments, setShipments] = useState([]);
  const [selectedOrderId, setSelectedOrderId] = useState('');
  const [quantities, setQuantities] = useState({});
  const [form, setForm] = useState(emptyForm);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [workingStatus, setWorkingStatus] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const createAttempt = useRef(null);
  const statusAttempts = useRef({});

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [ordersResponse, shipmentsResponse] = await Promise.all([
        api.get('/v1/warehouse/shipments/eligible-orders'),
        api.get('/v1/warehouse/shipments'),
      ]);
      setOrders(ordersResponse.data.orders || []);
      setShipments(shipmentsResponse.data.shipments || []);
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadData(); }, [loadData]);

  const selectedOrder = useMemo(
    () => orders.find((order) => order._id === selectedOrderId) || null,
    [orders, selectedOrderId],
  );

  const chooseOrder = (orderId) => {
    setSelectedOrderId(orderId);
    const order = orders.find((item) => item._id === orderId);
    setQuantities(Object.fromEntries((order?.lines || []).map((line) => [line.variant_id, line.available_qty])));
  };

  const updateStatus = async (shipment, status) => {
    const attemptId = `${shipment._id}:${status}`;
    if (!statusAttempts.current[attemptId]) statusAttempts.current[attemptId] = makeIdempotencyKey();
    setWorkingStatus(attemptId);
    setError('');
    setNotice('');
    try {
      await api.patch(`/v1/warehouse/shipments/${shipment._id}/status`, { status }, {
        headers: { 'Idempotency-Key': statusAttempts.current[attemptId] },
      });
      delete statusAttempts.current[attemptId];
      setNotice(`${shipment.shipment_no} updated to ${status}.`);
      await loadData();
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message);
    } finally {
      setWorkingStatus('');
    }
  };

  const submit = async (event) => {
    event.preventDefault();
    if (!selectedOrder) return;
    const lines = selectedOrder.lines
      .map((line) => ({ variant_id: line.variant_id, qty: Number(quantities[line.variant_id] || 0) }))
      .filter((line) => line.qty > 0);
    const payload = {
      ...form,
      cartons: form.cartons.split(',').map((carton) => carton.trim()).filter(Boolean),
      order_id: selectedOrder._id,
      lines,
    };
    const fingerprint = JSON.stringify(payload);
    if (!createAttempt.current || createAttempt.current.fingerprint !== fingerprint) {
      createAttempt.current = { key: makeIdempotencyKey(), fingerprint };
    }
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const response = await api.post('/v1/warehouse/shipments', payload, {
        headers: { 'Idempotency-Key': createAttempt.current.key },
      });
      createAttempt.current = null;
      setForm(emptyForm);
      setSelectedOrderId('');
      setQuantities({});
      setNotice(`${response.data.shipment.shipment_no} created.`);
      await loadData();
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <section>
      <header className="page-header">
        <div>
          <h1 className="page-title">Warehouse shipments</h1>
          <p className="text-sm text-text-secondary">Create shipments from picked quantities and update delivery status.</p>
        </div>
        <button type="button" className="btn-secondary" onClick={loadData} disabled={loading}>
          <RefreshCw size={15} /> Refresh
        </button>
      </header>

      {error && <div role="alert" className="mb-4 rounded-lg border border-error/30 bg-error/10 p-3 text-error">{error}</div>}
      {notice && <div role="status" className="mb-4 rounded-lg border border-success/30 bg-success/10 p-3 text-success">{notice}</div>}

      <form className="card mb-5 space-y-4" onSubmit={submit}>
        <h2 className="font-semibold text-text-primary">Create shipment</h2>
        <label className="block">
          <span className="label">Picked order</span>
          <select className="input-field" value={selectedOrderId} onChange={(event) => chooseOrder(event.target.value)} required>
            <option value="">Select an order</option>
            {orders.map((order) => (
              <option key={order._id} value={order._id}>
                {order.order_number} · {order.customer_name} · {order.status}
              </option>
            ))}
          </select>
        </label>

        {selectedOrder && (
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead><tr className="border-b border-border text-text-muted"><th className="p-3">Style / SKU</th><th>Colour</th><th>Size</th><th>Picked available</th><th>Ship qty</th></tr></thead>
              <tbody>
                {selectedOrder.lines.map((line) => (
                  <tr key={line.variant_id} className="border-b border-border/60">
                    <td className="p-3">{line.style_code} · {line.style_name}</td>
                    <td>{line.color}</td>
                    <td>{line.size}</td>
                    <td>{line.available_qty}</td>
                    <td>
                      <input
                        className="input-field w-24"
                        type="number"
                        min="0"
                        max={line.available_qty}
                        step="1"
                        aria-label={`Ship quantity for ${line.style_code} ${line.color} ${line.size}`}
                        value={quantities[line.variant_id] ?? 0}
                        onChange={(event) => setQuantities({ ...quantities, [line.variant_id]: Number(event.target.value) })}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <label><span className="label">Shipment number</span><input className="input-field" value={form.shipment_no} onChange={(event) => setForm({ ...form, shipment_no: event.target.value })} maxLength={64} required /></label>
          <label><span className="label">LR number</span><input className="input-field" value={form.lr_no} onChange={(event) => setForm({ ...form, lr_no: event.target.value })} maxLength={128} required /></label>
          <label><span className="label">Transporter</span><input className="input-field" value={form.transporter} onChange={(event) => setForm({ ...form, transporter: event.target.value })} maxLength={128} required /></label>
          <label><span className="label">Tracking URL (optional)</span><input className="input-field" type="url" value={form.tracking_url} onChange={(event) => setForm({ ...form, tracking_url: event.target.value })} /></label>
          <label><span className="label">Carton labels (comma-separated)</span><input className="input-field" value={form.cartons} onChange={(event) => setForm({ ...form, cartons: event.target.value })} maxLength={2000} /></label>
        </div>
        <button type="submit" className="btn-primary" disabled={saving || loading || !selectedOrder}>
          <Truck size={16} /> {saving ? 'Creating shipment...' : 'Create shipment'}
        </button>
      </form>

      <section>
        <h2 className="mb-3 text-lg font-semibold text-text-primary">Recent shipments</h2>
        {loading ? <p className="text-text-secondary">Loading shipments...</p> : shipments.length ? (
          <div className="space-y-3">
            {shipments.map((shipment) => (
              <article key={shipment._id} className="card flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <div>
                  <p className="font-semibold text-text-primary">{shipment.shipment_no} <span className="text-xs font-normal text-text-secondary">{shipment.status}</span></p>
                  <p className="text-sm text-text-secondary">
                    {shipment.order?.order_number || 'Order unavailable'} · {shipment.order?.customer_name || 'Customer unavailable'} · LR {shipment.lr_no} · {shipment.transporter}
                  </p>
                  <p className="text-xs text-text-muted">{shipment.lines.reduce((sum, line) => sum + line.qty, 0)} units · {shipment.cartons.length} cartons</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {nextStatuses(shipment.status).map((next) => {
                    const attemptId = `${shipment._id}:${next.value}`;
                    return (
                      <button
                        key={next.value}
                        type="button"
                        className="btn-secondary"
                        onClick={() => updateStatus(shipment, next.value)}
                        disabled={workingStatus === attemptId || Boolean(workingStatus)}
                      >
                        {workingStatus === attemptId ? 'Saving...' : next.label}
                      </button>
                    );
                  })}
                  {shipment.tracking_url && <a className="btn-ghost" href={shipment.tracking_url} target="_blank" rel="noreferrer">Track shipment</a>}
                </div>
              </article>
            ))}
          </div>
        ) : <div className="card py-10 text-center text-text-secondary">No shipments yet.</div>}
      </section>
    </section>
  );
}
