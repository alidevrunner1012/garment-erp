import { useState, useCallback, useRef } from 'react';
import { productsAPI, customersAPI, ordersAPI } from '../../services/api';
import Modal from '../../components/common/Modal';
import { Search, Plus, Minus, Trash2, ShoppingCart, User, CheckCircle, X, Package } from 'lucide-react';
import { debounce, availableStock, fmt } from '../../utils/helpers';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';

// ── Customer Search ────────────────────────────────────────────────────────
function CustomerSelect({ selected, onSelect }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [newForm, setNewForm] = useState({ name: '', phone: '', address: '', gst: '' });
  const [creating, setCreating] = useState(false);

  const doSearch = useCallback(
    debounce(async (q) => {
      if (!q || q.length < 2) { setResults([]); return; }
      setLoading(true);
      try {
        const { data } = await customersAPI.getAll({ search: q, limit: 10 });
        setResults(data.customers);
      } finally { setLoading(false); }
    }, 350),
    []
  );

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!newForm.name || !newForm.phone || !newForm.address) return toast.error('Name, phone, address required');
    setCreating(true);
    try {
      const { data } = await customersAPI.create(newForm);
      onSelect(data.customer);
      setShowNew(false);
      setQuery('');
      setResults([]);
      toast.success('Customer added');
    } catch (err) { toast.error(err.message); }
    finally { setCreating(false); }
  };

  if (selected) {
    return (
      <div className="flex items-center justify-between p-3 rounded-xl bg-elevated border border-accent/30">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-full bg-accent/10 flex items-center justify-center">
            <User size={14} className="text-accent" />
          </div>
          <div>
            <div className="font-semibold text-text-primary text-sm">{selected.name}</div>
            <div className="text-xs text-text-secondary">{selected.phone} · {selected.address}</div>
          </div>
        </div>
        <button onClick={() => onSelect(null)} className="btn-ghost py-1 px-2">
          <X size={13} />
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="relative">
        <User size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
        <input
          className="input-field pl-8"
          placeholder="Search customer by name or phone..."
          value={query}
          onChange={(e) => { setQuery(e.target.value); doSearch(e.target.value); }}
        />
      </div>
      {results.length > 0 && (
        <div className="rounded-xl border border-border bg-card shadow-xl overflow-hidden">
          {results.map(c => (
            <button
              key={c._id}
              onClick={() => { onSelect(c); setResults([]); setQuery(''); }}
              className="w-full text-left px-4 py-3 hover:bg-elevated border-b border-border/50 last:border-0 transition-colors"
            >
              <div className="font-medium text-text-primary text-sm">{c.name}</div>
              <div className="text-xs text-text-secondary">{c.phone} {c.gst ? `· GST: ${c.gst}` : ''}</div>
            </button>
          ))}
        </div>
      )}
      <button onClick={() => setShowNew(true)} className="btn-ghost text-xs w-full justify-center border border-dashed border-border-light py-2">
        <Plus size={12} /> Add New Customer
      </button>

      <Modal open={showNew} onClose={() => setShowNew(false)} title="Add New Customer" size="sm">
        <form onSubmit={handleCreate} className="space-y-3">
          <div>
            <label className="label">Name *</label>
            <input className="input-field" placeholder="Customer / Shop name" value={newForm.name}
              onChange={(e) => setNewForm(f => ({ ...f, name: e.target.value }))} autoFocus />
          </div>
          <div>
            <label className="label">Phone * (10 digits)</label>
            <input className="input-field mono" placeholder="9876543210" maxLength={10} value={newForm.phone}
              onChange={(e) => setNewForm(f => ({ ...f, phone: e.target.value.replace(/\D/g, '') }))} />
          </div>
          <div>
            <label className="label">Address *</label>
            <input className="input-field" placeholder="Shop / delivery address" value={newForm.address}
              onChange={(e) => setNewForm(f => ({ ...f, address: e.target.value }))} />
          </div>
          <div>
            <label className="label">GST Number (optional)</label>
            <input className="input-field mono uppercase" placeholder="22AAAAA0000A1Z5" value={newForm.gst}
              onChange={(e) => setNewForm(f => ({ ...f, gst: e.target.value.toUpperCase() }))} />
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={() => setShowNew(false)} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={creating} className="btn-primary">
              {creating ? 'Adding...' : 'Add Customer'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

// ── Product Search ─────────────────────────────────────────────────────────
function ProductSearch({ onAddToCart }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState(null); // selected product to pick variant

  const doSearch = useCallback(
    debounce(async (q) => {
      if (!q || q.length < 2) { setResults([]); return; }
      setLoading(true);
      try {
        const { data } = await productsAPI.search(q);
        setResults(data.results);
      } finally { setLoading(false); }
    }, 350),
    []
  );

  const handleAddVariant = (product, variant, qty) => {
    if (qty < 1) return toast.error('Quantity must be at least 1');
    const avail = availableStock(variant);
    if (qty > avail) return toast.error(`Only ${avail} available in stock`);
    onAddToCart({
      variant_id: variant._id,
      product_id: product._id,
      style_code: product.style_code,
      style_name: product.style_name,
      brand: product.brand,
      color: variant.color,
      size: variant.size,
      barcode: variant.barcode,
      qty,
      available: avail,
    });
    toast.success(`Added ${product.style_code} · ${variant.color}/${variant.size} × ${qty}`);
  };

  return (
    <div className="space-y-3">
      <div className="relative">
        <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
        {loading && <div className="absolute right-3 top-1/2 -translate-y-1/2 w-3 h-3 border border-accent border-t-transparent rounded-full animate-spin" />}
        <input
          className="input-field pl-8"
          placeholder="Search by style code, name or color..."
          value={query}
          onChange={(e) => { setQuery(e.target.value); doSearch(e.target.value); }}
          autoFocus
        />
      </div>

      {/* Product results */}
      <div className="space-y-2 max-h-[60vh] overflow-y-auto pr-1">
        {results.length === 0 && query.length >= 2 && !loading && (
          <p className="text-text-muted text-sm text-center py-6">No products found for "{query}"</p>
        )}
        {results.map(product => (
          <ProductCard key={product._id} product={product} onAddVariant={handleAddVariant} />
        ))}
      </div>
    </div>
  );
}

function ProductCard({ product, onAddVariant }) {
  const [open, setOpen] = useState(true);
  const [qtys, setQtys] = useState({});

  const setQty = (varId, val) => setQtys(q => ({ ...q, [varId]: val }));

  // Group variants by color
  const colorGroups = product.variants.reduce((acc, v) => {
    if (!acc[v.color]) acc[v.color] = [];
    acc[v.color].push(v);
    return acc;
  }, {});

  return (
    <div className="rounded-xl border border-border bg-elevated overflow-hidden">
      <button
        onClick={() => setOpen(o => !o)}
        className="w-full flex items-center justify-between px-4 py-3 hover:bg-border/30 transition-colors"
      >
        <div className="flex items-center gap-3 text-left">
          <div className="w-8 h-8 rounded-lg bg-accent/10 flex items-center justify-center flex-shrink-0">
            <Package size={14} className="text-accent" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="mono text-accent text-xs font-bold">{product.style_code}</span>
              <span className="font-semibold text-text-primary text-sm">{product.style_name}</span>
            </div>
            <div className="text-xs text-text-muted">{product.brand} · MRP {fmt.currency(product.mrp)}</div>
          </div>
        </div>
        <span className="text-text-muted text-xs">{open ? '▲' : '▼'}</span>
      </button>

      {open && (
        <div className="px-4 pb-4 border-t border-border space-y-3 pt-3">
          {Object.entries(colorGroups).map(([color, variants]) => (
            <div key={color}>
              <div className="text-xs font-semibold text-text-secondary uppercase tracking-wider mb-2">{color}</div>
              <div className="grid grid-cols-2 gap-2">
                {variants.map(v => {
                  const avail = availableStock(v);
                  const qty = qtys[v._id] || 1;
                  return (
                    <div
                      key={v._id}
                      className={`flex items-center justify-between p-2.5 rounded-lg border transition-colors ${
                        avail === 0
                          ? 'border-border/30 bg-base/40 opacity-50'
                          : 'border-border bg-card hover:border-border-light'
                      }`}
                    >
                      <div>
                        <span className="mono font-bold text-text-primary text-sm">{v.size}</span>
                        <div className={`text-xs mt-0.5 ${avail === 0 ? 'text-error' : avail <= 5 ? 'text-warning' : 'text-success'}`}>
                          {avail === 0 ? 'Out of stock' : `${avail} avail`}
                        </div>
                      </div>
                      {avail > 0 && (
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => setQty(v._id, Math.max(1, qty - 1))}
                            className="w-6 h-6 rounded-md bg-elevated hover:bg-border flex items-center justify-center"
                          >
                            <Minus size={10} />
                          </button>
                          <input
                            type="number"
                            min="1"
                            max={avail}
                            value={qty}
                            onChange={(e) => setQty(v._id, Math.max(1, Math.min(avail, parseInt(e.target.value) || 1)))}
                            className="w-10 text-center bg-elevated border border-border rounded-md text-xs font-mono py-1 focus:outline-none focus:border-accent/50"
                          />
                          <button
                            onClick={() => setQty(v._id, Math.min(avail, qty + 1))}
                            className="w-6 h-6 rounded-md bg-elevated hover:bg-border flex items-center justify-center"
                          >
                            <Plus size={10} />
                          </button>
                          <button
                            onClick={() => onAddVariant(product, v, qty)}
                            className="ml-1 w-7 h-7 rounded-md bg-accent hover:bg-accent-dim flex items-center justify-center"
                            title="Add to cart"
                          >
                            <ShoppingCart size={11} className="text-black" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Cart Panel ─────────────────────────────────────────────────────────────
function CartPanel({ items, onUpdateQty, onRemove }) {
  const totalPcs = items.reduce((s, i) => s + i.qty, 0);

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
      {items.map((item, idx) => (
        <div key={item.variant_id} className="flex items-center gap-2 p-2.5 rounded-xl bg-elevated border border-border">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="mono text-accent text-[10px] font-bold">{item.style_code}</span>
              <span className="text-xs text-text-secondary truncate">{item.color} / <span className="font-bold text-text-primary">{item.size}</span></span>
            </div>
            <div className="text-[10px] text-text-muted truncate">{item.style_name}</div>
          </div>
          <div className="flex items-center gap-1 flex-shrink-0">
            <button
              onClick={() => onUpdateQty(item.variant_id, Math.max(1, item.qty - 1))}
              className="w-5 h-5 rounded bg-border hover:bg-border-light flex items-center justify-center"
            >
              <Minus size={9} />
            </button>
            <span className="w-8 text-center mono text-xs font-bold text-text-primary">{item.qty}</span>
            <button
              onClick={() => onUpdateQty(item.variant_id, Math.min(item.available, item.qty + 1))}
              className="w-5 h-5 rounded bg-border hover:bg-border-light flex items-center justify-center"
            >
              <Plus size={9} />
            </button>
            <button onClick={() => onRemove(item.variant_id)} className="ml-1 w-5 h-5 rounded hover:bg-error/10 flex items-center justify-center text-text-muted hover:text-error">
              <Trash2 size={9} />
            </button>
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

// ── Main Page ──────────────────────────────────────────────────────────────
export default function NewOrder() {
  const navigate = useNavigate();
  const [customer, setCustomer] = useState(null);
  const [cart, setCart] = useState([]);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState(null);

  const handleAddToCart = (item) => {
    setCart(prev => {
      const existing = prev.findIndex(i => i.variant_id === item.variant_id);
      if (existing >= 0) {
        const updated = [...prev];
        const newQty = Math.min(item.available, updated[existing].qty + item.qty);
        updated[existing] = { ...updated[existing], qty: newQty };
        return updated;
      }
      return [...prev, item];
    });
  };

  const handleUpdateQty = (varId, qty) => {
    setCart(prev => prev.map(i => i.variant_id === varId ? { ...i, qty } : i));
  };

  const handleRemove = (varId) => {
    setCart(prev => prev.filter(i => i.variant_id !== varId));
  };

  const handleSubmit = async () => {
    if (!customer) return toast.error('Please select a customer');
    if (cart.length === 0) return toast.error('Cart is empty');
    setSubmitting(true);
    try {
      const { data } = await ordersAPI.place({
        customerId: customer._id,
        items: cart.map(i => ({ variantId: i.variant_id, qty: i.qty })),
        notes,
      });
      setSuccess(data.order);
      setCart([]);
      toast.success(`Order ${data.order.order_number} placed!`);
    } catch (e) { toast.error(e.message); }
    finally { setSubmitting(false); }
  };

  if (success) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-5 animate-fade-in">
        <div className="w-16 h-16 rounded-full bg-success/10 border border-success/30 flex items-center justify-center">
          <CheckCircle size={32} className="text-success" />
        </div>
        <div className="text-center">
          <h2 className="text-xl font-bold text-text-primary">Order Placed!</h2>
          <p className="text-text-secondary mt-1">Order <span className="mono text-accent font-bold">{success.order_number}</span> has been created</p>
          <p className="text-xs text-text-muted mt-1">{success.total_items} SKUs · {success.total_qty} pieces</p>
        </div>
        <div className="flex gap-3">
          <button onClick={() => setSuccess(null)} className="btn-primary">
            <Plus size={14} /> New Order
          </button>
          <button onClick={() => navigate('/salesman/orders')} className="btn-secondary">
            View Orders
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="animate-fade-in">
      <div className="page-header mb-5">
        <h1 className="page-title">New Order</h1>
        <div className="flex items-center gap-2 text-xs text-text-secondary">
          <ShoppingCart size={12} />
          {cart.length} SKUs in cart
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
        {/* Left: Product search (wider) */}
        <div className="lg:col-span-3 space-y-4">
          {/* Customer */}
          <div className="card">
            <h3 className="section-title mb-3 flex items-center gap-2">
              <User size={14} className="text-accent" /> Customer
            </h3>
            <CustomerSelect selected={customer} onSelect={setCustomer} />
          </div>

          {/* Product search */}
          <div className="card">
            <h3 className="section-title mb-3 flex items-center gap-2">
              <Search size={14} className="text-accent" /> Search Products
            </h3>
            <ProductSearch onAddToCart={handleAddToCart} />
          </div>
        </div>

        {/* Right: Cart */}
        <div className="lg:col-span-2">
          <div className="card sticky top-6">
            <h3 className="section-title mb-3 flex items-center gap-2">
              <ShoppingCart size={14} className="text-accent" /> Order Cart
            </h3>

            <CartPanel items={cart} onUpdateQty={handleUpdateQty} onRemove={handleRemove} />

            {cart.length > 0 && (
              <div className="mt-4 space-y-3 border-t border-border pt-4">
                <div>
                  <label className="label">Notes (optional)</label>
                  <textarea
                    className="input-field resize-none"
                    rows={2}
                    placeholder="Special instructions..."
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                  />
                </div>
                <button
                  onClick={handleSubmit}
                  disabled={submitting || !customer}
                  className="btn-primary w-full justify-center py-3 text-sm"
                >
                  {submitting ? 'Placing Order...' : !customer ? 'Select Customer First' : `Place Order (${cart.reduce((s, i) => s + i.qty, 0)} pcs)`}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
