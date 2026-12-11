import { useMemo } from 'react';
import { CheckCheck, CircleCheck, CircleSlash, EyeOff, KeyRound, ToggleLeft, ToggleRight } from 'lucide-react';
import type { RoleSidebarItem } from '@/api/roles.api';
import { Alert } from '@/components/common/Alert';
import { Button } from '@/components/common/Button';
import { Switch } from '@/components/common/Switch';
import { MenuIcon } from '@/components/layout/MenuIcon';
import { cn } from '@/lib/cn';
import { groupTick, permittedIds, previewStatuses, tickableIds, type ItemStatus } from './sidebarTree';

interface Props {
  /** The menu tree, with `roleHasPermission` already reflecting the draft permissions. */
  items: RoleSidebarItem[];
  /** Page items switched on. */
  value: ReadonlySet<string>;
  /** Switch some items on or off by hand. */
  onToggle: (ids: string[], on: boolean) => void;
  /** Replace the whole selection (toolbar buttons). */
  onReplace: (ids: Set<string>) => void;
  readOnly: boolean;
  isSuperAdmin: boolean;
}

/**
 * Every menu item with a switch: on = shown in this role's sidebar. The pill on the right says what
 * users of this role would actually see, given the permissions above (a page they have no
 * permission for stays hidden even when switched on: switching never grants access).
 */
