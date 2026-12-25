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

    // Intent statuses and types use Spanish labels.
    expect(screen.getByText(/Pendientes: 1/)).toBeInTheDocument();
    expect(screen.getAllByText('Variante 480').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole('option', { name: 'Variante 480' })).toBeInTheDocument();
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

  test('loads every product page (limit 200) for the destination selector', async () => {
    const firstPage = Array.from({ length: 200 }, (_, i) => ({
      id: `p-${i + 1}`,
      name: `Producto ${i + 1}`,
    }));
    mockApi.getProducts.mockImplementation((params?: { page?: number; limit?: number }) => {
      if (params?.page === 2) {
        return Promise.resolve({
          items: [{ id: 'p-201', name: 'Producto 201' }],
          total: 201,
          page: 2,
          limit: 200,
        });
      }
      return Promise.resolve({
        items: firstPage,
        total: 201,
        page: params?.page ?? 1,
        limit: params?.limit ?? 50,
      });
    });
    renderWithRouter(<MediaPage />);
    await screen.findByText('Inventario (4)');

    await waitFor(() => {
      expect(mockApi.getProducts).toHaveBeenCalledWith({ page: 1, limit: 200 });
      expect(mockApi.getProducts).toHaveBeenCalledWith({ page: 2, limit: 200 });
    });
    expect(await screen.findByRole('option', { name: 'Producto 201' })).toBeInTheDocument();
  });

  test('OG category options use the visible display name and keep the slug value', async () => {
    const user = userEvent.setup();
    mockApi.getCategories.mockResolvedValue({
      categories: [
        {
          key: 'Bebidas',
          slug: 'bebidas',
          display_name: { default: 'Bebidas y licores' },
        },
      ],
    });
    renderWithRouter(<MediaPage />);
    await screen.findByText('Inventario (4)');

    const option = screen.getByRole('option', { name: 'Bebidas y licores' });
    expect(option).toHaveAttribute('value', 'bebidas');
    await user.selectOptions(screen.getByLabelText('Categoría OG'), 'bebidas');
    await user.click(screen.getByRole('button', { name: 'Generar OG' }));
    await waitFor(() => {
      expect(mockApi.createIntent).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'og', category_slug: 'bebidas' })
      );
    });
  });

  test('network upload failures surface as an alert and clear the uploading state', async () => {
    mockApi.uploadMedia.mockRejectedValueOnce(new Error('Sin conexión'));
    const { container } = renderWithRouter(<MediaPage />);
    await screen.findByText('Inventario (4)');

    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    const pngFile = new File([new Uint8Array([137, 80, 78, 71])], 'foto.png', {
      type: 'image/png',
    });
    fireEvent.change(fileInput, { target: { files: [pngFile] } });

    expect(await screen.findByRole('alert')).toHaveTextContent('Sin conexión');
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Crear intent/i })).toBeEnabled();
    });
  });

  test('a running intent is polled and polling stops after unmount', async () => {
    const user = userEvent.setup();
    const runningMedia = {
      ...sampleMedia,
      intents: sampleMedia.intents.map((intent) =>
        intent.id === 'int-1' ? { ...intent, status: 'running', progress: 20 } : intent
      ),
    };
    mockApi.getMedia.mockResolvedValueOnce(sampleMedia).mockResolvedValue(runningMedia);
    const { unmount } = renderWithRouter(<MediaPage />);
    await screen.findByText('Inventario (4)');
    const callsBefore = mockApi.getMedia.mock.calls.length;

    await user.click(screen.getByRole('button', { name: 'Ejecutar' }));
    await waitFor(() => expect(mockApi.runIntent).toHaveBeenCalledWith('int-1'));

    // The immediate poll runs right after runIntent.
    await waitFor(() => expect(mockApi.getMedia.mock.calls.length).toBeGreaterThan(callsBefore), {
      timeout: 1500,
    });
    const callsAfterFirstPoll = mockApi.getMedia.mock.calls.length;
    // The scheduled 600ms poll fires while the page is still mounted.
    await waitFor(
      () => expect(mockApi.getMedia.mock.calls.length).toBeGreaterThan(callsAfterFirstPoll),
      { timeout: 1500 }
    );

    const callsBeforeUnmount = mockApi.getMedia.mock.calls.length;
    unmount();
    await new Promise((resolve) => setTimeout(resolve, 750));
    expect(mockApi.getMedia.mock.calls.length).toBe(callsBeforeUnmount);
  });
});
