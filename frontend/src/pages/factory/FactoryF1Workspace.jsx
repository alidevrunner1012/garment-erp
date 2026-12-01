import { NavLink, useLocation, useOutletContext } from 'react-router-dom';
import FactoryMasters from './FactoryMasters';
import FactoryPOWorkspace from './FactoryPOWorkspace';
import FactoryPlanningWorkspace from './FactoryPlanningWorkspace';

const SECTIONS = [
  ['orders', 'Buyer POs'],
  ['masters', 'Masters'],
  ['planning', 'BOM & planning'],
];

export default function FactoryF1Workspace() {
  const { roles } = useOutletContext();
  const { pathname } = useLocation();
  const section = pathname.endsWith('/masters') ? 'masters' : pathname.endsWith('/planning') ? 'planning' : 'orders';
  const allowed = roles.some((role) => ['merchandiser', 'management', 'factory_admin'].includes(role));

  if (!allowed) {
    return <section className="card"><h1 className="text-lg font-semibold text-text-primary">Factory merchandising access required</h1><p className="mt-2 text-sm text-text-secondary">This workspace is available to merchandising, management review, and Factory administration roles.</p></section>;
  }

  return (
    <section>
      <nav className="mb-5 flex gap-2 overflow-x-auto pb-2" aria-label="Factory F1 sections">
        {SECTIONS.map(([value, label]) => <NavLink key={value} to={`/factory/${value === 'orders' ? 'buyer-po' : value === 'masters' ? 'masters' : 'planning'}`} className={`min-h-11 shrink-0 rounded-lg px-4 py-3 text-sm ${section === value ? 'bg-accent text-black' : 'border border-border text-text-secondary'}`}>{label}</NavLink>)}
      </nav>
      {section === 'orders' && <FactoryPOWorkspace />}
      {section === 'masters' && <FactoryMasters />}
      {section === 'planning' && <FactoryPlanningWorkspace />}
    </section>
  );
}
