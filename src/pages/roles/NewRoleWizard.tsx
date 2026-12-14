import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Check } from 'lucide-react';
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
import { hasErrors, orNull, ROLE_CODE_RE } from '@/lib/validators';
import { MenuPermissionTable } from './MenuPermissionTable';
import { copyableGrants, defaultMenus, ROLE_TEMPLATES, templateGrants } from './roleTemplates';
import { assignedIds, followPermissions, heldKeys, tickableIds, withHeldKeys } from './sidebarTree';

type Fields = { name: string; code: string; description: string; isActive: boolean };
type Errors = Partial<Record<'name' | 'code' | 'description' | 'copy', string>>;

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
 *  1. Details; optionally copy the access of an existing role (otherwise the role starts with no access).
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

  /** Role whose access is copied, '' = start with no access and tick exactly what the role needs. */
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
  const startKey = copyFrom ? `copy:${copyFrom}` : 'blank';

  function validateDetails(): boolean {
    const next: Errors = {};
    const name = form.name.trim();
    if (name.length < 2 || name.length > 100) next.name = 'Name must be 2–100 characters';
    if (form.code.length < 2) next.code = 'Code must be at least 2 characters';
    else if (!ROLE_CODE_RE.test(form.code)) next.code = 'A–Z, 0–9 and _ only, starting with a letter';
    if (form.description.length > 500) next.description = 'At most 500 characters';
    setErrors(next);
    return !hasErrors(next);
  }

  /** Fill step 2 from the chosen starting point (only when it changed, so edits survive Back/Next). */
  async function applyStart() {
    if (!base || applied === startKey) return;
    setNote(null);
    if (copyFrom) {
      const [m, s] = await Promise.all([rolesApi.matrix(copyFrom), rolesApi.menus(copyFrom)]);
      const { grants: g, dropped } = copyableGrants(grantsFromMatrix(m), base.matrix, maxGrantable);
      const tickable = new Set(tickableIds(base.items));
      setGrants(g);
      setMenusOn(new Set([...assignedIds(s.items)].filter((id) => tickable.has(id))));
      const source = roles.find((r) => r.id === copyFrom)?.name ?? 'the role';
      if (dropped) setNote(`${dropped} permission(s) of ${source} were left out because you do not hold them.`);
    } else {
      const template = ROLE_TEMPLATES.find((t) => t.id === 'blank')!;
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
      description={canSetAccess ? (step === 1 ? 'Step 1 of 2 · Details' : 'Step 2 of 2 · Access, menu by menu') : undefined}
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
              required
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
              required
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
            <div>
              {loadError && (
                <div className="mb-3">
                  <Alert tone="error">{loadError}</Alert>
                </div>
              )}
              {canCopy && (
                <Select
                  searchable
                  label="Copy access from (optional)"
                  placeholder="None – start with no access"
                  options={roles.map((r) => ({ value: r.id, label: `${r.name}${r.isActive ? '' : ' (inactive)'}` }))}
                  value={copyFrom}
                  error={errors.copy}
                  disabled={!base}
                  onChange={(e) => setCopyFrom(e.target.value)}
                />
              )}
              {!base && !loadError && (
                <div className="mt-3">
                  <Spinner />
                </div>
              )}
              <p className="mt-2 text-xs text-slate-500">
                {copyFrom
                  ? 'The new role gets the same permissions and sidebar as that role. You can change every tick in the next step.'
                  : 'The role starts with no access. Tick exactly what it needs in the next step.'}
              </p>
            </div>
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
                Back to details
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
