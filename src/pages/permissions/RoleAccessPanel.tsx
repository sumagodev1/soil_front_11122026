import { useCallback, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ExternalLink } from 'lucide-react';
import { rolesApi } from '@/api/roles.api';
import { Alert } from '@/components/common/Alert';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { Select } from '@/components/common/Select';
import { Spinner } from '@/components/common/Spinner';
import { SUPER_ADMIN_ROLE } from '@/features/access/useActor';
import { useAsync } from '@/hooks/useAsync';
import { RoleAccessEditor } from '@/pages/roles/RoleAccessEditor';

/**
 * Permissions → "By role & menu": choose a role, then grant its permissions menu by menu and
 * choose which menu items its sidebar shows (the same editor as on the role's own page).
 * The chosen role is kept in the address (?roleId=…), so the view can be bookmarked or shared.
 */
export function RoleAccessPanel() {
  const [searchParams, setSearchParams] = useSearchParams();
  const roles = useAsync(() => rolesApi.all(), []);
  const [dirty, setDirty] = useState(false);
  const [pending, setPending] = useState<string | null>(null);

  const list = useMemo(() => roles.data ?? [], [roles.data]);
  const requested = searchParams.get('roleId');
  // Default to the first role that can actually be edited (Super Admin holds everything anyway).
  const role = list.find((r) => r.id === requested) ?? list.find((r) => r.code !== SUPER_ADMIN_ROLE) ?? list[0] ?? null;

  const select = useCallback(
    (id: string) =>
      setSearchParams(
        (p) => {
          const next = new URLSearchParams(p);
          next.set('roleId', id);
          next.delete('view');
          return next;
        },
        { replace: true },
      ),
    [setSearchParams],
  );

  if (roles.loading && !roles.data) return <Spinner />;
  if (roles.error) return <Alert tone="error">{roles.error}</Alert>;
  if (!role) return <Alert tone="info">No roles exist yet. Create one on the Roles page.</Alert>;

  return (
    <section>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3 rounded-xl bg-white p-4 ring-1 ring-slate-200">
        <div className="w-full sm:w-80">
          <Select
            searchable
            label="Role"
            options={list.map((r) => ({
              value: r.id,
              label: `${r.name}${r.isActive ? '' : ' (inactive)'} · ${r.userCount} user(s)`,
            }))}
            value={role.id}
            onChange={(e) => {
              const id = e.target.value;
              if (id === role.id) return;
              if (dirty) setPending(id);
              else select(id);
            }}
          />
        </div>
        <div className="flex flex-wrap items-center gap-4 text-sm text-slate-600">
          {role.description && <span className="max-w-md text-slate-500">{role.description}</span>}
          <Link to={`/roles/${role.id}`} className="inline-flex items-center gap-1 font-medium text-brand-700 hover:underline">
            Open role <ExternalLink className="size-3.5" aria-hidden />
          </Link>
        </div>
      </div>

      {/* Keyed by role: switching roles starts a fresh editor. */}
      <RoleAccessEditor key={role.id} role={role} showSidebar={false} onDirtyChange={setDirty} onSaved={roles.reload} />

      <ConfirmDialog
        open={pending !== null}
        onClose={() => setPending(null)}
        title="Discard unsaved changes?"
        confirmLabel="Switch role"
        message={`You changed the permissions or sidebar of ${role.name} but did not save them.`}
        onConfirm={async () => {
          if (pending) select(pending);
          setPending(null);
          setDirty(false);
        }}
      />
    </section>
  );
}
