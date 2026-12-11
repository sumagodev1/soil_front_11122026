import { useRouteError } from 'react-router';
import { TriangleAlert } from 'lucide-react';
import { ErrorState } from './ForbiddenPage';

/** Catches render errors in any route so one broken screen never blanks the whole app. */
export function RouteErrorPage() {
  const err = useRouteError();
  if (import.meta.env.DEV) console.error(err);
  return (
    <ErrorState
      icon={<TriangleAlert className="size-10 text-amber-500" />}
      code="Error"
      title="Something went wrong"
      text="An unexpected error occurred while showing this page. Try again, or go back to the dashboard."
    />
  );
}
