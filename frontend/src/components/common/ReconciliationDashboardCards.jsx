import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ClipboardCheck, TrendingUp } from 'lucide-react';
import toast from 'react-hot-toast';
import StatCard from './StatCard';
import { reconciliationsAPI } from '../../services/api';
import { fmt } from '../../utils/helpers';

export default function ReconciliationDashboardCards({ role }) {
  const [data, setData] = useState(null);
  useEffect(() => {
    reconciliationsAPI.analytics().then((response) => setData(response.data)).catch((error) => toast.error(error.message));
  }, []);
  if (!data) return null;
  const maxAccuracy = Math.max(100, ...(data.trend || []).map((point) => point.accuracy || 0));
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard label="Last audit accuracy" value={`${Number(data.last_audit?.summary?.accuracy || 0).toFixed(1)}%`} icon={TrendingUp} accent />
        <StatCard label="Open audits" value={data.open_audits?.length || 0} icon={ClipboardCheck} />
        <StatCard label="Critical variances" value={data.critical_variances || 0} icon={AlertTriangle} accent={data.critical_variances > 0} />
        <StatCard label="Loss value · 30 days" value={fmt.currency(data.loss_value_30d)} icon={AlertTriangle} />
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="card lg:col-span-2">
          <h2 className="section-title mb-4">Reconciliation accuracy trend</h2>
          {data.trend?.length ? <div className="flex items-end gap-3 h-32">{data.trend.map((point) => <div key={point.audit_number} className="flex-1 h-full flex flex-col items-center justify-end gap-1"><span className="text-[10px] mono">{Number(point.accuracy).toFixed(0)}%</span><div className="w-full bg-accent/30 rounded-t" style={{ height: `${Math.max(4, point.accuracy / maxAccuracy * 100)}%` }} title={`${point.audit_number} · ${Number(point.accuracy).toFixed(1)}%`} /><span className="text-[9px] text-text-muted truncate max-w-full">{point.audit_number.slice(-3)}</span></div>)}</div> : <p className="text-sm text-text-muted py-6 text-center">No completed audits yet.</p>}
        </div>
        <div className="card">
          <h2 className="section-title mb-3">Active audits</h2>
          <div className="space-y-2">{data.open_audits?.length ? data.open_audits.map((audit) => <Link key={audit._id} to={`/${role}/reconciliations/${audit._id}`} className="block rounded-lg bg-elevated p-2.5 hover:border-accent/30 border border-border"><div className="mono text-accent text-xs">{audit.audit_number}</div><div className="flex justify-between text-xs mt-1"><span className="capitalize">{audit.status.replace('_', ' ')}</span><span>{fmt.number(audit.live_progress?.counted_skus)} / {fmt.number(audit.summary?.sku_count)} SKUs · {fmt.number(audit.live_progress?.counted_units)} units</span></div></Link>) : <p className="text-sm text-text-muted">No open reconciliation audits.</p>}</div>
        </div>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="card"><h2 className="section-title mb-3">Repeat-variance SKUs</h2>{data.repeat_variance_skus?.length ? <div className="space-y-2">{data.repeat_variance_skus.map(({ item, audit_count }, index) => <div key={`${item?.variant_id?._id || index}`} className="flex justify-between text-xs border-b border-border py-2"><span><span className="mono text-accent">{item?.product_id?.style_code || item?.variant_id?.barcode}</span> · {item?.variant_id?.color} / {item?.variant_id?.size}</span><span>{audit_count} audits</span></div>)}</div> : <p className="text-sm text-text-muted">No repeat variances found.</p>}</div>
        <div className="card"><h2 className="section-title mb-3">Rack hotspots</h2>{data.rack_hotspots?.length ? <div className="space-y-2">{data.rack_hotspots.map((rack) => <div key={rack.rack_code} className="flex justify-between text-xs border-b border-border py-2"><span className="mono text-info">{rack.rack_code}</span><span>{rack.variance_count} variance lines</span></div>)}</div> : <p className="text-sm text-text-muted">No rack hotspots found.</p>}</div>
      </div>
    </div>
  );
}
