import { Outlet } from 'react-router-dom';
import Sidebar from './Sidebar';
import { Menu } from 'lucide-react';
import { useState } from 'react';
import PortalSwitcher from './PortalSwitcher';

export default function Layout() {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <div className="flex min-h-screen bg-base">
      <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <main className="flex-1 min-w-0 overflow-auto">
        <div className="mobile-topbar">
          <button type="button" onClick={() => setSidebarOpen(true)} className="btn-ghost p-2" aria-label="Open navigation">
            <Menu size={21} />
          </button>
          <div className="text-sm font-bold text-text-primary">Thread ERP</div>
          <PortalSwitcher />
        </div>
        <div className="hidden justify-end px-6 pt-4 md:flex"><PortalSwitcher /></div>
        <div className="max-w-screen-2xl mx-auto px-6 py-6 page-content">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
