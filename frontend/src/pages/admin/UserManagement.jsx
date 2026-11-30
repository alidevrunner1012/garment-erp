import { useEffect, useState, useCallback } from 'react';
import { authAPI } from '../../services/api';
import DataTable from '../../components/common/DataTable';
import Modal from '../../components/common/Modal';
import { RoleBadge } from '../../components/common/Badge';
import { Plus, Pencil, ShieldCheck, ShieldOff } from 'lucide-react';
import { fmt } from '../../utils/helpers';
import toast from 'react-hot-toast';

const ROLES = ['admin', 'manager', 'salesman', 'picker'];
const PORTALS = ['warehouse', 'factory', 'office'];
const FACTORY_ROLES = [
  'purchase', 'store', 'lab_coordinator', 'quality', 'merchandiser', 'cutting',
  'production', 'jobwork_manager', 'finishing', 'packing', 'dispatch', 'accounts',
  'management', 'factory_admin',
];
const EMPTY = {
  username: '',
  password: '',
  name: '',
  role: 'salesman',
  active: true,
  portals: ['warehouse'],
  factory_roles: [],
};

export default function UserManagement() {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await authAPI.getUsers();
      setUsers(data.users);
    } catch (e) { toast.error(e.message); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const openCreate = () => { setEditing(null); setForm(EMPTY); setModal(true); };
  const openEdit = (u) => {
    setEditing(u);
    setForm({
      username: u.username,
      name: u.name,
      role: u.role,
      password: '',
      active: u.active,
      portals: u.portals?.length ? u.portals : ['warehouse'],
      factory_roles: u.factory_roles || [],
    });
    setModal(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.name || !form.role) return toast.error('Name and role required');
    if (!editing && (!form.username || !form.password)) return toast.error('Username and password required for new user');
    setSaving(true);
    try {
      const payload = {
        name: form.name,
        role: form.role,
        active: form.active,
        portals: form.portals,
        factory_roles: form.factory_roles,
      };
      if (!editing) { payload.username = form.username; payload.password = form.password; }
      else if (form.password) payload.password = form.password;

      if (editing) { await authAPI.updateUser(editing._id, payload); toast.success('User updated'); }
      else { await authAPI.createUser(payload); toast.success('User created'); }
      setModal(false);
      load();
    } catch (e) { toast.error(e.message); }
    finally { setSaving(false); }
  };

  const toggleActive = async (u) => {
    try {
      await authAPI.updateUser(u._id, { active: !u.active });
      toast.success(`User ${u.active ? 'deactivated' : 'activated'}`);
      load();
    } catch (e) { toast.error(e.message); }
  };

  const cols = [
    { key: 'name', header: 'Name', render: (v) => <span className="font-semibold text-text-primary">{v}</span> },
    { key: 'username', header: 'Username', render: (v) => <span className="mono text-sm text-text-secondary">@{v}</span> },
    { key: 'role', header: 'Role', render: (v) => <RoleBadge role={v} /> },
    {
      key: 'active', header: 'Status',
      render: (v) => (
        <span className={`badge border ${v ? 'bg-success/10 text-success border-success/20' : 'bg-error/10 text-error border-error/20'}`}>
          {v ? 'Active' : 'Inactive'}
        </span>
      ),
    },
    { key: 'createdAt', header: 'Added', render: (v) => <span className="text-xs text-text-secondary">{fmt.date(v)}</span> },
    {
      key: '_id', header: 'Actions',
      render: (_, row) => (
        <div className="flex gap-1">
          <button onClick={(e) => { e.stopPropagation(); openEdit(row); }} className="btn-ghost py-1 px-2 text-xs">
            <Pencil size={12} />
          </button>
          <button onClick={(e) => { e.stopPropagation(); toggleActive(row); }} className="btn-ghost py-1 px-2 text-xs" title={row.active ? 'Deactivate' : 'Activate'}>
            {row.active ? <ShieldOff size={12} className="text-error" /> : <ShieldCheck size={12} className="text-success" />}
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4 animate-fade-in">
      <div className="page-header">
        <h1 className="page-title">User Management</h1>
        <button onClick={openCreate} className="btn-primary"><Plus size={14} /> Add User</button>
      </div>

      {/* Role summary */}
      <div className="flex gap-3 flex-wrap">
        {ROLES.map(role => {
          const count = users.filter(u => u.role === role && u.active).length;
          return (
            <div key={role} className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-card border border-border text-xs">
              <RoleBadge role={role} />
              <span className="text-text-secondary">{count} active</span>
            </div>
          );
        })}
      </div>

      <DataTable columns={cols} data={users} loading={loading} emptyMsg="No users found" />

      <Modal open={modal} onClose={() => setModal(false)} title={editing ? 'Edit User' : 'Create User'} size="sm">
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="label">Full Name *</label>
            <input className="input-field" placeholder="e.g. Amit Sharma" value={form.name}
              onChange={(e) => setForm(f => ({ ...f, name: e.target.value }))} autoFocus />
          </div>
          {!editing && (
            <div>
              <label className="label">Username *</label>
              <input className="input-field mono" placeholder="e.g. amit.sharma" value={form.username}
                onChange={(e) => setForm(f => ({ ...f, username: e.target.value.toLowerCase() }))} />
            </div>
          )}
          <div>
            <label className="label">{editing ? 'New Password (leave blank to keep)' : 'Password *'}</label>
            <input className="input-field" type="password" placeholder="Min 4 characters" value={form.password}
              onChange={(e) => setForm(f => ({ ...f, password: e.target.value }))} />
          </div>
          <div>
            <label className="label">Role *</label>
            <select className="input-field" value={form.role} onChange={(e) => setForm(f => ({ ...f, role: e.target.value }))}>
              {ROLES.map(r => <option key={r} value={r}>{r.charAt(0).toUpperCase() + r.slice(1)}</option>)}
            </select>
          </div>
          {editing && (
            <div className="flex items-center gap-2">
              <input type="checkbox" id="active-chk" checked={form.active}
                onChange={(e) => setForm(f => ({ ...f, active: e.target.checked }))}
                className="w-4 h-4 accent-amber-400" />
              <label htmlFor="active-chk" className="text-sm text-text-secondary cursor-pointer">Account Active</label>
            </div>
          )}
          <fieldset>
            <legend className="label">Portal access</legend>
            <div className="grid grid-cols-2 gap-2">
              {PORTALS.map((portal) => (
                <label key={portal} className="flex items-center gap-2 text-sm text-text-secondary">
                  <input
                    type="checkbox"
                    checked={form.portals.includes(portal)}
                    onChange={(e) => setForm((current) => ({
                      ...current,
                      portals: e.target.checked
                        ? [...current.portals, portal]
                        : current.portals.filter((entry) => entry !== portal),
                    }))}
                    className="w-4 h-4 accent-amber-400"
                  />
                  {portal.charAt(0).toUpperCase() + portal.slice(1)}
                </label>
              ))}
            </div>
          </fieldset>
          {form.portals.includes('factory') && (
            <fieldset>
              <legend className="label">Factory departments</legend>
              <div className="grid grid-cols-2 gap-2 max-h-44 overflow-y-auto">
                {FACTORY_ROLES.map((department) => (
                  <label key={department} className="flex items-center gap-2 text-xs text-text-secondary">
                    <input
                      type="checkbox"
                      checked={form.factory_roles.includes(department)}
                      onChange={(e) => setForm((current) => ({
                        ...current,
                        factory_roles: e.target.checked
                          ? [...current.factory_roles, department]
                          : current.factory_roles.filter((entry) => entry !== department),
                      }))}
                      className="w-4 h-4 accent-amber-400"
                    />
                    {department.replaceAll('_', ' ')}
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModal(false)} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="btn-primary">
              {saving ? 'Saving...' : editing ? 'Update' : 'Create User'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
