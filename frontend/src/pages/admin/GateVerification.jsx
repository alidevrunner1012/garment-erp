import { useEffect, useRef, useState } from 'react';
import { ordersAPI, verificationAPI } from '../../services/api';
import { StatusBadge } from '../../components/common/Badge';
import { ClipboardCheck, PackageCheck, RefreshCw } from 'lucide-react';
import Modal from '../../components/common/Modal';
import toast from 'react-hot-toast';
import ProductImage from '../../components/common/ProductImage';

export default function GateVerification() {
  const [orders, setOrders] = useState([]);
  const [selected, setSelected] = useState(null);
  const [order, setOrder] = useState(null);
  const [items, setItems] = useState([]);
  const [scans, setScans] = useState([]);
  const [barcode, setBarcode] = useState('');
  const [manualQuantity, setManualQuantity] = useState('1');
  const [selectedBarcode, setSelectedBarcode] = useState('');
  const [busy, setBusy] = useState(false);
  const inputRef = useRef(null);
  const scansRef = useRef([]);
  const scanQueueRef = useRef(Promise.resolve());

  const load = async () => {
    try {
      const { data } = await ordersAPI.getVerificationQueue();
      setOrders(data.orders || []);
    } catch (e) { toast.error(e.message); }
  };

  useEffect(() => { load(); }, []);

  const focusScanner = () => setTimeout(() => inputRef.current?.focus(), 0);

  useEffect(() => {
    if (selected) focusScanner();
  }, [selected, order]);

  const open = async (id) => {
    try {
      const { data } = await ordersAPI.getOne(id);
      setSelected(id);
      setOrder(data.order);
      setItems(data.items || []);
      setScans([]);
      scansRef.current = [];
      setSelectedBarcode('');
      setManualQuantity('1');
      setBarcode('');
      focusScanner();
    } catch (e) { toast.error(e.message); }
  };

  const countFor = (bc, source = scans) => source.filter((scan) => scan.barcode === bc).length;

  const processScan = async (code) => {
    try {
      const { data } = await verificationAPI.scan(selected, code, scansRef.current);
      const nextScan = { barcode: data.barcode };
      scansRef.current = data.scans || [...scansRef.current, nextScan];
      setScans(scansRef.current);
      setSelectedBarcode(data.barcode);
      const complete = items.length > 0 && items.every((item) => (
        countFor(item.variant_id?.barcode, scansRef.current) >= (item.picked_qty || 0)
      ));
      if (complete) await verify(scansRef.current);
    } catch (e) {
      toast.error(e.message);
    } finally {
      focusScanner();
    }
  };

  const scan = () => {
    const code = barcode.trim();
    if (!code || busy || !selected) return;
    setBarcode('');
    scanQueueRef.current = scanQueueRef.current
      .then(() => processScan(code))
      .catch(() => processScan(code));
  };

  const addManualQuantity = () => {
    const quantity = Number(manualQuantity);
    if (!selectedBarcode) {
      toast.error('Scan and select a SKU before adding a manual quantity.');
      focusScanner();
      return;
    }
    if (!Number.isInteger(quantity) || quantity < 1) {
      toast.error('Enter a valid quantity of at least 1.');
      focusScanner();
      return;
    }
    const selectedItem = items.find((item) => item.variant_id?.barcode === selectedBarcode);
    const remaining = (selectedItem?.picked_qty || 0) - countFor(selectedBarcode);
    if (quantity > remaining) {
      toast.error('Scan limit reached for this SKU.');
      focusScanner();
      return;
    }
    for (let index = 0; index < quantity; index += 1) {
      scanQueueRef.current = scanQueueRef.current
        .then(() => processScan(selectedBarcode))
        .catch(() => processScan(selectedBarcode));
    }
    setManualQuantity('1');
    focusScanner();
  };

  const verify = async (scanList = scans) => {
    if (busy) return;
    setBusy(true);
    try {
      const { data } = await verificationAPI.verify(selected, scanList);
      if (!data.verified) {
        data.mismatches?.forEach((mismatch) => toast.error(
          `Mismatch — Required: ${mismatch.expected}, Scanned: ${mismatch.scanned}, Remaining: ${mismatch.expected - mismatch.scanned}`,
        ));
        focusScanner();
        return;
      }
      toast.success('Gate verified. Stock deducted.');
      setSelected(null);
      setOrder(null);
      await load();
    } catch (e) { toast.error(e.message); }
    finally { setBusy(false); }
  };

  return (
    <div className="space-y-5 animate-fade-in">
      <div className="page-header">
        <div>
          <h1 className="page-title">Gate Verification</h1>
          <p className="text-xs text-text-secondary">Scan every picked piece before stock is deducted.</p>
        </div>
        <button onClick={load} className="btn-secondary"><RefreshCw size={13} /> Refresh</button>
      </div>
      {orders.length === 0 ? (
        <div className="card text-center py-16">
          <PackageCheck size={36} className="mx-auto text-success mb-3" />
          <p className="text-text-primary font-semibold">No orders waiting for verification</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {orders.map((item) => (
            <button key={item._id} onClick={() => open(item._id)} className="card text-left hover:border-accent/40 transition-all">
              <div className="flex justify-between gap-3">
                <div>
                  <div className="mono text-accent font-bold">{item.order_number}</div>
                  <div className="font-semibold mt-1">{item.customer_id?.name}</div>
                  <div className="text-xs text-text-muted mt-1">Picker: {item.assigned_picker?.name || '—'}</div>
                </div>
                <StatusBadge status={item.status} />
              </div>
              <div className="mt-4 flex justify-between text-xs text-text-secondary">
                <span>{item.total_items} SKUs</span><span className="mono font-bold">{item.total_qty} pcs</span>
              </div>
            </button>
          ))}
        </div>
      )}

      <Modal open={!!selected} onClose={() => !busy && setSelected(null)} title={order ? `Gate Check — ${order.order_number}` : 'Gate Check'} size="xl">
        {order && (
          <div className="space-y-4">
            <div className="p-3 rounded-xl bg-elevated border border-border flex justify-between">
              <div><div className="font-semibold">{order.customer_id?.name}</div><div className="text-xs text-text-muted">Picker: {order.assigned_picker?.name || '—'}</div></div>
              <StatusBadge status={order.status} />
            </div>
            <div className="p-4 rounded-xl border border-accent/30 bg-accent/5">
              <label className="label">Scanner input (auto-processes on Enter)</label>
              <input
                ref={inputRef}
                autoFocus
                className="input-field mono w-full text-lg py-3"
                placeholder="Scan barcode or type it and press Enter..."
                value={barcode}
                onChange={(e) => setBarcode(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && scan()}
                onBlur={focusScanner}
              />
              <div className="mt-3 flex flex-wrap items-end gap-2">
                <div className="w-44">
                  <label className="label">Manual Qty for selected SKU</label>
                  <input
                    className="input-field"
                    type="number"
                    min="1"
                    value={manualQuantity}
                    onChange={(event) => setManualQuantity(event.target.value)}
                    onKeyDown={(event) => event.key === 'Enter' && addManualQuantity()}
                  />
                </div>
                <button type="button" onClick={addManualQuantity} className="btn-secondary">Add Manual Qty</button>
                <p className="text-[11px] text-text-muted pb-2">Select a SKU by scanning it first. Manual quantity is validated against the order.</p>
              </div>
            </div>
            <div className="overflow-x-auto rounded-xl border border-border">
              <table className="table-base min-w-[720px]">
                <thead><tr><th>Product</th><th>Barcode</th><th>Required Qty</th><th>Scanned Qty</th><th>Remaining Qty</th><th>Status</th></tr></thead>
                <tbody>
                  {items.map((item) => {
                    const variant = item.variant_id;
                    const product = variant?.product_id;
                    const required = item.picked_qty || 0;
                    const scanned = countFor(variant?.barcode);
                    const remaining = Math.max(0, required - scanned);
                    return (
                      <tr key={item._id}>
                        <td><div className="flex items-center gap-2"><ProductImage product={product} className="w-9 h-9" /><div><div className="mono text-accent">{product?.style_code}</div><div className="text-xs">{product?.style_name} · {variant?.color} / {variant?.size}</div></div></div></td>
                        <td className="mono">{variant?.barcode}</td><td className="mono">{required}</td><td className="mono font-bold">{scanned}</td><td className="mono">{remaining}</td>
                        <td><span className={`badge ${remaining === 0 ? 'bg-success/10 text-success' : 'bg-warning/10 text-warning'}`}>{remaining === 0 ? 'Verified' : 'Pending'}</span></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="text-center text-xs text-text-muted">Verification completes automatically after the final valid scan.</p>
          </div>
        )}
      </Modal>
    </div>
  );
}
