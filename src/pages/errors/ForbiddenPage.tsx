import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { ShieldX } from 'lucide-react';

export function ForbiddenPage() {
  return (
    <ErrorState
      icon={<ShieldX className="size-10 text-red-500" />}
      code="403"
      title="Access denied"
      text="You don't have permission to view this page. If you think you should, ask an administrator to update your role."
    />
  );
}

export function ErrorState({ icon, code, title, text }: { icon: ReactNode; code: string; title: string; text: string }) {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center px-4 text-center">
      {icon}
      <p className="mt-4 text-sm font-semibold text-slate-400">{code}</p>
      <h1 className="mt-1 text-2xl font-semibold">{title}</h1>
      <p className="mt-2 max-w-md text-sm text-slate-500">{text}</p>
      <Link to="/dashboard" className="mt-6 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700">
        Go to dashboard
      </Link>
    </div>
  );
}
