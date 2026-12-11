import { useEffect } from 'react';
import { RouterProvider } from 'react-router';
import { useAppDispatch } from '@/app/hooks';
import { bootstrapSession } from '@/features/auth/authThunks';
import { router } from '@/app/router';
import { Toaster } from '@/components/feedback/Toaster';

export function App() {
  const dispatch = useAppDispatch();
  useEffect(() => {
    void dispatch(bootstrapSession());
  }, [dispatch]);
  return (
    <>
      <RouterProvider router={router} />
      <Toaster />
    </>
  );
}
