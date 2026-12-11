import { cn } from '@/lib/cn';
import { initials } from '@/lib/format';

export function UserAvatar({
  user,
  size = 'sm',
}: {
  user: { firstName: string; lastName: string | null; avatarUrl: string | null };
  size?: 'sm' | 'lg';
}) {
  const cls = size === 'lg' ? 'size-14 text-lg' : 'size-9 text-xs';
  return user.avatarUrl ? (
    <img src={user.avatarUrl} alt="" className={cn('shrink-0 rounded-full object-cover', cls)} referrerPolicy="no-referrer" />
  ) : (
    <span className={cn('flex shrink-0 items-center justify-center rounded-full bg-brand-100 font-semibold text-brand-700', cls)}>
      {initials(user)}
    </span>
  );
}
