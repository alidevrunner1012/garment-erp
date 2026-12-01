import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle } from 'lucide-react';
import { shortagesAPI } from '../../services/api';
import { fmt } from '../../utils/helpers';
import ProductImage from './ProductImage';

export default function RecentShortages({ role }) {
  const [shortages, setShortages] = useState([]);
  const [error, setError] = useState('');
  const href = `/${role}/shortages`;

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const { data } = await shortagesAPI.getAll({ today: 'true', resolved: false, limit: 5 });
        if (active) {
          setShortages(data.shortages || []);
          setError('');
        }
      } catch (requestError) {
        if (active) setError(requestError.message);
      }
    };
    load();
    const timer = setInterval(load, 30000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  return (
    <section className="card" aria-live="polite">
      <div className="flex items-center justify-between mb-3">
        <h2 className="section-title flex items-center gap-2">
          <AlertTriangle size={14} className="text-warning" /> New Shortages Today
        </h2>
        <Link to={href} className="text-xs text-accent hover:underline">View all</Link>
      </div>
      {error ? <p className="text-sm text-error">{error}</p> : shortages.length === 0 ? (
        <p className="text-sm text-text-muted">No shortages recorded today.</p>
      ) : (
        <div className="space-y-2">
          {shortages.map((shortage) => {
            const variant = shortage.variant_id;
            const product = variant?.product_id;
            return (
              <div key={shortage._id} className="flex items-center gap-3 rounded-lg bg-elevated border border-border p-2">
                <ProductImage product={product} alt={`${product?.style_code || 'Product'} ${variant?.color || ''}`} className="w-10 h-10" />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-text-primary truncate">
                    <span className="mono text-accent">{product?.style_code}</span> · {variant?.color} / {variant?.size}
                  </div>
                  <div className="text-[10px] text-text-muted">
                    {shortage.order_id?.order_number || 'Order'} · {fmt.dateTime(shortage.created_at)}
                  </div>
                </div>
                <span className="mono font-bold text-error text-sm">−{shortage.shortage_qty}</span>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
