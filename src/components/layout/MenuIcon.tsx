import { lazy, Suspense } from 'react';

const LucideByName = lazy(() => import('./LucideByName'));

/**
 * Menu icons are stored in the database as lucide names ("layout-dashboard", "users"...).
 * Each icon is loaded on demand, so the bundle does not ship all ~2,000 icons, and the
 * name lookup itself is a separate chunk. Unknown names fall back to a neutral dot.
 */
export function MenuIcon({ name, className = 'size-4' }: { name: string | null; className?: string }) {
  return (
    <Suspense fallback={<span className={`inline-block shrink-0 ${className}`} />}>
      <LucideByName name={name} className={`shrink-0 ${className}`} />
    </Suspense>
  );
}
