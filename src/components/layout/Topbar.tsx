import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { LogOut, Menu, MonitorSmartphone, PanelLeftClose, PanelLeftOpen, UserRound } from 'lucide-react';
import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { logout, logoutAll } from '@/features/auth/authThunks';
import { cn } from '@/lib/cn';
import { NotificationBell } from './NotificationBell';

export function Topbar({
  onMenuClick,
  collapsed,
  onToggleCollapse,
}: {
  onMenuClick: () => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
}) {
  const user = useAppSelector((s) => s.auth.user);
  const roles = useAppSelector((s) => s.access.roles);
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!user) return null;
  const name = [user.firstName, user.lastName].filter(Boolean).join(' ');
  const initials = (user.firstName[0] ?? '') + (user.lastName?.[0] ?? '');

  async function signOut(all: boolean) {
    if (all && !window.confirm('Sign out of every device, including this one?')) return;
    setBusy(true);
    if (all) await dispatch(logoutAll());
    else await dispatch(logout());
    navigate('/login', { replace: true });
  }

  return (
    <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center gap-3 border-b border-slate-200 bg-white/90 px-4 backdrop-blur sm:px-6">
      <button
        onClick={onMenuClick}
        className="rounded-lg p-1.5 text-slate-600 hover:bg-brand-50 hover:text-brand-700 lg:hidden"
        aria-label="Open menu"
      >
        <Menu className="size-5" />
      </button>
      <button
        onClick={onToggleCollapse}
        className="hidden rounded-lg p-1.5 text-slate-600 hover:bg-brand-50 hover:text-brand-700 lg:inline-flex"
        aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        aria-expanded={!collapsed}
        title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
      >
        {collapsed ? <PanelLeftOpen className="size-5" /> : <PanelLeftClose className="size-5" />}
      </button>
      <div className="flex-1" />
      <NotificationBell />
      <div className="relative" ref={ref}>
        <button
          onClick={() => setOpen((v) => !v)}
          aria-haspopup="menu"
          aria-expanded={open}
          className="flex items-center gap-3 rounded-lg p-1.5 hover:bg-slate-100"
        >
          {user.avatarUrl ? (
            <img src={user.avatarUrl} alt="" className="size-8 rounded-full object-cover" />
          ) : (
            <span className="flex size-8 items-center justify-center rounded-full bg-brand-100 text-xs font-semibold text-brand-700 uppercase">
              {initials}
            </span>
          )}
          <span className="hidden text-left sm:block">
            <span className="block text-sm font-medium leading-tight">{name}</span>
            <span className="block text-xs text-slate-500">{roles.map((r) => r.name).join(', ') || 'No role'}</span>
          </span>
        </button>
        {open && (
          <div role="menu" className="absolute right-0 mt-2 w-64 rounded-xl bg-white p-1.5 shadow-lg ring-1 ring-slate-200">
            <div className="border-b border-slate-100 px-3 py-2">
              <p className="truncate text-sm font-medium">{name}</p>
              <p className="truncate text-xs text-slate-500">{user.email}</p>
            </div>
            <MenuItem
              icon={UserRound}
              label="My profile"
              onClick={() => {
                setOpen(false);
                navigate('/profile');
              }}
            />
            <MenuItem icon={LogOut} label="Sign out" onClick={() => signOut(false)} disabled={busy} />
            <MenuItem icon={MonitorSmartphone} label="Sign out of all devices" onClick={() => signOut(true)} disabled={busy} danger />
          </div>
        )}
      </div>
    </header>
  );
}

function MenuItem({
  icon: Icon,
  label,
  onClick,
  disabled,
  danger,
}: {
  icon: typeof LogOut;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
}) {
  return (
    <button
      role="menuitem"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        'mt-0.5 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm disabled:opacity-50',
        danger ? 'text-red-600 hover:bg-red-50' : 'text-slate-700 hover:bg-slate-100',
      )}
    >
      <Icon className="size-4" aria-hidden /> {label}
    </button>
  );
}
