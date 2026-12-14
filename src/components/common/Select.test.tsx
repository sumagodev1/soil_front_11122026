import { useState } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Modal } from './Modal';
import { SEARCH_MIN, Select } from './Select';

const districts = Array.from({ length: 14 }, (_, i) => ({ value: `d${i}`, label: `District ${i}` })).concat([
  { value: 'pune', label: 'Pune' },
  { value: 'nagpur', label: 'Nagpur' },
]);

function Harness({ onChange }: { onChange?: (v: string) => void }) {
  const [v, setV] = useState('');
  return (
    <>
      <Select
        label="District"
        placeholder="Select District"
        options={districts}
        value={v}
        onChange={(e) => {
          setV(e.target.value);
          onChange?.(e.target.value);
        }}
      />
      <output>{v}</output>
    </>
  );
}

describe('Select', () => {
  it('stays a native dropdown for short lists', () => {
    render(<Select label="Status" options={[{ value: 'A', label: 'Active' }]} value="A" onChange={() => {}} />);
    expect(screen.getByLabelText('Status').tagName).toBe('SELECT');
  });

  it(`long lists (more than ${SEARCH_MIN}) get a search box; picking calls onChange with target.value`, () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    const field = screen.getByRole('combobox', { name: 'District' });
    expect(field).toHaveTextContent('Select District');

    fireEvent.click(field);
    const search = screen.getByRole('textbox', { name: 'Search District' });
    expect(search).toHaveFocus();
    expect(within(screen.getByRole('listbox')).getAllByRole('option')).toHaveLength(districts.length + 1);

    fireEvent.change(search, { target: { value: 'pun' } });
    const shown = within(screen.getByRole('listbox')).getAllByRole('option');
    expect(shown.map((o) => o.textContent)).toEqual(['Pune']);
    fireEvent.click(shown[0]!);

    expect(onChange).toHaveBeenCalledWith('pune');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(screen.getByRole('combobox', { name: 'District' })).toHaveTextContent('Pune');
    expect(screen.getByRole('combobox', { name: 'District' })).toHaveFocus();
  });

  it('keyboard: type to search, arrows to move, Enter to pick; no matches message', () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    const field = screen.getByRole('combobox', { name: 'District' });
    fireEvent.keyDown(field, { key: 'n' });
    const search = screen.getByRole('textbox', { name: 'Search District' });
    expect(search).toHaveValue('n');
    fireEvent.change(search, { target: { value: 'zzz' } });
    expect(screen.getByText('No matches')).toBeInTheDocument();
    fireEvent.change(search, { target: { value: 'district 1' } });
    fireEvent.keyDown(search, { key: 'ArrowDown' });
    fireEvent.keyDown(search, { key: 'Enter' });
    expect(onChange).toHaveBeenCalledWith('d10');
  });

  it('Escape closes only the list, not the dialog around it', () => {
    const onClose = vi.fn();
    render(
      <Modal open title="Add location" onClose={onClose}>
        <Harness />
      </Modal>,
    );
    fireEvent.click(screen.getByRole('combobox', { name: 'District' }));
    fireEvent.keyDown(screen.getByRole('textbox', { name: 'Search District' }), { key: 'Escape' });
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('searchable={false} forces the native dropdown; disabled does not open', () => {
    const { rerender } = render(<Select label="Big" options={districts} searchable={false} value="" onChange={() => {}} />);
    expect(screen.getByLabelText('Big').tagName).toBe('SELECT');
    rerender(<Select label="Big" options={districts} value="" disabled onChange={() => {}} />);
    fireEvent.click(screen.getByRole('combobox', { name: 'Big' }));
    expect(screen.queryByRole('listbox')).toBeNull();
  });
});
