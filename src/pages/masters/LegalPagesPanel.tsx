import { useEffect, useState, type FormEvent } from 'react';
import { Eye, Pencil } from 'lucide-react';
import { toApiError } from '@/api/errors';
import {
  LEGAL_LANGS,
  LEGAL_LIMITS,
  LEGAL_PAGE_LABEL,
  legalPagesApi,
  UNSAFE_HTML,
  type LegalPageSummary,
  type LegalPageType,
} from '@/api/legal.api';
import { LANG_LABEL, type Lang, type LangText } from '@/api/notifications.api';
import { Alert } from '@/components/common/Alert';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { Modal } from '@/components/common/Modal';
import { Spinner } from '@/components/common/Spinner';
import { Tabs } from '@/components/common/Tabs';
import { TextArea } from '@/components/common/TextArea';
import { TextField } from '@/components/common/TextField';
import { toast } from '@/components/feedback/toast';
import { useAsync } from '@/hooks/useAsync';
import { formatDateTime } from '@/lib/format';

/** The pages stored on the server, in display order. FAQs live in Knowledge → FAQs. */
const TYPES: LegalPageType[] = ['terms', 'privacy', 'about'];
const UNSAFE_MESSAGE = 'Scripts and embedded content are not allowed';

/**
 * Settings → Legal pages: the Terms & Conditions, Privacy Policy and About text the three apps show
 * (GET /legal-pages, settings:view). With settings:edit each page can be edited per language; the save
 * is audited (LEGAL_PAGE_UPDATED). Without it the text opens read-only.
 */
export function LegalPagesPanel({ editable }: { editable: boolean }) {
  const pages = useAsync(() => legalPagesApi.list(), []);
  const [open, setOpen] = useState<LegalPageType | null>(null);
  const byType = new Map((pages.data ?? []).map((p) => [p.type, p]));

  return (
    <section aria-label="Legal pages" className="rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="border-b border-slate-100 px-5 py-3">
        <h2 className="text-sm font-semibold text-slate-900">Legal pages</h2>
        <p className="mt-0.5 text-xs text-slate-500">
          Shown in the Farmer, Distributor and Officer apps. English is required; Marathi and Hindi show the English text when empty. FAQs
          are edited in Knowledge → FAQs.
        </p>
      </div>
      {pages.error ? (
        <div className="p-5">
          <Alert tone="error">{pages.error}</Alert>
        </div>
      ) : pages.loading && !pages.data ? (
        <div className="p-5">
          <Spinner />
        </div>
      ) : (
        <ul className="divide-y divide-slate-100">
          {TYPES.map((type) => (
            <LegalRow key={type} type={type} page={byType.get(type) ?? null} editable={editable} onOpen={() => setOpen(type)} />
          ))}
        </ul>
      )}
      <LegalPageModal
        type={open}
        exists={!!open && byType.has(open)}
        editable={editable}
        onClose={() => setOpen(null)}
        onSaved={() => void pages.reload()}
      />
    </section>
  );
}

function LegalRow({
  type,
  page,
  editable,
  onOpen,
}: {
  type: LegalPageType;
  page: LegalPageSummary | null;
  editable: boolean;
  onOpen: () => void;
}) {
  const label = LEGAL_PAGE_LABEL[type];
  const langs = page ? LEGAL_LANGS.filter((l) => l !== 'en' && page.title[l]) : [];
  return (
    <li className="flex flex-wrap items-center gap-3 px-5 py-3.5">
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-slate-800">
          {label}
          {page && page.title.en !== label && <span className="font-normal text-slate-500">“{page.title.en}”</span>}
          {langs.map((l) => (
            <Badge key={l} tone="gray">
              {LANG_LABEL[l]}
            </Badge>
          ))}
        </p>
        <p className="mt-0.5 text-xs text-slate-500">
          {page
            ? `Version ${page.version} · updated ${formatDateTime(page.updatedAt)}${page.updatedBy ? ` by ${page.updatedBy.name}` : ''}`
            : 'Not set yet: the apps show no text for this page.'}
        </p>
      </div>
      {editable ? (
        <Button variant="secondary" onClick={onOpen} aria-label={`Edit ${label}`}>
          <Pencil className="size-4" /> Edit
        </Button>
      ) : (
        page && (
          <Button variant="ghost" onClick={onOpen} aria-label={`View ${label}`}>
            <Eye className="size-4" /> View
          </Button>
        )
      )}
    </li>
  );
}

type Errors = Record<string, string>;
const trimmed = (v: LangText) =>
  Object.fromEntries(LEGAL_LANGS.map((l) => [l, v[l]?.trim() ?? '']).filter(([l, t]) => l === 'en' || t)) as { en: string } & LangText;

function validate(title: LangText, content: LangText): Errors {
  const e: Errors = {};
  const enTitle = title.en?.trim() ?? '';
  if (enTitle.length < LEGAL_LIMITS.titleMin) e['title.en'] = `Enter at least ${LEGAL_LIMITS.titleMin} characters`;
  if (!content.en?.trim()) e['contentHtml.en'] = 'Enter the page text';
  for (const l of LEGAL_LANGS) if (content[l] && UNSAFE_HTML.test(content[l]!)) e[`contentHtml.${l}`] = UNSAFE_MESSAGE;
  return e;
}

