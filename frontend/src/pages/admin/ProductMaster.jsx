import { useEffect, useState, useCallback } from 'react';
import * as XLSX from 'xlsx';
import { productsAPI } from '../../services/api';
import DataTable from '../../components/common/DataTable';
import Modal from '../../components/common/Modal';
import Pagination from '../../components/common/Pagination';
import {
  Plus,
  Search,
  Pencil,
  ToggleLeft,
  ToggleRight,
  Upload,
  FileSpreadsheet,
  Image as ImageIcon
} from 'lucide-react';
import { fmt, debounce } from '../../utils/helpers';
import toast from 'react-hot-toast';

const EMPTY = {
  style_code: '',
  style_name: '',
  category: '',
  brand: '',
  mrp: '',
  size: '',
  image: '',
  active: true
};

const toDataUrl = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;

    reader.readAsDataURL(file);
  });

export default function ProductMaster() {
  const [products, setProducts] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');

  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(false);
  const [bulkModal, setBulkModal] = useState(false);
  const [editing, setEditing] = useState(null);

  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);

  const LIMIT = 25;

  const load = useCallback(async () => {
    setLoading(true);

    try {
      const { data } = await productsAPI.getAll({
        search,
        page,
        limit: LIMIT
      });

      setProducts(data.products);
      setTotal(data.total);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setLoading(false);
    }
  }, [search, page]);

  useEffect(() => {
    load();
  }, [load]);

  const debouncedSearch = useCallback(
    debounce((value) => {
      setSearch(value);
      setPage(1);
    }, 400),
    []
  );

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY);
    setModal(true);
  };

  const openEdit = (product) => {
    setEditing(product);

    setForm({
      ...EMPTY,
      ...product
    });

    setModal(true);
  };

  // IMAGE UPLOAD
  const handleImage = async (e) => {
    const file = e.target.files?.[0];

    if (!file) return;

    if (!file.type.startsWith('image/')) {
      toast.error('Please select an image file');
      return;
    }

    if (file.size > 3 * 1024 * 1024) {
      toast.error('Image must be under 3MB');
      return;
    }

    try {
      const image = await toDataUrl(file);

      setForm((current) => ({
        ...current,
        image
      }));
    } catch (error) {
      toast.error('Failed to load image');
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();

    if (
      !form.style_code ||
      !form.style_name ||
      !form.category ||
      !form.brand ||
      form.mrp === ''
    ) {
      toast.error('All required fields needed');
      return;
    }

    setSaving(true);

    try {
      if (editing) {
        await productsAPI.update(editing._id, form);
        toast.success('Product updated');
      } else {
        await productsAPI.create(form);
        toast.success('Product created');
      }

      setModal(false);
      load();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (product) => {
    try {
      await productsAPI.update(product._id, {
        active: !product.active
      });

      toast.success('Status updated');
      load();
    } catch (e) {
      toast.error(e.message);
    }
  };

  const columns = [
    {
      key: 'image',
      header: 'Photo',
      render: (value) =>
        value ? (
          <img
            src={value}
            alt="SKU"
            className="w-10 h-10 rounded-lg object-cover border border-border"
          />
        ) : (
          <div className="w-10 h-10 rounded-lg bg-elevated border border-border flex items-center justify-center">
            <ImageIcon size={14} />
          </div>
        )
    },

    {
      key: 'style_code',
      header: 'Style Code',
      render: (value) => (
        <span className="mono text-accent">
          {value}
        </span>
      )
    },

    {
      key: 'style_name',
      header: 'Style Name'
    },

    {
      key: 'category',
      header: 'Category'
    },

    {
      key: 'brand',
      header: 'Brand'
    },

    {
      key: 'size',
      header: 'Size',
      render: (value) => (
        <span className="mono font-bold">
          {value || '—'}
        </span>
      )
    },

    {
      key: 'mrp',
      header: 'MRP',
      render: (value) => (
        <span className="mono">
          {fmt.currency(value)}
        </span>
      )
    },

    {
      key: 'active',
      header: 'Status',
      render: (value) => (
        <span
          className={`badge ${
            value
              ? 'bg-success/10 text-success'
              : 'bg-error/10 text-error'
          } border`}
        >
          {value ? 'Active' : 'Inactive'}
        </span>
      )
    },

    {
      key: '_id',
      header: 'Actions',
      render: (_, row) => (
        <div className="flex gap-1">
          <button
            onClick={() => openEdit(row)}
            className="btn-ghost py-1 px-2 text-xs"
          >
            <Pencil size={12} />
          </button>

          <button
            onClick={() => toggleActive(row)}
            className="btn-ghost py-1 px-2 text-xs"
          >
            {row.active ? (
              <ToggleRight
                size={12}
                className="text-success"
              />
            ) : (
              <ToggleLeft size={12} />
            )}
          </button>
        </div>
      )
    }
  ];

  return (
    <div className="space-y-4 animate-fade-in">

      {/* HEADER */}
      <div className="page-header">
        <h1 className="page-title">
          Product Master
        </h1>

        <div className="flex gap-2">
          <button
            onClick={() => setBulkModal(true)}
            className="btn-secondary"
          >
            <FileSpreadsheet size={14} />
            Bulk Excel
          </button>

          <button
            onClick={openCreate}
            className="btn-primary"
          >
            <Plus size={14} />
            Add Product
          </button>
        </div>
      </div>

      {/* SEARCH */}
      <div className="relative w-72">
        <Search
          size={14}
          className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted"
        />

        <input
          className="input-field pl-8"
          placeholder="Search style, brand..."
          onChange={(e) =>
            debouncedSearch(e.target.value)
          }
        />
      </div>

      {/* TABLE */}
      <DataTable
        columns={columns}
        data={products}
        loading={loading}
        emptyMsg="No products found"
      />

      <Pagination
        page={page}
        total={total}
        limit={LIMIT}
        onChange={setPage}
      />

      {/* ADD / EDIT PRODUCT */}
      <Modal
        open={modal}
        onClose={() => setModal(false)}
        title={editing ? 'Edit Product' : 'Add Product'}
      >
        <form
          onSubmit={handleSave}
          className="space-y-4"
        >

          <div className="grid grid-cols-2 gap-4">

            <div>
              <label className="label">
                Style Code *
              </label>

              <input
                className="input-field uppercase"
                value={form.style_code}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    style_code:
                      e.target.value.toUpperCase()
                  }))
                }
                disabled={!!editing}
              />
            </div>

            <div>
              <label className="label">
                MRP (₹) *
              </label>

              <input
                className="input-field"
                type="number"
                min="0"
                value={form.mrp}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    mrp: e.target.value
                  }))
                }
              />
            </div>

          </div>

          <div>
            <label className="label">
              Style Name *
            </label>

            <input
              className="input-field"
              value={form.style_name}
              onChange={(e) =>
                setForm((f) => ({
                  ...f,
                  style_name: e.target.value
                }))
              }
            />
          </div>

          <div className="grid grid-cols-3 gap-4">

            <div>
              <label className="label">
                Category *
              </label>

              <input
                className="input-field"
                value={form.category}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    category: e.target.value
                  }))
                }
              />
            </div>

            <div>
              <label className="label">
                Brand *
              </label>

              <input
                className="input-field"
                value={form.brand}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    brand: e.target.value
                  }))
                }
              />
            </div>

            <div>
              <label className="label">
                Size
              </label>

              <input
                className="input-field"
                placeholder="M / L / XL"
                value={form.size}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    size: e.target.value
                  }))
                }
              />
            </div>

          </div>

          {/* IMAGE */}
          <div>
            <label className="label">
              SKU / Style Photo
            </label>

            <input
              type="file"
              accept="image/*"
              className="input-field"
              onChange={handleImage}
            />

            {form.image && (
              <img
                src={form.image}
                alt="Preview"
                className="mt-2 w-20 h-20 rounded-xl object-cover border border-border"
              />
            )}
          </div>

          {/* BUTTONS */}
          <div className="flex justify-end gap-2">

            <button
              type="button"
              onClick={() => setModal(false)}
              className="btn-secondary"
            >
              Cancel
            </button>

            <button
              disabled={saving}
              className="btn-primary"
            >
              {saving
                ? 'Saving...'
                : editing
                ? 'Update'
                : 'Create'}
            </button>

          </div>

        </form>
      </Modal>

      {/* BULK EXCEL */}
      <BulkModal
        open={bulkModal}
        onClose={() => setBulkModal(false)}
        onDone={load}
      />

    </div>
  );
}


