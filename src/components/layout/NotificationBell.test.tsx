import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { ApiError } from '@/api/errors';
import type { AdminNotification } from '@/api/support.api';

const ticketNote: AdminNotification = {
  id: 'n1',
  type: 'REPEATED_COMPLAINT_ADMIN',
  title: 'Repeated complaint',
  message: 'SCT-TKT-20261210-0004: Product Quality, 3rd complaint',
  createdAt: new Date(Date.now() - 5 * 60_000).toISOString(),
  isRead: false,
  hasAttachments: false,
  deepLink: { screen: 'SUPPORT_TICKET', params: { ticketId: 't1' } },
};
const queryNote: AdminNotification = {
  ...ticketNote,
  id: 'n2',
  type: 'DISTRIBUTOR_QUERY_ADMIN',
  title: 'New distributor query',
  message: 'QRY-20261210-0001: Stock not delivered',
  deepLink: { screen: 'DISTRIBUTOR_QUERY', params: { queryId: 'q1' } },
};
const plainNote: AdminNotification = {
  ...ticketNote,
  id: 'n3',
  type: 'OTHER',
  title: 'Something else',
  message: 'No screen to open.',
  isRead: true,
  deepLink: null,
};

const list = vi.fn();
const unreadCount = vi.fn();
const markRead = vi.fn();
const markAllRead = vi.fn();
vi.mock('@/api/support.api', async (orig) => ({
  ...(await orig<typeof import('@/api/support.api')>()),
  notificationCentreApi: {
    list: (...a: unknown[]) => list(...a),
    unreadCount: () => unreadCount(),
    markRead: (...a: unknown[]) => markRead(...a),
    markAllRead: () => markAllRead(),
  },
}));

const { NotificationBell, deepLinkPath } = await import('./NotificationBell');

function renderBell() {
  const router = createMemoryRouter(
    [
      { path: '/', element: <NotificationBell /> },
      { path: '/support/tickets', element: <NotificationBell /> },
      { path: '/support/distributor-queries', element: <NotificationBell /> },
      { path: '/profiles/farmers/:id', element: <NotificationBell /> },
    ],
    { initialEntries: ['/'] },
  );
  render(<RouterProvider router={router} />);
  return router;
}
const bell = (n: number) => screen.getByRole('button', { name: `Notifications, ${n} unread` });

beforeEach(() => {
  list.mockReset().mockResolvedValue({ data: [ticketNote, queryNote, plainNote], meta: { page: 1, limit: 10, total: 3, totalPages: 1 } });
  unreadCount.mockReset().mockResolvedValue({ count: 2 });
  markRead.mockReset().mockResolvedValue({});
  markAllRead.mockReset().mockResolvedValue({});
});
afterEach(() => {
  vi.useRealTimers();
});

