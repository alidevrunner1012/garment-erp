import { useCallback, useEffect, useState } from 'react';
import { ImagePlus, Search, Star, Trash2, Upload } from 'lucide-react';
import toast from 'react-hot-toast';
import { productsAPI } from '../../services/api';
import Modal from '../../components/common/Modal';
import ProductImage from '../../components/common/ProductImage';
import Spinner from '../../components/common/Spinner';
import Pagination from '../../components/common/Pagination';

export default function ProductPhotoManager() {
  const [products, setProducts] = useState([]);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(null);
  const [images, setImages] = useState([]);
  const [files, setFiles] = useState([]);
  const [bulkFiles, setBulkFiles] = useState([]);
  const [busy, setBusy] = useState(false);

  const loadProducts = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await productsAPI.getAll({ search, active: 'true', limit: 50, page });
      setProducts(data.products || []);
      setTotal(data.total || 0);
    } catch (error) {
      toast.error(error.message);
    } finally {
      setLoading(false);
    }
  }, [search, page]);

  useEffect(() => { loadProducts(); }, [loadProducts]);

  const openManager = async (product) => {
    setSelected(product);
    setImages(product.images || []);
    try {
      const { data } = await productsAPI.getImages(product._id);
      setImages(data.images || []);
    } catch (error) {
      toast.error(error.message);
    }
  };

  const uploadForProduct = async () => {
    if (!selected || !files.length) return;
    setBusy(true);
    try {
      const { data } = await productsAPI.uploadImages(selected._id, files);
      setImages(data.images || []);
      setFiles([]);
      toast.success(`${data.created} photo${data.created === 1 ? '' : 's'} uploaded${data.duplicates ? ` · ${data.duplicates} duplicate${data.duplicates === 1 ? '' : 's'} skipped` : ''}`);
      loadProducts();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  };

  const uploadBulk = async () => {
    if (!bulkFiles.length) return;
    setBusy(true);
    try {
      const { data } = await productsAPI.bulkUploadImages(bulkFiles);
      toast.success(`${data.uploaded} photos uploaded · ${data.skipped} files skipped`);
      if (data.skipped_files?.length) toast.error(data.skipped_files.map((item) => `${item.filename}: ${item.reason}`).join('\n'), { duration: 7000 });
      setBulkFiles([]);
      loadProducts();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  };

  const setPrimary = async (image) => {
    try {
      const { data } = await productsAPI.setPrimaryImage(selected._id, image._id);
      setImages((current) => current.map((item) => ({ ...item, is_primary: item._id === data.image._id })));
      loadProducts();
    } catch (error) {
      toast.error(error.message);
    }
  };

  const removeImage = async (image) => {
    if (!window.confirm('Delete this product photo?')) return;
    try {
      await productsAPI.deleteImage(selected._id, image._id);
      setImages((current) => {
        const remaining = current.filter((item) => item._id !== image._id);
        if (image.is_primary && remaining.length) remaining[0] = { ...remaining[0], is_primary: true };
        return remaining;
      });
      loadProducts();
      toast.success('Photo deleted');
    } catch (error) {
      toast.error(error.message);
    }
  };

  return (
    <div className="space-y-5 animate-fade-in">
      <div className="page-header">
        <div><h1 className="page-title">Product Photos</h1><p className="text-xs text-text-secondary mt-1">Upload JPEG, PNG, or WebP images. Files are resized and stored as WebP.</p></div>
        <ImagePlus className="text-accent" />
      </div>

      <section className="card space-y-3">
        <div>
          <h2 className="section-title">Bulk photo upload</h2>
          <p className="text-xs text-text-muted mt-1">Name each file with its exact style code, for example <span className="mono">TS-100.jpg</span>. Optional numbered suffixes such as <span className="mono">TS-100__2.jpg</span> are accepted.</p>
        </div>
        <div className="flex flex-col sm:flex-row gap-2">
          <input type="file" accept="image/jpeg,image/png,image/webp" multiple className="input-field" onChange={(event) => setBulkFiles(Array.from(event.target.files || []))} />
          <button type="button" className="btn-primary shrink-0" disabled={busy || !bulkFiles.length} onClick={uploadBulk}><Upload size={14} />{busy ? 'Uploading...' : `Upload ${bulkFiles.length || ''} files`}</button>
        </div>
      </section>

      <div className="relative max-w-md">
        <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
        <input className="input-field pl-9" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Search style code, name, or brand..." />
      </div>

      {loading ? <div className="flex justify-center py-16"><Spinner size="lg" /></div> : products.length === 0 ? (
        <div className="card text-center py-12 text-text-muted">No products found.</div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
          {products.map((product) => (
            <article key={product._id} className="card flex items-center gap-3">
              <ProductImage product={product} className="w-16 h-16 shrink-0" />
              <div className="min-w-0 flex-1">
                <div className="mono text-accent text-sm">{product.style_code}</div>
                <div className="text-sm text-text-primary truncate">{product.style_name}</div>
                <div className="text-xs text-text-muted">{product.images?.length || 0} managed photos</div>
              </div>
              <button type="button" className="btn-secondary px-2" onClick={() => openManager(product)}>Manage</button>
            </article>
          ))}
        </div>
      )}
      {!loading && <Pagination page={page} total={total} limit={50} onChange={setPage} />}

      <Modal open={Boolean(selected)} onClose={() => { setSelected(null); setFiles([]); }} title={selected ? `Photos · ${selected.style_code}` : 'Product Photos'} size="lg">
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-2">
            <input type="file" accept="image/jpeg,image/png,image/webp" multiple className="input-field" onChange={(event) => setFiles(Array.from(event.target.files || []))} />
            <button type="button" className="btn-primary shrink-0" disabled={busy || !files.length} onClick={uploadForProduct}><Upload size={14} />{busy ? 'Uploading...' : 'Upload selected'}</button>
          </div>
          {images.length ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {images.map((image) => (
                <div key={image._id} className="rounded-xl border border-border bg-elevated p-2">
                  <ProductImage src={image.image_url} alt={image.alt_text} className="w-full aspect-square" />
                  <div className="flex items-center justify-between gap-2 mt-2">
                    {image.is_primary ? <span className="badge bg-accent/10 text-accent border border-accent/20"><Star size={10} /> Primary</span> : <button type="button" className="btn-ghost px-2 py-1 text-xs" onClick={() => setPrimary(image)}><Star size={12} /> Make primary</button>}
                    <button type="button" className="btn-ghost p-1.5 text-error" onClick={() => removeImage(image)} aria-label="Delete product photo"><Trash2 size={14} /></button>
                  </div>
                </div>
              ))}
            </div>
          ) : <p className="text-sm text-text-muted text-center py-8">No managed photos yet. The legacy photo, if any, remains available as a fallback.</p>}
        </div>
      </Modal>
    </div>
  );
}
