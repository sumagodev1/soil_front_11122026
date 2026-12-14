import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { Bell } from 'lucide-react';
import { toApiError } from '@/api/errors';
import { REPORT_APPS, REPORT_ROUTES, type ReportApp } from '@/api/reports.api';
import { notificationCentreApi, type AdminNotification } from '@/api/support.api';
import { Spinner } from '@/components/common/Spinner';
import { cn } from '@/lib/cn';
import { formatDateTime, timeAgo } from '@/lib/format';

const POLL_MS = 60_000;
const LATEST = 10;

/** The Admin Panel screen a notification opens, or null (no navigation). */
export function deepLinkPath(link: AdminNotification['deepLink']): string | null {
  if (!link) return null;
  const p = link.params ?? {};
  if (link.screen === 'SUPPORT_TICKET' && p.ticketId) return `/support/tickets?open=${encodeURIComponent(p.ticketId)}`;
  if (link.screen === 'DISTRIBUTOR_QUERY' && p.queryId) return `/support/distributor-queries?open=${encodeURIComponent(p.queryId)}`;
  if (link.screen === 'ORDER' && p.orderId) return `/commerce/orders?open=${encodeURIComponent(p.orderId)}`;
  if (link.screen === 'INVOICE' && p.invoiceId) return `/commerce/invoices?open=${encodeURIComponent(p.invoiceId)}`;
  if (link.screen === 'DISTRIBUTOR_TASK' && p.taskId)
    return `/field/distributor-tasks?open=${encodeURIComponent(p.taskId)}${p.distributorId ? `&distributor=${encodeURIComponent(p.distributorId)}` : ''}`;
  if (link.screen === 'OFFICER_TASK' && p.taskId) return `/field/officer-tasks?open=${encodeURIComponent(p.taskId)}`;
  if (link.screen === 'FARM_VISIT' && p.visitId) return `/field/farm-visits?open=${encodeURIComponent(p.visitId)}`;
  if (link.screen === 'WEEKLY_REPORT' && p.reportId) return `/field/weekly-reports?open=${encodeURIComponent(p.reportId)}`;
  if (link.screen === 'AREA_ALERT' && p.alertId) return `/monitoring/area-alerts?open=${encodeURIComponent(p.alertId)}`;
  if (link.screen === 'DEALER_ENQUIRY' && p.enquiryId) return `/monitoring/dealer-enquiries?open=${encodeURIComponent(p.enquiryId)}`;
  // A farmer changed their Officer / Distributor in the Farmer App: the farmer record page.
  if (link.screen === 'FARMER' && p.farmerId) return `/profiles/farmers/${encodeURIComponent(p.farmerId)}`;
  if (link.screen === 'REPORT_EXPORT' && p.exportId && REPORT_APPS.includes(p.app as ReportApp))
    return `${REPORT_ROUTES[p.app as ReportApp]}?export=${encodeURIComponent(p.exportId)}`;
  return null;
}

/**
 * Topbar bell: the signed-in admin's own in-app notifications (app ADMIN: repeated complaints, ticket
 * assignments and farmer replies, distributor queries, company orders, farmer-sale area alerts, distributor task
 * reports, overdue officer tasks, farm visit location mismatches, submitted weekly reports, area alerts, dealer enquiries, report exports ready / failed and Officer / Distributor changes farmers made in the Farmer App). The unread
 * count is polled every minute and when the window regains focus; polling stops once the server answers 401 / 403 (session over or no inbox).
 * The panel (a disclosure: the button's aria-expanded / aria-controls, a labelled region with plain buttons)
 * lists the latest 10; a click marks the item read and opens its screen. Escape closes it and returns focus
 * to the bell. A list or count reply that was requested before a local "read" change is dropped, so it
 * cannot bring unread items or an old count back.
 */
