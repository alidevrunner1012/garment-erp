export default function StatCard({ label, value, icon: Icon, accent = false, sub, trend }) {
  return (
    <div className={`stat-card ${accent ? 'border-accent/30' : ''}`}>
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-text-secondary uppercase tracking-wider">{label}</span>
        {Icon && (
          <span className={`p-2 rounded-lg ${accent ? 'bg-accent/10 text-accent' : 'bg-elevated text-text-secondary'}`}>
            <Icon size={16} />
          </span>
        )}
      </div>
      <div className="flex items-end gap-2 mt-1">
        <span className={`text-2xl font-bold ${accent ? 'text-accent' : 'text-text-primary'}`}>{value}</span>
        {trend != null && (
          <span className={`text-xs font-medium mb-0.5 ${trend >= 0 ? 'text-success' : 'text-error'}`}>
            {trend >= 0 ? '+' : ''}{trend}
          </span>
        )}
      </div>
      {sub && <p className="text-xs text-text-muted mt-0.5">{sub}</p>}
    </div>
  );
}
