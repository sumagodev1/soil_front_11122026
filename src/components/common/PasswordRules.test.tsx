import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { PasswordRules } from './PasswordRules';

describe('<PasswordRules>', () => {
  it('announces which rules are met', () => {
    render(<PasswordRules value="abcdefgh" />);
    const list = screen.getByRole('list', { name: 'Password rules' });
    const items = within(list)
      .getAllByRole('listitem')
      .map((li) => li.textContent);
    expect(items).toEqual([
      '8–128 characters (met)',
      'A lower-case letter (met)',
      'An upper-case letter (not met)',
      'A number (not met)',
      'A symbol (not met)',
    ]);
  });
});
