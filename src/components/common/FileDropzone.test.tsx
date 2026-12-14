import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FileDropzone, acceptLabel, acceptsFile } from './FileDropzone';

const png = () => new File(['x'], 'me.png', { type: 'image/png' });
const pdf = () => new File(['x'], 'doc.pdf', { type: 'application/pdf' });

describe('<FileDropzone>', () => {
  it('browsing: the field label names the real file input, so forms and tests can upload into it', async () => {
    const onFiles = vi.fn();
    render(<FileDropzone label="Photo" required accept="image/jpeg,image/png" variant="image" onFiles={onFiles} hint="JPG or PNG." />);
    await userEvent.upload(screen.getByLabelText('Photo'), png());
    expect(onFiles).toHaveBeenCalledWith([expect.objectContaining({ name: 'me.png' })]);
    expect(screen.getByText('Drag & drop a photo here')).toBeInTheDocument();
    expect(screen.getByText('JPG or PNG.')).toBeInTheDocument();
  });

  it('drag & drop: highlights while dragging, takes matching files and refuses the others', () => {
    const onFiles = vi.fn();
    render(<FileDropzone label="Photo" accept="image/jpeg,image/png" variant="image" onFiles={onFiles} />);
    const box = screen.getByRole('button', { name: 'Photo: drag and drop or browse' });
    fireEvent.dragEnter(box, { dataTransfer: { files: [] } });
    expect(box.className).toContain('border-brand-500');
    fireEvent.drop(box, { dataTransfer: { files: [pdf()] } });
    expect(onFiles).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('Only JPG, PNG files can be uploaded here.');
    fireEvent.drop(box, { dataTransfer: { files: [png()] } });
    expect(onFiles).toHaveBeenCalledWith([expect.objectContaining({ name: 'me.png' })]);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('single-file boxes take the first file; multiple boxes take all', () => {
    const one = vi.fn();
    const { unmount } = render(<FileDropzone label="Leaflet" onFiles={one} />);
    fireEvent.drop(screen.getByRole('button', { name: /Leaflet/ }), { dataTransfer: { files: [pdf(), png()] } });
    expect(one.mock.calls[0]![0]).toHaveLength(1);
    unmount();
    const many = vi.fn();
    render(<FileDropzone label="Attachments" multiple onFiles={many} />);
    fireEvent.drop(screen.getByRole('button', { name: /Attachments/ }), { dataTransfer: { files: [pdf(), png()] } });
    expect(many.mock.calls[0]![0]).toHaveLength(2);
  });

  it('shows the preview / file name with Remove, the uploading state, and ignores drops while busy or disabled', () => {
    const onFiles = vi.fn();
    const onRemove = vi.fn();
    const { rerender } = render(<FileDropzone label="Photo" variant="image" previewUrl="blob:x" onRemove={onRemove} onFiles={onFiles} />);
    expect(screen.getByAltText('Photo preview')).toHaveAttribute('src', 'blob:x');
    fireEvent.click(screen.getByRole('button', { name: 'Remove Photo' }));
    expect(onRemove).toHaveBeenCalled();
    rerender(<FileDropzone label="Leaflet" fileName="leaflet.pdf" onFiles={onFiles} />);
    expect(screen.getByText('leaflet.pdf')).toBeInTheDocument();
    rerender(<FileDropzone label="Leaflet" busy onFiles={onFiles} />);
    expect(screen.getByText('Uploading…')).toBeInTheDocument();
    fireEvent.drop(screen.getByRole('button', { name: /Leaflet/ }), { dataTransfer: { files: [pdf()] } });
    expect(onFiles).not.toHaveBeenCalled();
  });

  it('accept helpers', () => {
    expect(acceptsFile('.xlsx,.csv', new File(['x'], 'A.XLSX'))).toBe(true);
    expect(acceptsFile('image/*', png())).toBe(true);
    expect(acceptsFile('image/jpeg', png())).toBe(false);
    expect(acceptLabel('image/jpeg,image/png')).toBe('JPG, PNG');
    expect(acceptLabel('.pdf,.jpg,.jpeg')).toBe('PDF, JPG');
  });
});
