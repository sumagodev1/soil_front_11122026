import { configureStore } from '@reduxjs/toolkit';
import authReducer from '@/features/auth/authSlice';
import accessReducer from '@/features/access/accessSlice';

export const store = configureStore({
  reducer: {
    auth: authReducer,
    access: accessReducer,
  },
});

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;
