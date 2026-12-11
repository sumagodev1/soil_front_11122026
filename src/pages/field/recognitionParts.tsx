import { Award } from 'lucide-react';
import type { RecognitionAnnouncement, RecognitionCategory } from '@/api/officerOps.api';
import { Badge, type BadgeTone } from '@/components/common/Badge';
import { formatDateTime } from '@/lib/format';
import { ImageThumb } from '@/pages/profiles/BusinessProfileParts';
import { RECOGNITION_CATEGORY_LABEL } from './visitParts';

/** Shared bits of the Recognition screen (Admin Panel A15, build step 18b, FE-2). */

const CATEGORY_TONE: Record<RecognitionCategory, BadgeTone> = {
  EMPLOYEE_OF_THE_MONTH: 'brand',
  EMPLOYEE_OF_THE_QUARTER: 'blue',
  EMPLOYEE_OF_THE_YEAR: 'amber',
};

export function RecognitionCategoryBadge({ category }: { category: RecognitionCategory }) {
  return <Badge tone={CATEGORY_TONE[category] ?? 'gray'}>{RECOGNITION_CATEGORY_LABEL[category] ?? category}</Badge>;
}

/** The announcement as Officers see it in the app (O07); `sentAt` null = a preview. */
export function AnnouncementCard({ announcement: a }: { announcement: RecognitionAnnouncement }) {
  const e = a.recognisedEmployee;
  return (
    <article aria-label="Announcement" className="rounded-xl border border-amber-200 bg-amber-50/50 p-4">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Award className="size-5 text-amber-600" aria-hidden />
        <RecognitionCategoryBadge category={a.category} />
        <span className="text-sm text-slate-600">{a.period}</span>
      </div>
      <h3 className="text-lg font-semibold text-slate-900">{a.title}</h3>
      <div className="my-3 flex items-center gap-3">
        <ImageThumb fileKey={e.photoKey} alt={`Photo of ${e.name}`} className="size-14 rounded-full" />
        <div>
          <p className="font-medium text-slate-900">{e.name}</p>
          {e.position && <p className="text-xs text-slate-500">{e.position}</p>}
        </div>
      </div>
      <p className="text-sm whitespace-pre-line text-slate-800">{a.message}</p>
      {a.rewardDetails && (
        <p className="mt-3 text-sm">
          <span className="text-slate-500">Reward: </span>
          <span className="text-slate-800">{a.rewardDetails}</span>
        </p>
      )}
      <p className="mt-3 text-xs text-slate-500">
        {a.sentAt ? `Sent ${formatDateTime(a.sentAt)}` : 'Not sent yet'} · {a.sentBy}
      </p>
    </article>
  );
}
