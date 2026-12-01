import { Minus, Plus, ShoppingCart, Trash2 } from 'lucide-react';
import ProductImage from '../common/ProductImage';

export default function CartPanel({ items, onUpdateQty, onRemove }) {
  const totalPcs = items.reduce((sum, item) => sum + item.qty, 0);

  if (items.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-48 text-text-muted gap-2">
        <ShoppingCart size={32} className="opacity-30" />
        <p className="text-sm">Cart is empty</p>
        <p className="text-xs">Search and add products</p>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {items.map((item) => (
        <div key={item.variant_id} className="flex items-center gap-2 p-2.5 rounded-xl bg-elevated border border-border">
          <ProductImage product={item} className="w-9 h-9 shrink-0" />
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="mono text-accent text-[10px] font-bold">{item.style_code}</span>
              <span className="text-xs text-text-secondary truncate">{item.color} / <span className="font-bold text-text-primary">{item.size}</span></span>
            </div>
            <div className="text-[10px] text-text-muted truncate">{item.style_name}</div>
            {item.qty > item.available && <div className="text-[10px] text-warning">Only {item.available} available; {item.qty - item.available} may be short</div>}
          </div>
          <div className="flex items-center gap-1 flex-shrink-0">
            <button type="button" onClick={() => onUpdateQty(item.variant_id, Math.max(1, item.qty - 1))} className="w-5 h-5 rounded bg-border hover:bg-border-light flex items-center justify-center" aria-label="Decrease quantity"><Minus size={9} /></button>
            <span className="w-8 text-center mono text-xs font-bold text-text-primary">{item.qty}</span>
            <button type="button" onClick={() => onUpdateQty(item.variant_id, item.qty + 1)} className="w-5 h-5 rounded bg-border hover:bg-border-light flex items-center justify-center" aria-label="Increase quantity"><Plus size={9} /></button>
            <button type="button" onClick={() => onRemove(item.variant_id)} className="ml-1 w-5 h-5 rounded hover:bg-error/10 flex items-center justify-center text-text-muted hover:text-error" aria-label="Remove item"><Trash2 size={9} /></button>
          </div>
        </div>
      ))}
      <div className="flex justify-between pt-2 border-t border-border text-sm">
        <span className="text-text-secondary">{items.length} SKUs</span>
        <span className="font-bold text-text-primary">{totalPcs} pieces</span>
      </div>
    </div>
  );
}
