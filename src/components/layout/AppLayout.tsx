import { useCallback, useEffect, useState } from 'react';
import { Outlet } from 'react-router';
import { DynamicSidebar } from './DynamicSidebar';
import { Topbar } from './Topbar';

const COLLAPSED_KEY = 'sc.sidebarCollapsed';

export function AppLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  // Wide screens: the sidebar can shrink to an icon rail. The choice is remembered on this device.
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(COLLAPSED_KEY) === '1');
  useEffect(() => {
    localStorage.setItem(COLLAPSED_KEY, collapsed ? '1' : '0');
  }, [collapsed]);
  const close = useCallback(() => setSidebarOpen(false), []);
  return (
    <div className="flex h-screen overflow-hidden">
      <DynamicSidebar open={sidebarOpen} onClose={close} collapsed={collapsed} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar onMenuClick={() => setSidebarOpen(true)} collapsed={collapsed} onToggleCollapse={() => setCollapsed((c) => !c)} />
        <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
