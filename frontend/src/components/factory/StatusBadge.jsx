const STATUS_STYLES = {
  APPROVED: 'bg-success/10 text-success',
  CANCELLED: 'bg-error/10 text-error',
  CONFIRMED: 'bg-success/10 text-success',
  DRAFT: 'bg-elevated text-text-secondary',
  IN_PRODUCTION: 'bg-info/10 text-info',
  ON_HOLD: 'bg-warning/10 text-warning',
  PARTIALLY_DISPATCHED: 'bg-warning/10 text-warning',
  REJECTED: 'bg-error/10 text-error',
};

export default function StatusBadge({ status }) {
  const label = String(status || 'UNKNOWN').replaceAll('_', ' ');
  return <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${STATUS_STYLES[status] || 'bg-elevated text-text-secondary'}`}>{label}</span>;
}
