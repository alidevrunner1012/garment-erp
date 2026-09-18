import { useEffect, useState, useCallback } from 'react';
import { racksAPI } from '../../services/api';
import DataTable from '../../components/common/DataTable';
import Modal from '../../components/common/Modal';
import { Plus, Pencil, Trash2, MapPin } from 'lucide-react';
import toast from 'react-hot-toast';

const EMPTY = { rack_code: '', location_desc: '', zone: '' };

export default function RackManagement() {
  const [racks, setRacks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const [varModal, setVarModal] = useState(null);
  const [rackVariants, setRackVariants] = useState([]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await racksAPI.getAll();
      setRacks(data.racks);
    } catch (e) { toast.error(e.message); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const openCreate = () => { setEditing(null); setForm(EMPTY); setModal(true); };
  const openEdit = (r) => { setEditing(r); setForm({ rack_code: r.rack_code, location_desc: r.location_desc, zone: r.zone || '' }); setModal(true); };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.rack_code || !form.location_desc) return toast.error('Rack code and location required');
    setSaving(true);
    try {
      if (editing) { await racksAPI.update(editing._id, form); toast.success('Rack updated'); }
      else { await racksAPI.create(form); toast.success('Rack created'); }
      setModal(false);
      load();
    } catch (e) { toast.error(e.message); }
    finally { setSaving(false); }
  };

  const handleDelete = async (r) => {
    if (!window.confirm(`Delete rack "${r.rack_code}"? This will fail if variants are assigned.`)) return;
    try {
      await racksAPI.delete(r._id);
      toast.success('Rack deleted');
      load();
    } catch (e) { toast.error(e.message); }
  };

  const openVariants = async (r) => {
    try {
      const { data } = await racksAPI.getVariants(r._id);
      setRackVariants(data.variants);
      setVarModal(r);
    } catch (e) { toast.error(e.message); }
  };

  const cols = [
    {
      key: 'rack_code', header: 'Rack Code',
      render: (v) => <span className="mono font-bold text-accent">{v}</span>,
    },
    { key: 'location_desc', header: 'Location Description' },
    {
      key: 'zone', header: 'Zone',
      render: (v) => v ? <span className="badge bg-info/10 text-info border border-info/20">{v}</span> : <span className="text-text-muted">—</span>,
    },
    {
      key: '_id', header: 'Actions',
      render: (_, row) => (
        <div className="flex gap-1">
          <button onClick={(e) => { e.stopPropagation(); openVariants(row); }} className="btn-ghost py-1 px-2 text-xs" title="View variants">
            <MapPin size={12} />
          </button>
          <button onClick={(e) => { e.stopPropagation(); openEdit(row); }} className="btn-ghost py-1 px-2 text-xs">
            <Pencil size={12} />
          </button>
          <button onClick={(e) => { e.stopPropagation(); handleDelete(row); }} className="btn-ghost py-1 px-2 text-xs hover:text-error">
            <Trash2 size={12} />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4 animate-fade-in">
      <div className="page-header">
        <h1 className="page-title">Rack Master</h1>
        <button onClick={openCreate} className="btn-primary"><Plus size={14} /> Add Rack</button>
      </div>

      <DataTable columns={cols} data={racks} loading={loading} emptyMsg="No racks defined" />

      {/* Create/Edit Modal */}
      <Modal open={modal} onClose={() => setModal(false)} title={editing ? 'Edit Rack' : 'Add Rack'} size="sm">
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label">Rack Code *</label>
              <input className="input-field mono uppercase" placeholder="e.g. A-01" value={form.rack_code}
                onChange={(e) => setForm(f => ({ ...f, rack_code: e.target.value.toUpperCase() }))}
                disabled={!!editing} />
            </div>
            <div>
              <label className="label">Zone</label>
              <input className="input-field" placeholder="e.g. A, B, C" value={form.zone}
                onChange={(e) => setForm(f => ({ ...f, zone: e.target.value }))} />
            </div>
          </div>
          <div>
            <label className="label">Location Description *</label>
            <input className="input-field" placeholder="e.g. Zone A, Row 1, Shelf 2" value={form.location_desc}
              onChange={(e) => setForm(f => ({ ...f, location_desc: e.target.value }))} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModal(false)} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="btn-primary">
              {saving ? 'Saving...' : editing ? 'Update' : 'Create'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Rack variants viewer */}
      <Modal open={!!varModal} onClose={() => setVarModal(null)} title={`Rack ${varModal?.rack_code} — Variants`} size="md">
        {rackVariants.length === 0
          ? <p className="text-text-secondary text-sm text-center py-8">No variants assigned to this rack.</p>
          : (
            <div className="space-y-2 max-h-96 overflow-y-auto">
              {rackVariants.map(v => (
                <div key={v._id} className="flex items-center justify-between p-3 rounded-lg bg-elevated border border-border">
                  <div>
                    <span className="mono text-accent text-xs">{v.product_id?.style_code}</span>
                    <span className="text-text-secondary text-xs ml-2">{v.product_id?.style_name}</span>
                  </div>
                  <div className="flex items-center gap-3 text-xs">
                    <span className="text-text-secondary">{v.color} / <span className="mono font-bold text-text-primary">{v.size}</span></span>
                    <span className={`mono font-semibold ${v.stock - v.reserved_stock <= 0 ? 'text-error' : 'text-success'}`}>
                      Stock: {Math.max(0, v.stock - v.reserved_stock)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )
        }
      </Modal>
    </div>
  );
}
