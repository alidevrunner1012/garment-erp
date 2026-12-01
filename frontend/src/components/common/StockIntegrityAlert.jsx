import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle } from 'lucide-react';
import { reportsAPI } from '../../services/api';

export default function StockIntegrityAlert() {
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const { data } = await reportsAPI.stockIntegrity();
        if (active) {
          setReport(data);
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

  if (error) {
    return <section className="card border border-error/30 text-sm text-error">Stock integrity status unavailable: {error}</section>;
  }
  if (!report) return null;

  const issues = report.issues || [];
  return (
    <section className={`card border ${issues.length ? 'border-warning/30' : 'border-success/20'}`} aria-live="polite">
      <h2 className="section-title flex items-center gap-2">
        {issues.length
          ? <AlertTriangle size={14} className="text-warning" />
          : <CheckCircle size={14} className="text-success" />}
        Stock Integrity
      </h2>
      {issues.length === 0 ? (
        <p className="text-sm text-text-secondary mt-2">No stock integrity issues detected across {report.summary?.variants_checked || 0} variants.</p>
      ) : (
        <>
          <p className="text-sm text-warning mt-2">
            {issues.length} variant{issues.length === 1 ? '' : 's'} need review. The report is read-only; run the integrity script to repair safe reservation mismatches.
          </p>
          <div className="overflow-x-auto mt-3">
            <table className="table-base text-xs">
              <thead><tr><th>SKU</th><th>On hand</th><th>Reserved</th><th>Expected reserved</th><th>Flags</th></tr></thead>
              <tbody>
                {issues.slice(0, 8).map((item) => (
                  <tr key={item.variant_id}>
                    <td><span className="mono text-accent">{item.style_code}</span><span className="text-text-muted ml-1">{item.color} / {item.size}</span></td>
                    <td className="mono">{item.stock}</td>
                    <td className="mono">{item.reserved_stock}</td>
                    <td className="mono">{item.expected_reserved_stock}</td>
                    <td className="text-warning">{item.flags.join(', ')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
