import { describe, expect, it } from 'vitest';
import { changedRoles, setCells, type SidebarGrid } from './sidebarGrid';

describe('sidebar grid', () => {
  const saved: SidebarGrid = new Map([
    ['admin', new Set(['users', 'roles'])],
    ['viewer', new Set(['dashboard'])],
  ]);

  it('switches cells for one role without touching the others or the original', () => {
    const next = setCells(saved, 'viewer', ['users', 'roles'], true);
    expect([...next.get('viewer')!]).toEqual(['dashboard', 'users', 'roles']);
    expect(next.get('admin')).toBe(saved.get('admin'));
    expect([...saved.get('viewer')!]).toEqual(['dashboard']);
  });

  it('reports only the roles that changed, with on/off counts', () => {
    let draft = setCells(saved, 'admin', ['roles'], false);
    draft = setCells(draft, 'admin', ['menus'], true);
    expect(changedRoles(saved, draft)).toEqual([{ roleId: 'admin', on: 1, off: 1 }]);
    expect(changedRoles(saved, setCells(draft, 'admin', ['roles'], true))).toEqual([{ roleId: 'admin', on: 1, off: 0 }]);
    expect(changedRoles(saved, saved)).toEqual([]);
  });
});
