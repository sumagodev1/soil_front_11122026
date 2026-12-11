import { useMemo, useState } from 'react';
import { KeyRound } from 'lucide-react';
import type { PermissionMatrix } from '@/api/roles.api';
import type { RoleSidebarItem } from '@/api/roles.api';
import type { PermissionScope } from '@/api/types';
import type { Grants } from '@/components/access/PermissionMatrix';
import { Checkbox } from '@/components/common/Checkbox';
import { ResetFiltersButton } from '@/components/common/ResetFiltersButton';
import { SearchInput } from '@/components/common/SearchInput';
import { Switch } from '@/components/common/Switch';
import { MenuIcon } from '@/components/layout/MenuIcon';
import { cn } from '@/lib/cn';
import { StatusPill } from './SidebarMenuList';
import { groupTick, menuCells, previewStatuses, tickableIds } from './sidebarTree';

type Cell = ReturnType<typeof menuCells>[string];

interface Props {
  /** Menu tree with `roleHasPermission` reflecting the draft grants. */
  items: RoleSidebarItem[];
  matrix: PermissionMatrix;
  grants: Grants;
  onGrantsChange: (next: Grants) => void;
  menusOn: ReadonlySet<string>;
  onToggleMenus: (ids: string[], on: boolean) => void;
  permissionsReadOnly: boolean;
  sidebarReadOnly: boolean;
  /** Show the "In sidebar" switch column (off where the sidebar is managed in its own tab). */
  showSidebarSwitch?: boolean;
  isSuperAdmin: boolean;
  /** Highest scope the editor may grant, or null when they may not grant it. */
  maxGrantable: (key: string) => PermissionScope | null;
}

const covers = (max: PermissionScope | null, s: PermissionScope) => max === 'ALL' || (max === 'OWN' && s === 'OWN');

/**
 * Role set-up menu by menu: every sidebar item is a row with
 *  - a switch: show it in this role's sidebar,
 *  - checkboxes for its module's permissions (View, Create, Edit, ...), with ALL/OWN scope,
 *  - the resulting status for users of this role.
 * The permission that makes an item visible is marked with a key.
 */
