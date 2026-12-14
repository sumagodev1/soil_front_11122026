import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { ContentItem } from '@/api/content.api';

const meta = { page: 1, limit: 20, total: 1, totalPages: 1, hasNext: false, hasPrev: false };
const base: ContentItem = {
  id: 'v1',
  kind: 'FARMER_VIDEO',
  kindSlug: 'farmer-videos',
  status: 'DRAFT',
  title: { en: 'Why soil health matters' },
  body: {},
  videoKey: 'uploads/cv/a.mp4',
  durationSec: 300,
  thumbnailKey: 'uploads/ct/a.png',
  imageKeys: {},
  sequence: 1,
  isMandatory: true,
  minReadSeconds: null,
  readMinutes: null,
  language: null,
  audience: null,
  dueDate: null,
  tags: [],
  cropIds: [],
  productIds: [],
  relatedIds: [],
  isPinned: false,
  section: null,
  cropId: null,
  categoryId: null,
  stageId: null,
  linkScreen: null,
  linkParams: null,
  startDate: null,
  endDate: null,
  isLive: true,
  liveVersion: 1,
  requiredVersion: 1,
  hasChanges: true,
  reviewNote: null,
  bannerState: null,
  isOverdue: false,
  wordCount: 0,
  effectiveMinReadSeconds: null,
  publishedAt: null,
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
};
const detail = { ...base, createdBy: null, updatedBy: null, versions: [], audienceCount: null, audienceLabels: null };
const workflow = vi.fn();
const create = vi.fn();
const progress = vi.fn();
const move = vi.fn();
const forProfile = vi.fn();
const list = vi.fn(async (..._args: unknown[]) => ({ data: rows, meta }));
let rows: ContentItem[] = [base];
vi.mock('@/api/content.api', async (orig) => ({
  ...(await orig<typeof import('@/api/content.api')>()),
  contentApi: {
    list,
    get: vi.fn(async () => detail),
    workflow: (...a: unknown[]) => workflow(...a),
    create: (...a: unknown[]) => create(...a),
    progress: (...a: unknown[]) => progress(...a),
    move: (...a: unknown[]) => move(...a),
    forProfile: (...a: unknown[]) => forProfile(...a),
  },
}));
vi.mock('@/api/crops.api', async (orig) => ({
  ...(await orig<typeof import('@/api/crops.api')>()),
  cropsApi: { list: vi.fn(async () => [{ id: 'c1', name: 'Onion', isActive: true, stages: [] }]) },
}));
vi.mock('@/features/access/useCan', () => ({ useCan: () => ({ can: () => true, isSuperAdmin: true, scopeOf: () => 'ALL' }) }));
vi.mock('@/components/feedback/toast', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

const { FarmerEducationPage, KnowledgePage } = await import('./ContentPages');
const { EducationModal } = await import('./ContentDialogs');
const renderAt = (el: React.ReactNode, url = '/') =>
  render(<RouterProvider router={createMemoryRouter([{ path: '/', element: el }], { initialEntries: [url] })} />);

describe('Content pages', () => {
  beforeEach(() => {
    rows = [base];
    workflow.mockReset().mockResolvedValue({ ...detail, status: 'PUBLISHED', liveVersion: 2, hasChanges: false });
    create.mockReset().mockResolvedValue(detail);
    progress.mockReset().mockResolvedValue({
      published: true,
      requiredVersion: 1,
      summary: { total: 2, notStarted: 1, inProgress: 0, summaryNotePending: 0, completed: 1, overdue: 0 },
      items: [
        {
          userId: 'u1',
          profileId: 'f1',
          code: 'FRM-000001',
          name: 'Sita',
          mobile: '9876543210',
          status: 'COMPLETED',
          isOverdue: false,
          watchedPercent: 97,
          lastPositionSec: 300,
          sessions: 2,
          skips: 0,
          openedCount: 0,
          firstOpenedAt: null,
          maxScrollPercent: 0,
          timeSpentSec: 0,
          summaryNote: null,
          completedAt: '2026-12-02T00:00:00Z',
        },
      ],
      meta,
    });
  });

  it('shows a live item with unpublished changes; publishing it asks whether farmers must watch again', async () => {
    const user = userEvent.setup();
    renderAt(<FarmerEducationPage />);
    expect(await screen.findByText('Why soil health matters')).toBeInTheDocument();
    const table = screen.getByRole('table');
    expect(within(table).getByText('Live v1')).toBeInTheDocument();
    expect(within(table).getByText('Changes not published')).toBeInTheDocument();
    expect(within(table).getByText(/5:00 · Mandatory/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Actions for Why soil health matters' }));
    await user.click(await screen.findByRole('menuitem', { name: /Publish/ }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Publish' }));
    expect(within(dialog).getByText('Choose whether farmers must complete it again')).toBeInTheDocument();
    await user.selectOptions(within(dialog).getByLabelText('Farmers who completed the earlier version'), 'yes');
    await user.click(within(dialog).getByRole('button', { name: 'Publish' }));
    expect(workflow).toHaveBeenCalledWith('farmer-videos', 'v1', {
      action: 'publish',
      expectedUpdatedAt: base.updatedAt,
      requireRedo: true,
    });
  });

  it('shows progress with a summary', async () => {
    const user = userEvent.setup();
    renderAt(<FarmerEducationPage />);
    await user.click(await screen.findByRole('button', { name: 'Actions for Why soil health matters' }));
    await user.click(await screen.findByRole('menuitem', { name: /Progress/ }));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText('Sita')).toBeInTheDocument();
    expect(within(dialog).getByText('Must complete').nextSibling).toHaveTextContent('2');
    expect(within(dialog).getByText(/97% · at 5:00/)).toBeInTheDocument();
  });

  it('lists newest first; the Order column shows the app order, where an item moves one place through the server', async () => {
    rows = [base, { ...base, id: 'v2', title: { en: 'Second video' }, sequence: 2 }];
    move.mockReset().mockResolvedValue({ ids: ['v2', 'v1'] });
    const user = userEvent.setup();
    renderAt(<FarmerEducationPage />);
    await screen.findByText('Second video');
    expect(list).toHaveBeenLastCalledWith(
      'farmer-videos',
      expect.objectContaining({ sortBy: 'createdAt', sortOrder: 'desc' }),
      expect.anything(),
    );
    expect(screen.queryByRole('button', { name: 'Move Why soil health matters down' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^Order/ }));
    await user.click(await screen.findByRole('button', { name: 'Move Why soil health matters down' }));
    expect(move).toHaveBeenCalledWith('farmer-videos', 'v1', 'down');
  });

  it("shows one person's education with overdue items", async () => {
    forProfile.mockReset().mockResolvedValue({
      hasLogin: true,
      items: [
        {
          contentId: 'v1',
          kind: 'DIST_VIDEO',
          kindSlug: 'distributor-videos',
          title: { en: 'Selling basics' },
          dueDate: '2026-12-01',
          status: 'IN_PROGRESS',
          isOverdue: true,
          watchedPercent: 40,
          openedCount: 0,
          completedAt: null,
          summaryNote: null,
        },
        {
          contentId: 'a1',
          kind: 'DIST_ARTICLE',
          kindSlug: 'distributor-articles',
          title: { en: 'Pricing' },
          dueDate: null,
          status: 'COMPLETED',
          isOverdue: false,
          watchedPercent: 0,
          openedCount: 2,
          completedAt: '2026-12-02T00:00:00Z',
          summaryNote: null,
        },
      ],
    });
    render(<EducationModal app="distributor" profile={{ id: 'd1', name: 'Agro Traders' }} onClose={() => {}} />);
    const dialog = await screen.findByRole('dialog', { name: /Education: Agro Traders/ });
    expect(await within(dialog).findByText('Selling basics')).toBeInTheDocument();
    expect(within(dialog).getByText('Overdue')).toBeInTheDocument();
    expect(within(dialog).getByText('40% watched')).toBeInTheDocument();
    expect(within(dialog).getByText(/of/).textContent).toMatch(/1 of 2 completed, 1 overdue/);
    expect(forProfile).toHaveBeenCalledWith('distributor', 'd1');
  });

  it('creates an FAQ with tags, crop tags and pin', async () => {
    rows = [];
    const user = userEvent.setup();
    renderAt(<KnowledgePage />, '/?tab=faqs');
    await user.click(await screen.findByRole('button', { name: /New FAQ/ }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('Question (English)'), 'How often should I spray?');
    await user.type(within(dialog).getByLabelText('Answer (English)'), 'Every 15 days.');
    await user.type(within(dialog).getByLabelText(/Tags/), 'spray, timing');
    await user.click(await within(dialog).findByLabelText('Onion'));
    await user.click(within(dialog).getByRole('switch', { name: 'Pin to top' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save draft' }));
    expect(create).toHaveBeenCalledWith('faqs', {
      title: { en: 'How often should I spray?' },
      body: { en: 'Every 15 days.' },
      tags: ['spray', 'timing'],
      cropIds: ['c1'],
      isPinned: true,
    });
  });
});
