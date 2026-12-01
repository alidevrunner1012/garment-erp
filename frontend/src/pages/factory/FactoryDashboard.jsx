import { useOutletContext } from 'react-router-dom';

export default function FactoryDashboard() {
  const { user, dashboard } = useOutletContext();
  const pipeline = dashboard?.poPipeline || {};
  return (
    <>
      <header className="page-header">
        <div>
          <h1 className="page-title">Factory dashboard</h1>
          <p className="text-sm text-text-secondary">{user?.name}</p>
        </div>
      </header>
      <section className="mt-5 grid grid-cols-2 gap-3 xl:grid-cols-4" aria-label="Factory summary">
        {[
          ['Active POs', pipeline.ordered || 0],
          ['Delayed POs', dashboard?.delayedPos || 0],
          ['Lab pending', dashboard?.labPending || 0],
          ['Low accessories', dashboard?.lowAccessories || 0],
        ].map(([label, value]) => (
          <div key={label} className="card stat-card"><p className="text-text-secondary text-xs uppercase tracking-wide">{label}</p><p className="mt-2 text-2xl font-bold text-text-primary">{value}</p></div>
        ))}
      </section>
      <section className="card mt-4">
        <h2 className="text-sm font-semibold text-text-primary">Production pipeline</h2>
        {Object.keys(pipeline).length ? (
          <div className="mt-4 grid grid-cols-2 gap-2 md:grid-cols-7">
            {Object.entries(pipeline).map(([stage, value]) => (
              <div key={stage} className="rounded-lg border border-border bg-elevated p-3 text-center">
                <p className="text-xs text-text-secondary">{stage}</p><p className="text-lg font-semibold text-text-primary">{value}</p>
              </div>
            ))}
          </div>
        ) : <div className="py-8 text-center text-text-secondary">No production data yet</div>}
      </section>
    </>
  );
}
