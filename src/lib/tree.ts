/** Helpers for parent/child trees returned by /modules/tree and /menus/tree. */

export interface TreeNode<T> {
  id: string;
  children: T[];
}

/** Depth-first list with each node's depth (for indented tables and <select> options). */
export function flattenTree<T extends TreeNode<T>>(nodes: T[], depth = 0, out: { node: T; depth: number }[] = []) {
  for (const n of nodes) {
    out.push({ node: n, depth });
    flattenTree(n.children, depth + 1, out);
  }
  return out;
}

/** Ids of a node and all of its descendants (a node cannot be moved under any of these). */
export function subtreeIds<T extends TreeNode<T>>(node: T): Set<string> {
  const ids = new Set<string>([node.id]);
  const walk = (n: T) => n.children.forEach((c) => (ids.add(c.id), walk(c)));
  walk(node);
  return ids;
}

export function findNode<T extends TreeNode<T>>(nodes: T[], id: string): T | null {
  for (const n of nodes) {
    if (n.id === id) return n;
    const hit = findNode(n.children, id);
    if (hit) return hit;
  }
  return null;
}

/** Options for a parent picker: indented labels, excluding `exclude` (the node itself and its subtree). */
export function treeOptions<T extends TreeNode<T>>(nodes: T[], label: (n: T) => string, exclude: Set<string> = new Set()) {
  return flattenTree(nodes)
    .filter(({ node }) => !exclude.has(node.id))
    .map(({ node, depth }) => ({ value: node.id, label: `${'   '.repeat(depth)}${depth ? '└ ' : ''}${label(node)}` }));
}
