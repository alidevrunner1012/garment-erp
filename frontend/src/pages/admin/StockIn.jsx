import { useEffect, useRef, useState } from 'react';
import { stockInAPI } from '../../services/api';
import { CheckCircle, History, PackagePlus, ScanLine } from 'lucide-react';
import toast from 'react-hot-toast';

const createBatchId = () => (window.crypto?.randomUUID ? window.crypto.randomUUID() : `${Date.now()}-${Math.random()}`);

export default function StockIn() {
  const [barcode, setBarcode] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [reference, setReference] = useState('');
  const [rows, setRows] = useState([]);
  const [history, setHistory] = useState([]);
  const [selectedBarcode, setSelectedBarcode] = useState('');
  const [currentBatchId, setCurrentBatchId] = useState(createBatchId);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef(null);

  const focusScanner = () => setTimeout(() => inputRef.current?.focus(), 0);
  useEffect(() => { focusScanner(); }, []);

  const scan = async () => {
    const code = barcode.trim();
    if (!code || busy) return;
    setBarcode('');
    try {
      const { data } = await stockInAPI.scan(code);
      const variant = data.variant;
      setRows((previous) => {
        const existing = previous.find((row) => row.barcode === variant.barcode);
        if (existing) return previous.map((row) => row.barcode === variant.barcode ? { ...row, addedQty: row.addedQty + 1 } : row);
        return [...previous, { ...variant, addedQty: 1 }];
      });
      setSelectedBarcode(variant.barcode);
      toast.success(`${variant.product_id?.style_code || variant.barcode} +1`);
    } catch (e) { toast.error(e.message === 'Request failed' ? 'Barcode not found' : e.message); }
    finally { focusScanner(); }
  };

  const addBulk = () => {
    const amount = Number(quantity);
    if (!selectedBarcode) return toast.error('Scan a SKU first');
    if (!Number.isInteger(amount) || amount < 1) return toast.error('Enter a quantity of at least 1');
    setRows((previous) => previous.map((row) => row.barcode === selectedBarcode ? { ...row, addedQty: row.addedQty + amount } : row));
    setQuantity('1');
    toast.success(`Added ${amount} units`);
    focusScanner();
  };

  const confirm = async () => {
    if (!rows.length || busy) return;
    setBusy(true);
    try {
      const { data } = await stockInAPI.confirm(rows.map((row) => ({ variantId: row._id, quantity: row.addedQty })), currentBatchId, reference);
      toast.success(data.alreadyConfirmed ? 'This stock-in was already confirmed.' : 'Stock in confirmed successfully.');
      setRows([]);
      setSelectedBarcode('');
      setCurrentBatchId(createBatchId());
      setReference('');
      const historyResult = await stockInAPI.history({ limit: 20 });
      setHistory(historyResult.data.movements || []);
      focusScanner();
    } catch (e) { toast.error(e.message); }
    finally { setBusy(false); }
  };

  useEffect(() => {
    stockInAPI.history({ limit: 20 }).then(({ data }) => setHistory(data.movements || [])).catch((e) => toast.error(e.message));
  }, []);

  const totalUnits = rows.reduce((sum, row) => sum + row.addedQty, 0);

  return (
    <div className="space-y-5 animate-fade-in">
      <div className="page-header"><div><h1 className="page-title">Stock In / Add New Stock</h1><p className="text-xs text-text-secondary">Scan incoming garments continuously, or add bulk quantities.</p></div><PackagePlus className="text-accent" /></div>
      <div className="card border-accent/30">
        <label className="label">Barcode scanner (auto-processes on Enter)</label>
        <div className="flex gap-2">
          <input ref={inputRef} autoFocus className="input-field mono text-xl py-4 flex-1" placeholder="Scan or type barcode..." value={barcode} onChange={(e) => setBarcode(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && scan()} />
          <button onClick={scan} className="btn-primary px-5"><ScanLine size={16} /> Process</button>
        </div>
        <div className="mt-4 flex flex-wrap items-end gap-3">
          <div><label className="label">Quantity for selected SKU</label><input className="input-field w-44" type="number" min="1" value={quantity} onChange={(e) => setQuantity(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addBulk()} /></div>
          <button onClick={addBulk} className="btn-secondary">Add Quantity</button>
          <div className="flex-1 min-w-56"><label className="label">Reference / source (optional)</label><input className="input-field" value={reference} onChange={(e) => setReference(e.target.value)} placeholder="Factory delivery, invoice, etc." /></div>
        </div>
      </div>

      <div className="card p-0 overflow-hidden">
        <div className="px-5 py-4 border-b border-border flex items-center justify-between"><div className="section-title mb-0">Scanned Items</div><div className="text-xs text-text-secondary">{rows.length} SKUs · <b className="text-text-primary">{totalUnits} units</b> being added</div></div>
        <div className="overflow-x-auto">
          <table className="table-base min-w-[980px]"><thead><tr><th>Photo</th><th>Style Code</th><th>Product Name</th><th>Size</th><th>Color</th><th>Barcode</th><th>Previous Stock</th><th>Added Qty</th><th>New Stock</th></tr></thead>
            <tbody>{rows.length === 0 ? <tr><td colSpan="9" className="text-center py-12 text-text-muted">Scan a barcode to begin</td></tr> : rows.map((row) => <tr key={row.barcode} className={selectedBarcode === row.barcode ? 'bg-accent/5' : ''} onClick={() => setSelectedBarcode(row.barcode)}>
              <td>{row.product_id?.image ? <img src={row.product_id.image} alt="" className="w-10 h-10 rounded object-cover" /> : <div className="w-10 h-10 rounded bg-elevated" />}</td><td className="mono text-accent">{row.product_id?.style_code}</td><td>{row.product_id?.style_name}</td><td className="mono">{row.size}</td><td>{row.color}</td><td className="mono">{row.barcode}</td><td className="mono">{row.stock}</td><td className="mono font-bold text-success">{row.addedQty}</td><td className="mono font-bold">{row.stock + row.addedQty}</td>
            </tr>)}</tbody>
          </table>
        </div>
        <div className="p-4 border-t border-border flex justify-end"><button onClick={confirm} disabled={!rows.length || busy} className="btn-primary py-3"><CheckCircle size={15} />{busy ? 'Confirming...' : 'Confirm Stock In'}</button></div>
      </div>

      <div className="card p-0 overflow-hidden"><div className="px-5 py-4 border-b border-border flex items-center gap-2"><History size={15} className="text-accent" /><div className="section-title mb-0">Stock In History</div></div>
        <div className="overflow-x-auto"><table className="table-base min-w-[900px]"><thead><tr><th>Date / Time</th><th>Admin</th><th>Product</th><th>Barcode</th><th>Quantity</th><th>Previous Stock</th><th>New Stock</th></tr></thead><tbody>{history.length === 0 ? <tr><td colSpan="7" className="text-center py-8 text-text-muted">No stock-in history yet</td></tr> : history.map((movement) => <tr key={movement._id}><td className="text-xs">{new Date(movement.timestamp).toLocaleString()}</td><td>{movement.performed_by?.name || movement.performed_by?.username || '—'}</td><td>{movement.product_id?.style_name || movement.product_id?.style_code || '—'}</td><td className="mono">{movement.barcode}</td><td className="mono font-bold text-success">{movement.quantity}</td><td className="mono">{movement.previous_stock}</td><td className="mono">{movement.new_stock}</td></tr>)}</tbody></table></div>
      </div>
    </div>
  );
}
