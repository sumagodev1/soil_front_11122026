import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { Check, Copy, Eye, FilePlus2, PencilLine, ShieldCheck } from 'lucide-react';
import { toApiError } from '@/api/errors';
import { rolesApi, type PermissionMatrix, type Role, type RoleSidebarItem } from '@/api/roles.api';
import { grantsFromMatrix, type Grants } from '@/components/access/PermissionMatrix';
import { Alert } from '@/components/common/Alert';
import { Button } from '@/components/common/Button';
import { Checkbox } from '@/components/common/Checkbox';
import { Modal } from '@/components/common/Modal';
import { Select } from '@/components/common/Select';
import { Spinner } from '@/components/common/Spinner';
import { TextArea } from '@/components/common/TextArea';
import { TextField } from '@/components/common/TextField';
import { toast } from '@/components/feedback/toast';
import { SUPER_ADMIN_ROLE } from '@/features/access/useActor';
import { useCan } from '@/features/access/useCan';
import { cn } from '@/lib/cn';
import { hasErrors, orNull, ROLE_CODE_RE } from '@/lib/validators';
import { MenuPermissionTable } from './MenuPermissionTable';
import { copyableGrants, defaultMenus, ROLE_TEMPLATES, templateGrants, type RoleTemplate } from './roleTemplates';
import { assignedIds, followPermissions, heldKeys, tickableIds, withHeldKeys } from './sidebarTree';

type Start = RoleTemplate['id'] | 'copy';
type Fields = { name: string; code: string; description: string; isActive: boolean };
type Errors = Partial<Record<'name' | 'code' | 'description' | 'copy', string>>;

const START_ICONS = { blank: FilePlus2, viewer: Eye, editor: PencilLine, manager: ShieldCheck } as const;

/** "Content Editor" -> "CONTENT_EDITOR" */
const toCode = (name: string) =>
  name
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^[^A-Z]+/, '')
    .replace(/_+$/, '')
    .slice(0, 50);

/**
 * New role in two steps:
 *  1. Details, and where to start from: blank, a template (Viewer / Editor / Manager) or a copy of a role.
 *  2. Access, menu by menu: View / Add / Edit / Delete… per menu item, and which items its sidebar shows.
 * The role is created once, with its permissions and sidebar, so it is never half set up.
 * Without permissions:list there is no step 2: the role is created empty and set up later.
 */
