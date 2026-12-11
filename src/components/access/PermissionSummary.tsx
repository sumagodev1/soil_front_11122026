import type { PermissionScope } from '@/api/types';

interface Props {
  permissions: { key: string; scope: PermissionScope }[];
  isSuperAdmin?: boolean;
  emptyText?: string;
}

/** Permissions grouped by module: "users  view · list · create (own)". */
export function PermissionSummary({ permissions, isSuperAdmin, emptyText = 'No permissions.' }: Props) {
  if (isSuperAdmin) {
    return <p className="text-sm text-slate-600">Super Admin: holds every permission with scope ALL, including ones added later.</p>;
  }
  const byModule = new Map<string, { action: string; scope: PermissionScope }[]>();
  for (const { key, scope } of permissions) {
    const [module, action] = key.split(':') as [string, string];
    byModule.set(module, [...(byModule.get(module) ?? []), { action, scope }]);
  }
  const modules = [...byModule.entries()].sort(([a], [b]) => a.localeCompare(b));
  if (modules.length === 0) return <p className="text-sm text-slate-500">{emptyText}</p>;

  return (
    <dl className="divide-y divide-slate-100">
      {modules.map(([module, actions]) => (
        <div key={module} className="flex flex-wrap items-center gap-2 py-2.5">
          <dt className="w-36 text-sm font-medium text-slate-700">{module}</dt>
          <dd className="flex flex-wrap gap-1.5">
            {actions
              .sort((a, b) => a.action.localeCompare(b.action))
              .map((a) => (
                <span
                  key={a.action}
                  className={
                    a.scope === 'OWN'
                      ? 'rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700 ring-1 ring-amber-200'
                      : 'rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700'
                  }
                  title={a.scope === 'OWN' ? 'Only records this user created' : 'All records'}
                >
                  {a.action}
                  {a.scope === 'OWN' && ' (own)'}
                </span>
              ))}
          </dd>
        </div>
      ))}
    </dl>
  );
}
