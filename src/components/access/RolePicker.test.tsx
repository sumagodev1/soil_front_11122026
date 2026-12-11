import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Role } from '@/api/roles.api';
import { RolePicker } from './RolePicker';

const role = (id: string, name: string, over: Partial<Role> = {}): Role => ({
  id,
  name,
  code: name.toUpperCase().replace(/ /g, '_'),
  description: null,
  isActive: true,
  isSystem: false,
  createdAt: '',
  updatedAt: '',
  deletedAt: null,
  userCount: 0,
  permissionCount: 0,
  ...over,
});

const ROLES = [
  role('sa', 'Super Admin', { code: 'SUPER_ADMIN', isSystem: true }),
  role('ad', 'Admin', { isSystem: true }),
  role('vw', 'Viewer', { isSystem: true }),
  role('fm', 'Field Manager', { isActive: false, description: 'Runs the field teams' }),
];

function Harness({ initial = [] as string[], superAdmin = false }) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <RolePicker roles={ROLES} value={value} onChange={setValue} actorIsSuperAdmin={superAdmin} />
      <output data-testid="value">{value.join(',')}</output>
    </>
  );
}

describe('<RolePicker> dropdown', () => {
  it('opens a list, picks roles by click and shows them as removable chips', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const box = screen.getByRole('combobox', { name: 'Roles' });
    expect(box).toHaveAttribute('aria-expanded', 'false');

    await user.click(box);
    const list = screen.getByRole('listbox');
    await user.click(within(list).getByRole('option', { name: /Viewer/ }));
    await user.click(within(list).getByRole('option', { name: /^Admin/ }));
    expect(screen.getByTestId('value').textContent).toBe('vw,ad');
    expect(within(list).getByRole('option', { name: /Viewer/ })).toHaveAttribute('aria-selected', 'true');

    await user.click(screen.getByRole('button', { name: 'Remove Viewer' }));
    expect(screen.getByTestId('value').textContent).toBe('ad');
  });

  it('filters by search and picks with the keyboard; Esc closes', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const box = screen.getByRole('combobox', { name: 'Roles' });
    await user.click(box);
    await user.type(box, 'field');
    const options = within(screen.getByRole('listbox')).getAllByRole('option');
    expect(options).toHaveLength(1);
    expect(options[0]).toHaveTextContent('inactive');
    await user.keyboard('{Enter}');
    expect(screen.getByTestId('value').textContent).toBe('fm');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('Backspace in an empty search removes the last chip', async () => {
    const user = userEvent.setup();
    render(<Harness initial={['ad', 'vw']} />);
    await user.click(screen.getByRole('combobox', { name: 'Roles' }));
    await user.keyboard('{Backspace}');
    expect(screen.getByTestId('value').textContent).toBe('ad');
  });

  it('only a Super Admin can assign or remove the Super Admin role', async () => {
    const user = userEvent.setup();
    const { unmount } = render(<Harness initial={['sa']} />);
    expect(screen.queryByRole('button', { name: 'Remove Super Admin' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('combobox', { name: 'Roles' }));
    const locked = within(screen.getByRole('listbox')).getByRole('option', { name: /Super Admin/ });
    expect(locked).toHaveAttribute('aria-disabled', 'true');
    await user.click(locked);
    expect(screen.getByTestId('value').textContent).toBe('sa');
    unmount();

    render(<Harness initial={['sa']} superAdmin />);
    await user.click(screen.getByRole('button', { name: 'Remove Super Admin' }));
    expect(screen.getByTestId('value').textContent).toBe('');
  });
});
