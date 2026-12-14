import { api } from './client';

/** Which SCT profile (Officer, Distributor, Farmer) a login user is linked to. */
export type ProfileKind = 'officer' | 'distributor' | 'farmer';

export interface ProfileLink {
  userId: string;
  kind: ProfileKind;
  id: string;
  code: string;
  name: string;
}

/** The RBAC role code that goes with each profile kind. */
export const PROFILE_ROLE_CODE: Record<ProfileKind, string> = { officer: 'OFFICER', distributor: 'DISTRIBUTOR', farmer: 'FARMER' };

/** Router state for "Create … profile" from Access Control → Users: the profile page opens its create form prefilled. */
export interface CreateProfileFor {
  userId: string;
  firstName: string;
  lastName?: string | null;
  email?: string | null;
  mobile?: string | null;
  username: string;
}

export const PROFILE_PAGE: Record<ProfileKind, string> = {
  officer: '/profiles/officers',
  distributor: '/profiles/distributors',
  farmer: '/profiles/farmers',
};

const one = <T>(p: Promise<{ data: T }>) => p.then((r) => r.data);

export const profileLinksApi = {
  forUsers: (userIds: string[]) => one(api.get<ProfileLink[]>('/profiles/user-links', { params: { userIds: userIds.join(',') } })),
};