/* =====================================================
   BULK EXCEL MODAL
===================================================== */

function BulkModal({
  open,
  onClose,
  onDone
}) {
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);

  const upload = async () => {
    if (!file) {
      toast.error('Choose an Excel file');
      return;
    }

    setBusy(true);

    try {
      const buffer = await file.arrayBuffer();

      const workbook = XLSX.read(buffer, {
        type: 'array'
      });

      const sheet =
        workbook.Sheets[workbook.SheetNames[0]];

      const rows = XLSX.utils.sheet_to_json(
        sheet,
        {
          defval: ''
        }
      );

      if (!rows.length) {
        throw new Error(
          'Excel has no rows'
        );
      }

      const products = rows.map((row) => ({
        style_code:
          row.style_code ||
          row.StyleCode ||
          row['Style Code'] ||
          '',

        style_name:
          row.style_name ||
          row.StyleName ||
          row['Style Name'] ||
          '',

        category:
          row.category ||
          row.Category ||
          '',

        brand:
          row.brand ||
          row.Brand ||
          '',

        mrp:
          row.mrp ||
          row.MRP ||
          0,

        size:
          row.size ||
          row.Size ||
          '',

        image:
          row.image ||
          row.image_url ||
          row.Image ||
          '',

        color:
          row.color ||
          row.Color ||
          '',

        barcode:
          row.barcode ||
          row.Barcode ||
          '',

        stock:
          row.stock ||
          row.Stock ||
          0,

        rack_code:
          row.rack_code ||
          row['Rack Code'] ||
          '',

        low_stock_threshold:
          row.low_stock_threshold ||
          10
      }));

      const { data } =
        await productsAPI.bulkCreate(
          products
        );

      setResult(data);

      onDone();

      toast.success(
        'Excel imported successfully'
      );

    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Bulk Product Import"
      size="lg"
    >

      <div className="space-y-4">

        <div className="p-4 rounded-xl bg-elevated border border-border text-sm">

          <b>
            Excel columns:
          </b>

          <div className="mt-1">
            style_code, style_name, category,
            brand, mrp, size, image, color,
            barcode, stock, rack_code
          </div>

          <div className="text-xs text-text-muted mt-2">
            First row must contain column names.
            Multiple rows can be used for different
            variants of the same product.
          </div>

        </div>

        <input
          type="file"
          accept=".xlsx,.xls,.csv"
          className="input-field"
          onChange={(e) => {
            setFile(e.target.files?.[0]);
            setResult(null);
          }}
        />

        {result && (
          <div className="p-3 rounded-xl border border-success/20 bg-success/5 text-sm">
            <b>
              {result.created}
            </b>{' '}
            products added ·{' '}

            <b>
              {result.skipped}
            </b>{' '}
            skipped
          </div>
        )}

        <div className="flex justify-end gap-2">

          <button
            onClick={onClose}
            className="btn-secondary"
          >
            Close
          </button>

          <button
            onClick={upload}
            disabled={busy || !file}
            className="btn-primary"
          >
            <Upload size={14} />

            {busy
              ? 'Importing...'
              : 'Import Products'}
          </button>

        </div>

      </div>

    </Modal>
  );
}