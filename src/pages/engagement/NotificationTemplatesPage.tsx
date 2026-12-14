import { useEffect, useState, type FormEvent } from 'react';
import { Pencil, RotateCcw } from 'lucide-react';
import { toApiError } from '@/api/errors';
import {
  APP_LABEL,
  LANG_LABEL,
  templatesApi,
  type Lang,
  type LangText,
  type NotificationApp,
  type NotificationTemplate,
} from '@/api/notifications.api';
import { Alert } from '@/components/common/Alert';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { Modal } from '@/components/common/Modal';
import { PageHeader } from '@/components/common/PageHeader';
import { Switch } from '@/components/common/Switch';
import { Tabs } from '@/components/common/Tabs';
import { TextArea } from '@/components/common/TextArea';
import { TextField } from '@/components/common/TextField';
import { toast } from '@/components/feedback/toast';
import { useCan } from '@/features/access/useCan';
import { useAsync } from '@/hooks/useAsync';

const LANGS: Lang[] = ['en', 'mr', 'hi'];
/** ADMIN = notifications to Admin Panel users (support tickets, distributor queries): listed and editable like the others. */
const APPS: NotificationApp[] = ['FARMER', 'DISTRIBUTOR', 'OFFICER', 'ADMIN'];
const appHeading = (app: NotificationApp) => (app === 'ADMIN' ? APP_LABEL.ADMIN : `${APP_LABEL[app]} app`);

/** Engagement → Notification Templates: text of automatic notifications in English, Marathi and Hindi. */
export function NotificationTemplatesPage() {
  const { can } = useCan();
  const list = useAsync(() => templatesApi.list(), []);
  const [editing, setEditing] = useState<NotificationTemplate | null>(null);
  const [toggling, setToggling] = useState<string | null>(null);

  async function toggle(t: NotificationTemplate, isActive: boolean) {
    setToggling(t.code);
    try {
      await templatesApi.update(t.code, { isActive });
      toast.success(`${t.name} ${isActive ? 'switched on' : 'switched off'}`);
      list.reload();
    } catch (err) {
      toast.error(toApiError(err).message);
    } finally {
      setToggling(null);
    }
  }

  return (
    <>
      <PageHeader
        title="Notification Templates"
        description="Text of the notifications the apps send automatically. Marathi and Hindi fall back to English when empty."
      />
      {list.error && <Alert tone="error">{list.error}</Alert>}
      {APPS.map((app) => {
        const rows = (list.data ?? []).filter((t) => t.app === app);
        if (!rows.length) return null;
        return (
          <section key={app} className="mb-6">
            <h2 className="mb-2 text-sm font-semibold tracking-wide text-slate-500 uppercase">{appHeading(app)}</h2>
            <ul className="grid gap-3 lg:grid-cols-2">
              {rows.map((t) => (
                <li key={t.code} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-medium text-slate-900">{t.name}</p>
                      <p className="text-xs text-slate-500">{t.description}</p>
                    </div>
                    <Switch
                      checked={t.isActive}
                      label={`${t.name} on`}
                      disabled={!can('notification_templates:edit')}
                      loading={toggling === t.code}
                      onChange={(v) => toggle(t, v)}
                    />
                  </div>
                  <div className="mt-3 rounded-lg bg-slate-50 p-3 text-sm">
                    <p className="font-medium text-slate-800">{t.title.en}</p>
                    <p className="text-slate-600">{t.message.en}</p>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    {LANGS.map((l) => (
                      <Badge key={l} tone={t.title[l] || t.message[l] ? 'green' : 'gray'}>
                        {LANG_LABEL[l]}
                      </Badge>
                    ))}
                    {can('notification_templates:edit') && (
                      <Button variant="ghost" className="ml-auto" onClick={() => setEditing(t)}>
                        <Pencil className="size-4" /> Edit text
                      </Button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      <TemplateModal template={editing} onClose={() => setEditing(null)} onSaved={list.reload} />
    </>
  );
}

function TemplateModal({
  template,
  onClose,
  onSaved,
}: {
  template: NotificationTemplate | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [lang, setLang] = useState<Lang>('en');
  const [title, setTitle] = useState<LangText>({});
  const [message, setMessage] = useState<LangText>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!template) return;
    setLang('en');
    setTitle(template.title);
    setMessage(template.message);
    setError(null);
  }, [template]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!title.en?.trim() || !message.en?.trim()) return setError('English title and message are required');
    const allowed = new Set(template!.placeholders);
    for (const l of LANGS)
      for (const text of [title[l] ?? '', message[l] ?? ''])
        for (const m of text.matchAll(/\{\{\s*(\w+)\s*\}\}/g))
          if (!allowed.has(m[1]!)) return setError(`Unknown placeholder {{${m[1]}}} in ${LANG_LABEL[l]}`);
    setSaving(true);
    setError(null);
    try {
      const trim = (v: LangText) => Object.fromEntries(LANGS.map((l) => [l, v[l]?.trim() ?? ''])) as LangText;
      await templatesApi.update(template!.code, { title: trim(title), message: trim(message) });
      toast.success('Template saved');
      onSaved();
      onClose();
    } catch (err) {
      setError(toApiError(err).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={!!template}
      onClose={onClose}
      busy={saving}
      size="lg"
      title={template ? `Edit: ${template.name}` : ''}
      description={template?.description}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="template-form" loading={saving}>
            Save
          </Button>
        </>
      }
    >
      <form id="template-form" onSubmit={onSubmit} noValidate className="space-y-4">
        {error && <Alert tone="error">{error}</Alert>}
        <p className="text-sm text-slate-600">
          Placeholders:{' '}
          {template?.placeholders.length
            ? template.placeholders.map((p) => <code key={p} className="mr-1 rounded bg-slate-100 px-1.5 py-0.5">{`{{${p}}}`}</code>)
            : 'none'}
        </p>
        <Tabs items={LANGS.map((l) => ({ value: l, label: LANG_LABEL[l] }))} value={lang} onChange={setLang} />
        <TextField
          label={`Title (${LANG_LABEL[lang]})`}
          required={lang === 'en'}
          value={title[lang] ?? ''}
          onChange={(e) => setTitle((v) => ({ ...v, [lang]: e.target.value }))}
          maxLength={200}
          placeholder={lang === 'en' ? undefined : title.en}
          hint={lang === 'en' ? 'Required.' : 'Leave empty to use the English text.'}
        />
        <TextArea
          label={`Message (${LANG_LABEL[lang]})`}
          required={lang === 'en'}
          rows={4}
          value={message[lang] ?? ''}
          onChange={(e) => setMessage((v) => ({ ...v, [lang]: e.target.value }))}
          maxLength={1000}
          placeholder={lang === 'en' ? undefined : message.en}
        />
        {lang === 'en' && template && (
          <Button
            variant="ghost"
            onClick={() => {
              setTitle((v) => ({ ...v, en: template.defaults.title }));
              setMessage((v) => ({ ...v, en: template.defaults.message }));
            }}
          >
            <RotateCcw className="size-4" /> Use the default English text
          </Button>
        )}
      </form>
    </Modal>
  );
}
