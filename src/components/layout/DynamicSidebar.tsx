import { useEffect, useState } from 'react';
import { NavLink, useLocation } from 'react-router';
import { ChevronDown, X } from 'lucide-react';
import logoMark from '@/assets/logo-mark.png';
import { useAppSelector } from '@/app/hooks';
import type { MenuNode } from '@/api/types';
import { config } from '@/lib/config';
import { cn } from '@/lib/cn';
import { MenuIcon } from './MenuIcon';

/** True when the current URL is this item's route or one of its sub-pages. */
function routeMatches(route: string | null, pathname: string) {
  if (!route) return false;
  return pathname === route || pathname.startsWith(route.endsWith('/') ? route : `${route}/`);
}

function containsActive(node: MenuNode, pathname: string): boolean {
  return routeMatches(node.route, pathname) || node.children.some((c) => containsActive(c, pathname));
}

/**
 * The sidebar is built entirely from GET /me/access -> menus, which the server already filtered
 * by the user's permissions. Nothing here is hard-coded: adding a menu in the admin screens
 * (and granting its permission) makes it appear without a frontend release.
 */
/** Every item with a route, in menu order: what the collapsed icon rail shows. */
function leaves(nodes: MenuNode[]): MenuNode[] {
  return nodes.flatMap((n) => (n.children.length ? leaves(n.children) : n.route ? [n] : []));
}

export function DynamicSidebar({ open, onClose, collapsed = false }: { open: boolean; onClose: () => void; collapsed?: boolean }) {
  const menus = useAppSelector((s) => s.access.menus);
  const { pathname } = useLocation();

  // Close the mobile drawer after navigating.
  useEffect(() => {
    onClose();
  }, [pathname, onClose]);

  return (
    <>
      {/* Mobile backdrop */}
      <div className={cn('fixed inset-0 z-30 bg-slate-900/40 lg:hidden', open ? 'block' : 'hidden')} onClick={onClose} aria-hidden />
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-[#0b5a14] bg-[linear-gradient(160deg,#0b5a14_0%,#2a7d12_40%,#4f9a14_75%,#74b31b_100%)] text-white transition-[transform,width] lg:static lg:translate-x-0',
          open ? 'translate-x-0' : '-translate-x-full',
          collapsed && 'lg:w-[4.5rem]',
        )}
        aria-label="Main navigation"
      >
        <div
          className={cn(
            'flex h-16 shrink-0 items-center justify-between gap-2 border-b border-[#2a7d12] bg-white px-4',
            collapsed && 'lg:justify-center lg:px-2',
          )}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <img src={logoMark} alt={collapsed ? config.appName : ''} className="h-9 w-auto shrink-0" />
            <span className={cn('min-w-0 leading-tight', collapsed && 'lg:hidden')}>
              <span className="block truncate text-[15px] font-bold text-maroon-700">{config.appName}</span>
              <span className="block text-xs font-medium text-slate-500">Admin panel</span>
            </span>
          </div>
          <button onClick={onClose} className="rounded p-1 text-slate-500 hover:bg-brand-100 lg:hidden" aria-label="Close menu">
            <X className="size-5" />
          </button>
        </div>
        <nav className="flex-1 overflow-y-auto p-3 [text-shadow:0_1px_2px_rgb(0_0_0/0.3)]">
          {menus.length === 0 ? (
            <p className="px-3 py-2 text-sm text-white/70">No menu items are available for your role.</p>
          ) : (
            <>
              <div className={cn(collapsed && 'lg:hidden')}>
                <MenuList items={menus} depth={0} pathname={pathname} />
              </div>
              {collapsed && (
                <ul className="hidden space-y-1 lg:block">
                  {leaves(menus).map((item) => (
                    <li key={item.id}>
                      <NavLink
                        to={item.route!}
                        title={item.title}
                        aria-label={item.title}
                        className={({ isActive }) =>
                          cn(
                            'flex h-10 w-full items-center justify-center rounded-lg transition',
                            isActive ? ACTIVE : 'text-white/85 hover:bg-white/10 hover:text-white',
                          )
                        }
                      >
                        <MenuIcon name={item.icon} className="size-5" />
                      </NavLink>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </nav>
      </aside>
    </>
  );
}

function MenuList({ items, depth, pathname }: { items: MenuNode[]; depth: number; pathname: string }) {
  return (
    <ul className={cn('space-y-0.5', depth > 0 && 'mt-0.5 ml-4 border-l border-white/20 pl-2')}>
      {items.map((item) => (
        <li key={item.id}>
          {item.children.length > 0 ? <MenuGroup item={item} depth={depth} pathname={pathname} /> : <MenuLink item={item} />}
        </li>
      ))}
    </ul>
  );
}

const itemClass = 'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition';
const ACTIVE = 'bg-accent-100 font-semibold text-accent-700 shadow-sm ring-1 ring-accent-400/60 [text-shadow:none]';

function MenuLink({ item }: { item: MenuNode }) {
  if (!item.route) {
    // A leaf without a route is only a label (misconfigured menu); show it disabled rather than hide it.
    return (
      <span className={cn(itemClass, 'cursor-default text-white/40')}>
        <MenuIcon name={item.icon} /> {item.title}
      </span>
    );
  }
  return (
    <NavLink
      to={item.route}
      className={({ isActive }) => cn(itemClass, isActive ? ACTIVE : 'text-white/85 hover:bg-white/10 hover:text-white')}
    >
      <MenuIcon name={item.icon} />
      <span className="truncate">{item.title}</span>
    </NavLink>
  );
}

function MenuGroup({ item, depth, pathname }: { item: MenuNode; depth: number; pathname: string }) {
  const active = containsActive(item, pathname);
  const [expanded, setExpanded] = useState(active);
  // Opening a page inside a collapsed group expands it.
  useEffect(() => {
    if (active) setExpanded(true);
  }, [active]);

  return (
    <>
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        className={cn(itemClass, active ? 'font-semibold text-white' : 'text-white/85', 'hover:bg-white/10 hover:text-white')}
      >
        <MenuIcon name={item.icon} />
        <span className="flex-1 truncate text-left">{item.title}</span>
        <ChevronDown className={cn('size-4 transition-transform', expanded && 'rotate-180')} aria-hidden />
      </button>
      {expanded && <MenuList items={item.children} depth={depth + 1} pathname={pathname} />}
    </>
  );
}
