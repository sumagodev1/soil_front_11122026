import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { Pencil } from 'lucide-react';
import { RowActions } from './RowActions';

describe('<RowActions>', () => {
  it('renders one named icon button per visible action in a labelled group, with no menu', () => {
    const edit = vi.fn();
    render(
      <RowActions
        label="Actions for Wagholi"
        actions={[
          { label: 'Edit', icon: Pencil, onClick: edit },
          { label: 'Delete', danger: true, disabled: true, hint: 'In use', onClick: () => undefined },
          { label: 'Restore', hidden: true, onClick: () => undefined },
        ]}
      />,
    );
    const group = screen.getByRole('group', { name: 'Actions for Wagholi' });
    expect(
      within(group)
        .getAllByRole('button')
        .map((b) => b.getAttribute('aria-label')),
    ).toEqual(['Edit', 'Delete']);
    expect(screen.queryByRole('menuitem')).not.toBeInTheDocument();
    fireEvent.click(within(group).getByRole('button', { name: 'Edit' }));
    expect(edit).toHaveBeenCalledTimes(1);
    const del = within(group).getByRole('button', { name: 'Delete' });
    expect(del).toBeDisabled();
    expect(del).toHaveAccessibleDescription('Delete — In use');
  });

  it('renders nothing when every action is hidden', () => {
    render(<RowActions label="Actions for Wagholi" actions={[{ label: 'Edit', hidden: true, onClick: () => undefined }]} />);
    expect(screen.queryByRole('group', { name: 'Actions for Wagholi' })).not.toBeInTheDocument();
  });
});