export function MenuPermissionTable({
  items,
  matrix,
  grants,
  onGrantsChange,
  menusOn,
  onToggleMenus,
  permissionsReadOnly,
  sidebarReadOnly,
  showSidebarSwitch = true,
  isSuperAdmin,
  maxGrantable,
}: Props) {
  const [filter, setFilter] = useState('');
  const editable = !permissionsReadOnly && !isSuperAdmin;

  const rows = useMemo(() => {
    const out: {
      item: RoleSidebarItem;
      depth: number;
      cells: Record<string, Cell>;
    }[] = [];
    const walk = (list: RoleSidebarItem[], depth: number) => {
      for (const item of list) {
        out.push({ item, depth, cells: menuCells(item, matrix) });
        walk(item.children, depth + 1);
      }
    };
    walk(items, 0);
    return out;
  }, [items, matrix]);

  const shownRows = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      ({ item }) =>
        item.title.toLowerCase().includes(q) || (item.route ?? '').toLowerCase().includes(q) || item.module?.name.toLowerCase().includes(q),
    );
  }, [rows, filter]);

  // Only the action columns some row offers.
  const actions = useMemo(() => matrix.actions.filter((a) => rows.some((r) => r.cells[a.code])), [matrix, rows]);
  const statuses = useMemo(
    () => previewStatuses(items, isSuperAdmin ? new Set(tickableIds(items)) : menusOn),
    [items, menusOn, isSuperAdmin],
  );

  const canChange = (cell: Cell, scope: PermissionScope = 'OWN') => editable && covers(maxGrantable(cell.key), scope);
  const update = (fn: (d: Grants) => void) => {
    const next = new Map(grants);
    fn(next);
    onGrantsChange(next);
  };
  const grant = (d: Grants, cell: Cell) => {
    if (!d.has(cell.permissionId)) d.set(cell.permissionId, maxGrantable(cell.key) === 'ALL' ? 'ALL' : 'OWN');
  };
  const setCells = (cells: Cell[], on: boolean) =>
    update((d) => {
      for (const c of cells) {
        if (!canChange(c)) continue;
        if (on) grant(d, c);
        else d.delete(c.permissionId);
      }
    });
  const toggleScope = (cell: Cell) =>
    update((d) => {
      const cur = d.get(cell.permissionId);
      if (!cur) return;
      const next: PermissionScope = cur === 'ALL' ? 'OWN' : 'ALL';
      if (covers(maxGrantable(cell.key), next)) d.set(cell.permissionId, next);
    });

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex w-full items-center gap-2 sm:w-auto">
          <SearchInput className="w-full sm:w-64" value={filter} onChange={setFilter} placeholder="Filter menu items" delay={0} />
          <ResetFiltersButton active={!!filter} onClick={() => setFilter('')} className="self-auto" />
        </div>
        <p className="flex items-center gap-1.5 text-xs text-slate-500">
          <KeyRound className="size-3.5 text-amber-600" aria-hidden /> = the permission that shows the item · ALL = every record, OWN = the
          user's own
        </p>
      </div>

      <div className="overflow-x-auto rounded-xl ring-1 ring-slate-200">
        <table className="min-w-full text-sm">
          <thead className="bg-slate-50 text-xs font-semibold text-slate-500 uppercase">
            <tr>
              <th scope="col" className="sticky left-0 z-10 bg-slate-50 px-4 py-3 text-left">
                Menu item
              </th>
              {showSidebarSwitch && (
                <th scope="col" className="px-3 py-3 text-center whitespace-nowrap">
                  In sidebar
                </th>
              )}
              {actions.map((a) => {
                const cells = shownRows.map((r) => r.cells[a.code]).filter((c): c is Cell => !!c);
                const unique = [...new Map(cells.map((c) => [c.permissionId, c])).values()];
                const on = unique.filter((c) => isSuperAdmin || grants.has(c.permissionId)).length;
                return (
                  <th key={a.id} scope="col" className="min-w-24 px-3 py-3 text-center">
                    <div className="flex flex-col items-center gap-1.5">
                      <span>{a.name}</span>
                      {editable && (
                        <Checkbox
                          aria-label={`${a.name} on every menu item`}
                          checked={unique.length > 0 && on === unique.length}
                          indeterminate={on > 0 && on < unique.length}
                          disabled={!unique.some((c) => canChange(c))}
                          onChange={(e) => setCells(unique, e.target.checked)}
                        />
                      )}
                    </div>
                  </th>
                );
              })}
              <th scope="col" className="px-4 py-3 text-left">
                Users see it
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {shownRows.map(({ item, depth, cells }) => {
              const rowCells = Object.values(cells);
              const granted = rowCells.filter((c) => grants.has(c.permissionId)).length;
              const group = item.isGroup ? groupTick(item, menusOn) : null;
              const shown = isSuperAdmin || (group ? group.checked : menusOn.has(item.id));
              const opens = new Set(item.permissions.map((p) => p.key));
              return (
                <tr key={item.id} className={cn('group/row', item.isGroup ? 'bg-slate-50' : 'bg-white hover:bg-slate-50')}>
                  <th
                    scope="row"
                    className={cn(
                      'sticky left-0 z-10 px-4 py-2.5 text-left font-medium',
                      item.isGroup ? 'bg-slate-50' : 'bg-white group-hover/row:bg-slate-50',
                    )}
                  >
                    <div className="flex items-center gap-2.5" style={{ paddingLeft: depth * 22 }}>
                      {editable && rowCells.length > 0 ? (
                        <Checkbox
                          aria-label={`Every permission of ${item.title}`}
                          checked={granted === rowCells.length}
                          indeterminate={granted > 0 && granted < rowCells.length}
                          disabled={!rowCells.some((c) => canChange(c))}
                          onChange={(e) => setCells(rowCells, e.target.checked)}
                        />
                      ) : (
                        editable && <span className="inline-block size-4" />
                      )}
                      <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-slate-100 text-slate-600">
                        <MenuIcon name={item.icon} />
                      </span>
                      <span className="min-w-0">
                        <span
                          className={cn(
                            'block whitespace-nowrap',
                            item.isGroup ? 'font-semibold text-slate-900' : 'text-slate-800',
                            !item.isActive && 'text-slate-400',
                          )}
                        >
                          {item.title}
                          {item.isGroup && <span className="ml-1.5 text-xs font-normal text-slate-400">group</span>}
                        </span>
                        <span className="block text-xs font-normal whitespace-nowrap text-slate-500">
                          {item.route ? <span className="font-mono">{item.route}</span> : 'Shows when one of its items shows'}
                          {item.module && <> · {item.module.name}</>}
                        </span>
                      </span>
                    </div>
                  </th>
                  {showSidebarSwitch && (
                    <td className="px-3 py-2.5 text-center">
                      <div className="flex justify-center">
                        <Switch
                          checked={shown}
                          disabled={sidebarReadOnly || isSuperAdmin || (group !== null && group.ids.length === 0)}
                          label={item.isGroup ? `Show every item in “${item.title}”` : `Show “${item.title}” in the sidebar`}
                          onChange={(next) => onToggleMenus(group ? group.ids : [item.id], next)}
                        />
                      </div>
                    </td>
                  )}
                  {actions.map((a) => {
                    const cell = cells[a.code];
                    if (!cell) {
                      return (
                        <td key={a.id} className="px-3 py-2.5 text-center text-slate-300" aria-label="Not applicable">
                          —
                        </td>
                      );
                    }
                    const scope = isSuperAdmin ? 'ALL' : grants.get(cell.permissionId);
                    const max = maxGrantable(cell.key);
                    const key = opens.has(cell.key);
                    const title = !cell.isActive
                      ? `${cell.key} is inactive: granting it has no effect until it is activated`
                      : editable && !max
                        ? `You cannot grant ${cell.key} because you do not hold it`
                        : key
                          ? `${cell.key}: shows “${item.title}” in the sidebar`
                          : cell.key;
                    return (
                      <td key={a.id} className={cn('min-w-24 px-3 py-2.5', !cell.isActive && 'bg-slate-50')} title={title}>
                        {/* The checkbox sits dead centre; the key hangs left and the scope badge right, so columns line up. */}
                        <div className="flex justify-center">
                          <div className="relative flex items-center">
                            {editable ? (
                              <Checkbox
                                aria-label={cell.key}
                                checked={!!scope}
                                disabled={!canChange(cell)}
                                onChange={(e) => setCells([cell], e.target.checked)}
                              />
                            ) : (
                              <span
                                className={cn('inline-block size-2.5 rounded-full', scope ? 'bg-brand-600' : 'bg-slate-200')}
                                aria-label={scope ? `${cell.key} granted` : `${cell.key} not granted`}
                              />
                            )}
                            {key && (
                              <KeyRound
                                className="absolute top-1/2 right-full mr-1 size-3 -translate-y-1/2 text-amber-600"
                                aria-label="Shows the item"
                              />
                            )}
                            {scope && !isSuperAdmin && (
                              <button
                                type="button"
                                disabled={!editable || !covers(max, scope === 'ALL' ? 'OWN' : 'ALL')}
                                onClick={() => toggleScope(cell)}
                                aria-label={`Scope of ${cell.key}: ${scope}. ${editable ? 'Click to switch.' : ''}`}
                                className={cn(
                                  'absolute top-1/2 left-full ml-1 -translate-y-1/2 rounded px-1 py-px text-[10px] leading-4 font-semibold',
                                  scope === 'OWN' ? 'bg-amber-100 text-amber-800' : 'bg-brand-50 text-brand-700',
                                  editable && 'hover:ring-1 hover:ring-current disabled:hover:ring-0',
                                )}
                              >
                                {scope}
                              </button>
                            )}
                          </div>
                        </div>
                      </td>
                    );
                  })}
                  <td className="px-4 py-2.5">
                    <StatusPill status={statuses.get(item.id) ?? { kind: 'not-ticked' }} />
                  </td>
                </tr>
              );
            })}
            {shownRows.length === 0 && (
              <tr>
                <td colSpan={actions.length + (showSidebarSwitch ? 3 : 2)} className="px-4 py-8 text-center text-sm text-slate-500">
                  {rows.length ? `No menu item matches “${filter}”.` : 'No menu items yet. Create them in Permissions → Menus.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
