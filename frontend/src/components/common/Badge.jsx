import { STATUS_COLORS, ROLE_COLORS, statusLabel } from '../../utils/helpers';

export function StatusBadge({ status }) {
  const c = STATUS_COLORS[status] || { bg: 'bg-border', text: 'text-text-secondary', border: 'border-border' };
  return (
    <span className={`badge border ${c.bg} ${c.text} ${c.border}`}>
      <span className="w-1.5 h-1.5 rounded-full bg-current opacity-70 inline-block" />
      {statusLabel(status)}
    </span>
  );
}

export function RoleBadge({ role }) {
  const c = ROLE_COLORS[role] || 'bg-border text-text-secondary border-border';
  return <span className={`badge border ${c}`}>{statusLabel(role)}</span>;
}

export function StockBadge({ available, threshold = 5 }) {
  const n = Number(available);
  if (n === 0) return <span className="badge bg-error/10 text-error border border-error/20">Out</span>;
  if (n <= threshold) return <span className="badge bg-warning/10 text-warning border border-warning/20">Low: {n}</span>;
  return <span className="badge bg-success/10 text-success border border-success/20">{n}</span>;
}
