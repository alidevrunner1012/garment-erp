import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, ShoppingCart, Plus } from 'lucide-react';
import { catalogueAPI } from '../../services/api';
import { availableStock, fmt } from '../../utils/helpers';
import { useSalesCart } from '../../context/SalesCartContext';
import ProductImage from '../../components/common/ProductImage';
import CartPanel from '../../components/salesman/CartPanel';
import Pagination from '../../components/common/Pagination';
import Spinner from '../../components/common/Spinner';
import toast from 'react-hot-toast';

export default function SalesmanCatalogue() {
  const { cart, addToCart, updateQty, remove } = useSalesCart();
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [brand, setBrand] = useState('');
  const [color, setColor] = useState('');
  const [customerView, setCustomerView] = useState(false);
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ products: [], categories: [], brands: [], colors: [], total: 0 });
  const [loading, setLoading] = useState(true);
  const limit = 18;

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(query.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    catalogueAPI.getAll({ search, category, brand, color, page, limit })
      .then(({ data: result }) => {
        if (active) setData(result);
      })
      .catch((error) => {
        if (active) toast.error(error.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [search, category, brand, color, page]);

  const addVariant = (product, variant, qty) => {
    if (!Number.isInteger(qty) || qty < 1) return toast.error('Quantity must be at least one');
    addToCart({
      variant_id: variant._id,
      product_id: product._id,
      style_code: product.style_code,
      style_name: product.style_name,
      brand: product.brand,
      image: product.image,
      images: product.images,
      color: variant.color,
      size: variant.size,
      barcode: variant.barcode,
      qty,
      available: availableStock(variant),
    });
    toast.success(`${product.style_code} ${variant.color}/${variant.size} added to cart`);
  };

  return (
    <div className="space-y-5 animate-fade-in">
      <div className="page-header">
        <div><h1 className="page-title">Sales Catalogue</h1><p className="text-xs text-text-secondary mt-1">Browse styles, choose size and color, then review the shared cart before checkout.</p></div>
        <div className="flex items-center gap-2">
          <button type="button" className={customerView ? 'btn-primary' : 'btn-secondary'} onClick={() => setCustomerView((value) => !value)}>
            {customerView ? 'Exit Customer View' : 'Customer View'}
          </button>
          {!customerView && <Link to="/salesman/new-order" className="btn-primary"><ShoppingCart size={14} /> Checkout · {cart.length}</Link>}
        </div>
      </div>
      {customerView && <p className="text-xs text-info rounded-lg border border-info/20 bg-info/5 px-3 py-2">Customer presentation mode is on. Stock counts, cart quantities, and checkout controls are removed from the page.</p>}

      <div className={`grid grid-cols-1 gap-5 ${customerView ? '' : 'xl:grid-cols-4'}`}>
        <section className={`${customerView ? '' : 'xl:col-span-3'} space-y-4`}>
          <div className={`card grid grid-cols-1 md:grid-cols-3 gap-3 ${customerView ? 'xl:grid-cols-4' : ''}`}>
            <label className="relative md:col-span-1">
              <span className="sr-only">Search catalogue</span>
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
              <input className="input-field pl-9" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search styles, brand, category..." />
            </label>
            <select className="input-field" value={category} onChange={(event) => { setCategory(event.target.value); setPage(1); }}>
              <option value="">All categories</option>
              {data.categories.map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
            <select className="input-field" value={brand} onChange={(event) => { setBrand(event.target.value); setPage(1); }}>
              <option value="">All brands</option>
              {data.brands.map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
            <select className="input-field" value={color} onChange={(event) => { setColor(event.target.value); setPage(1); }}>
              <option value="">All colors</option>
              {data.colors.map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </div>

          {loading ? <div className="flex justify-center py-16"><Spinner size="lg" /></div> : data.products.length === 0 ? (
            <div className="card text-center py-14 text-text-muted">No products match these filters.</div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-3">
              {data.products.map((product) => <CatalogueProductCard key={product._id} product={product} onAdd={addVariant} showStock={!customerView} showAdd={!customerView} />)}
            </div>
          )}
          {!loading && <Pagination page={page} total={data.total} limit={limit} onChange={setPage} />}
        </section>

        {!customerView && <aside className="xl:col-span-1">
          <div className="card xl:sticky xl:top-5 space-y-4">
            <h2 className="section-title flex items-center gap-2"><ShoppingCart size={14} className="text-accent" /> Shared cart</h2>
            <CartPanel items={cart} onUpdateQty={updateQty} onRemove={remove} />
            {cart.length > 0 && <Link to="/salesman/new-order" className="btn-primary w-full justify-center">Continue to order</Link>}
          </div>
        </aside>}
      </div>
    </div>
  );
}

function CatalogueProductCard({ product, onAdd, showStock, showAdd }) {
  const [quantities, setQuantities] = useState({});
  return (
    <article className="card p-0 overflow-hidden">
      <div className="flex gap-3 p-3 border-b border-border">
        <ProductImage product={product} className="w-20 h-20 shrink-0" />
        <div className="min-w-0">
          <div className="mono text-accent text-xs font-bold">{product.style_code}</div>
          <h2 className="text-sm font-semibold text-text-primary truncate">{product.style_name}</h2>
          <p className="text-xs text-text-muted truncate">{product.brand} · {product.category}</p>
          <p className="text-xs text-text-secondary mt-1">MRP {fmt.currency(product.mrp)}</p>
        </div>
      </div>
      <div className="p-3 space-y-2 max-h-64 overflow-y-auto">
        {product.variants.length === 0 ? <p className="text-xs text-text-muted">No active variants available.</p> : product.variants.map((variant) => {
          const available = availableStock(variant);
          const qty = quantities[variant._id] || 1;
          return (
            <div key={variant._id} className="flex items-center gap-2 justify-between rounded-lg border border-border bg-elevated p-2">
              <div className="min-w-0">
                <div className="text-xs text-text-primary truncate">{variant.color} · <b className="mono">{variant.size}</b></div>
                {showStock && <div className={`text-[10px] ${available === 0 ? 'text-warning' : 'text-success'}`}>{available} available{available === 0 ? ' · backorder' : ''}</div>}
              </div>
              {showAdd && <div className="flex items-center gap-1">
                <input
                  type="number"
                  min="1"
                  max="100000"
                  aria-label={`Quantity for ${product.style_code} ${variant.color} ${variant.size}`}
                  className="input-field w-16 py-1 px-2 text-center mono"
                  value={qty}
                  onChange={(event) => {
                    const quantity = Number.parseInt(event.target.value, 10);
                    setQuantities((current) => ({ ...current, [variant._id]: Math.min(100000, Math.max(1, quantity || 1)) }));
                  }}
                />
                <button type="button" className="btn-primary p-2" onClick={() => onAdd(product, variant, qty)} aria-label="Add variant to cart"><Plus size={13} /></button>
              </div>}
            </div>
          );
        })}
      </div>
    </article>
  );
}
