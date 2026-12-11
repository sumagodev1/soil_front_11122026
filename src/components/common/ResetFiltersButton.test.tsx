import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { LiveDeletedToggle, useLiveOrDeleted } from './LiveDeletedToggle';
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

function Harness({ allowed }: { allowed: boolean }) {
  const [view, setView] = useLiveOrDeleted(allowed);
  const location = useLocation();
  return (
    <>
      <LiveDeletedToggle value={view} onChange={setView} liveLabel="Menus" />
      <output>{`${view} ${location.search}`}</output>
    </>
  );
}

describe('useLiveOrDeleted', () => {
  it('switches with ?show=deleted and drops the old list filters', () => {
    render(
      <MemoryRouter initialEntries={['/permissions?tab=menus&search=x&page=2']}>
        <Harness allowed />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('tab', { name: /Deleted/ }));
    expect(screen.getByRole('status')).toHaveTextContent('deleted ?tab=menus&show=deleted');
    fireEvent.click(screen.getByRole('tab', { name: 'Menus' }));
    expect(screen.getByRole('status')).toHaveTextContent('live ?tab=menus');
  });

  it('never shows the deleted list without the delete permission', () => {
    render(
      <MemoryRouter initialEntries={['/permissions?show=deleted']}>
        <Harness allowed={false} />
      </MemoryRouter>,
    );
    expect(screen.getByRole('status')).toHaveTextContent(/^live/);
  });
});
