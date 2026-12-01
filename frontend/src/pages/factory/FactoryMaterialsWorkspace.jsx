import { useCallback, useEffect, useMemo, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import DataTable from '../../components/common/DataTable';
import Modal from '../../components/common/Modal';
import Pagination from '../../components/common/Pagination';
import QtyInput from '../../components/factory/QtyInput';
import StatusBadge from '../../components/factory/StatusBadge';
import useIdempotentSubmit from '../../components/factory/useIdempotentSubmit';
import { factoryErrorMessage } from '../../components/factory/errorMessages';
import factoryApi, { factoryCuttingApi, factoryMasterApi } from '../../services/factoryApi';

const PAGE_SIZE = 20;
const toCm = (metres) => {
  const value = Number(metres);
  if (!Number.isFinite(value) || value <= 0 || !Number.isSafeInteger(Math.round(value * 100))) {
    throw new Error('Enter a positive fabric length in metres.');
  }
  return Math.round(value * 100);
};
const metres = (centimetres) => (Number(centimetres || 0) / 100).toFixed(2);
const showDate = (value) => value ? new Date(value).toLocaleDateString() : '—';

const SECTIONS = [
  ['lots', 'Fabric inward'],
  ['rolls', 'Roll inspection'],
  ['accessories', 'Accessories'],
  ['ledger', 'Supplier ledger'],
  ['issue', 'Fabric issue'],
];

export default function FactoryMaterialsWorkspace() {
  const { roles } = useOutletContext();
  const canStore = roles.includes('store') || roles.includes('factory_admin');
  const canInspect = roles.includes('quality') || roles.includes('factory_admin');
  const canIssue = roles.includes('cutting') || roles.includes('factory_admin');
  const canManage = canStore;
  const [section, setSection] = useState('lots');
  const [references, setReferences] = useState({ suppliers: [], fabric_qualities: [], articles: [] });
  const [cuttingOrders, setCuttingOrders] = useState([]);
  const [rows, setRows] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [lowStock, setLowStock] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [modal, setModal] = useState('');
  const [busy, setBusy] = useState(false);
  const [selectedLot, setSelectedLot] = useState(null);
  const [lotRolls, setLotRolls] = useState([]);
  const [lotMovements, setLotMovements] = useState([]);
  const [accessoryMovements, setAccessoryMovements] = useState([]);
  const [ledger, setLedger] = useState(null);
  const [supplierId, setSupplierId] = useState('');
  const [inspectionRoll, setInspectionRoll] = useState(null);
  const [stockAction, setStockAction] = useState(null);
  const [inward, setInward] = useState({ lot_no: '', supplier_id: '', fabric_quality_id: '' });
  const [inwardRolls, setInwardRolls] = useState([{ roll_id: '', supplier_roll_no: '', quantity_m: '', width_cm: '', gsm: '', shade_band: '' }]);
  const [accessoryForm, setAccessoryForm] = useState({ item_code: '', name: '', unit_scale: '1', unit_name: 'piece', reorder_level_base: '0' });
  const [stockForm, setStockForm] = useState({ quantity: '', reason: '', department: 'cutting' });
  const [inspectionForm, setInspectionForm] = useState({ defectPoints: [''], notes: '', shadeBand: '' });
  const [issueForm, setIssueForm] = useState({ lot_id: '', roll_id: '', quantity_m: '', po_id: '' });
  const idempotent = useIdempotentSubmit();

  const loadReferences = useCallback(async () => {
    try {
      const [referenceResult, orderResult] = await Promise.all([
        factoryApi.get('/v1/factory/materials/references').then(({ data }) => data),
        canIssue ? factoryCuttingApi.orders({ page: 1, limit: 100 }) : Promise.resolve({ items: [] }),
      ]);
      const result = referenceResult;
      setReferences(result);
      setCuttingOrders(orderResult.items);
      setSupplierId((current) => current || result.suppliers[0]?._id || '');
    } catch (requestError) {
      setError(factoryErrorMessage(requestError));
    }
  }, [canIssue]);

  const loadRows = useCallback(async (nextPage = 1) => {
    setLoading(true);
    setError('');
    try {
      let result;
      if (section === 'lots') {
        result = await factoryMasterApi.materials.lots({ page: nextPage, limit: PAGE_SIZE, search, status: statusFilter || undefined });
        setRows(result.items);
      } else if (section === 'rolls') {
        result = await factoryMasterApi.materials.rolls({ page: nextPage, limit: PAGE_SIZE, search, status: statusFilter || undefined });
        setRows(result.items);
      } else if (section === 'accessories') {
        result = await factoryMasterApi.materials.accessories({ page: nextPage, limit: PAGE_SIZE, search, low_stock: lowStock || undefined });
        setRows(result.items);
        const movements = await factoryMasterApi.materials.accessoryMovements({ page: 1, limit: 50 });
        setAccessoryMovements(movements.items);
      } else if (section === 'ledger' && supplierId) {
        result = await factoryMasterApi.materials.supplierLedger(supplierId, { page: nextPage, limit: PAGE_SIZE });
        setLedger(result);
        setRows(result.items);
      } else if (section === 'issue') {
        result = await factoryMasterApi.materials.lots({ page: nextPage, limit: PAGE_SIZE, search });
        setRows(result.items);
      } else {
        result = { items: [], total: 0 };
        setRows([]);
      }
      setTotal(result.total);
      setPage(nextPage);
    } catch (requestError) {
      setError(factoryErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, [section, search, statusFilter, lowStock, supplierId]);

  useEffect(() => { loadReferences(); }, [loadReferences]);
  useEffect(() => {
    const timer = setTimeout(() => loadRows(1), 200);
    return () => clearTimeout(timer);
  }, [loadRows]);

  const openInward = () => {
    setError('');
    setInward({ lot_no: '', supplier_id: references.suppliers[0]?._id || '', fabric_quality_id: references.fabric_qualities[0]?._id || '' });
    setInwardRolls([{ roll_id: '', supplier_roll_no: '', quantity_m: '', width_cm: '', gsm: '', shade_band: '' }]);
    idempotent.open();
    setModal('inward');
  };

  const submitInward = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const payload = {
        ...inward,
        rolls: inwardRolls.map((roll) => ({
          roll_id: roll.roll_id,
          supplier_roll_no: roll.supplier_roll_no,
          quantity_base: toCm(roll.quantity_m),
          width_cm: Number(roll.width_cm),
          gsm: Number(roll.gsm),
          shade_band: roll.shade_band,
        })),
      };
      const result = await idempotent.submit((key) => factoryMasterApi.materials.createInward(payload, key));
      setModal('');
      setNotice(`Inward saved by the API: ${result.total_base.toLocaleString()} cm (${metres(result.total_base)} m) across ${result.rolls.length} rolls.`);
      await loadRows(1);
    } catch (requestError) {
      setError(factoryErrorMessage(requestError));
    } finally {
      setBusy(false);
    }
  };

  const openAccessoryCreate = () => {
    setError('');
    setAccessoryForm({ item_code: '', name: '', unit_scale: '1', unit_name: 'piece', reorder_level_base: '0' });
    setModal('new-accessory');
  };
  const saveAccessory = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await factoryMasterApi.materials.createAccessory({
        ...accessoryForm,
        unit_scale: Number(accessoryForm.unit_scale),
        reorder_level_base: Number(accessoryForm.reorder_level_base),
      });
      setModal('');
      setNotice('Accessory item created.');
      await loadRows(1);
    } catch (requestError) {
      setError(factoryErrorMessage(requestError));
    } finally {
      setBusy(false);
    }
  };

  const openStockAction = (accessory, type) => {
    setError('');
    setStockAction({ accessory, type });
    setStockForm({ quantity: '', reason: '', department: 'cutting' });
    idempotent.open();
    setModal('stock-action');
  };
  const saveStockAction = async (event) => {
    event.preventDefault();
    const { accessory, type } = stockAction;
    setBusy(true);
    setError('');
    try {
      const quantityBase = Number(stockForm.quantity) * accessory.unit_scale;
      if (!Number.isSafeInteger(quantityBase) || quantityBase < 1) throw new Error(`Quantity must resolve to whole ${accessory.unit_name} base units.`);
      const result = await idempotent.submit((key) => type === 'issue'
        ? factoryMasterApi.materials.issueAccessory({
          accessory_id: accessory._id,
          quantity_base: quantityBase,
          department: stockForm.department,
          reason: stockForm.reason,
        }, key)
        : type === 'return'
          ? factoryMasterApi.materials.returnAccessory(accessory._id, { quantity_base: quantityBase, reason: stockForm.reason }, key)
          : factoryMasterApi.materials.receiveAccessory(accessory._id, { quantity_base: quantityBase, reason: stockForm.reason }, key));
      setModal('');
      setNotice(`${type === 'issue' ? 'Issue' : type === 'return' ? 'Return' : 'Inward'} saved. Server balance: ${result.balance_base} ${accessory.unit_name}.`);
      await loadRows(page);
    } catch (requestError) {
      setError(factoryErrorMessage(requestError));
    } finally {
      setBusy(false);
    }
  };

  const openInspection = (roll) => {
    setInspectionRoll(roll);
    setInspectionForm({ defectPoints: [''], notes: '', shadeBand: roll.shade_band || '' });
    setError('');
    setModal('inspection');
  };
  const saveInspection = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const points = inspectionForm.defectPoints.filter((value) => value !== '').map(Number);
      const updated = await factoryMasterApi.materials.inspectRoll(inspectionRoll._id, {
        inspection_points: points,
        inspection_notes: inspectionForm.notes,
        shade_band: inspectionForm.shadeBand,
        expected_version: inspectionRoll.__v,
      });
      setModal('');
      setNotice(`Inspection complete: ${updated.inspection_points_per_100_sqyd.toFixed(2)} points per 100 sq yd; ${updated.inspection_status}.`);
      await loadRows(page);
    } catch (requestError) {
      setError(factoryErrorMessage(requestError));
    } finally {
      setBusy(false);
    }
  };

  const openLotDetails = async (lot) => {
    setSelectedLot(lot);
    setError('');
    try {
      const [rollResult, movementResult] = await Promise.all([
        factoryMasterApi.materials.rolls({ page: 1, limit: 100, lot_id: lot._id }),
        factoryMasterApi.materials.movements({ page: 1, limit: 100, lot_id: lot._id }),
      ]);
      setLotRolls(rollResult.items);
      setLotMovements(movementResult.items);
    } catch (requestError) {
      setError(factoryErrorMessage(requestError));
    }
  };

  useEffect(() => {
    if (section === 'issue' && issueForm.lot_id) {
      factoryMasterApi.materials.rolls({ page: 1, limit: 100, lot_id: issueForm.lot_id })
        .then((result) => setLotRolls(result.items))
        .catch((requestError) => setError(factoryErrorMessage(requestError)));
    }
  }, [section, issueForm.lot_id]);

  const submitFabricIssue = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const result = await idempotent.submit((key) => factoryMasterApi.materials.issueFabric({
        lot_id: issueForm.lot_id,
        roll_id: issueForm.roll_id,
        quantity_base: toCm(issueForm.quantity_m),
        po_id: issueForm.po_id || undefined,
      }, key));
      setNotice(`Fabric issue saved. Server reports ${metres(result.balance_base)} m remaining on the roll.`);
      setIssueForm((current) => ({ ...current, quantity_m: '' }));
      await loadRows(page);
    } catch (requestError) {
      setError(factoryErrorMessage(requestError));
    } finally {
      setBusy(false);
    }
  };

  const openIssueForm = () => {
    idempotent.open();
    setIssueForm({ lot_id: '', roll_id: '', quantity_m: '', po_id: '' });
  };

  const columns = useMemo(() => {
    if (section === 'lots') return [
      { key: 'lot_no', header: 'Fabric lot' },
      { key: 'supplier_id', header: 'Supplier', render: (id) => references.suppliers.find((item) => item._id === id)?.name || String(id) },
      { key: 'lab_status', header: 'Lab status', render: (value) => <StatusBadge status={value} /> },
      { key: 'bulk_released', header: 'Bulk release', render: (value) => <StatusBadge status={value ? 'RELEASED' : 'NOT_RELEASED'} /> },
      { key: 'balance_base', header: 'Balance', render: (value) => `${metres(value)} m (${Number(value || 0).toLocaleString()} cm)` },
      { key: '_actions', header: 'History', render: (_, lot) => <button className="btn-secondary min-h-11" type="button" onClick={(event) => { event.stopPropagation(); openLotDetails(lot); }}>Details / ledger</button> },
    ];
    if (section === 'rolls') return [
      { key: 'roll_id', header: 'Roll' },
      { key: 'supplier_roll_no', header: 'Supplier roll' },
      { key: 'lot_id', header: 'Lot', render: (lot) => lot?.lot_no || '—' },
      { key: 'shade_band', header: 'Shade group' },
      { key: 'balance_base', header: 'Balance', render: (value) => `${metres(value)} m` },
      { key: 'inspection_points_per_100_sqyd', header: 'Points / 100 sq yd', render: (value) => value == null ? 'Not inspected' : Number(value).toFixed(2) },
      { key: 'inspection_status', header: 'Inspection', render: (value) => <StatusBadge status={value} /> },
      { key: '_actions', header: 'Action', render: (_, roll) => canInspect && <button className="btn-secondary min-h-11" type="button" onClick={(event) => { event.stopPropagation(); openInspection(roll); }}>Inspect</button> },
    ];
    if (section === 'accessories') return [
      { key: 'item_code', header: 'Item code' },
      { key: 'name', header: 'Accessory' },
      { key: 'balance_base', header: 'Stock', render: (value, row) => `${value} ${row.unit_name}` },
      { key: 'reorder_level_base', header: 'Reorder at', render: (value, row) => `${value} ${row.unit_name}` },
      { key: '_actions', header: 'Stock actions', render: (_, item) => canManage && <div className="flex flex-wrap gap-1">
        <button className="btn-ghost min-h-11" type="button" onClick={(event) => { event.stopPropagation(); openStockAction(item, 'inward'); }}>Inward</button>
        <button className="btn-ghost min-h-11" type="button" onClick={(event) => { event.stopPropagation(); openStockAction(item, 'issue'); }}>Issue</button>
        <button className="btn-ghost min-h-11" type="button" onClick={(event) => { event.stopPropagation(); openStockAction(item, 'return'); }}>Return</button>
      </div> },
    ];
    if (section === 'ledger') return [
      { key: 'createdAt', header: 'Date', render: showDate },
      { key: 'movement_type', header: 'Movement' },
      { key: 'lot_id', header: 'Lot', render: (id) => ledger?.lots.find((lot) => lot._id === id)?.lot_no || String(id) },
      { key: 'roll_id', header: 'Roll', render: (id) => id || '—' },
      { key: 'quantity_base', header: 'Change', render: (value) => `${metres(Math.abs(value))} m ${value < 0 ? 'out' : 'in'}` },
      { key: 'reason', header: 'Reason' },
    ];
    return [
      { key: 'lot_no', header: 'Lot' },
      { key: 'lab_status', header: 'Lab status', render: (value) => <StatusBadge status={value} /> },
      { key: 'bulk_released', header: 'Release', render: (value) => <StatusBadge status={value ? 'RELEASED' : 'NOT_RELEASED'} /> },
      { key: 'balance_base', header: 'Balance', render: (value) => `${metres(value)} m` },
    ];
  }, [section, references.suppliers, canInspect, canManage, ledger]);

  return (
    <section>
      <header className="page-header mb-4">
        <div><h1 className="page-title">Materials</h1><p className="text-sm text-text-secondary">Live fabric lots, rolls, accessories, and immutable movement history</p></div>
        {section === 'lots' && canManage && <button type="button" className="btn-primary min-h-11" onClick={openInward}>Fabric inward</button>}
        {section === 'accessories' && canManage && <button type="button" className="btn-primary min-h-11" onClick={openAccessoryCreate}>Add accessory</button>}
      </header>
      <nav className="mb-4 flex gap-2 overflow-x-auto pb-2" aria-label="Materials sections">
        {SECTIONS.filter(([key]) => key !== 'issue' || canIssue).map(([key, label]) => (
          <button key={key} type="button" className={`min-h-11 shrink-0 rounded-lg px-3 text-sm ${section === key ? 'bg-accent text-black' : 'border border-border text-text-secondary'}`} onClick={() => { setSection(key); setSearch(''); setStatusFilter(''); setNotice(''); if (key === 'issue') openIssueForm(); }}>{label}</button>
        ))}
      </nav>
      {error && <p role="alert" className="mb-3 rounded-lg border border-error/30 bg-error/10 p-3 text-sm text-error">{error}</p>}
      {notice && <p role="status" className="mb-3 rounded-lg border border-success/30 bg-success/10 p-3 text-sm text-text-primary">{notice}</p>}

      {section === 'ledger' && (
        <div className="card mb-4">
          <label className="block"><span className="label">Supplier fabric ledger</span>
            <select className="input-field" value={supplierId} onChange={(event) => setSupplierId(event.target.value)}>
              <option value="">Select supplier</option>{references.suppliers.map((supplier) => <option key={supplier._id} value={supplier._id}>{supplier.code} · {supplier.name}</option>)}
            </select>
          </label>
          {ledger && <p className="mt-2 text-sm text-text-secondary">{ledger.lots.length} fabric lots · ledger rows are server-paginated</p>}
        </div>
      )}
      {section !== 'ledger' && (
        <div className="card mb-4 flex flex-wrap items-end gap-3">
          <label className="min-w-64 flex-1"><span className="label">Search</span><input className="input-field min-h-11" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
          {(section === 'lots' || section === 'rolls') && <label><span className="label">Status</span><select className="input-field min-h-11" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="">All statuses</option>{(section === 'lots' ? ['INWARD_ENTERED', 'SAMPLE_REQUESTED', 'SUBMITTED', 'REPORT_RECEIVED', 'QUALITY_REVIEW', 'APPROVED', 'REJECTED', 'RETEST'] : ['HOLD', 'APPROVED', 'REJECTED']).map((item) => <option key={item} value={item}>{item.replaceAll('_', ' ')}</option>)}</select></label>}
          {section === 'accessories' && <label className="flex min-h-11 items-center gap-2 text-sm text-text-secondary"><input type="checkbox" checked={lowStock} onChange={(event) => setLowStock(event.target.checked)} />Low stock only</label>}
        </div>
      )}

      {section === 'issue' && canIssue && (
        <form className="card mb-4 grid gap-3 md:grid-cols-4 md:items-end" onSubmit={submitFabricIssue}>
          <label><span className="label">Buyer PO for trace</span><select className="input-field" required value={issueForm.po_id} onChange={(event) => setIssueForm({ ...issueForm, po_id: event.target.value })}><option value="">Select confirmed PO</option>{cuttingOrders.map((po) => <option key={po._id} value={po._id}>{po.po_number} · {po.buyer_po_no}</option>)}</select></label>
          <label><span className="label">Fabric lot</span><select className="input-field" required value={issueForm.lot_id} onChange={(event) => setIssueForm({ ...issueForm, lot_id: event.target.value, roll_id: '', quantity_m: '' })}><option value="">Select lot</option>{rows.map((lot) => <option key={lot._id} value={lot._id}>{lot.lot_no} · {lot.lab_status} · {metres(lot.balance_base)} m</option>)}</select></label>
          <label><span className="label">Roll</span><select className="input-field" required value={issueForm.roll_id} onChange={(event) => setIssueForm({ ...issueForm, roll_id: event.target.value })}><option value="">Select roll</option>{lotRolls.filter((roll) => String(roll.lot_id?._id || roll.lot_id) === issueForm.lot_id).map((roll) => <option key={roll._id} value={roll._id}>{roll.roll_id} · {roll.inspection_status} · {metres(roll.balance_base)} m</option>)}</select></label>
          <QtyInput label="Issue quantity" value={issueForm.quantity_m} onChange={(value) => setIssueForm({ ...issueForm, quantity_m: value })} min={0.01} step={0.01} unit="m" />
          <button className="btn-primary min-h-11" type="submit" disabled={busy || idempotent.pending}>Issue to cutting</button>
        </form>
      )}

      {section === 'accessories' && accessoryMovements.length > 0 && <section className="card mb-4"><h2 className="font-semibold text-text-primary">Recent accessory ledger</h2><p className="mt-1 text-xs text-text-secondary">Latest {accessoryMovements.length} immutable movements</p><div className="mt-3 overflow-x-auto"><table className="table-base"><thead><tr><th>Date</th><th>Movement</th><th>Quantity</th><th>Reason</th></tr></thead><tbody>{accessoryMovements.slice(0, 8).map((movement) => <tr key={movement._id}><td>{showDate(movement.createdAt)}</td><td>{movement.movement_type}</td><td>{movement.quantity_base}</td><td>{movement.reason || '—'}</td></tr>)}</tbody></table></div></section>}

      <DataTable columns={columns} data={rows} loading={loading} emptyMsg="No material records match the current filters." onRowClick={section === 'lots' ? openLotDetails : undefined} />
      <Pagination page={page} total={total} limit={PAGE_SIZE} onChange={(nextPage) => loadRows(nextPage)} />

      {modal === 'inward' && <Modal open onClose={() => !busy && setModal('')} title="Fabric inward · header and roll grid" size="full">
        <form className="space-y-4" onSubmit={submitInward}>
          <div className="grid gap-3 sm:grid-cols-3">
            <label><span className="label">Lot number</span><input className="input-field" required value={inward.lot_no} onChange={(event) => setInward({ ...inward, lot_no: event.target.value })} /></label>
            <label><span className="label">Supplier</span><select className="input-field" required value={inward.supplier_id} onChange={(event) => setInward({ ...inward, supplier_id: event.target.value })}><option value="">Select supplier</option>{references.suppliers.map((item) => <option key={item._id} value={item._id}>{item.code} · {item.name}</option>)}</select></label>
            <label><span className="label">Fabric quality</span><select className="input-field" required value={inward.fabric_quality_id} onChange={(event) => setInward({ ...inward, fabric_quality_id: event.target.value })}><option value="">Select quality</option>{references.fabric_qualities.map((item) => <option key={item._id} value={item._id}>{item.code} · {item.name}</option>)}</select></label>
          </div>
          <div className="overflow-x-auto"><table className="table-base min-w-[900px]"><thead><tr><th>Roll ID</th><th>Supplier roll no.</th><th>Length (m)</th><th>Width (cm)</th><th>GSM</th><th>Shade group</th><th /></tr></thead><tbody>{inwardRolls.map((roll, index) => <tr key={index}>
            {['roll_id', 'supplier_roll_no', 'quantity_m', 'width_cm', 'gsm', 'shade_band'].map((field) => <td key={field}><input className="input-field min-w-24" aria-label={`${field.replaceAll('_', ' ')} for roll ${index + 1}`} required={field !== 'shade_band'} type={['quantity_m', 'width_cm', 'gsm'].includes(field) ? 'number' : 'text'} min={field === 'quantity_m' ? 0.01 : 1} step={field === 'quantity_m' ? 0.01 : 1} value={roll[field]} onChange={(event) => setInwardRolls((current) => current.map((item, rowIndex) => rowIndex === index ? { ...item, [field]: event.target.value } : item))} /></td>)}
            <td><button className="btn-ghost min-h-11 text-error" type="button" disabled={inwardRolls.length === 1} onClick={() => setInwardRolls((current) => current.filter((_, rowIndex) => rowIndex !== index))}>Remove</button></td>
          </tr>)}</tbody></table></div>
          <button className="btn-secondary min-h-11" type="button" onClick={() => setInwardRolls((current) => [...current, { roll_id: '', supplier_roll_no: '', quantity_m: '', width_cm: '', gsm: '', shade_band: '' }])}>Add roll</button>
          {error && <p role="alert" className="text-sm text-error">{error}</p>}
          {idempotent.conflict && <p role="alert" className="text-sm text-error">The inward conflicted with a newer version; reload the latest lot data before retrying.</p>}
          <div className="flex justify-end gap-2"><button type="button" className="btn-secondary min-h-11" disabled={busy} onClick={() => setModal('')}>Cancel</button><button type="submit" className="btn-primary min-h-11" disabled={busy || idempotent.pending}>{busy ? 'Saving...' : 'Save inward'}</button></div>
        </form>
      </Modal>}

      {modal === 'new-accessory' && <Modal open onClose={() => !busy && setModal('')} title="Add accessory item">
        <form className="space-y-3" onSubmit={saveAccessory}>
          {[
            ['item_code', 'Item code'], ['name', 'Name'], ['unit_name', 'Base unit'],
          ].map(([field, label]) => <label key={field} className="block"><span className="label">{label}</span><input className="input-field" required value={accessoryForm[field]} onChange={(event) => setAccessoryForm({ ...accessoryForm, [field]: event.target.value })} /></label>)}
          <label className="block"><span className="label">Unit scale</span><input className="input-field" required min="1" type="number" value={accessoryForm.unit_scale} onChange={(event) => setAccessoryForm({ ...accessoryForm, unit_scale: event.target.value })} /></label>
          <label className="block"><span className="label">Low-stock alert level · base units</span><input className="input-field" required min="0" type="number" value={accessoryForm.reorder_level_base} onChange={(event) => setAccessoryForm({ ...accessoryForm, reorder_level_base: event.target.value })} /></label>
          {error && <p role="alert" className="text-sm text-error">{error}</p>}
          <button className="btn-primary min-h-11" type="submit" disabled={busy}>{busy ? 'Saving...' : 'Create item'}</button>
        </form>
      </Modal>}

      {modal === 'stock-action' && stockAction && <Modal open onClose={() => !busy && setModal('')} title={`${stockAction.type === 'issue' ? 'Issue' : stockAction.type === 'return' ? 'Return' : 'Inward'} · ${stockAction.accessory.name}`}>
        <form className="space-y-3" onSubmit={saveStockAction}>
          <QtyInput label={`Quantity (${stockAction.accessory.unit_name})`} value={stockForm.quantity} onChange={(value) => setStockForm({ ...stockForm, quantity: value })} min={1} unit={stockAction.accessory.unit_name} />
          {stockAction.type === 'issue' && <label className="block"><span className="label">Department</span><input className="input-field" required value={stockForm.department} onChange={(event) => setStockForm({ ...stockForm, department: event.target.value })} /></label>}
          <label className="block"><span className="label">Reason</span><input className="input-field" required={stockAction.type === 'return'} value={stockForm.reason} onChange={(event) => setStockForm({ ...stockForm, reason: event.target.value })} /></label>
          {error && <p role="alert" className="text-sm text-error">{error}</p>}
          {idempotent.conflict && <p role="alert" className="text-sm text-error">Stock changed while this form was open. Reload the latest balance before retrying.</p>}
          <button className="btn-primary min-h-11" type="submit" disabled={busy || idempotent.pending}>{busy ? 'Saving...' : 'Save stock movement'}</button>
        </form>
      </Modal>}

      {modal === 'inspection' && inspectionRoll && <Modal open onClose={() => !busy && setModal('')} title={`Four-point roll inspection · ${inspectionRoll.roll_id}`}>
        <form className="space-y-3" onSubmit={saveInspection}>
          <p className="text-sm text-text-secondary">Enter one 1–4 penalty score per defect. The server normalizes the total against this roll's available area and the configured fabric-quality limit.</p>
          {inspectionForm.defectPoints.map((point, index) => <div key={index} className="flex items-end gap-2"><label className="flex-1"><span className="label">Defect {index + 1} · points (1–4)</span><input className="input-field" type="number" min="1" max="4" step="1" value={point} onChange={(event) => setInspectionForm((current) => ({ ...current, defectPoints: current.defectPoints.map((value, rowIndex) => rowIndex === index ? event.target.value : value) }))} /></label><button type="button" className="btn-ghost min-h-11 text-error" disabled={inspectionForm.defectPoints.length === 1} onClick={() => setInspectionForm((current) => ({ ...current, defectPoints: current.defectPoints.filter((_, rowIndex) => rowIndex !== index) }))}>Remove</button></div>)}
          <button className="btn-secondary min-h-11" type="button" onClick={() => setInspectionForm((current) => ({ ...current, defectPoints: [...current.defectPoints, ''] }))}>Add defect</button>
          <label className="block"><span className="label">Shade group</span><input className="input-field" value={inspectionForm.shadeBand} onChange={(event) => setInspectionForm({ ...inspectionForm, shadeBand: event.target.value })} /></label>
          <label className="block"><span className="label">Inspection notes</span><textarea className="input-field min-h-20" value={inspectionForm.notes} onChange={(event) => setInspectionForm({ ...inspectionForm, notes: event.target.value })} /></label>
          {error && <p role="alert" className="text-sm text-error">{error}</p>}
          <button className="btn-primary min-h-11" type="submit" disabled={busy}>{busy ? 'Saving...' : 'Save inspection'}</button>
        </form>
      </Modal>}

      {selectedLot && <div className="fixed inset-0 z-40 flex justify-end bg-black/60" role="dialog" aria-modal="true" aria-label={`Fabric lot ${selectedLot.lot_no}`}>
        <button className="absolute inset-0" aria-label="Close lot details" onClick={() => setSelectedLot(null)} />
        <aside className="relative z-10 h-full w-full max-w-3xl overflow-y-auto border-l border-border bg-card p-5">
          <div className="flex justify-between gap-3"><div><h2 className="text-lg font-semibold text-text-primary">{selectedLot.lot_no}</h2><p className="text-sm text-text-secondary">{metres(selectedLot.balance_base)} m · {selectedLot.lab_status} · bulk {selectedLot.bulk_released ? 'released' : 'not released'}</p></div><button className="btn-secondary min-h-11" type="button" onClick={() => setSelectedLot(null)}>Close</button></div>
          <section className="mt-5"><h3 className="font-semibold text-text-primary">Rolls</h3><div className="mt-2 overflow-x-auto"><table className="table-base"><thead><tr><th>Roll</th><th>Shade</th><th>Balance</th><th>Inspection</th></tr></thead><tbody>{lotRolls.map((roll) => <tr key={roll._id}><td>{roll.roll_id}</td><td>{roll.shade_band || '—'}</td><td>{metres(roll.balance_base)} m</td><td><StatusBadge status={roll.inspection_status} /></td></tr>)}</tbody></table></div></section>
          <section className="mt-5"><h3 className="font-semibold text-text-primary">Movement history</h3>{lotMovements.map((movement) => <div key={movement._id} className="mt-2 rounded-lg border border-border p-3 text-sm"><div className="flex justify-between gap-2"><strong>{movement.movement_type}</strong><span>{showDate(movement.createdAt)}</span></div><p className="mt-1 text-text-secondary">{metres(Math.abs(movement.quantity_base))} m {movement.quantity_base < 0 ? 'out' : 'in'} · {movement.reason || '—'}</p></div>)}</section>
        </aside>
      </div>}
    </section>
  );
}
