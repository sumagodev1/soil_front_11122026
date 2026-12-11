import { describe, expect, it } from 'vitest';
import { renderHook } from '@testing-library/react';
import { Provider } from 'react-redux';
import type { ReactNode } from 'react';
import { makeStore, type StoreOptions } from '@/test/render';
import { meets, useCan } from './useCan';

const hook = (opts: StoreOptions) => {
  const store = makeStore(opts);
  const wrapper = ({ children }: { children: ReactNode }) => <Provider store={store}>{children}</Provider>;
  return renderHook(() => useCan(), { wrapper }).result.current;
};

describe('useCan', () => {
  it('answers from the loaded permissions, with their scope', () => {
    const c = hook({ permissions: { 'users:list': 'ALL', 'users:edit': 'OWN' } });
    expect(c.can('users:list')).toBe(true);
    expect(c.can('users:delete')).toBe(false);
    expect(c.scopeOf('users:edit')).toBe('OWN');
    expect(c.scopeOf('users:delete')).toBeNull();
    expect(c.canAll(['users:list', 'users:edit'])).toBe(true);
    expect(c.canAll(['users:list', 'users:delete'])).toBe(false);
    expect(c.canAny(['users:delete', 'users:edit'])).toBe(true);
  });

  it('a Super Admin holds everything with scope ALL', () => {
    const c = hook({ isSuperAdmin: true });
    expect(c.can('anything:at_all')).toBe(true);
    expect(c.scopeOf('users:edit')).toBe('ALL');
  });

  it('meets(): no requirement passes; "all" and "any" modes', () => {
    const c = hook({ permissions: { 'a:x': 'ALL' } });
    expect(meets(c, undefined)).toBe(true);
    expect(meets(c, [])).toBe(true);
    expect(meets(c, ['a:x', 'b:y'])).toBe(false);
    expect(meets(c, ['a:x', 'b:y'], 'any')).toBe(true);
  });
});
