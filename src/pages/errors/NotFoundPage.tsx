import { FileQuestion } from 'lucide-react';
import { ErrorState } from './ForbiddenPage';

export function NotFoundPage() {
  return (
    <ErrorState
      icon={<FileQuestion className="size-10 text-slate-400" />}
      code="404"
      title="Page not found"
      text="The page you're looking for doesn't exist or has been moved."
    />
  );
}
