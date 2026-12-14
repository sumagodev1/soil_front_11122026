import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ResetFiltersButton } from './ResetFiltersButton';

describe('ResetFiltersButton', () => {
  it('is disabled with nothing to clear and clears when active', () => {
    const onClick = vi.fn();
    const { rerender } = render(<ResetFiltersButton active={false} onClick={onClick} />);
    expect(screen.getByRole('button', { name: 'Clear filters' })).toBeDisabled();
    rerender(<ResetFiltersButton active onClick={onClick} />);
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(onClick).toHaveBeenCalledOnce();
  });
});
