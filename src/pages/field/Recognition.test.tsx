import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { ApiError } from '@/api/errors';
import type { Recognition, RecognitionDetail, RecognitionOfficer, RecognitionPreview } from '@/api/officerOps.api';
import { chooseValue, optionLabels } from '@/test/select';

const meta = { page: 1, limit: 20, total: 1, totalPages: 1 };
const officerRef = {
  id: 'of1',
  code: 'OFF-000001',
  name: 'Asha Patil',
  designation: { id: 'des1', name: 'Field Officer' },
  status: 'ACTIVE' as const,
};
const row: Recognition = {
  id: 'rc1',
  category: 'EMPLOYEE_OF_THE_MONTH',
  officer: officerRef,
  period: 'November 2026',
  title: 'Outstanding field work',
  recipientsMode: 'ALL',
  recipientCount: 25,
  readCount: 12,
  sentAt: '2026-12-01T05:00:00.000Z',
  sentBy: { id: 'u1', name: 'Super Admin' },
};
const announcement = {
  category: 'EMPLOYEE_OF_THE_MONTH' as const,
  title: 'Outstanding field work',
  message: 'Asha visited 120 farmers this month.',
  recognisedEmployee: { id: 'of1', name: 'Asha Patil', photoKey: null, position: 'Field Officer' },
  period: 'November 2026',
  rewardDetails: 'Gift voucher',
  sentAt: '2026-12-01T05:00:00.000Z',
  sentBy: 'SCT Admin',
};
const detail: RecognitionDetail = {
  ...row,
  message: announcement.message,
  rewardDetails: 'Gift voucher',
  announcement,
  recipients: [
    { officer: officerRef, hasLogin: true, readAt: '2026-12-01T06:00:00.000Z' },
    { officer: { ...officerRef, id: 'of2', code: 'OFF-000002', name: 'Vikas Shinde' }, hasLogin: false, readAt: null },
  ],
};
const recOfficers: RecognitionOfficer[] = [
  {
    id: 'of1',
    code: 'OFF-000001',
    name: 'Asha Patil',
    photoKey: null,
    designation: { id: 'des1', name: 'Field Officer' },
    districts: [{ id: 'd1', name: 'Pune' }],
    hasLogin: true,
  },
  {
    id: 'of2',
    code: 'OFF-000002',
    name: 'Vikas Shinde',
    photoKey: null,
    designation: null,
    districts: [{ id: 'd2', name: 'Satara' }],
    hasLogin: false,
  },
  {
    id: 'of3',
    code: 'OFF-000003',
    name: 'Meena Kale',
    photoKey: null,
    designation: null,
    districts: [{ id: 'd1', name: 'Pune' }],
    hasLogin: true,
  },
];
const previewResult: RecognitionPreview = {
  announcement: { ...announcement, sentAt: null },
  recipientCount: 2,
  reachable: 1,
  withoutLogin: 1,
};

const list = vi.fn();
const officers = vi.fn();
const preview = vi.fn();
const send = vi.fn();
const get = vi.fn();
vi.mock('@/api/officerOps.api', async (orig) => ({
  ...(await orig<typeof import('@/api/officerOps.api')>()),
  recognitionsApi: {
    officers: (...a: unknown[]) => officers(...a),
    list: (...a: unknown[]) => list(...a),
    preview: (...a: unknown[]) => preview(...a),
    send: (...a: unknown[]) => send(...a),
    get: (...a: unknown[]) => get(...a),
  },
}));
vi.mock('@/api/notifications.api', async (orig) => ({
  ...(await orig<typeof import('@/api/notifications.api')>()),
  filesApi: { url: vi.fn().mockResolvedValue('https://files.test/x'), open: vi.fn().mockResolvedValue(undefined) },
}));
let perms: string[] | 'all' = 'all';
vi.mock('@/features/access/useCan', () => ({
  useCan: () => ({
    can: (k: string) => perms === 'all' || perms.includes(k),
    isSuperAdmin: perms === 'all',
    scopeOf: () => 'ALL',
  }),
}));
const toastSuccess = vi.fn();
const toastError = vi.fn();
vi.mock('@/components/feedback/toast', () => ({
  toast: { success: (...a: unknown[]) => toastSuccess(...a), error: (...a: unknown[]) => toastError(...a), info: vi.fn() },
}));

const { RecognitionPage } = await import('./RecognitionPage');

function renderAt(url = '/field/recognition') {
  const router = createMemoryRouter([{ path: '/field/recognition', element: <RecognitionPage /> }], { initialEntries: [url] });
  render(<RouterProvider router={router} />);
  return router;
}
const lastQuery = () => list.mock.calls.at(-1)![0] as Record<string, unknown>;

