import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const get = vi.fn();
vi.mock('./client', () => ({ http: { get: (...a: unknown[]) => get(...a) }, api: { get: vi.fn(), post: vi.fn() } }));

import { exportFileName, invoicesApi, ordersApi, paymentsApi } from './commerce.api';

describe('export file names', () => {
  let names: string[];
  beforeEach(() => {
    names = [];
    get.mockReset();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      names.push(this.download);
    });
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    vi.useFakeTimers({ toFake: ['Date'] });
    // 2026-12-10 20:00 UTC = 2026-12-11 01:30 IST
    vi.setSystemTime(new Date('2026-12-10T20:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('builds <base>-YYYYMMDD.ext with the IST date', () => {
    expect(exportFileName('orders', 'csv', new Date('2026-12-10T20:00:00Z'))).toBe('orders-20261211.csv');
    expect(exportFileName('payments', 'xlsx', new Date('2026-01-05T06:00:00Z'))).toBe('payments-20260105.xlsx');
  });

  it('uses the server file name when Content-Disposition is readable', async () => {
    get.mockResolvedValue({ data: new Blob(['a']), headers: { 'content-disposition': 'attachment; filename="orders-20261209.csv"' } });
    await ordersApi.export({}, 'csv');
    expect(names).toEqual(['orders-20261209.csv']);
  });

  it('falls back to a dated name when the header is not exposed (cross-origin API)', async () => {
    get.mockResolvedValue({ data: new Blob(['a']), headers: {} });
    await ordersApi.export({ tab: 'company' }, 'xlsx');
    await invoicesApi.export({ type: 'FSI' }, 'csv');
    await paymentsApi.export({}, 'csv');
    expect(names).toEqual(['orders-20261211.xlsx', 'invoices-fsi-20261211.csv', 'payments-20261211.csv']);
  });
});
