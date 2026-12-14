import { api } from './client';

/** Admin Panel A19: which farmer fields officers may edit in the Officer App (O4.5 / O4.6). */
export type OfficerFieldGroup = 'PERSONAL' | 'ADDRESS' | 'FARM';

export interface OfficerField {
  key: string;
  label: string;
  type: string;
  group: OfficerFieldGroup;
  groupLabel: string;
  enabled: boolean;
}

export interface OfficerFieldPermissions {
  /** Every editable-capable farmer field, in catalog order. */
  fields: OfficerField[];
  /** The keys officers may edit, in catalog order. */
  enabledKeys: string[];
  /** When the selection was last changed (null = never). */
  updatedAt: string | null;
  updatedBy: { id: string; name: string } | null;
}

export interface OfficerFieldPermissionsInput {
  enabledKeys: string[];
  reason?: string;
}

const one = <T>(p: Promise<{ data: T }>) => p.then((r) => r.data);

export const officerFieldPermissionsApi = {
  get: () => one(api.get<OfficerFieldPermissions>('/officer-field-permissions')),
  update: (input: OfficerFieldPermissionsInput) => one(api.put<OfficerFieldPermissions>('/officer-field-permissions', input)),
};
