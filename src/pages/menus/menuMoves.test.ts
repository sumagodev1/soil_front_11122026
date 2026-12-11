import { describe, expect, it } from 'vitest';
import type { AdminMenuNode } from '@/api/catalog.api';
import { allowedMoves, descendantCount, placeOf, planMove } from './menuMoves';

const m = (id: string, children: AdminMenuNode[] = []): AdminMenuNode => ({
  id,
  parentId: null,
  title: id,
  icon: null,
  route: null,
  sortOrder: 0,
  isActive: true,
  createdAt: '',
  updatedAt: '',
  module: null,
  permissions: [],
  roles: [],
  children,
});

/*
 * dash
 * access ─ users
 *        └ roles
 * audit
 */
const tree = () => [m('dash'), m('access', [m('users'), m('roles')]), m('audit')];

describe('menu moves', () => {
  it('locates an item', () => {
    expect(placeOf(tree(), 'roles')).toMatchObject({ parentId: 'access', index: 1 });
    expect(placeOf(tree(), 'missing')).toBeNull();
  });

  it('offers only the moves that make sense', () => {
    expect(allowedMoves(tree(), 'dash')).toEqual({ up: false, down: true, indent: false, outdent: false });
    expect(allowedMoves(tree(), 'roles')).toEqual({ up: true, down: false, indent: true, outdent: true });
  });

  it('up/down swaps neighbours and renumbers 10, 20, 30', () => {
    expect(planMove(tree(), 'audit', 'up')).toEqual([
      { id: 'dash', parentId: null, sortOrder: 10 },
      { id: 'audit', parentId: null, sortOrder: 20 },
      { id: 'access', parentId: null, sortOrder: 30 },
    ]);
  });

  it('indent makes the item the last child of the one above', () => {
    expect(planMove(tree(), 'audit', 'indent')).toEqual([
      { id: 'dash', parentId: null, sortOrder: 10 },
      { id: 'access', parentId: null, sortOrder: 20 },
      { id: 'users', parentId: 'access', sortOrder: 10 },
      { id: 'roles', parentId: 'access', sortOrder: 20 },
      { id: 'audit', parentId: 'access', sortOrder: 30 },
    ]);
  });

  it('outdent places the item right after its old parent', () => {
    expect(planMove(tree(), 'users', 'outdent')).toEqual([
      { id: 'roles', parentId: 'access', sortOrder: 10 },
      { id: 'dash', parentId: null, sortOrder: 10 },
      { id: 'access', parentId: null, sortOrder: 20 },
      { id: 'users', parentId: null, sortOrder: 30 },
      { id: 'audit', parentId: null, sortOrder: 40 },
    ]);
  });

  it('refuses impossible moves', () => {
    expect(planMove(tree(), 'dash', 'up')).toBeNull();
    expect(planMove(tree(), 'dash', 'outdent')).toBeNull();
  });

  it('counts descendants for the cascade warning', () => {
    expect(descendantCount(tree(), 'access')).toBe(2);
    expect(descendantCount(tree(), 'users')).toBe(0);
  });
});
