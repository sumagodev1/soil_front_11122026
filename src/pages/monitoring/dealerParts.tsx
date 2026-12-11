import { Phone } from 'lucide-react';
import {
  DEALER_ENQUIRY_STATUS_LABEL,
  DEALER_QUESTIONS,
  NEAREST_DISTRIBUTOR_LABEL,
  type DealerAnswers,
  type DealerEnquiry,
  type DealerEnquiryStatus,
  type NearestDistributor,
} from '@/api/monitoring.api';
import { Badge, type BadgeTone } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import type { Column } from '@/components/common/DataTable';
import { formatDateTime } from '@/lib/format';

/** FE-2 helpers of the step 19 Dealer Enquiries screens (Admin Panel §6.8, Farmer App Module 19). */

export const NO_DEALER_ENQUIRY_ACCESS = 'You do not have access to this enquiry';

/** APPROVED / REJECTED are final: the status cannot change (remarks still can). */
export const FINAL_STATUS_NOTE = 'Approved / Rejected enquiries cannot change status.';
export const REMARKS_PRIVATE_NOTE = 'Admin Panel only – never shown to the farmer.';

const STATUS_TONE: Record<DealerEnquiryStatus, BadgeTone> = {
  NEW: 'amber',
  UNDER_REVIEW: 'blue',
  CONTACTED: 'brand',
  APPROVED: 'green',
  REJECTED: 'red',
};

export function DealerStatusBadge({ status }: { status: DealerEnquiryStatus }) {
  return <Badge tone={STATUS_TONE[status] ?? 'gray'}>{DEALER_ENQUIRY_STATUS_LABEL[status] ?? status}</Badge>;
}

export type YesNoKey = 'existingSctUser' | 'farmerLicense' | 'krushisevaLicense';
export const YES_NO_KEYS: YesNoKey[] = ['existingSctUser', 'farmerLicense', 'krushisevaLicense'];
/** Short labels of the Yes / No questions (table cells and filters). */
export const ANSWER_SHORT_LABEL: Record<YesNoKey | 'nearestDistributor', string> = {
  existingSctUser: 'SCT user',
  farmerLicense: 'Farmer License',
  krushisevaLicense: 'KrushiSeva License',
  nearestDistributor: 'Nearest distributor',
};
export const NEAREST_OPTIONS: NearestDistributor[] = ['WITHIN_50_KM', 'MORE_THAN_50_KM'];

export const yesNo = (v: boolean) => (v ? 'Yes' : 'No');

/** The answer to one of the four questions, as shown to admins. */
export function answerText(answers: DealerAnswers, key: (typeof DEALER_QUESTIONS)[number]['key']): string {
  if (key === 'nearestDistributor') return NEAREST_DISTRIBUTOR_LABEL[answers.nearestDistributor] ?? answers.nearestDistributor;
  return yesNo(answers[key]);
}

/** "SCT user: Yes · Farmer License: No · KrushiSeva License: Yes" and the distance below. */
export function AnswersCell({ answers }: { answers: DealerAnswers }) {
  return (
    <div className="min-w-44 text-xs text-slate-600">
      <p>
        {YES_NO_KEYS.map((k, i) => (
          <span key={k}>
            {i > 0 && ' · '}
            {ANSWER_SHORT_LABEL[k]}:{' '}
            <span className={answers[k] ? 'font-medium text-emerald-700' : 'text-slate-500'}>{yesNo(answers[k])}</span>
          </span>
        ))}
      </p>
      <p>{NEAREST_DISTRIBUTOR_LABEL[answers.nearestDistributor] ?? answers.nearestDistributor}</p>
    </div>
  );
}

/** A `tel:` link to the applicant's mobile (+91). */
export function CallLink({ mobile, label }: { mobile: string; label?: string }) {
  return (
    <a
      href={`tel:+91${mobile}`}
      className="inline-flex items-center gap-1 text-brand-700 underline tabular-nums"
      onClick={(e) => e.stopPropagation()}
      aria-label={label ? `${label} ${mobile}` : `Call ${mobile}`}
    >
      <Phone className="size-3.5" aria-hidden /> {label ?? mobile}
    </a>
  );
}

export const placeText = (e: Pick<DealerEnquiry, 'taluka' | 'district'>) =>
  [e.taluka?.name, e.district?.name].filter(Boolean).join(', ') || null;

/** Columns of the dealer enquiry list. `onOpen` absent (no dealer_enquiries:view) = no Open buttons. */
export function dealerColumns({ onOpen }: { onOpen?: (id: string) => void }): Column<DealerEnquiry>[] {
  const cols: Column<DealerEnquiry>[] = [
    {
      key: 'enquiryNo',
      header: 'Enquiry ID',
      cell: (e) => <span className="font-mono text-sm font-medium whitespace-nowrap text-slate-900">{e.enquiryNo}</span>,
    },
    {
      key: 'submittedAt',
      header: 'Submitted',
      sortKey: 'submittedAt',
      cell: (e) => <span className="text-sm whitespace-nowrap">{formatDateTime(e.submittedAt)}</span>,
    },
    {
      key: 'applicant',
      header: 'Applicant',
      cell: (e) => (
        <div className="min-w-36">
          <p className="font-medium text-slate-900">{e.applicant.name}</p>
          <p className="font-mono text-xs text-slate-500">{e.farmer.code}</p>
        </div>
      ),
    },
    { key: 'mobile', header: 'Mobile', cell: (e) => <CallLink mobile={e.applicant.mobile} /> },
    {
      key: 'place',
      header: 'Taluka / District',
      cell: (e) => <span className="text-sm text-slate-700">{placeText(e) ?? <span className="text-slate-400">—</span>}</span>,
    },
    { key: 'answers', header: 'Answers', cell: (e) => <AnswersCell answers={e.answers} /> },
    { key: 'status', header: 'Status', cell: (e) => <DealerStatusBadge status={e.status} /> },
    {
      key: 'statusChangedAt',
      header: 'Last status change',
      sortKey: 'statusChangedAt',
      cell: (e) => <span className="text-sm whitespace-nowrap text-slate-600">{formatDateTime(e.statusChangedAt)}</span>,
    },
  ];
  if (onOpen)
    cols.push({
      key: 'open',
      header: <span className="sr-only">Actions</span>,
      className: 'text-right',
      cell: (e) => (
        // A real button so keyboard and screen-reader users can open the enquiry (the row click is mouse-only).
        <Button
          type="button"
          variant="secondary"
          className="px-2.5 py-1"
          aria-label={`Open enquiry ${e.enquiryNo}`}
          onClick={(ev) => {
            ev.stopPropagation();
            onOpen(e.id);
          }}
        >
          Open
        </Button>
      ),
    });
  return cols;
}
