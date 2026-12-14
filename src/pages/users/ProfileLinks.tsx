import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Plus } from 'lucide-react';
import {
  PROFILE_PAGE,
  PROFILE_ROLE_CODE,
  profileLinksApi,
  type CreateProfileFor,
  type ProfileKind,
  type ProfileLink,
} from '@/api/profileLinks.api';
import type { User } from '@/api/users.api';
import { useCan } from '@/features/access/useCan';

const KINDS: ProfileKind[] = ['officer', 'distributor', 'farmer'];
const LABEL: Record<ProfileKind, string> = { officer: 'Officer', distributor: 'Distributor', farmer: 'Farmer' };
const PLURAL: Record<ProfileKind, string> = { officer: 'officers', distributor: 'distributors', farmer: 'farmers' };

/** Profile kinds a user should have, from the role codes they hold (in a fixed order). */
export function profileKindsOf(u: Pick<User, 'roles'>): ProfileKind[] {
  const codes = new Set(u.roles.map((r) => r.code));
  return KINDS.filter((k) => codes.has(PROFILE_ROLE_CODE[k]));
}

/** The user's phone as a 10-digit Indian mobile (a +91/91 prefix and spaces dropped), or null when it is not one. */
function mobileOf(phone: string | null): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, '');
  const ten = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits;
  return /^[6-9]\d{9}$/.test(ten) ? ten : null;
}

export type ProfileLinksState = { status: 'idle' | 'loading' | 'error' } | { status: 'ok'; byUser: Map<string, ProfileLink[]> };

/**
 * Looks up which Officer/Distributor/Farmer profiles are linked to the users on the page.
 * Only users holding one of those roles are asked about; none → no request. A failure never blocks the list.
 */
export function useProfileLinks(users: User[]): ProfileLinksState {
  // A stable key, so a row update (status toggle) does not refetch.
  const key = useMemo(
    () =>
      users
        .filter((u) => profileKindsOf(u).length > 0)
        .map((u) => u.id)
        .join(','),
    [users],
  );
  const [state, setState] = useState<{ key: string; value: ProfileLinksState }>({ key: '', value: { status: 'idle' } });

  useEffect(() => {
    if (!key) return;
    let alive = true;
    profileLinksApi
      .forUsers(key.split(','))
      .then((links) => {
        if (!alive) return;
        const byUser = new Map<string, ProfileLink[]>();
        for (const l of links) byUser.set(l.userId, [...(byUser.get(l.userId) ?? []), l]);
        setState({ key, value: { status: 'ok', byUser } });
      })
      .catch(() => alive && setState({ key, value: { status: 'error' } }));
    return () => {
      alive = false;
    };
  }, [key]);

  // Until the answer for the current set of users arrives, it is loading.
  if (!key) return { status: 'idle' };
  return state.key === key ? state.value : { status: 'loading' };
}

/** "Profile" cell: per profile role the user holds, the linked profile or a "No … profile" label with a create button. */
export function ProfileLinksCell({ user, links }: { user: User; links: ProfileLinksState }) {
  const { can, isSuperAdmin } = useCan();
  const navigate = useNavigate();
  // The create form lives on the profile list page (route guarded by <kind>s:list); officers are created by Super Admin only
  // (the Officers page and the API both require it).
  const canCreate = (kind: ProfileKind) =>
    can(`${PLURAL[kind]}:create`) && can(`${PLURAL[kind]}:list`) && (kind !== 'officer' || isSuperAdmin);
  const kinds = profileKindsOf(user);
  if (!kinds.length) return <span className="text-xs text-slate-400">—</span>;
  if (links.status === 'error')
    return (
      <span className="text-slate-400" title="Could not check linked profiles">
        —
      </span>
    );
  if (links.status !== 'ok') return <span className="text-xs text-slate-400">Checking…</span>;

  const createFor = (kind: ProfileKind) => {
    const state: { createFor: CreateProfileFor } = {
      createFor: {
        userId: user.id,
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        mobile: mobileOf(user.phone),
        username: user.username,
      },
    };
    navigate(PROFILE_PAGE[kind], { state });
  };

  const mine = links.byUser.get(user.id) ?? [];
  return (
    <div className="flex min-w-40 flex-col items-start gap-1">
      {kinds.map((kind) => {
        const link = mine.find((l) => l.kind === kind);
        if (link) {
          const badge = (
            <>
              {LABEL[kind]} <span className="font-mono">{link.code}</span>
            </>
          );
          const cls =
            'inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium whitespace-nowrap text-emerald-700 ring-1 ring-emerald-200 ring-inset';
          const to =
            kind === 'farmer'
              ? can('farmers:view')
                ? `${PROFILE_PAGE.farmer}/${link.id}`
                : null
              : can(`${PLURAL[kind]}:list`)
                ? `${PROFILE_PAGE[kind]}?search=${encodeURIComponent(link.code)}`
                : null;
          return to ? (
            <Link key={kind} to={to} className={`${cls} hover:bg-emerald-100`} title={link.name}>
              {badge}
            </Link>
          ) : (
            <span key={kind} className={cls} title={link.name}>
              {badge}
            </span>
          );
        }
        return (
          <div key={kind} className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-medium whitespace-nowrap text-amber-700">No {kind} profile</span>
            {canCreate(kind) && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  createFor(kind);
                }}
                className="inline-flex items-center gap-0.5 rounded text-xs font-medium whitespace-nowrap text-brand-700 hover:text-brand-800 hover:underline focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none"
              >
                <Plus className="size-3" aria-hidden /> Create {kind} profile
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}