describe('deepLinkPath', () => {
  it('maps the admin screens and ignores the rest', () => {
    expect(deepLinkPath({ screen: 'SUPPORT_TICKET', params: { ticketId: 't1' } })).toBe('/support/tickets?open=t1');
    expect(deepLinkPath({ screen: 'DISTRIBUTOR_QUERY', params: { queryId: 'q1' } })).toBe('/support/distributor-queries?open=q1');
    expect(deepLinkPath({ screen: 'ORDER', params: { orderId: 'o1' } })).toBe('/commerce/orders?open=o1');
    expect(deepLinkPath({ screen: 'INVOICE', params: { invoiceId: 'i/1' } })).toBe('/commerce/invoices?open=i%2F1');
    expect(deepLinkPath({ screen: 'DISTRIBUTOR_TASK', params: { taskId: 'b1', distributorId: 'd1' } })).toBe(
      '/field/distributor-tasks?open=b1&distributor=d1',
    );
    expect(deepLinkPath({ screen: 'DISTRIBUTOR_TASK', params: { taskId: 'b 1' } })).toBe('/field/distributor-tasks?open=b%201');
    expect(deepLinkPath({ screen: 'DISTRIBUTOR_TASK', params: { distributorId: 'd1' } })).toBeNull();
    expect(deepLinkPath({ screen: 'OFFICER_TASK', params: { taskId: 't9' } })).toBe('/field/officer-tasks?open=t9');
    expect(deepLinkPath({ screen: 'OFFICER_TASK' })).toBeNull();
    expect(deepLinkPath({ screen: 'FARM_VISIT', params: { visitId: 'v 1' } })).toBe('/field/farm-visits?open=v%201');
    expect(deepLinkPath({ screen: 'FARM_VISIT', params: { reportId: 'r1' } })).toBeNull();
    expect(deepLinkPath({ screen: 'WEEKLY_REPORT', params: { reportId: 'r1' } })).toBe('/field/weekly-reports?open=r1');
    expect(deepLinkPath({ screen: 'WEEKLY_REPORT' })).toBeNull();
    expect(deepLinkPath({ screen: 'AREA_ALERT', params: { alertId: 'a 1' } })).toBe('/monitoring/area-alerts?open=a%201');
    expect(deepLinkPath({ screen: 'AREA_ALERT', params: { invoiceId: 'i1' } })).toBeNull();
    expect(deepLinkPath({ screen: 'DEALER_ENQUIRY', params: { enquiryId: 'e/1' } })).toBe('/monitoring/dealer-enquiries?open=e%2F1');
    expect(deepLinkPath({ screen: 'DEALER_ENQUIRY' })).toBeNull();
    expect(deepLinkPath({ screen: 'REPORT_EXPORT', params: { exportId: 'x 1', app: 'farmer' } })).toBe('/reports/farmer?export=x%201');
    expect(deepLinkPath({ screen: 'REPORT_EXPORT', params: { exportId: 'x2', app: 'distributor' } })).toBe(
      '/reports/distributor?export=x2',
    );
    expect(deepLinkPath({ screen: 'REPORT_EXPORT', params: { exportId: 'x3', app: 'officer' } })).toBe('/reports/officer?export=x3');
    expect(deepLinkPath({ screen: 'REPORT_EXPORT', params: { exportId: 'x4', app: 'admin' } })).toBeNull();
    expect(deepLinkPath({ screen: 'REPORT_EXPORT', params: { exportId: 'x5' } })).toBeNull();
    expect(deepLinkPath({ screen: 'REPORT_EXPORT', params: { app: 'farmer' } })).toBeNull();
    expect(deepLinkPath({ screen: 'FARMER', params: { farmerId: 'f 1' } })).toBe('/profiles/farmers/f%201');
    expect(deepLinkPath({ screen: 'FARMER', params: { ticketId: 't1' } })).toBeNull();
    expect(deepLinkPath({ screen: 'FARMER' })).toBeNull();
    expect(deepLinkPath({ screen: 'ORDER', params: { invoiceId: 'i1' } })).toBeNull();
    expect(deepLinkPath({ screen: 'INVOICE' })).toBeNull();
    expect(deepLinkPath({ screen: 'SUPPORT_TICKET' })).toBeNull();
    expect(deepLinkPath({ screen: 'EDU_CONTENT', params: { id: 'x' } })).toBeNull();
    expect(deepLinkPath(null)).toBeNull();
  });
});

