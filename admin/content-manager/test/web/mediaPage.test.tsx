// @vitest-environment jsdom
import { screen, waitFor, fireEvent } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import '@testing-library/jest-dom/vitest';
import { describe, test, expect, vi, beforeEach } from 'vitest';
import { renderWithRouter, mockApi } from './harness.tsx';
import { MediaPage } from '@web/app/routes/MediaPage.tsx';

const sampleMedia = {
  items: [
    {
      path: 'web/a.webp',
      name: 'a.webp',
      size: 12000,
      ext: '.webp',
      status: 'active',
      productName: 'Café',
    },
    { path: 'web/b.png', name: 'b.png', size: 8000, ext: '.png', status: 'orphan' },
    { path: 'web/c.avif', name: 'c.avif', size: 4000, ext: '.avif', status: 'generated' },
    { path: 'web/d.jpg', name: 'd.jpg', size: 0, ext: '.jpg', status: 'missing' },
  ],
  summary: { total: 4, active: 1, orphans: 1, generated: 1, staged: 0, missing: 1 },
  intents: [
    {
      id: 'int-1',
      type: 'avif',
      status: 'pending',
      progress: 0,
      target_path: 'assets/images/web/a.avif',
      errors: [],
    },
    {
      id: 'int-2',
      type: 'variant',
      status: 'succeeded',
      progress: 100,
      target_path: 'assets/images/web/b.webp',
      errors: [],
    },
    {
      id: 'int-3',
      type: 'avif',
      status: 'running',
      progress: 40,
      target_path: 'assets/images/web/c.avif',
      errors: [],
    },
  ],
};

beforeEach(() => {
  vi.clearAllMocks();
  mockApi.getMedia.mockResolvedValue(sampleMedia);
  mockApi.getCategories.mockResolvedValue({
    categories: [{ key: 'Bebidas', slug: 'bebidas' }],
  });
  mockApi.getProducts.mockResolvedValue({
    items: [{ id: 'p-1', name: 'Café' }],
    total: 1,
    page: 1,
    limit: 50,
  });
  mockApi.uploadMedia.mockResolvedValue(
    new Response(
      JSON.stringify({
        staged_file: 'hash.png',
        sha256: 'hash',
        size: 4096,
        content_type: 'image/png',
      }),
      { status: 201, headers: { 'Content-Type': 'application/json' } }
    )
  );
  mockApi.createIntent.mockResolvedValue({ id: 'int-new', type: 'avif', status: 'pending' });
  mockApi.runIntent.mockResolvedValue({ status: 'started', intent_id: 'int-1' });
  mockApi.applyIntent.mockResolvedValue({ status: 'applied', intent_id: 'int-2', promoted: 1 });
  mockApi.cancelIntent.mockResolvedValue({ status: 'cancelled', intent_id: 'int-3' });
  mockApi.discardIntent.mockResolvedValue({ status: 'discarded', intent_id: 'int-1' });
  mockApi.batchIntents.mockResolvedValue({
    applied: 2,
    skipped: [{ id: 'int-3', reason: 'running' }],
  });
});