async function fillForm(user: ReturnType<typeof userEvent.setup>, dialog: HTMLElement) {
  await waitFor(() =>
    expect(optionLabels(within(dialog).getByLabelText('Recognised officer'))).toEqual(
      expect.arrayContaining([expect.stringMatching(/Asha Patil/)]),
    ),
  );
  chooseValue(within(dialog).getByLabelText('Recognised officer'), 'of1');
  await user.type(within(dialog).getByLabelText('Period'), 'November 2026');
  await user.type(within(dialog).getByLabelText('Title'), 'Outstanding field work');
  await user.type(within(dialog).getByLabelText('Message'), 'Asha visited 120 farmers this month.');
  await user.type(within(dialog).getByLabelText('Reward details (optional)'), 'Gift voucher');
}

beforeEach(() => {
  perms = 'all';
  list.mockReset().mockResolvedValue({ data: [row], meta });
  officers.mockReset().mockResolvedValue(recOfficers);
  preview.mockReset().mockResolvedValue(previewResult);
  send.mockReset().mockResolvedValue({ ...detail, id: 'rc9' });
  get.mockReset().mockResolvedValue(detail);
  toastSuccess.mockReset();
  toastError.mockReset();
});

describe('<RecognitionPage>', () => {
  it('lists the history with category, officer, period, recipients and read count; filters go to the server', async () => {
    const user = userEvent.setup();
    const router = renderAt();
    const tr = (await screen.findByText('Outstanding field work')).closest('tr')!;
    expect(within(tr).getByText('Employee of the Month')).toBeInTheDocument();
    expect(within(tr).getByText('Asha Patil')).toBeInTheDocument();
    expect(within(tr).getByText('November 2026')).toBeInTheDocument();
    expect(within(tr).getByText('All active')).toBeInTheDocument();
    expect(within(tr).getByText('12 / 25')).toBeInTheDocument();
    expect(within(tr).getByText('Super Admin')).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Category'), 'EMPLOYEE_OF_THE_YEAR');
    await waitFor(() =>
      expect(optionLabels(screen.getByLabelText('Recognised officer'))).toEqual(
        expect.arrayContaining([expect.stringMatching(/Meena Kale/)]),
      ),
    );
    chooseValue(screen.getByLabelText('Recognised officer'), 'of3');
    fireEvent.change(screen.getByLabelText(/Sent from/), { target: { value: '2026-11-01' } });
    await waitFor(() => expect(lastQuery()).toMatchObject({ category: 'EMPLOYEE_OF_THE_YEAR', officerId: 'of3', from: '2026-11-01' }));
    expect(router.state.location.search).toContain('category=EMPLOYEE_OF_THE_YEAR');
  });

  it('list permission only: no Send Recognition and no Open', async () => {
    perms = ['recognitions:list'];
    renderAt();
    await screen.findByText('Outstanding field work');
    expect(screen.queryByRole('button', { name: /Send Recognition/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Open recognition/ })).not.toBeInTheDocument();
  });

  it('?open= shows the announcement, recipients and who read it', async () => {
    const user = userEvent.setup();
    const router = renderAt('/field/recognition?open=rc1');
    const dialog = await screen.findByRole('dialog', { name: 'Outstanding field work' });
    expect(get).toHaveBeenCalledWith('rc1');
    const card = within(dialog).getByRole('article', { name: 'Announcement' });
    expect(within(card).getByText('Asha visited 120 farmers this month.')).toBeInTheDocument();
    expect(within(card).getByText('Gift voucher')).toBeInTheDocument();
    expect(within(dialog).getByText('12 of 25')).toBeInTheDocument();
    const recipients = within(dialog).getByRole('list', { name: 'Recipients' });
    expect(within(recipients).getByText(/^Read /)).toBeInTheDocument();
    expect(within(recipients).getByText('Not read')).toBeInTheDocument();
    expect(within(recipients).getByText('No app login')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Done' }));
    expect(router.state.location.search).toBe('');
  });

  it('?open= without view: a toast and the parameter is removed', async () => {
    perms = ['recognitions:list'];
    const router = renderAt('/field/recognition?open=rc1');
    await waitFor(() => expect(toastError).toHaveBeenCalledWith('You do not have access to this recognition'));
    expect(router.state.location.search).toBe('');
    expect(get).not.toHaveBeenCalled();
  });
});

describe('Send Recognition', () => {
  it('validates, previews (nothing sent), then sends after the confirmation and opens the sent recognition', async () => {
    const user = userEvent.setup();
    renderAt();
    await screen.findByText('Outstanding field work');
    await user.click(screen.getByRole('button', { name: /Send Recognition/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Send Recognition' });
    await user.click(within(dialog).getByRole('button', { name: 'Preview' }));
    expect(within(dialog).getByText('Choose the officer to recognise.')).toBeInTheDocument();
    expect(within(dialog).getByText('Title is required.')).toBeInTheDocument();
    expect(preview).not.toHaveBeenCalled();

    await fillForm(user, dialog);
    await user.click(within(dialog).getByRole('radio', { name: 'Selected officers' }));
    await user.click(within(dialog).getByRole('button', { name: 'Preview' }));
    expect(within(dialog).getByText('Choose at least one officer.')).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText('Filter officers'), 'pune');
    expect(within(dialog).queryByLabelText(/Vikas Shinde/)).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Select shown' }));
    expect(within(dialog).getByText(/2 selected/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Preview' }));

    const expected = {
      category: 'EMPLOYEE_OF_THE_MONTH',
      officerId: 'of1',
      period: 'November 2026',
      title: 'Outstanding field work',
      message: 'Asha visited 120 farmers this month.',
      rewardDetails: 'Gift voucher',
      recipients: { mode: 'SELECTED', officerIds: ['of1', 'of3'] },
    };
    await waitFor(() => expect(preview).toHaveBeenCalledWith(expected));
    const previewDialog = await screen.findByRole('dialog', { name: 'Preview recognition' });
    expect(within(previewDialog).getByRole('article', { name: 'Announcement' })).toHaveTextContent('Not sent yet');
    expect(within(previewDialog).getByText(/1 with an app login get the notification; 1 without a login/)).toBeInTheDocument();
    expect(send).not.toHaveBeenCalled();

    await user.click(within(previewDialog).getByRole('button', { name: 'Send' }));
    const confirm = await screen.findByRole('dialog', { name: 'Send recognition?' });
    expect(confirm).toHaveTextContent('2 officer(s)');
    await user.click(within(confirm).getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(send).toHaveBeenCalledWith(expected));
    expect(toastSuccess).toHaveBeenCalledWith('Recognition sent.');
    // The list reloads and the sent recognition opens.
    await waitFor(() => expect(get).toHaveBeenCalledWith('rc9'));
    expect(list).toHaveBeenCalledTimes(2);
  });

  it('all active officers; Back to edit keeps the form; a server field error on send returns to the form', async () => {
    send.mockRejectedValueOnce(
      new ApiError(422, 'VALIDATION_ERROR', 'Validation failed', [{ field: 'body.officerId', message: 'Choose an active officer.' }]),
    );
    const user = userEvent.setup();
    renderAt();
    await screen.findByText('Outstanding field work');
    await user.click(screen.getByRole('button', { name: /Send Recognition/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Send Recognition' });
    await user.selectOptions(within(dialog).getByLabelText('Category'), 'EMPLOYEE_OF_THE_QUARTER');
    await fillForm(user, dialog);
    await user.click(within(dialog).getByRole('button', { name: 'Preview' }));
    await waitFor(() =>
      expect(preview).toHaveBeenCalledWith(expect.objectContaining({ category: 'EMPLOYEE_OF_THE_QUARTER', recipients: { mode: 'ALL' } })),
    );
    const previewDialog = await screen.findByRole('dialog', { name: 'Preview recognition' });
    await user.click(within(previewDialog).getByRole('button', { name: 'Back to edit' }));
    const form = await screen.findByRole('dialog', { name: 'Send Recognition' });
    expect(within(form).getByLabelText('Title')).toHaveValue('Outstanding field work');
    await user.click(within(form).getByRole('button', { name: 'Preview' }));
    await user.click(within(await screen.findByRole('dialog', { name: 'Preview recognition' })).getByRole('button', { name: 'Send' }));
    await user.click(within(await screen.findByRole('dialog', { name: 'Send recognition?' })).getByRole('button', { name: 'Send' }));
    const back = await screen.findByRole('dialog', { name: 'Send Recognition' });
    expect(within(back).getByText('Choose an active officer.')).toBeInTheDocument();
    expect(toastSuccess).not.toHaveBeenCalled();
  });

  it('a server error that is not about a field stays in the confirmation', async () => {
    send.mockRejectedValueOnce(new ApiError(500, 'INTERNAL', 'Something went wrong'));
    const user = userEvent.setup();
    renderAt();
    await screen.findByText('Outstanding field work');
    await user.click(screen.getByRole('button', { name: /Send Recognition/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Send Recognition' });
    await fillForm(user, dialog);
    await user.click(within(dialog).getByRole('button', { name: 'Preview' }));
    await user.click(within(await screen.findByRole('dialog', { name: 'Preview recognition' })).getByRole('button', { name: 'Send' }));
    const confirm = await screen.findByRole('dialog', { name: 'Send recognition?' });
    await user.click(within(confirm).getByRole('button', { name: 'Send' }));
    expect(await within(confirm).findByText('Something went wrong')).toBeInTheDocument();
  });
});
