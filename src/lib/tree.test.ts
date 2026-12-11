import { describe, expect, it } from 'vitest';
import { findNode, flattenTree, subtreeIds, treeOptions } from './tree';

interface N {
  id: string;
  name: string;
  children: N[];
}
const n = (id: string, children: N[] = []): N => ({ id, name: id.toUpperCase(), children });
// a ─ b ─ c,  d
const tree = [n('a', [n('b', [n('c')])]), n('d')];

describe('tree helpers', () => {
  it('flattens depth-first with depths', () => {
    expect(flattenTree(tree).map(({ node, depth }) => `${node.id}${depth}`)).toEqual(['a0', 'b1', 'c2', 'd0']);
  });

  it('collects a node and all its descendants', () => {
    expect([...subtreeIds(tree[0]!)]).toEqual(['a', 'b', 'c']);
  });

  it('finds nested nodes, or null', () => {
    expect(findNode(tree, 'c')?.name).toBe('C');
    expect(findNode(tree, 'zzz')).toBeNull();
  });

  it('builds indented parent options without the excluded subtree', () => {
    const opts = treeOptions(tree, (x) => x.name, subtreeIds(findNode(tree, 'b')!));
    expect(opts.map((o) => o.value)).toEqual(['a', 'd']);
    expect(treeOptions(tree, (x) => x.name)[2]!.label).toMatch(/^\s{6}└ C$/); // indented with non-breaking spaces
  });
});
