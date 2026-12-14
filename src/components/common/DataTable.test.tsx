import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { DataTable, type Column } from './DataTable';
import { Modal } from './Modal';
import { Pagination } from './Pagination';

interface Row {
  id: string;
  name: string;
  district: string;
}
const rows: Row[] = [
  { id: '1', name: 'Wagholi', district: 'Pune' },
  { id: '2', name: 'Versova', district: 'Mumbai' },
];
const onEdit = vi.fn();
const columns: Column<Row>[] = [
  { key: 'name', header: 'Village', cell: (r) => r.name },
  { key: 'district', header: 'District', cell: (r) => r.district },
  {
    key: 'actions',
    header: <span className="sr-only">Actions</span>,
    cell: (r) => (
      <button type="button" onClick={() => onEdit(r.id)}>
        Edit {r.name}
      </button>
    ),
  },
];

describe('<DataTable> row details', () => {
  it('a row click opens a Details popup with the data columns, not the buttons', () => {
    render(<DataTable columns={columns} rows={rows} rowKey={(r) => r.id} detailsTitle={(r) => `Village ${r.name}`} />);
    fireEvent.click(screen.getByText('Versova'));
    const dialog = screen.getByRole('dialog', { name: 'Village Versova' });
    expect(within(dialog).getByText('Village')).toBeInTheDocument();
    expect(within(dialog).getByText('Mumbai')).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: /Edit/ })).not.toBeInTheDocument();
    fireEvent.click(within(dialog).getAllByRole('button', { name: 'Close' })[0]!);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('a click on a row button does its own job only', () => {
    render(<DataTable columns={columns} rows={rows} rowKey={(r) => r.id} />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit Wagholi' }));
    expect(onEdit).toHaveBeenCalledWith('1');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it("keeps a page's own onRowClick, and is off for a table inside a popup or with rowDetails={false}", () => {
    const open = vi.fn();
    const { unmount } = render(<DataTable columns={columns} rows={rows} rowKey={(r) => r.id} onRowClick={open} />);
    fireEvent.click(screen.getByText('Wagholi'));
    expect(open).toHaveBeenCalledWith(rows[0]);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    unmount();

    render(
      <Modal open onClose={() => undefined} title="Outer">
        <DataTable columns={columns} rows={rows} rowKey={(r) => r.id} />
      </Modal>,
    );
    fireEvent.click(screen.getByText('Wagholi'));
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
  });

  it('onRowClick={undefined} (e.g. no view permission) means rows do not open at all', () => {
    render(<DataTable columns={columns} rows={rows} rowKey={(r) => r.id} onRowClick={undefined} />);
    fireEvent.click(screen.getByText('Wagholi'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('rowDetails={false} turns it off', () => {
    render(<DataTable columns={columns} rows={rows} rowKey={(r) => r.id} rowDetails={false} />);
    fireEvent.click(screen.getByText('Wagholi'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('numbers the rows, continuing from the page shown in the Pagination footer', () => {
    const meta = { page: 3, limit: 20, total: 42, totalPages: 3 };
    render(
      <DataTable columns={columns} rows={rows} rowKey={(r) => r.id} footer={<Pagination meta={meta} onPageChange={() => undefined} />} />,
    );
    expect(screen.getAllByRole('columnheader')[0]).toHaveTextContent('Sr. No.');
    expect(within(screen.getByText('Wagholi').closest('tr')!).getAllByRole('cell')[0]).toHaveTextContent('41');
    expect(within(screen.getByText('Versova').closest('tr')!).getAllByRole('cell')[0]).toHaveTextContent('42');
  });

  it('shows a hidden button-column header as the visible text "Action", after "Sr. No."', () => {
    render(<DataTable columns={columns} rows={rows} rowKey={(r) => r.id} />);
    expect(screen.getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Sr. No.', 'Village', 'District', 'Action']);
  });

  it('serial={false} hides the column', () => {
    render(<DataTable columns={columns} rows={rows} rowKey={(r) => r.id} serial={false} />);
    expect(screen.queryByRole('columnheader', { name: 'Sr. No.' })).not.toBeInTheDocument();
  });
});
