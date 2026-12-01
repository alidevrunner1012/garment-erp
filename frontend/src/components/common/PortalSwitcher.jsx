import { ArrowLeft, ChevronDown } from 'lucide-react';

const PORTALS = [
  ['Warehouse', '/login'],
  ['Factory', '/factory/login'],
  ['Customer', '/customer/login'],
  ['Office', '/office/login'],
];

export default function PortalSwitcher() {
  return (
    <details className="relative">
      <summary className="btn-secondary cursor-pointer list-none">
        <ArrowLeft size={15} /> Portals <ChevronDown size={14} />
      </summary>
      <nav className="absolute right-0 z-30 mt-2 min-w-40 rounded-xl border border-border bg-card p-2 shadow-xl" aria-label="Portal switcher">
        {PORTALS.map(([label, route]) => (
          <a key={route} href={`#${route}`} className="block rounded-lg px-3 py-2 text-sm text-text-secondary hover:bg-elevated hover:text-text-primary">
            {label}
          </a>
        ))}
        <a href="#/" className="mt-1 block rounded-lg border-t border-border px-3 py-2 text-sm text-text-secondary hover:bg-elevated hover:text-text-primary">
          Landing page
        </a>
      </nav>
    </details>
  );
}