export function NotificationBell() {
  const navigate = useNavigate();
  const [count, setCount] = useState(0);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<AdminNotification[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  /** Set once the server refuses (401 / 403): no more polling until the bell mounts again. */
  const stopped = useRef(false);
  const stopPolling = useRef<() => void>(() => undefined);
  const panelId = useId();
  /** Bumped by every local read change (mark one / all read): replies to earlier requests are stale. */
  const gen = useRef(0);
  const listSeq = useRef(0);
  const countSeq = useRef(0);

  const refreshCount = useCallback(async () => {
    if (stopped.current) return;
    const n = ++countSeq.current;
    const g = gen.current;
    try {
      const r = await notificationCentreApi.unreadCount();
      if (n === countSeq.current && g === gen.current) setCount(r.count);
    } catch (err) {
      const e = toApiError(err);
      if (e.status === 401 || e.status === 403) {
        stopped.current = true;
        stopPolling.current();
      }
      // Other failures (network, server) are ignored: the next poll tries again.
    }
  }, []);

  useEffect(() => {
    stopped.current = false;
    void refreshCount();
    const timer = window.setInterval(() => void refreshCount(), POLL_MS);
    const onFocus = () => void refreshCount();
    window.addEventListener('focus', onFocus);
    const stop = () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
    stopPolling.current = stop;
    return stop;
  }, [refreshCount]);

  const loadLatest = useCallback(async () => {
    const n = ++listSeq.current;
    const g = gen.current;
    setLoading(true);
    setError(null);
    try {
      const r = await notificationCentreApi.list({ page: 1, limit: LATEST });
      if (n === listSeq.current && g === gen.current) setItems(r.data);
    } catch (err) {
      if (n === listSeq.current) setError(toApiError(err).message);
    } finally {
      if (n === listSeq.current) setLoading(false);
    }
  }, []);

  const close = useCallback((refocus: boolean) => {
    setOpen(false);
    if (refocus) buttonRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) close(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close(true);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, close]);

  function toggle() {
    if (open) return close(false);
    setOpen(true);
    void loadLatest();
    void refreshCount();
  }

  async function openItem(n: AdminNotification) {
    if (!n.isRead) {
      gen.current++;
      setItems((list) => list?.map((x) => (x.id === n.id ? { ...x, isRead: true } : x)) ?? null);
      setCount((c) => Math.max(0, c - 1));
      try {
        await notificationCentreApi.markRead(n.id);
      } catch {
        // Still open the screen; the next poll corrects the count.
      }
    }
    const path = deepLinkPath(n.deepLink);
    setOpen(false);
    if (path) navigate(path);
  }

  async function markAllRead() {
    setMarkingAll(true);
    try {
      await notificationCentreApi.markAllRead();
      gen.current++;
      setItems((list) => list?.map((x) => ({ ...x, isRead: true })) ?? null);
      setCount(0);
      // Fresh copies, requested after the change (anything requested before it is dropped).
      void loadLatest();
      void refreshCount();
    } catch (err) {
      setError(toApiError(err).message);
    } finally {
      setMarkingAll(false);
    }
  }

  const anyUnread = count > 0 || !!items?.some((n) => !n.isRead);
  const badge = count > 99 ? '99+' : String(count);

  return (
    <div className="relative" ref={ref}>
      <button
        ref={buttonRef}
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label={`Notifications, ${count} unread`}
        className="relative rounded-lg p-1.5 text-slate-600 hover:bg-brand-50 hover:text-brand-700"
      >
        <Bell className="size-5" aria-hidden />
        {count > 0 && (
          <span
            aria-hidden
            className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] leading-none font-semibold text-white"
          >
            {badge}
          </span>
        )}
      </button>
      {open && (
        <div
          id={panelId}
          role="region"
          aria-label="Notifications"
          className="absolute right-0 z-30 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-xl bg-white p-1.5 shadow-lg ring-1 ring-slate-200"
        >
          <div className="flex items-center justify-between border-b border-slate-100 px-3 py-2">
            <p className="text-sm font-semibold text-slate-900">Notifications</p>
            {anyUnread && (
              <button
                type="button"
                onClick={markAllRead}
                disabled={markingAll}
                className="rounded px-1.5 py-0.5 text-xs font-medium text-brand-700 hover:bg-brand-50 disabled:opacity-50"
              >
                Mark all read
              </button>
            )}
          </div>
          {error && (
            <p role="alert" className="px-3 py-2 text-sm text-red-600">
              {error}{' '}
              <button type="button" className="underline" onClick={() => void loadLatest()}>
                Retry
              </button>
            </p>
          )}
          {loading && !items ? (
            <p className="flex items-center gap-2 px-3 py-4 text-sm text-slate-500" role="status">
              <Spinner /> Loading…
            </p>
          ) : items && !items.length ? (
            <p className="px-3 py-6 text-center text-sm text-slate-500">No notifications yet.</p>
          ) : (
            <ul className="max-h-96 overflow-y-auto" aria-label="Latest notifications">
              {(items ?? []).map((n) => (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => void openItem(n)}
                    className={cn(
                      'mt-0.5 flex w-full gap-2 rounded-lg px-3 py-2 text-left hover:bg-slate-100',
                      !n.isRead && 'bg-brand-50/60',
                    )}
                  >
                    <span
                      className={cn('mt-1.5 size-2 shrink-0 rounded-full', n.isRead ? 'bg-transparent' : 'bg-accent-500')}
                      aria-hidden
                    />
                    <span className="min-w-0 flex-1">
                      <span className={cn('block text-sm text-slate-900', !n.isRead && 'font-semibold')}>
                        {n.title}
                        {!n.isRead && <span className="sr-only"> (unread)</span>}
                      </span>
                      <span className="line-clamp-2 block text-xs text-slate-600">{n.message}</span>
                      <span className="mt-0.5 block text-xs text-slate-400" title={formatDateTime(n.createdAt)}>
                        {timeAgo(n.createdAt)}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
