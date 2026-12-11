import type { AdminMenuNode } from '@/api/catalog.api';
import { findNode } from '@/lib/tree';

/** One entry of PUT /menus/reorder. */
export interface ReorderItem {
  id: string;
  parentId: string | null;
  sortOrder: number;
}

export type Move = 'up' | 'down' | 'indent' | 'outdent';

interface Place {
  parentId: string | null;
  siblings: AdminMenuNode[];
  index: number;
}

/** Where a menu sits: its parent id, its sibling list (in display order) and its position in it. */
export function placeOf(tree: AdminMenuNode[], id: string): Place | null {
  const visit = (list: AdminMenuNode[], parentId: string | null): Place | null => {
    const index = list.findIndex((n) => n.id === id);
    if (index >= 0) return { parentId, siblings: list, index };
    for (const n of list) {
      const hit = visit(n.children, n.id);
      if (hit) return hit;
    }
    return null;
  };
  return visit(tree, null);
}

/** Which moves make sense for this item right now. */
export function allowedMoves(tree: AdminMenuNode[], id: string): Record<Move, boolean> {
  const p = placeOf(tree, id);
  if (!p) return { up: false, down: false, indent: false, outdent: false };
  return { up: p.index > 0, down: p.index < p.siblings.length - 1, indent: p.index > 0, outdent: p.parentId !== null };
}

/** Sort orders 10, 20, 30… for a sibling list, so later inserts have room. */
const renumber = (list: AdminMenuNode[], parentId: string | null): ReorderItem[] =>
  list.map((n, i) => ({ id: n.id, parentId, sortOrder: (i + 1) * 10 }));

/**
 * The reorder batch for one move. Only the sibling lists that change are sent.
 * - up/down: swap with the neighbour.
 * - indent: become the last child of the item above.
 * - outdent: leave the parent and sit right after it.
 */
export function planMove(tree: AdminMenuNode[], id: string, move: Move): ReorderItem[] | null {
  const p = placeOf(tree, id);
  if (!p || !allowedMoves(tree, id)[move]) return null;
  const node = p.siblings[p.index]!;
  const siblings = [...p.siblings];

  switch (move) {
    case 'up':
    case 'down': {
      const j = move === 'up' ? p.index - 1 : p.index + 1;
      [siblings[p.index], siblings[j]] = [siblings[j]!, siblings[p.index]!];
      return renumber(siblings, p.parentId);
    }
    case 'indent': {
      const newParent = siblings[p.index - 1]!;
      siblings.splice(p.index, 1);
      return [...renumber(siblings, p.parentId), ...renumber([...newParent.children, node], newParent.id)];
    }
    case 'outdent': {
      const parentPlace = placeOf(tree, p.parentId!)!;
      siblings.splice(p.index, 1);
      const upper = [...parentPlace.siblings];
      upper.splice(parentPlace.index + 1, 0, node);
      return [...renumber(siblings, p.parentId), ...renumber(upper, parentPlace.parentId)];
    }
  }
}

/** Number of menus under a node (shown before a cascading delete). */
export function descendantCount(tree: AdminMenuNode[], id: string): number {
  const node = findNode(tree, id);
  const count = (n: AdminMenuNode): number => n.children.reduce((s, c) => s + 1 + count(c), 0);
  return node ? count(node) : 0;
}