export function NewRoleWizard({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (role: Role) => void }) {
  const { can, isSuperAdmin, scopeOf } = useCan();
  const canSetAccess = can('permissions:list');
  const canCopy = can('roles:list') && can('roles:view');
  const maxGrantable = (key: string) => (isSuperAdmin ? 'ALL' : scopeOf(key));

  const [step, setStep] = useState<1 | 2>(1);
  const [form, setForm] = useState<Fields>({ name: '', code: '', description: '', isActive: true });
  const [codeTouched, setCodeTouched] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [start, setStart] = useState<Start>('viewer');
  const [copyFrom, setCopyFrom] = useState('');
  const [applied, setApplied] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const [base, setBase] = useState<{ items: RoleSidebarItem[]; matrix: PermissionMatrix } | null>(null);
  const [roles, setRoles] = useState<Role[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [grants, setGrants] = useState<Grants>(new Map());
  const [menusOn, setMenusOn] = useState<Set<string>>(new Set());
  const [touched, setTouched] = useState<Set<string>>(new Set());

  // Fresh wizard every time it opens.
  useEffect(() => {
    if (!open) return;
    setStep(1);
    setForm({ name: '', code: '', description: '', isActive: true });
    setCodeTouched(false);
    setErrors({});
    setFormError(null);
    setStart(canSetAccess ? 'viewer' : 'blank');
    setCopyFrom('');
    setApplied(null);
    setNote(null);
    setGrants(new Map());
    setMenusOn(new Set());
    setTouched(new Set());
    setLoadError(null);
    if (!canSetAccess) return;
    let live = true;
    Promise.all([rolesApi.menuTemplate(), rolesApi.matrix(), canCopy ? rolesApi.all() : Promise.resolve([] as Role[])])
      .then(([tpl, matrix, list]) => {
        if (!live) return;
        setBase({ items: tpl.items, matrix });
        setRoles(list.filter((r) => r.code !== SUPER_ADMIN_ROLE));
      })
      .catch((err) => live && setLoadError(toApiError(err).message));
    return () => {
      live = false;
    };
  }, [open, canSetAccess, canCopy]);

  const liveItems = (g: Grants) => (base ? withHeldKeys(base.items, heldKeys(base.matrix, g)) : []);
  const items = useMemo(() => (base ? withHeldKeys(base.items, heldKeys(base.matrix, grants)) : []), [base, grants]);
  const startKey = start === 'copy' ? `copy:${copyFrom}` : start;

  function validateDetails(): boolean {
    const next: Errors = {};
    const name = form.name.trim();
    if (name.length < 2 || name.length > 100) next.name = 'Name must be 2–100 characters';
    if (form.code.length < 2) next.code = 'Code must be at least 2 characters';
    else if (!ROLE_CODE_RE.test(form.code)) next.code = 'A–Z, 0–9 and _ only, starting with a letter';
    if (form.description.length > 500) next.description = 'At most 500 characters';
    if (start === 'copy' && !copyFrom) next.copy = 'Choose the role to copy';
    setErrors(next);
    return !hasErrors(next);
  }

  /** Fill step 2 from the chosen starting point (only when it changed, so edits survive Back/Next). */
  async function applyStart() {
    if (!base || applied === startKey) return;
    setNote(null);
    if (start === 'copy') {
      const [m, s] = await Promise.all([rolesApi.matrix(copyFrom), rolesApi.menus(copyFrom)]);
      const { grants: g, dropped } = copyableGrants(grantsFromMatrix(m), base.matrix, maxGrantable);
      const tickable = new Set(tickableIds(base.items));
      setGrants(g);
      setMenusOn(new Set([...assignedIds(s.items)].filter((id) => tickable.has(id))));
      const source = roles.find((r) => r.id === copyFrom)?.name ?? 'the role';
      if (dropped) setNote(`${dropped} permission(s) of ${source} were left out because you do not hold them.`);
    } else {
      const template = ROLE_TEMPLATES.find((t) => t.id === start)!;
      const g = templateGrants(template, base.items, base.matrix, maxGrantable);
      setGrants(g);
      setMenusOn(defaultMenus(base.items, base.matrix, g));
    }
    setTouched(new Set());
    setApplied(startKey);
  }

  async function next(e: FormEvent) {
    e.preventDefault();
    if (!validateDetails()) return;
    if (!canSetAccess) return create();
    try {
      setSaving(true);
      await applyStart();
      setStep(2);
    } catch (err) {
      setFormError(toApiError(err).message);
    } finally {
      setSaving(false);
    }
  }

  async function create() {
    setSaving(true);
    setFormError(null);
    try {
      const role = await rolesApi.create({
        name: form.name.trim(),
        code: form.code,
        description: orNull(form.description),
        isActive: form.isActive,
        permissions: [...grants].map(([permissionId, scope]) => ({ permissionId, scope })),
        ...(canSetAccess && base && { menuIds: [...menusOn] }),
      });
      toast.success(`Role ${role.name} created`);
      onCreated(role);
      onClose();
    } catch (err) {
      const apiErr = toApiError(err);
      const fields = apiErr.fieldErrors as Errors;
      if (hasErrors(fields)) {
        setErrors(fields);
        setStep(1);
      }
      setFormError(apiErr.code === 'VALIDATION_ERROR' ? 'Please correct the highlighted fields.' : apiErr.message);
    } finally {
      setSaving(false);
    }
  }

  const grantedMenus = [...menusOn].length;

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={saving}
      size={step === 2 ? '2xl' : 'lg'}
      title="New role"
      description={
        canSetAccess ? (step === 1 ? 'Step 1 of 2 · Details and starting point' : 'Step 2 of 2 · Access, menu by menu') : undefined
      }
      footer={
        <>
          {step === 2 && (
            <Button variant="secondary" className="mr-auto" onClick={() => setStep(1)} disabled={saving}>
              Back
            </Button>
          )}
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          {step === 1 ? (
            <Button type="submit" form="new-role-form" loading={saving} disabled={canSetAccess && !base && !loadError}>
              {canSetAccess ? 'Next: access' : 'Create role'}
            </Button>
          ) : (
            <Button onClick={create} loading={saving}>
              <Check className="size-4" /> Create role
            </Button>
          )}
        </>
      }
    >
      {formError && (
        <div className="mb-4">
          <Alert tone="error">{formError}</Alert>
        </div>
      )}

      {step === 1 ? (
        <form id="new-role-form" onSubmit={next} noValidate className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              label="Name"
              value={form.name}
              maxLength={100}
              error={errors.name}
              autoFocus
              onChange={(e) => {
                const name = e.target.value;
                setForm((f) => ({ ...f, name, code: codeTouched ? f.code : toCode(name) }));
              }}
            />
            <TextField
              label="Code"
              value={form.code}
              maxLength={50}
              error={errors.code}
              hint="Permanent identifier, e.g. CONTENT_EDITOR."
              className="font-mono"
              onChange={(e) => {
                setCodeTouched(true);
                setForm((f) => ({ ...f, code: e.target.value.toUpperCase().replace(/\s+/g, '_') }));
              }}
            />
          </div>
          <TextArea
            label="Description"
            value={form.description}
            maxLength={500}
            rows={2}
            error={errors.description}
            hint="Optional. What this role is for."
            onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
          />
          <Checkbox
            label="Active"
            description="Users get the permissions of active roles only."
            checked={form.isActive}
            onChange={(e) => setForm((f) => ({ ...f, isActive: e.target.checked }))}
          />

          {canSetAccess ? (
            <fieldset>
              <legend className="mb-2 text-sm font-medium text-slate-700">Start from</legend>
              {loadError && (
                <div className="mb-3">
                  <Alert tone="error">{loadError}</Alert>
                </div>
              )}
              <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Start from">
                {ROLE_TEMPLATES.map((t) => (
                  <StartCard key={t.id} selected={start === t.id} onSelect={() => setStart(t.id)} icon={START_ICONS[t.id]} title={t.label}>
                    {t.description}
                  </StartCard>
                ))}
                {canCopy && (
                  <StartCard
                    selected={start === 'copy'}
                    onSelect={() => setStart('copy')}
                    icon={Copy}
                    title="Copy a role"
                    className="sm:col-span-2"
                  >
                    <span className="block">Same permissions and sidebar as an existing role.</span>
                    {start === 'copy' && (
                      <Select
                        className="mt-2"
                        aria-label="Role to copy"
                        placeholder="Choose a role"
                        options={roles.map((r) => ({ value: r.id, label: `${r.name}${r.isActive ? '' : ' (inactive)'}` }))}
                        value={copyFrom}
                        error={errors.copy}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => setCopyFrom(e.target.value)}
                      />
                    )}
                  </StartCard>
                )}
              </div>
              {!base && !loadError && (
                <div className="mt-3">
                  <Spinner />
                </div>
              )}
              <p className="mt-2 text-xs text-slate-500">You can change every tick in the next step.</p>
            </fieldset>
          ) : (
            <Alert tone="info">
              The role starts with no permissions. Set its access afterwards on the Permissions page (needs permissions:list).
            </Alert>
          )}
        </form>
      ) : (
        base && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1 rounded-lg bg-brand-50 px-4 py-2.5 text-sm text-brand-900 ring-1 ring-brand-100">
              <span>
                <strong>{form.name.trim()}</strong> <code className="font-mono text-xs text-brand-700">{form.code}</code>
              </span>
              <span>{grants.size} permission(s)</span>
              <span>{grantedMenus} menu item(s) in the sidebar</span>
              <button type="button" className="ml-auto text-xs font-medium text-brand-700 hover:underline" onClick={() => setStep(1)}>
                Change starting point
              </button>
            </div>
            {note && <Alert tone="warning">{note}</Alert>}
            <MenuPermissionTable
              items={items}
              matrix={base.matrix}
              grants={grants}
              onGrantsChange={(nextGrants) => {
                setMenusOn((on) => followPermissions(liveItems(grants), liveItems(nextGrants), on, touched));
                setGrants(nextGrants);
              }}
              menusOn={menusOn}
              onToggleMenus={(ids, on) => {
                setTouched((t) => new Set([...t, ...ids]));
                setMenusOn((prev) => {
                  const nextOn = new Set(prev);
                  for (const id of ids) {
                    if (on) nextOn.add(id);
                    else nextOn.delete(id);
                  }
                  return nextOn;
                });
              }}
              permissionsReadOnly={false}
              sidebarReadOnly={false}
              isSuperAdmin={false}
              maxGrantable={maxGrantable}
            />
          </div>
        )
      )}
    </Modal>
  );
}

function StartCard({
  selected,
  onSelect,
  icon: Icon,
  title,
  children,
  className,
}: {
  selected: boolean;
  onSelect: () => void;
  icon: typeof Eye;
  title: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      role="radio"
      aria-checked={selected}
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={(e) => {
        if (e.key === ' ' || e.key === 'Enter') {
          e.preventDefault();
          onSelect();
        }
      }}
      className={cn(
        'flex cursor-pointer gap-3 rounded-xl p-3 text-left ring-1 transition outline-none focus-visible:ring-2 focus-visible:ring-brand-400',
        selected ? 'bg-brand-50 ring-brand-400' : 'bg-white ring-slate-200 hover:ring-slate-300',
        className,
      )}
    >
      <span
        className={cn(
          'flex size-9 shrink-0 items-center justify-center rounded-lg',
          selected ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-600',
        )}
      >
        <Icon className="size-4.5" aria-hidden />
      </span>
      <span className="min-w-0 flex-1 text-sm">
        <span className="block font-semibold text-slate-900">{title}</span>
        <span className="block text-slate-500">{children}</span>
      </span>
    </div>
  );
}
