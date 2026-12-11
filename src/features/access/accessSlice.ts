import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { AccessPayload, MenuNode, PermissionScope, RoleRef } from '@/api/types';

export interface AccessState {
  loaded: boolean;
  isSuperAdmin: boolean;
  roles: RoleRef[];
  /** permission key -> widest scope the user holds. */
  permissions: Record<string, PermissionScope>;
  menus: MenuNode[];
}

const initialState: AccessState = {
  loaded: false,
  isSuperAdmin: false,
  roles: [],
  permissions: {},
  menus: [],
};

const accessSlice = createSlice({
  name: 'access',
  initialState,
  reducers: {
    accessLoaded(_state, action: PayloadAction<AccessPayload>) {
      const p = action.payload;
      return {
        loaded: true,
        isSuperAdmin: p.isSuperAdmin,
        roles: p.roles,
        permissions: Object.fromEntries(p.permissions.map((x) => [x.key, x.scope])),
        menus: p.menus,
      };
    },
    accessCleared() {
      return initialState;
    },
  },
});

export const { accessLoaded, accessCleared } = accessSlice.actions;
export default accessSlice.reducer;