describe('<NotificationBell>', () => {
  it('shows the unread count, lists the latest 10 and closes with Escape', async () => {
    const user = userEvent.setup();
    renderBell();
    const button = await waitFor(() => bell(2));
    expect(button).toHaveTextContent('2');
    expect(button).toHaveAttribute('aria-expanded', 'false');
    await user.click(button);
    const menu = await screen.findByRole('region', { name: 'Notifications' });
    expect(list).toHaveBeenCalledWith({ page: 1, limit: 10 });
    expect(await within(menu).findByText('Repeated complaint')).toBeInTheDocument();
    expect(within(menu).getByText('QRY-20261210-0001: Stock not delivered')).toBeInTheDocument();
    expect(within(menu).getAllByText('5 minutes ago')).toHaveLength(3);
    expect(within(menu).getAllByText('(unread)')).toHaveLength(2);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    // A disclosure, not a menu: the button controls the labelled panel of plain buttons.
    expect(button).not.toHaveAttribute('aria-haspopup');
    expect(button).toHaveAttribute('aria-controls', menu.id);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(screen.queryByRole('menuitem')).not.toBeInTheDocument();
    expect(within(menu).getByRole('list', { name: 'Latest notifications' })).toBeInTheDocument();

    // Escape from inside the panel closes it and returns focus to the bell.
    within(menu)
      .getByRole('button', { name: /Repeated complaint/ })
      .focus();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('region', { name: 'Notifications' })).not.toBeInTheDocument();
    expect(button).toHaveFocus();
  });

  it('caps the badge at 99+', async () => {
    unreadCount.mockResolvedValue({ count: 140 });
    renderBell();
    expect(await waitFor(() => bell(140))).toHaveTextContent('99+');
  });

  it('a ticket notification is marked read and opens the ticket', async () => {
    const user = userEvent.setup();
    const router = renderBell();
    await user.click(await waitFor(() => bell(2)));
    await user.click(await screen.findByRole('button', { name: /Repeated complaint/ }));
    expect(markRead).toHaveBeenCalledWith('n1');
    await waitFor(() => expect(router.state.location.pathname).toBe('/support/tickets'));
    expect(router.state.location.search).toBe('?open=t1');
    expect(screen.queryByRole('region', { name: 'Notifications' })).not.toBeInTheDocument();
  });

  it('a query notification opens the query; a read one with no link is not marked again and does not navigate', async () => {
    const user = userEvent.setup();
    const router = renderBell();
    await user.click(await waitFor(() => bell(2)));
    await user.click(await screen.findByRole('button', { name: /Something else/ }));
    expect(markRead).not.toHaveBeenCalled();
    expect(router.state.location.pathname).toBe('/');
    expect(screen.queryByRole('region', { name: 'Notifications' })).not.toBeInTheDocument();

    await user.click(bell(2));
    await user.click(await screen.findByRole('button', { name: /New distributor query/ }));
    expect(markRead).toHaveBeenCalledWith('n2');
    await waitFor(() => expect(router.state.location.pathname).toBe('/support/distributor-queries'));
    expect(router.state.location.search).toBe('?open=q1');
  });

  it('a Farmer App assignment change opens the farmer record', async () => {
    const user = userEvent.setup();
    const farmerNote: AdminNotification = {
      ...ticketNote,
      id: 'n4',
      type: 'FARMER_ASSIGNMENT_CHANGED_ADMIN',
      title: 'FRM-000001 changed Distributor',
      message: 'Ganesh Pawar (FRM-000001) changed their Distributor from Old Agro to Green Agro in the Farmer App.',
      deepLink: { screen: 'FARMER', params: { farmerId: 'f1' } },
    };
    list.mockResolvedValue({ data: [farmerNote], meta: { page: 1, limit: 10, total: 1, totalPages: 1 } });
    unreadCount.mockResolvedValue({ count: 1 });
    const router = renderBell();
    await user.click(await waitFor(() => bell(1)));
    await user.click(await screen.findByRole('button', { name: /FRM-000001 changed Distributor/ }));
    expect(markRead).toHaveBeenCalledWith('n4');
    await waitFor(() => expect(router.state.location.pathname).toBe('/profiles/farmers/f1'));
  });

  it('Mark all read clears the count and the unread dots', async () => {
    const user = userEvent.setup();
    renderBell();
    await user.click(await waitFor(() => bell(2)));
    const menu = await screen.findByRole('region', { name: 'Notifications' });
    await within(menu).findByText('Repeated complaint');
    // What the server answers once everything is read (the bell fetches fresh copies afterwards).
    unreadCount.mockResolvedValue({ count: 0 });
    list.mockResolvedValue({
      data: [ticketNote, queryNote, plainNote].map((n) => ({ ...n, isRead: true })),
      meta: { page: 1, limit: 10, total: 3, totalPages: 1 },
    });
    await user.click(within(menu).getByRole('button', { name: 'Mark all read' }));
    expect(markAllRead).toHaveBeenCalled();
    await waitFor(() => expect(bell(0)).toBeInTheDocument());
    expect(within(menu).queryByText('(unread)')).not.toBeInTheDocument();
    expect(within(menu).queryByRole('button', { name: 'Mark all read' })).not.toBeInTheDocument();
  });

  it('Mark all read is not undone by a list or count reply requested before it', async () => {
    const user = userEvent.setup();
    let resolveList!: (v: unknown) => void;
    let resolveCount!: (v: unknown) => void;
    renderBell();
    await waitFor(() => bell(2));
    // The list and count requested when the panel opens are still on their way.
    list.mockImplementationOnce(() => new Promise((r) => (resolveList = r)));
    unreadCount.mockImplementationOnce(() => new Promise((r) => (resolveCount = r)));
    await user.click(bell(2));
    const menu = await screen.findByRole('region', { name: 'Notifications' });
    // Later requests (after the change) answer with everything read.
    list.mockResolvedValue({
      data: [ticketNote, queryNote, plainNote].map((n) => ({ ...n, isRead: true })),
      meta: { page: 1, limit: 10, total: 3, totalPages: 1 },
    });
    unreadCount.mockResolvedValue({ count: 0 });
    await user.click(within(menu).getByRole('button', { name: 'Mark all read' }));
    await waitFor(() => expect(bell(0)).toBeInTheDocument());
    // The stale replies (read before the change) arrive afterwards and are dropped.
    await act(async () => {
      resolveList({ data: [ticketNote, queryNote, plainNote], meta: { page: 1, limit: 10, total: 3, totalPages: 1 } });
      resolveCount({ count: 2 });
    });
    expect(await within(menu).findByText('Repeated complaint')).toBeInTheDocument();
    expect(within(menu).queryByText('(unread)')).not.toBeInTheDocument();
    expect(within(menu).queryByRole('button', { name: 'Mark all read' })).not.toBeInTheDocument();
    expect(bell(0)).toBeInTheDocument();
    // Fresh copies were requested after the change.
    expect(list).toHaveBeenCalledTimes(2);
    expect(unreadCount).toHaveBeenCalledTimes(3);
  });

  it('shows the empty state', async () => {
    const user = userEvent.setup();
    list.mockResolvedValue({ data: [], meta: { page: 1, limit: 10, total: 0, totalPages: 0 } });
    unreadCount.mockResolvedValue({ count: 0 });
    renderBell();
    await user.click(await waitFor(() => bell(0)));
    expect(await screen.findByText('No notifications yet.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Mark all read' })).not.toBeInTheDocument();
  });

  it('polls every 60 s and on window focus, and stops after a 401', async () => {
    vi.useFakeTimers();
    renderBell();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(unreadCount).toHaveBeenCalledTimes(1);
    unreadCount.mockResolvedValue({ count: 5 });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(unreadCount).toHaveBeenCalledTimes(2);
    expect(bell(5)).toBeInTheDocument();

    await act(async () => {
      fireEvent.focus(window);
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(unreadCount).toHaveBeenCalledTimes(3);

    unreadCount.mockRejectedValue(new ApiError(401, 'SESSION_EXPIRED', 'Session expired'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(unreadCount).toHaveBeenCalledTimes(4);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(180_000);
      fireEvent.focus(window);
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(unreadCount).toHaveBeenCalledTimes(4);
  });

  it('keeps polling after a network error', async () => {
    vi.useFakeTimers();
    unreadCount.mockRejectedValueOnce(new ApiError(0, 'NETWORK_ERROR', 'Cannot reach the server.'));
    renderBell();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(unreadCount).toHaveBeenCalledTimes(2);
    expect(bell(2)).toBeInTheDocument();
  });
});