function LegalPageModal({
  type,
  exists,
  editable,
  onClose,
  onSaved,
}: {
  type: LegalPageType | null;
  exists: boolean;
  editable: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [lang, setLang] = useState<Lang>('en');
  const [title, setTitle] = useState<LangText>({});
  const [content, setContent] = useState<LangText>({});
  const [version, setVersion] = useState('');
  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Errors>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!type) return;
    let live = true;
    setLang('en');
    setTitle({});
    setContent({});
    setVersion('');
    setReason('');
    setError(null);
    setLoadError(null);
    setFieldErrors({});
    if (!exists) {
      setTitle({ en: LEGAL_PAGE_LABEL[type] });
      return;
    }
    setLoading(true);
    legalPagesApi
      .get(type)
      .then((p) => {
        if (!live) return;
        setTitle(p.title);
        setContent(p.contentHtml);
      })
      .catch((err) => live && setLoadError(toApiError(err).message))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [type, exists]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const local = validate(title, content);
    setFieldErrors(local);
    const first = Object.keys(local)[0];
    if (first) {
      setLang(first.split('.')[1] as Lang);
      return setError('Check the highlighted fields');
    }
    setSaving(true);
    setError(null);
    try {
      await legalPagesApi.update(type!, {
        title: trimmed(title),
        contentHtml: trimmed(content),
        ...(version ? { version } : {}),
        ...(reason.trim() ? { reason: reason.trim() } : {}),
      });
      toast.success(`${LEGAL_PAGE_LABEL[type!]} saved`);
      onSaved();
      onClose();
    } catch (err) {
      const apiErr = toApiError(err);
      const server: Errors = {};
      for (const [k, v] of Object.entries(apiErr.fieldErrors)) server[k.replace(/^body\./, '')] = v;
      setFieldErrors(server);
      const firstLang = Object.keys(server)
        .map((k) => k.split('.')[1])
        .find((l): l is Lang => LEGAL_LANGS.includes(l as Lang));
      if (firstLang) setLang(firstLang);
      setError(apiErr.message);
    } finally {
      setSaving(false);
    }
  }

  const label = type ? LEGAL_PAGE_LABEL[type] : '';
  const readOnly = !editable;
  const langHasError = (l: Lang) => !!(fieldErrors[`title.${l}`] || fieldErrors[`contentHtml.${l}`]);
  const length = content[lang]?.length ?? 0;

  return (
    <Modal
      open={!!type}
      onClose={onClose}
      busy={saving}
      size="lg"
      title={readOnly ? label : `Edit: ${label}`}
      description="HTML is allowed (headings, paragraphs, lists, links). Scripts and embedded content are not."
      footer={
        readOnly ? (
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
        ) : (
          <>
            <Button variant="secondary" onClick={onClose} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" form="legal-page-form" loading={saving} disabled={loading || !!loadError}>
              Save
            </Button>
          </>
        )
      }
    >
      {loadError ? (
        <Alert tone="error">{loadError}</Alert>
      ) : loading ? (
        <Spinner />
      ) : (
        <form id="legal-page-form" onSubmit={onSubmit} noValidate className="space-y-4">
          {error && <Alert tone="error">{error}</Alert>}
          <Tabs
            items={LEGAL_LANGS.map((l) => ({ value: l, label: `${LANG_LABEL[l]}${langHasError(l) ? ' (!)' : ''}` }))}
            value={lang}
            onChange={setLang}
          />
          <TextField
            label={`Title (${LANG_LABEL[lang]})`}
            required={!readOnly && lang === 'en'}
            value={title[lang] ?? ''}
            onChange={(e) => setTitle((v) => ({ ...v, [lang]: e.target.value }))}
            maxLength={LEGAL_LIMITS.title}
            readOnly={readOnly}
            placeholder={lang === 'en' ? undefined : title.en}
            hint={lang === 'en' ? 'Required.' : 'Leave empty to use the English title.'}
            error={fieldErrors[`title.${lang}`]}
          />
          <TextArea
            label={`Page text, HTML (${LANG_LABEL[lang]})`}
            required={!readOnly && lang === 'en'}
            rows={14}
            className="font-mono"
            value={content[lang] ?? ''}
            onChange={(e) => setContent((v) => ({ ...v, [lang]: e.target.value }))}
            maxLength={LEGAL_LIMITS.content}
            readOnly={readOnly}
            hint={`${length.toLocaleString('en-IN')} / ${LEGAL_LIMITS.content.toLocaleString('en-IN')} characters${
              lang === 'en' ? ' · required' : ' · leave empty to show the English text'
            }`}
            error={fieldErrors[`contentHtml.${lang}`]}
          />
          {!readOnly && (
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField
                label="Version date (optional)"
                type="date"
                value={version}
                onChange={(e) => setVersion(e.target.value)}
                hint="Shown in the apps. Empty: today."
                error={fieldErrors.version}
              />
              <TextField
                label="Reason (optional)"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                maxLength={LEGAL_LIMITS.reason}
                hint="Kept in the audit log."
                error={fieldErrors.reason}
              />
            </div>
          )}
        </form>
      )}
    </Modal>
  );
}
