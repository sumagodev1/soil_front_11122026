import { useMemo, useState } from 'react';
import type { PermissionMatrix as Matrix, MatrixCell } from '@/api/roles.api';
import type { PermissionScope } from '@/api/types';
import { Checkbox } from '@/components/common/Checkbox';
import { SearchInput } from '@/components/common/SearchInput';
import { cn } from '@/lib/cn';

/** permissionId -> scope granted. */
export type Grants = Map<string, PermissionScope>;

interface Props {
  matrix: Matrix;
  value: Grants;
  onChange?: (next: Grants) => void;
  readOnly?: boolean;
  /**
   * Highest scope the editor may grant for a permission key, or null if they may not grant it
   * at all (you cannot grant what you do not hold; OWN holders can only grant OWN).
   */
  maxGrantable?: (key: string) => PermissionScope | null;
}

const covers = (max: PermissionScope | null, s: PermissionScope) => max === 'ALL' || (max === 'OWN' && s === 'OWN');

/**
 * Modules (rows) × actions (columns). Tick a cell to grant `module:action`; the ALL/OWN button
 * next to a ticked cell switches its data scope. Row and column checkboxes toggle every cell the
 * editor is allowed to change. Cells a module does not support are shown as "—".
 */
export function PermissionMatrix({ matrix, value, onChange, readOnly, maxGrantable = () => 'ALL' }: Props) {
  const [filter, setFilter] = useState('');
  const editable = !readOnly && !!onChange;

  // Only show action columns that at least one module supports.
  const actions = useMemo(
    () => matrix.actions.filter((a) => matrix.modules.some((m) => m.cells[a.code])),
    [matrix],
  );
  const rows = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return matrix.modules.filter(
      (m) => actions.some((a) => m.cells[a.code]) && (!q || m.name.toLowerCase().includes(q) || m.code.includes(q)),
    );
  }, [matrix, actions, filter]);

  const canChange = (cell: MatrixCell, scope: PermissionScope = 'OWN') => editable && covers(maxGrantable(cell.key), scope);

  const update = (fn: (draft: Grants) => void) => {
    const next = new Map(value);
    fn(next);
    onChange?.(next);
  };

  const setCell = (cell: MatrixCell, on: boolean) =>
    update((d) => {
      if (on) d.set(cell.permissionId, maxGrantable(cell.key) === 'ALL' ? 'ALL' : 'OWN');
      else d.delete(cell.permissionId);
    });

  const toggleScope = (cell: MatrixCell) =>
    update((d) => {
      const cur = d.get(cell.permissionId);
      if (!cur) return;
      const next: PermissionScope = cur === 'ALL' ? 'OWN' : 'ALL';
      if (covers(maxGrantable(cell.key), next)) d.set(cell.permissionId, next);
    });

  /** Tri-state for a set of cells: all granted / some / none (counting only changeable ones for toggling). */
  const groupState = (cells: MatrixCell[]) => {
    const granted = cells.filter((c) => value.has(c.permissionId)).length;
    return { all: cells.length > 0 && granted === cells.length, some: granted > 0 && granted < cells.length };
  };
  const setGroup = (cells: MatrixCell[], on: boolean) =>
    update((d) => {
      for (const c of cells) {
        if (!canChange(c)) continue;
        if (on) {
          if (!d.has(c.permissionId)) d.set(c.permissionId, maxGrantable(c.key) === 'ALL' ? 'ALL' : 'OWN');
        } else d.delete(c.permissionId);
      }
    });

  const cellsOfRow = (m: Matrix['modules'][number]) => actions.map((a) => m.cells[a.code]).filter((c): c is MatrixCell => !!c);
  const cellsOfColumn = (code: string) => rows.map((m) => m.cells[code]).filter((c): c is MatrixCell => !!c);
  const total = matrix.modules.reduce((n, m) => n + Object.values(m.cells).filter(Boolean).length, 0);

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <SearchInput className="w-full sm:w-64" value={filter} onChange={setFilter} placeholder="Filter modules" delay={0} />
        <p className="text-sm text-slate-500">
          <strong className="text-slate-800">{value.size}</strong> of {total} permissions granted
          {editable && <span className="ml-2 hidden text-xs sm:inline">· ALL = every record, OWN = records the user created</span>}
        </p>
      </div>

      <div className="overflow-x-auto rounded-xl ring-1 ring-slate-200">
        <table className="min-w-full text-sm">
          <thead className="bg-slate-50">
            <tr>
              <th scope="col" className="sticky left-0 z-10 bg-slate-50 px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase">
                Module
              </th>
              {actions.map((a) => {
                const cells = cellsOfColumn(a.code);
                const st = groupState(cells);
                return (
                  <th key={a.id} scope="col" className="px-3 py-3 text-center text-xs font-semibold text-slate-500 uppercase">
                    <div className="flex flex-col items-center gap-1.5">
                      <span>{a.name}</span>
                      {editable && (
                        <Checkbox
                          aria-label={`Toggle ${a.name} for all modules`}
                          checked={st.all}
                          indeterminate={st.some}
                          disabled={!cells.some((c) => canChange(c))}
                          onChange={(e) => setGroup(cells, e.target.checked)}
                        />
                      )}
                    </div>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((m) => {
              const cells = cellsOfRow(m);
              const st = groupState(cells);
              return (
                <tr key={m.id} className="hover:bg-slate-50/60">
                  <th scope="row" className="sticky left-0 z-10 bg-white px-4 py-2.5 text-left font-medium whitespace-nowrap">
                    <div className="flex items-center gap-2" style={{ paddingLeft: m.depth * 16 }}>
                      {editable && (
                        <Checkbox
                          aria-label={`Toggle all permissions of ${m.name}`}
                          checked={st.all}
                          indeterminate={st.some}
                          disabled={!cells.some((c) => canChange(c))}
                          onChange={(e) => setGroup(cells, e.target.checked)}
                        />
                      )}
                      <span className={cn(!m.isActive && 'text-slate-400')}>{m.name}</span>
                      {!m.isActive && <span className="text-xs font-normal text-slate-400">(inactive)</span>}
                    </div>
                  </th>
                  {actions.map((a) => {
                    const cell = m.cells[a.code];
                    if (!cell) {
                      return (
                        <td key={a.id} className="px-3 py-2.5 text-center text-slate-300" aria-label="Not applicable">
                          —
                        </td>
                      );
                    }
                    const scope = value.get(cell.permissionId);
                    const max = maxGrantable(cell.key);
                    const title = !cell.isActive
                      ? `${cell.key} is inactive: granting it has no effect until it is activated`
                      : editable && !max
                        ? `You cannot grant ${cell.key} because you do not hold it`
                        : cell.key;
                    return (
                      <td key={a.id} className={cn('px-3 py-2.5 text-center', !cell.isActive && 'bg-slate-50')} title={title}>
                        <div className="flex items-center justify-center gap-1.5">
                          {editable ? (
                            <Checkbox
                              aria-label={`${cell.key}`}
                              checked={!!scope}
                              disabled={!canChange(cell)}
                              onChange={(e) => setCell(cell, e.target.checked)}
                            />
                          ) : (
                            <span
                              className={cn('inline-block size-2.5 rounded-full', scope ? 'bg-brand-600' : 'bg-slate-200')}
                              aria-label={scope ? `${cell.key} granted` : `${cell.key} not granted`}
                            />
                          )}
                          {scope && (
                            <button
                              type="button"
                              disabled={!editable || !covers(max, scope === 'ALL' ? 'OWN' : 'ALL')}
                              onClick={() => toggleScope(cell)}
                              aria-label={`Scope of ${cell.key}: ${scope}. ${editable ? 'Click to switch.' : ''}`}
                              className={cn(
                                'rounded px-1 py-px text-[10px] leading-4 font-semibold',
                                scope === 'OWN' ? 'bg-amber-100 text-amber-800' : 'bg-brand-50 text-brand-700',
                                editable && 'hover:ring-1 hover:ring-current disabled:hover:ring-0',
                              )}
                            >
                              {scope}
                            </button>
                          )}
                        </div>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
            {rows.length === 0 && (
              <tr>
                <td colSpan={actions.length + 1} className="px-4 py-8 text-center text-sm text-slate-500">
                  No module matches “{filter}”.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Grants from a matrix that was loaded with ?roleId. */
export function grantsFromMatrix(matrix: Matrix): Grants {
  const g: Grants = new Map();
  for (const m of matrix.modules) {
    for (const c of Object.values(m.cells)) if (c?.granted) g.set(c.permissionId, c.granted);
  }
  return g;
}

export function sameGrants(a: Grants, b: Grants): boolean {
  if (a.size !== b.size) return false;
  for (const [k, v] of a) if (b.get(k) !== v) return false;
  return true;
}
