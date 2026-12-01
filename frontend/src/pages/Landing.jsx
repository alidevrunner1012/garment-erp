import { useEffect, useState } from 'react';
import { Warehouse, Factory, Users, Briefcase } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const PORTALS = [
  { id: 'warehouse', name: 'Warehouse', purpose: 'Inventory, orders and dispatch operations', icon: Warehouse, href: null },
  { id: 'factory', name: 'Factory', purpose: 'Production planning and floor execution', icon: Factory, href: '#/factory' },
  { id: 'customer', name: 'Customer', purpose: 'Orders, deliveries and account access', icon: Users, href: '#/customer' },
  { id: 'office', name: 'Office', purpose: 'Management, costing and reporting', icon: Briefcase, href: '#/office/login' },
];

export default function Landing() {
  const { user } = useAuth();
  const [portals, setPortals] = useState({
    warehouse: { enabled: true, maintenance: false, status: 'setup_required' },
    factory: { enabled: true, maintenance: false, status: 'setup_required' },
    customer: { enabled: false, maintenance: false, status: 'not_enabled' },
    office: { enabled: false, maintenance: false, status: 'not_enabled' },
  });
  const [healthy, setHealthy] = useState(false);

  useEffect(() => {
    fetch('/api/public/portals')
      .then((response) => response.ok ? response.json() : null)
      .then((data) => { if (data?.portals) setPortals(data.portals); })
      .catch(() => {});
    fetch('/api/health')
      .then((response) => setHealthy(response.ok))
      .catch(() => setHealthy(false));
  }, []);

  const warehouseHref = user ? `#/${user.role}` : '#/login';

  return (
    <main className="relative min-h-screen overflow-hidden bg-base px-4 py-8 md:px-8">
      <svg className="absolute inset-x-0 top-0 h-44 w-full opacity-[0.07] text-accent" viewBox="0 0 1200 180" aria-hidden="true">
        <g fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M60 150C220 130 210 45 360 70c130 22 160 100 300 50 120-43 190-118 480-20" />
          <path d="M360 70c-45-35-90-42-140-16M360 70c-18-45-8-74 28-96M660 120c55-24 75-64 66-112M660 120c98 7 142-28 170-72M840 100c46-28 84-34 115-18" />
          <path d="M180 64l42 8M190 86l50 4M260 48l36 18M700 92l46-18M720 110l52-4M920 84l48 7" />
        </g>
      </svg>
      <div className="relative mx-auto flex min-h-[calc(100vh-4rem)] max-w-5xl flex-col">
        <header className="text-center">
          <h1 className="text-3xl md:text-4xl font-bold tracking-[0.18em] text-text-primary">G.I.E-INV</h1>
          <p className="mt-2 text-sm md:text-base text-text-secondary">One platform for garments from fibre to finished goods</p>
        </header>
        <section className="grid flex-1 content-center gap-4 py-8 sm:grid-cols-2" aria-label="ERP portals">
          {PORTALS.map(({ id, name, purpose, icon: Icon, href }) => {
            const status = portals[id] || { enabled: false, maintenance: false, status: 'not_enabled' };
            const statusCode = status.status || (status.maintenance ? 'maintenance' : status.enabled ? 'available' : 'not_enabled');
            const statusText = {
              available: 'Available',
              setup_required: 'Setup required',
              maintenance: 'Maintenance',
              not_enabled: 'Not enabled',
            }[statusCode] || 'Unknown';
            const statusStyle = {
              available: 'bg-success/10 text-success border-success/20',
              setup_required: 'bg-warning/10 text-warning border-warning/20',
              maintenance: 'bg-info/10 text-info border-info/20',
              not_enabled: 'bg-elevated text-text-muted border-border',
            }[statusCode] || 'bg-elevated text-text-muted border-border';
            const destination = id === 'warehouse' ? warehouseHref : href;
            return (
              <a key={id} href={destination} aria-label={`Open ${name} portal`}
                className="card group min-h-40 border-border-light p-5 transition hover:border-accent/60 hover:-translate-y-0.5 focus:outline-none focus:ring-2 focus:ring-accent">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-accent/10 text-accent">
                    <Icon size={24} />
                  </div>
                  <span className={`badge border ${statusStyle}`}>
                    {statusText}
                  </span>
                </div>
                <h2 className="mt-5 text-xl font-semibold text-text-primary">{name}</h2>
                <p className="mt-1 text-sm text-text-secondary">{purpose}</p>
                {status.reason && <p className="mt-2 text-xs text-warning">{status.reason}</p>}
              </a>
            );
          })}
        </section>
        <footer className="flex items-center justify-between border-t border-border pt-4 text-xs text-text-muted">
          <span>Build 1.0.0</span>
          <span className="flex items-center gap-2">
            <span className={`h-2 w-2 rounded-full ${healthy ? 'bg-success' : 'bg-error'}`} aria-label={healthy ? 'API healthy' : 'API unavailable'} />
            API {healthy ? 'online' : 'offline'}
          </span>
          {import.meta.env.DEV && <a className="text-text-secondary hover:text-accent" href="#/dev">Local Control Panel</a>}
        </footer>
      </div>
    </main>
  );
}
