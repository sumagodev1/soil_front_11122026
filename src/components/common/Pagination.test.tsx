import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Pagination, pageList } from './Pagination';

describe('pageList', () => {
  it('lists every page when there are few', () => {
    expect(pageList(1, 5)).toEqual([1, 2, 3, 4, 5]);
  });
  it('collapses long ranges around the current page', () => {
    expect(pageList(6, 20)).toEqual([1, '…', 5, 6, 7, '…', 20]);
    expect(pageList(1, 20)).toEqual([1, 2, '…', 20]);
    expect(pageList(20, 20)).toEqual([1, '…', 19, 20]);
  });
});

describe('<Pagination>', () => {
  it('shows the range, marks the current page and changes page and size', async () => {
    const onPage = vi.fn();
    const onLimit = vi.fn();
    render(<Pagination meta={{ page: 2, limit: 10, total: 35, totalPages: 4 }} onPageChange={onPage} onLimitChange={onLimit} />);
    expect(screen.getByText('11–20 of 35')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '2' })).toHaveAttribute('aria-current', 'page');

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Next page' }));
    await user.click(screen.getByRole('button', { name: '4' }));
    expect(onPage.mock.calls).toEqual([[3], [4]]);
    await user.selectOptions(screen.getByLabelText('Rows per page'), '50');
    expect(onLimit).toHaveBeenCalledWith(50);
  });

  it('disables previous on the first page and next on the last', () => {
    render(<Pagination meta={{ page: 1, limit: 10, total: 0, totalPages: 1 }} onPageChange={() => {}} />);
    expect(screen.getByText('0–0 of 0')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Previous page' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Next page' })).toBeDisabled();
  });
});
