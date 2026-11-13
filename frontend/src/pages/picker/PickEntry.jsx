import { useEffect, useState, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ordersAPI, pickAPI } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { StatusBadge } from '../../components/common/Badge';
import { ArrowLeft, CheckCircle, AlertTriangle, MapPin, Package } from 'lucide-react';
import { fmt } from '../../utils/helpers';
import Spinner from '../../components/common/Spinner';
import toast from 'react-hot-toast';

function PickItemRow({ item, onChange, submitted }) {
  const v = item.variant_id;
  const p = v?.product_id;
  const rack = v?.rack_id;
  const picked = item._picked ?? item.ordered_qty;
  const isShort = picked < item.ordered_qty;
  const isComplete = picked === item.ordered_qty;

  return (
    <div className={`p-4 rounded-2xl border transition-all ${
      submitted
        ? isComplete ? 'bg-success/5 border-success/30' : 'bg-error/5 border-error/30'
        : 'bg-card border-border hover:border-border-light'
    }`}>
      <div className="flex items-start justify-between gap-4">
        {/* Item info */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="mono text-accent font-bold text-sm">{p?.style_code}</span>
            <span className="font-semibold text-text-primary">{p?.style_name}</span>
          </div>
          <div className="flex items-center gap-4 mt-1.5 text-sm">
            <span className="flex items-center gap-1">
              <span className="w-3 h-3 rounded-full bg-text-muted/30" style={{ backgroundColor: v?.color?.toLowerCase() === 'black' ? '#333' : v?.color?.toLowerCase() === 'white' ? '#eee' : undefined }} />
              <span className="text-text-secondary">{v?.color}</span>
            </span>
            <span className="font-bold mono text-text-primary bg-elevated px-2 py-0.5 rounded text-xs">{v?.size}</span>
            <span className="text-text-muted mono text-xs">{v?.barcode}</span>
          </div>

          {/* Rack location - prominent */}
          {rack && (
            <div className="mt-2 flex items-center gap-2 px-3 py-1.5 rounded-lg bg-info/10 border border-info/20 w-fit">
              <MapPin size={12} className="text-info" />
              <span className="mono text-info font-bold text-sm">{rack.rack_code}</span>
              <span className="text-info/70 text-xs">{rack.location_desc}</span>
            </div>
          )}
        </div>

        {/* Qty input */}
        <div className="flex flex-col items-end gap-2 flex-shrink-0">
          <div className="flex items-center gap-2">
            <div className="text-right">
              <div className="text-xs text-text-muted">Ordered</div>
              <div className="mono text-xl font-bold text-text-primary">{item.ordered_qty}</div>
            </div>
          </div>

          {!submitted ? (
            <div>
              <div className="text-xs text-text-muted text-right mb-1">Picked</div>
              <input
                type="number"
                min="0"
                max={item.ordered_qty}
                value={picked}
                onChange={(e) => {
                  const val = Math.max(0, Math.min(item.ordered_qty, parseInt(e.target.value) || 0));
                  onChange(item._id, val);
                }}
                className={`w-24 text-center mono text-2xl font-bold py-2 px-3 rounded-xl border-2 bg-elevated focus:outline-none transition-all ${
                  picked === 0
                    ? 'border-error/40 text-error focus:border-error'
                    : picked < item.ordered_qty
                    ? 'border-warning/40 text-warning focus:border-warning'
                    : 'border-success/40 text-success focus:border-success'
                }`}
              />
              {isShort && picked > 0 && (
                <div className="text-xs text-warning text-right mt-1">
                  Short: {item.ordered_qty - picked}
                </div>
              )}
              {picked === 0 && (
                <div className="text-xs text-error text-right mt-1">Will mark short</div>
              )}
            </div>
          ) : (
            <div className="text-right">
              <div className="text-xs text-text-muted">Picked</div>
              <div className={`mono text-2xl font-bold ${isComplete ? 'text-success' : 'text-error'}`}>
                {picked}
              </div>
              {isShort && <div className="text-xs text-error">Short: {item.ordered_qty - picked}</div>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function PickEntry() {
  const { orderId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [order, setOrder] = useState(null);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [result, setResult] = useState(null);
  const [shortageReason, setShortageReason] = useState('');
  const submittingRef = useRef(false);

  useEffect(() => {
    ordersAPI.getOne(orderId).then(({ data }) => {
      setOrder(data.order);
      // Existing picked quantities are preserved; unpicked items start at zero.
      const enriched = data.items.map(item => ({
        ...item,
        _picked: item.picked_qty || 0,
      }));
      setItems(enriched);
    }).catch(e => { toast.error(e.message); navigate('/picker'); })
      .finally(() => setLoading(false));
  }, [orderId]);

  const handleChange = (itemId, val) => {
    setItems(prev => prev.map(i => i._id === itemId ? { ...i, _picked: val } : i));
  };

  const totalOrdered = items.reduce((s, i) => s + i.ordered_qty, 0);
  const totalPicked = items.reduce((s, i) => s + (i._picked ?? i.ordered_qty), 0);
  const hasShortage = items.some(i => (i._picked ?? i.ordered_qty) < i.ordered_qty);

  const handleSubmit = async (automatic = false) => {
    if (submittingRef.current) return;
    const pendingItems = items.filter(i => i.status !== 'picked');
    if (pendingItems.length === 0) return toast.error('All items already picked');

    if (hasShortage) {
      if (!shortageReason.trim()) return toast.error('Enter a reason before closing a partial order.');
      if (!automatic && !window.confirm('Close this order with the recorded shortage?')) return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    try {
      const picks = pendingItems.map(item => ({
        orderItemId: item._id,
        variantId: item.variant_id?._id || item.variant_id,
        pickedQty: item._picked ?? item.ordered_qty,
      }));

      const { data } = await pickAPI.submit(orderId, picks, shortageReason);
      setResult(data);
      setSubmitted(true);
      toast.success(`Pick submitted! Order is ${data.orderStatus}`);
    } catch (e) { toast.error(e.message); }
    finally { submittingRef.current = false; setSubmitting(false); }
  };

  useEffect(() => {
    if (!loading && !submitted && !hasShortage && items.length > 0 && items.every(i => (i._picked ?? i.ordered_qty) >= i.ordered_qty)) {
      handleSubmit(true);
    }
  }, [loading, submitted, items, hasShortage]);

  if (loading) {
    return <div className="flex justify-center py-20"><Spinner size="lg" /></div>;
  }

  return (
    <div className="space-y-5 animate-fade-in">
      {/* Header */}
      <div className="flex items-center gap-3">
        <button onClick={() => navigate('/picker')} className="btn-ghost p-2 rounded-xl">
          <ArrowLeft size={16} />
        </button>
        <div className="flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="page-title mb-0">{order?.order_number}</h1>
            {order && <StatusBadge status={order.status} />}
          </div>
          <p className="text-xs text-text-secondary mt-0.5">
            {order?.customer_id?.name} · {items.length} SKUs · {totalOrdered} pieces
          </p>
        </div>
      </div>

      {/* Progress bar */}
      <div className="card py-3">
        <div className="flex items-center justify-between text-sm mb-2">
          <span className="text-text-secondary">Pick Progress</span>
          <span className="mono font-bold">
            <span className={totalPicked < totalOrdered ? 'text-warning' : 'text-success'}>{totalPicked}</span>
            <span className="text-text-muted"> / {totalOrdered} pcs</span>
          </span>
        </div>
        <div className="h-2 bg-elevated rounded-full overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-500 ${totalPicked < totalOrdered ? 'bg-warning' : 'bg-success'}`}
            style={{ width: `${totalOrdered > 0 ? (totalPicked / totalOrdered) * 100 : 0}%` }}
          />
        </div>
        {hasShortage && (
          <div className="flex items-center gap-1.5 mt-2 text-xs text-warning">
            <AlertTriangle size={11} />
            {items.filter(i => (i._picked ?? i.ordered_qty) < i.ordered_qty).length} item(s) have shortage
          </div>
        )}
        {hasShortage && !submitted && (
          <input
            className="input-field mt-3"
            placeholder="Shortage reason (required to close)"
            value={shortageReason}
            onChange={(e) => setShortageReason(e.target.value)}
          />
        )}
      </div>

      {/* Items */}
      <div className="space-y-3">
        {items.map(item => (
          <PickItemRow
            key={item._id}
            item={item}
            onChange={handleChange}
            submitted={submitted}
          />
        ))}
      </div>

      {/* Submit / Result */}
      {submitted && result ? (
        <div className={`card border-2 text-center py-8 ${result.orderStatus === 'completed' ? 'border-success/40' : 'border-warning/40'}`}>
          {result.orderStatus === 'completed'
            ? <CheckCircle size={40} className="text-success mx-auto mb-3" />
            : <AlertTriangle size={40} className="text-warning mx-auto mb-3" />
          }
          <h3 className="font-bold text-lg text-text-primary">
            Order {result.orderStatus === 'completed' ? 'Completed!' : result.orderStatus === 'partial' ? 'Partially Fulfilled' : 'Updated'}
          </h3>
          {result.shortages > 0 && (
            <p className="text-sm text-warning mt-1">{result.shortages} shortage(s) recorded</p>
          )}
          <button onClick={() => navigate('/picker')} className="btn-primary mt-5 mx-auto">
            Back to Queue
          </button>
        </div>
      ) : (
        !submitted && (
          <div className="sticky bottom-4">
            <button
              onClick={handleSubmit}
              disabled={submitting || submitted}
              className={`w-full py-4 rounded-2xl font-bold text-base transition-all ${
                hasShortage
                  ? 'bg-warning/10 border-2 border-warning/40 text-warning hover:bg-warning/20'
                  : 'bg-success/10 border-2 border-success/40 text-success hover:bg-success/20'
              } disabled:opacity-50`}
            >
              {submitting
                ? 'Submitting...'
                : hasShortage
                ? `⚠️ Submit with Shortage (${totalPicked}/${totalOrdered} pcs)`
                : `✓ Submit Pick — All ${totalOrdered} pieces`
              }
            </button>
          </div>
        )
      )}
    </div>
  );
}