describe('MediaPage (component)', () => {
  test('renders summary KPI cards and filters inventory by status', async () => {
    const user = userEvent.setup();
    renderWithRouter(<MediaPage />);

    expect(await screen.findByText(/Medios y derivados \(4 archivos\)/)).toBeInTheDocument();
    expect(screen.getByText('Inventario (4)')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Huérfanos/i }));
    expect(screen.getByText('Inventario (1)')).toBeInTheDocument();

    // Clicking active filter again resets to all
    await user.click(screen.getByRole('button', { name: /Huérfanos/i }));
    expect(screen.getByText('Inventario (4)')).toBeInTheDocument();
  });

  test('validates missing fields before creating raster intent, then uploads and creates intent', async () => {
    const user = userEvent.setup();
    const { container } = renderWithRouter(<MediaPage />);
    await screen.findByText('Inventario (4)');

    // Creating without upload/product shows error
    await user.click(screen.getByRole('button', { name: /Crear intent/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Sube un archivo/i);

    // Upload a file via hidden file input
    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    const pngFile = new File([new Uint8Array([137, 80, 78, 71])], 'foto.png', {
      type: 'image/png',
    });
    fireEvent.change(fileInput, { target: { files: [pngFile] } });

    expect(await screen.findByRole('status')).toHaveTextContent(/foto\.png inspeccionado/i);

    await user.selectOptions(screen.getByLabelText('Producto destino'), 'p-1');
    await user.selectOptions(screen.getByLabelText('Tipo de derivado'), 'variant');
    await user.click(screen.getByRole('button', { name: /Crear intent/i }));

    await waitFor(() => {
      expect(mockApi.createIntent).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'variant',
          staged_file: 'hash.png',
          target_path: 'assets/images/foto.png',
          product_id: 'p-1',
        })
      );
    });
  });

  test('creates category OG and OG-delete intents', async () => {
    const user = userEvent.setup();
    renderWithRouter(<MediaPage />);
    await screen.findByText('Inventario (4)');

    await user.selectOptions(screen.getByLabelText('Categoría OG'), 'bebidas');
    await user.click(screen.getByRole('button', { name: 'Generar OG' }));
    await waitFor(() => {
      expect(mockApi.createIntent).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'og',
          category_slug: 'bebidas',
          target_path: 'assets/images/og/categories/bebidas.png',
        })
      );
    });

    await user.click(screen.getByRole('button', { name: 'Eliminar OG' }));
    await waitFor(() => {
      expect(mockApi.createIntent).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'og-delete', category_slug: 'bebidas' })
      );
    });
  });

  test('runs, cancels, applies, discards, and batch-executes intents', async () => {
    const user = userEvent.setup();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    mockApi.getMedia.mockResolvedValueOnce(sampleMedia).mockResolvedValue({
      ...sampleMedia,
      intents: sampleMedia.intents.map((i) =>
        i.id === 'int-1' ? { ...i, status: 'succeeded', progress: 100 } : i
      ),
    });

    renderWithRouter(<MediaPage />);
    await screen.findByText('int-1');

    await user.click(screen.getByRole('button', { name: 'Ejecutar' }));
    await waitFor(() => expect(mockApi.runIntent).toHaveBeenCalledWith('int-1'));

    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(mockApi.cancelIntent).toHaveBeenCalledWith('int-3'));

    const applyBtns = screen.getAllByRole('button', { name: 'Aplicar' });
    await user.click(applyBtns[applyBtns.length - 1]);
    await waitFor(() => expect(mockApi.applyIntent).toHaveBeenCalledWith('int-2'));

    const discardBtns = screen.getAllByRole('button', { name: 'Descartar' });
    await user.click(discardBtns[0]);
    await waitFor(() => expect(mockApi.discardIntent).toHaveBeenCalled());

    // Select all intents and run batch
    await user.click(screen.getByLabelText('Seleccionar todos los intents'));
    await user.click(screen.getByRole('button', { name: 'Ejecutar seleccionados' }));
    await waitFor(() => {
      expect(mockApi.batchIntents).toHaveBeenCalledWith(expect.objectContaining({ action: 'run' }));
    });
    expect(await screen.findByRole('status')).toHaveTextContent(/2 aplicados, 1 omitidos/);
  });

  test('surfaces upload error response cleanly', async () => {
    mockApi.uploadMedia.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: { message: 'Formato inválido' } }), {
        status: 415,
        headers: { 'Content-Type': 'application/json' },
      })
    );
    const { container } = renderWithRouter(<MediaPage />);
    await screen.findByText('Inventario (4)');

    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    const badFile = new File([new Uint8Array([1, 2, 3])], 'bad.png', { type: 'image/png' });
    fireEvent.change(fileInput, { target: { files: [badFile] } });

    expect(await screen.findByRole('alert')).toHaveTextContent('Formato inválido');
  });
});