export function SidebarMenuList({ items, value, onToggle, onReplace, readOnly, isSuperAdmin }: Props) {
  const statuses = useMemo(() => previewStatuses(items, isSuperAdmin ? new Set(tickableIds(items)) : value), [items, value, isSuperAdmin]);
  const total = useMemo(() => tickableIds(items).length, [items]);
  const visible = useMemo(() => [...statuses.values()].filter((s) => s.kind === 'visible').length, [statuses]);
  const blocked = useMemo(
    () => tickableIds(items).filter((id) => value.has(id) && statuses.get(id)?.kind === 'needs-permission').length,
    [items, value, statuses],
  );

  return (
    <div className="rounded-xl bg-white ring-1 ring-slate-200">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
        <p className="text-sm text-slate-600">
          <strong className="text-slate-900">{visible}</strong> item(s) visible
          {!isSuperAdmin && (
            <>
              {' '}
              · <strong className="text-slate-900">{value.size}</strong> of {total} page(s) switched on
            </>
          )}
        </p>
        {!readOnly && (
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              className="px-3 py-1.5"
              title="Switch on exactly the pages the permissions above can open"
              onClick={() => onReplace(permittedIds(items))}
            >
              <CheckCheck className="size-4" /> Match permissions
            </Button>
            <Button variant="secondary" className="px-3 py-1.5" onClick={() => onReplace(new Set(tickableIds(items)))}>
              <ToggleRight className="size-4" /> All on
            </Button>
            <Button variant="secondary" className="px-3 py-1.5" onClick={() => onReplace(new Set())}>
              <ToggleLeft className="size-4" /> All off
            </Button>
          </div>
        )}
      </div>

      {isSuperAdmin && (
        <div className="px-4 pt-3">
          <Alert tone="info">Super Admin sees every menu item, including ones added later.</Alert>
        </div>
      )}
      {!isSuperAdmin && blocked > 0 && (
        <div className="px-4 pt-3">
          <Alert tone="warning">
            {blocked} switched-on item(s) stay hidden because the role lacks their permission. Tick the permission above to show them.
          </Alert>
        </div>
      )}

      {items.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-slate-500">No menu items yet. Create them in Permissions → Menus.</p>
      ) : (
        <ul className="divide-y divide-slate-100" aria-label="Sidebar menu items">
          {items.map((item) => (
            <Row
              key={item.id}
              item={item}
              depth={0}
              value={value}
              statuses={statuses}
              readOnly={readOnly || isSuperAdmin}
              isSuperAdmin={isSuperAdmin}
              onToggle={onToggle}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

function Row({
  item,
  depth,
  value,
  statuses,
  readOnly,
  isSuperAdmin,
  onToggle,
}: {
  item: RoleSidebarItem;
  depth: number;
  value: ReadonlySet<string>;
  statuses: Map<string, ItemStatus>;
  readOnly: boolean;
  isSuperAdmin: boolean;
  onToggle: (ids: string[], on: boolean) => void;
}) {
  const status = statuses.get(item.id) ?? { kind: 'not-ticked' };
  const group = item.isGroup ? groupTick(item, value) : null;
  const on = isSuperAdmin || (group ? group.checked : value.has(item.id));
  const onCount = group ? group.ids.filter((id) => value.has(id)).length : 0;

  return (
    <li>
      <div
        className={cn('flex items-center gap-3 py-2.5 pr-4', item.isGroup && 'bg-slate-50/60')}
        style={{ paddingLeft: `${16 + depth * 26}px` }}
      >
        <Switch
          checked={on}
          disabled={readOnly || (group !== null && group.ids.length === 0)}
          label={item.isGroup ? `Show every item in “${item.title}”` : `Show “${item.title}” in the sidebar`}
          onChange={(next) => onToggle(group ? group.ids : [item.id], next)}
        />
        <span className="flex size-7 items-center justify-center rounded-md bg-slate-100 text-slate-600">
          <MenuIcon name={item.icon} />
        </span>
        <div className="min-w-0 flex-1">
          <p className={cn('truncate text-sm', item.isGroup ? 'font-semibold text-slate-900' : 'font-medium text-slate-800')}>
            {item.title}
            {group && !isSuperAdmin && (
              <span className="ml-2 text-xs font-normal text-slate-400">
                group · {onCount}/{group.ids.length} on
              </span>
            )}
          </p>
          <p className="truncate text-xs text-slate-500">
            {item.route ? <span className="font-mono">{item.route}</span> : 'Shows when one of its items shows'}
            {item.permissions.length > 0 && (
              <>
                {' '}
                · needs <span className="font-mono">{item.permissions.map((p) => p.key).join(' or ')}</span>
              </>
            )}
          </p>
        </div>
        <StatusPill status={status} />
      </div>
      {item.children.length > 0 && (
        <ul className="divide-y divide-slate-100 border-t border-slate-100">
          {item.children.map((c) => (
            <Row
              key={c.id}
              item={c}
              depth={depth + 1}
              value={value}
              statuses={statuses}
              readOnly={readOnly}
              isSuperAdmin={isSuperAdmin}
              onToggle={onToggle}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

export function StatusPill({ status }: { status: ItemStatus }) {
  const base = 'hidden shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ring-1 sm:inline-flex';
  switch (status.kind) {
    case 'visible':
      return (
        <span className={cn(base, 'bg-brand-50 text-brand-700 ring-brand-200')}>
          <CircleCheck className="size-3.5" /> Visible
        </span>
      );
    case 'needs-permission':
      return (
        <span className={cn(base, 'bg-amber-50 text-amber-800 ring-amber-200')} title={`Needs ${status.keys.join(' or ')}`}>
          <KeyRound className="size-3.5" /> Needs permission
        </span>
      );
    case 'inactive':
      return (
        <span className={cn(base, 'bg-slate-100 text-slate-600 ring-slate-200')}>
          <CircleSlash className="size-3.5" /> Item inactive
        </span>
      );
    case 'parent-hidden':
      return (
        <span className={cn(base, 'bg-slate-50 text-slate-500 ring-slate-200')}>
          <EyeOff className="size-3.5" /> Parent hidden
        </span>
      );
    case 'empty-group':
      return (
        <span className={cn(base, 'bg-slate-50 text-slate-500 ring-slate-200')}>
          <EyeOff className="size-3.5" /> No visible items
        </span>
      );
    default:
      return (
        <span className={cn(base, 'bg-slate-50 text-slate-500 ring-slate-200')} title="Turn on its sidebar switch to show it to this role">
          <EyeOff className="size-3.5" /> Switched off
        </span>
      );
  }
}
