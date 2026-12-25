// @vitest-environment jsdom
// Plan 127 F1.1: component smoke tests for ProductsPage — the UI layer that
// previously only had e2e coverage (bugs 099/101/126 lived here).

import { screen, waitFor, fireEvent, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import '@testing-library/jest-dom/vitest';
import { describe, test, expect, vi, beforeEach } from 'vitest';
import { renderWithRouter, mockApi, productA } from './harness.tsx';
import { ProductsPage } from '@web/app/routes/ProductsPage.tsx';
import { ApiRequestError } from '@web/api/client.ts';

beforeEach(() => {
  vi.clearAllMocks();
  mockApi.getProducts.mockResolvedValue({
    items: [productA],
    total: 1,
    page: 1,
    pageSize: 50,
  });
  mockApi.getCategories.mockResolvedValue({ categories: [] } as unknown as Awaited<
    ReturnType<typeof mockApi.getCategories>
  >);
  mockApi.getGitStatus.mockResolvedValue(
    {} as unknown as Awaited<ReturnType<typeof mockApi.getGitStatus>>
  );
  mockApi.gitPull.mockResolvedValue({ job_id: 'j', status: 'ok' } as unknown as Awaited<
    ReturnType<typeof mockApi.gitPull>
  >);
  mockApi.getProduct.mockResolvedValue(
    productA as unknown as Awaited<ReturnType<typeof mockApi.getProduct>>
  );
  mockApi.updateProduct.mockResolvedValue({ product: productA } as unknown as ReturnType<
    typeof mockApi.updateProduct
  >);
  mockApi.deleteProduct.mockResolvedValue({ status: 'deleted' } as unknown as ReturnType<
    typeof mockApi.deleteProduct
  >);
  mockApi.getSyncStatus.mockResolvedValue({
    sync: {
      enabled: false,
      api_base: null,
      poll_interval: 60,
      pull_interval: 300,
      paused: false,
      token_configured: false,
      queue: { pending: 0, error: 0, total: 0 },
      next_attempt: null,
      last_push: null,
      last_pull: null,
    },
    capabilities: { push: 'implemented', pull: 'implemented' },
  } as unknown as Awaited<ReturnType<typeof mockApi.getSyncStatus>>);
  mockApi.getDiagnostics.mockResolvedValue({ recoveryNeeded: false } as unknown as Awaited<
    ReturnType<typeof mockApi.getDiagnostics>
  >);
  mockApi.getMedia.mockResolvedValue({
    items: [],
    summary: { total: 0, active: 0, orphans: 0, generated: 0, staged: 0, missing: 0 },
    intents: [],
  } as unknown as Awaited<ReturnType<typeof mockApi.getMedia>>);
});

describe('ProductsPage (component)', () => {
  test('renders the filter bar and the product after load', async () => {
    renderWithRouter(<ProductsPage />);

    // Filter bar (plan 101 gates reorder on these).
    expect(screen.getByLabelText('Categoría:')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Solo descuento' })).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText('Producto A')).toBeInTheDocument();
    });
  });

  test('reorder is disabled while a discount filter is active (plan 101)', async () => {
    const user = userEvent.setup();
    renderWithRouter(<ProductsPage />);
    await waitFor(() => {
      expect(screen.getByText('Producto A')).toBeInTheDocument();
    });

    const reorders = screen.getAllByRole('button', { name: '⇅ Reordenar' });
    expect(reorders.length).toBeGreaterThan(0);
    // No filters + full catalog on one page -> reorder is ENABLED.
    expect(reorders[0]).toBeEnabled();

    await user.click(screen.getByRole('checkbox', { name: 'Solo descuento' }));
    // With the discount filter on, reorder is disabled — the server
    // requires the FULL catalog (409 REORDER_SCOPE_AMBIGUOUS otherwise).
    expect(screen.getAllByRole('button', { name: '⇅ Reordenar' })[0]).toBeDisabled();
  });

  test('bulk apply confirms in an accessible dialog with the exact chosen scope (page)', async () => {
    const user = userEvent.setup();
    const confirmSpy = vi.spyOn(window, 'confirm');
    mockApi.bulkApply.mockResolvedValue({
      changed: 1,
      skipped: 0,
      changes: [
        { product_id: 'p1', name: 'Producto A', field: 'stock', old_value: true, new_value: true },
      ],
    });
    renderWithRouter(<ProductsPage />);
    await waitFor(() => expect(screen.getByText('Producto A')).toBeInTheDocument());

    await user.selectOptions(screen.getByLabelText('Acción masiva'), 'set_stock');
    await user.selectOptions(screen.getByLabelText('Valor de stock'), 'true');
    await user.click(screen.getByRole('button', { name: 'Aplicar' }));

    const dialog = await screen.findByRole('dialog', { name: 'Confirmar aplicación masiva' });
    expect(dialog).toHaveTextContent('Stock: Con stock');
    expect(dialog).toHaveTextContent('Se aplicará a los 1 productos visibles en esta página.');
    await user.click(within(dialog).getByRole('button', { name: 'Aplicar cambios' }));

    await waitFor(() => {
      expect(mockApi.bulkApply).toHaveBeenCalledWith('set_stock', true, ['p1'], undefined);
    });
    expect(await screen.findByText('Aplicado: 1 productos modificados ✓')).toBeInTheDocument();
    expect(confirmSpy).not.toHaveBeenCalled();
    confirmSpy.mockRestore();
  });

  test('cancelling the bulk dialog does not call the API', async () => {
    const user = userEvent.setup();
    renderWithRouter(<ProductsPage />);
    await waitFor(() => expect(screen.getByText('Producto A')).toBeInTheDocument());

    await user.selectOptions(screen.getByLabelText('Acción masiva'), 'set_stock');
    await user.selectOptions(screen.getByLabelText('Valor de stock'), 'true');
    await user.click(screen.getByRole('button', { name: 'Aplicar' }));
    const dialog = await screen.findByRole('dialog', { name: 'Confirmar aplicación masiva' });
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));

    expect(
      screen.queryByRole('dialog', { name: 'Confirmar aplicación masiva' })
    ).not.toBeInTheDocument();
    expect(mockApi.bulkApply).not.toHaveBeenCalled();
    expect(screen.queryByText(/Aplicado:/)).not.toBeInTheDocument();
  });

  test('bulk apply with all scope sends the filters and reports the total count', async () => {
    const user = userEvent.setup();
    mockApi.getProducts.mockResolvedValue({
      items: [productA],
      total: 60,
      page: 1,
      pageSize: 50,
      limit: 50,
    });
    mockApi.bulkApply.mockResolvedValue({ changed: 60, skipped: 0, changes: [] });
    renderWithRouter(<ProductsPage />);
    await waitFor(() => expect(screen.getByText('Producto A')).toBeInTheDocument());

    await user.selectOptions(screen.getByLabelText('Acción masiva'), 'set_stock');
    await user.selectOptions(screen.getByLabelText('Ámbito de la operación masiva'), 'all');
    await user.click(screen.getByRole('button', { name: 'Aplicar' }));
    const dialog = await screen.findByRole('dialog', { name: 'Confirmar aplicación masiva' });
    expect(dialog).toHaveTextContent('los 60 productos que coinciden');
    await user.click(within(dialog).getByRole('button', { name: 'Aplicar cambios' }));

    await waitFor(() => {
      expect(mockApi.bulkApply).toHaveBeenCalledWith(
        'set_stock',
        true,
        ['p1'],
        expect.objectContaining({ scope: 'all' })
      );
    });
  });

  test('reorder appends archived ids so the payload covers the full catalog (plan 128)', async () => {
    const user = userEvent.setup();
    const visible = [1, 2, 3, 4].map((n) => ({
      ...productA,
      id: `v${n}`,
      name: `Visible ${n}`,
      order: n - 1,
    }));
    const archived = [5, 6].map((n) => ({
      ...productA,
      id: `a${n}`,
      name: `Archivado ${n}`,
      order: n - 1,
      is_archived: true,
    }));
    mockApi.getProducts.mockImplementation((params?: { archived?: boolean }) => {
      if (params?.archived === true) {
        return Promise.resolve({ items: archived, total: archived.length, page: 1, pageSize: 50 });
      }
      return Promise.resolve({ items: visible, total: visible.length, page: 1, pageSize: 50 });
    });
    mockApi.reorderProducts.mockClear();

    renderWithRouter(<ProductsPage />);
    await waitFor(() => {
      expect(screen.getByText('Visible 1')).toBeInTheDocument();
    });

    await user.click(screen.getAllByRole('button', { name: '⇅ Reordenar' })[0]);

    await waitFor(() => {
      expect(mockApi.reorderProducts).toHaveBeenCalledWith(['v1', 'v2', 'v3', 'v4', 'a5', 'a6']);
    });
  });

  test('reorder sends only the visible ids when no archived products exist (plan 128)', async () => {
    const user = userEvent.setup();
    const visible = [1, 2, 3, 4].map((n) => ({
      ...productA,
      id: `v${n}`,
      name: `Visible ${n}`,
      order: n - 1,
    }));
    mockApi.getProducts.mockImplementation((params?: { archived?: boolean }) => {
      if (params?.archived === true) {
        return Promise.resolve({ items: [], total: 0, page: 1, pageSize: 50 });
      }
      return Promise.resolve({ items: visible, total: visible.length, page: 1, pageSize: 50 });
    });
    mockApi.reorderProducts.mockClear();

    renderWithRouter(<ProductsPage />);
    await waitFor(() => {
      expect(screen.getByText('Visible 1')).toBeInTheDocument();
    });

    await user.click(screen.getAllByRole('button', { name: '⇅ Reordenar' })[0]);

    await waitFor(() => {
      expect(mockApi.reorderProducts).toHaveBeenCalledWith(['v1', 'v2', 'v3', 'v4']);
    });
  });

  test('drag-and-drop reorder appends archived ids to the reordered visible ids (plan 128)', async () => {
    const visible = [1, 2, 3, 4].map((n) => ({
      ...productA,
      id: `v${n}`,
      name: `Visible ${n}`,
      order: n - 1,
    }));
    const archived = [5, 6].map((n) => ({
      ...productA,
      id: `a${n}`,
      name: `Archivado ${n}`,
      order: n - 1,
      is_archived: true,
    }));
    mockApi.getProducts.mockImplementation((params?: { archived?: boolean }) => {
      if (params?.archived === true) {
        return Promise.resolve({ items: archived, total: archived.length, page: 1, pageSize: 50 });
      }
      return Promise.resolve({ items: visible, total: visible.length, page: 1, pageSize: 50 });
    });
    mockApi.reorderProducts.mockClear();

    renderWithRouter(<ProductsPage />);
    await waitFor(() => {
      expect(screen.getByText('Visible 1')).toBeInTheDocument();
    });

    const rows = screen.getAllByRole('row');
    // rows[0] is the table header row; visible products are rows[1..4].
    const dataTransfer = { setData: () => {}, dropEffect: '' };
    fireEvent.dragStart(rows[1], { dataTransfer });
    fireEvent.dragOver(rows[3], { dataTransfer });
    fireEvent.drop(rows[3], { dataTransfer });

    // Dragging v1 onto row index 2 reorders the visible items to
    // [v2, v3, v1, v4]; the archived ids are appended after them.
    await waitFor(() => {
      expect(mockApi.reorderProducts).toHaveBeenCalledWith(['v2', 'v3', 'v1', 'v4', 'a5', 'a6']);
    });
  });

  test('withFreshRev retries archive on 409 with fresh rev (plan 141)', async () => {
    const user = userEvent.setup();
    const confirmSpy = vi.spyOn(window, 'confirm').mockImplementation(() => true);
    // stale rev 1, fresh rev 5
    const freshProduct = { ...productA, rev: 5 };
    mockApi.updateProduct
      .mockRejectedValueOnce(new ApiRequestError('Conflict', 409))
      .mockResolvedValueOnce({ product: freshProduct } as unknown as ReturnType<
        typeof mockApi.updateProduct
      >);
    mockApi.getProduct.mockResolvedValueOnce(freshProduct);
    // reload after retry will call getProducts again
    mockApi.getProducts.mockResolvedValue({ items: [productA], total: 1, page: 1, pageSize: 50 });

    renderWithRouter(<ProductsPage />);
    await waitFor(() => expect(screen.getByText('Producto A')).toBeInTheDocument());

    await user.click(screen.getByLabelText('Archivar Producto A'));
    const archiveDialog = await screen.findByRole('dialog', { name: 'Archivar producto' });
    await user.click(within(archiveDialog).getByRole('button', { name: 'Archivar producto' }));

    await waitFor(() => {
      expect(mockApi.updateProduct).toHaveBeenCalledTimes(2);
      expect(mockApi.updateProduct).toHaveBeenNthCalledWith(1, 'p1', 1, { is_archived: true });
      expect(mockApi.updateProduct).toHaveBeenNthCalledWith(2, 'p1', 5, { is_archived: true });
    });
    expect(mockApi.getProduct).toHaveBeenCalledWith('p1');
    // success feedback after retry
    await waitFor(() => expect(screen.getByText('Producto archivado ✓')).toBeInTheDocument());
    confirmSpy.mockRestore();
  });

  test('withFreshRev shows reload message when 409 refetch fails (plan 141)', async () => {
    const user = userEvent.setup();
    const confirmSpy = vi.spyOn(window, 'confirm').mockImplementation(() => true);
    mockApi.updateProduct.mockRejectedValueOnce(new ApiRequestError('Conflict', 409));
    mockApi.getProduct.mockRejectedValueOnce(new Error('gone'));

    renderWithRouter(<ProductsPage />);
    await waitFor(() => expect(screen.getByText('Producto A')).toBeInTheDocument());

    await user.click(screen.getByLabelText('Archivar Producto A'));
    const archiveDialog = await screen.findByRole('dialog', { name: 'Archivar producto' });
    await user.click(within(archiveDialog).getByRole('button', { name: 'Archivar producto' }));

    await waitFor(() =>
      expect(screen.getByText('El producto cambió; la lista se recargó.')).toBeInTheDocument()
    );
    expect(screen.queryByText('Producto archivado ✓')).not.toBeInTheDocument();
    expect(mockApi.getProduct).toHaveBeenCalledWith('p1');
    // no retry after refetch failure
    expect(mockApi.updateProduct).toHaveBeenCalledTimes(1);
    confirmSpy.mockRestore();
  });

  test('withFreshRev does not retry on non-409 error (plan 141)', async () => {
    const user = userEvent.setup();
    const confirmSpy = vi.spyOn(window, 'confirm').mockImplementation(() => true);
    mockApi.updateProduct.mockRejectedValueOnce(new ApiRequestError('Server error', 500));

    renderWithRouter(<ProductsPage />);
    await waitFor(() => expect(screen.getByText('Producto A')).toBeInTheDocument());

    await user.click(screen.getByLabelText('Archivar Producto A'));
    const archiveDialog = await screen.findByRole('dialog', { name: 'Archivar producto' });
    await user.click(within(archiveDialog).getByRole('button', { name: 'Archivar producto' }));

    await waitFor(() => expect(mockApi.updateProduct).toHaveBeenCalledTimes(1));
    expect(mockApi.getProduct).not.toHaveBeenCalled();
    // error surfaces via opError (500 message), not the 409 reload message
    expect(screen.queryByText('El producto cambió; la lista se recargó.')).not.toBeInTheDocument();
    confirmSpy.mockRestore();
  });

  test('page-size selector renders 50/100/All and refetches on change (plan 169/192)', async () => {
    const user = userEvent.setup();
    renderWithRouter(<ProductsPage />);
    await waitFor(() => expect(screen.getByText('Producto A')).toBeInTheDocument());

    const select = screen.getByLabelText('Tamaño de página');
    expect(screen.getByRole('option', { name: '50' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: '100' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Todos (1)' })).toBeInTheDocument();

    mockApi.getProducts.mockClear();
    await user.selectOptions(select, '100');
    await waitFor(() => {
      expect(mockApi.getProducts).toHaveBeenCalledWith(expect.objectContaining({ limit: 100 }));
    });
  });

  test('reorder on a clamped view pages through before submitting (plan 173)', async () => {
    const user = userEvent.setup();
    const page = [1, 2, 3].map((n) => ({
      ...productA,
      id: `p${n}`,
      name: `Prod ${n}`,
    }));
    mockApi.getProducts.mockImplementation((params?: { archived?: boolean; page?: number }) => {
      if (params?.archived === true) {
        return Promise.resolve({ items: [], total: 0, page: 1, pageSize: 50 });
      }
      return Promise.resolve({ items: page, total: 600, page: params?.page ?? 1, pageSize: 50 });
    });
    mockApi.reorderProducts.mockClear();

    renderWithRouter(<ProductsPage />);
    await waitFor(() => expect(screen.getByText('Prod 1')).toBeInTheDocument());

    // total (600) > rendered rows: the button stays enabled post-173 and the
    // click pages through the same filters before submitting.
    expect(screen.getAllByRole('button', { name: '⇅ Reordenar' })[0]).toBeEnabled();
    await user.click(screen.getAllByRole('button', { name: '⇅ Reordenar' })[0]);

    await waitFor(() => {
      expect(mockApi.reorderProducts).toHaveBeenCalledWith(['p1', 'p2', 'p3']);
    });
  });

  test('single click selects the row and opens the inspector (not the edit form)', async () => {
    const user = userEvent.setup();
    renderWithRouter(<ProductsPage />);
    await waitFor(() => expect(screen.getByText('Producto A')).toBeInTheDocument());

    await user.click(screen.getByText('Producto A'));
    expect(screen.getByRole('dialog', { name: 'Producto A' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /Editar: Producto A/ })).not.toBeInTheDocument();
  });

  test('save errors stay visible inside the edit drawer with Spanish copy', async () => {
    const user = userEvent.setup();
    mockApi.updateProduct.mockRejectedValueOnce(
      new Error('Discount (1500) cannot exceed price (1000)')
    );
    renderWithRouter(<ProductsPage />);
    await waitFor(() => expect(screen.getByText('Producto A')).toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: 'Editar Producto A' }));
    expect(await screen.findByRole('heading', { name: 'Editar: Producto A' })).toBeInTheDocument();
    const price = screen.getByLabelText(/Precio \*/);
    await user.clear(price);
    await user.type(price, '2000');
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'El descuento no puede superar el precio.'
    );
    expect(screen.getByRole('heading', { name: 'Editar: Producto A' })).toBeInTheDocument();
  });

  test('create errors stay visible inside the create drawer', async () => {
    const user = userEvent.setup();
    mockApi.createProduct.mockRejectedValueOnce(new Error('La categoría es obligatoria'));
    renderWithRouter(<ProductsPage />);
    await waitFor(() => expect(screen.getByText('Producto A')).toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: '+ Nuevo' }));
    expect(await screen.findByRole('heading', { name: 'Nuevo producto' })).toBeInTheDocument();
    await user.type(screen.getByLabelText(/Nombre \*/), 'Nuevo producto E2E');
    await user.type(screen.getByLabelText(/Precio \*/), '2500');
    await user.type(screen.getByLabelText(/Categoría \*/), 'cat-a');
    await user.click(screen.getByRole('button', { name: 'Crear producto' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('La categoría es obligatoria');
    expect(screen.getByRole('heading', { name: 'Nuevo producto' })).toBeInTheDocument();
  });

  test('initial load error renders the Products header with retry', async () => {
    const user = userEvent.setup();
    mockApi.getProducts.mockRejectedValueOnce(new Error('Servidor caído'));
    renderWithRouter(<ProductsPage />);

    expect(await screen.findByRole('heading', { name: 'Productos' })).toBeInTheDocument();
    expect(await screen.findByRole('alert')).toHaveTextContent('Servidor caído');
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    await waitFor(() => expect(screen.getByText('Producto A')).toBeInTheDocument());
  });

  test('a reload error keeps the loaded table and shows an inline alert', async () => {
    const user = userEvent.setup();
    renderWithRouter(<ProductsPage />);
    await waitFor(() => expect(screen.getByText('Producto A')).toBeInTheDocument());

    mockApi.getProducts.mockRejectedValueOnce(new Error('Red caída'));
    await user.click(screen.getByRole('checkbox', { name: 'Solo descuento' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No se pudo actualizar la lista: Red caída'
    );
    expect(screen.getByText('Producto A')).toBeInTheDocument();
  });

  test('inline price save reports Spanish feedback', async () => {
    const user = userEvent.setup();
    renderWithRouter(<ProductsPage />);
    await waitFor(() => expect(screen.getByText('Producto A')).toBeInTheDocument());

    await user.dblClick(screen.getByText('$1.000'));
    const input = screen.getByLabelText('Editar valor');
    await user.clear(input);
    await user.type(input, '1234{Enter}');

    expect(await screen.findByText('Precio actualizado ✓')).toBeInTheDocument();
  });

  test('changing the bulk action invalidates a stale preview', async () => {
    const user = userEvent.setup();
    mockApi.bulkPreview.mockResolvedValue({
      changes: [
        { product_id: 'p1', name: 'Producto A', field: 'stock', old_value: true, new_value: true },
      ],
      total_changes: 1,
    });
    renderWithRouter(<ProductsPage />);
    await waitFor(() => expect(screen.getByText('Producto A')).toBeInTheDocument());

    await user.selectOptions(screen.getByLabelText('Acción masiva'), 'set_stock');
    await user.click(screen.getByRole('button', { name: 'Vista previa' }));
    expect(await screen.findByText(/Cambios \(1\)/)).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Acción masiva'), 'set_discount_percent');
    expect(screen.queryByText(/Cambios \(/)).not.toBeInTheDocument();
  });

  test('archiving can be cancelled without touching the API', async () => {
    const user = userEvent.setup();
    renderWithRouter(<ProductsPage />);
    await waitFor(() => expect(screen.getByText('Producto A')).toBeInTheDocument());

    await user.click(screen.getByLabelText('Archivar Producto A'));
    const dialog = await screen.findByRole('dialog', { name: 'Archivar producto' });
    expect(dialog).toHaveTextContent('Producto A');
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog', { name: 'Archivar producto' })).not.toBeInTheDocument();
    expect(mockApi.updateProduct).not.toHaveBeenCalled();
  });

  test('duplicating uses an accessible modal instead of window.prompt', async () => {
    const user = userEvent.setup();
    const promptSpy = vi.spyOn(window, 'prompt');
    mockApi.createProduct.mockResolvedValue({ product: productA });
    renderWithRouter(<ProductsPage />);
    await waitFor(() => expect(screen.getByText('Producto A')).toBeInTheDocument());

    await user.click(screen.getByLabelText('Duplicar Producto A'));
    const dialog = await screen.findByRole('dialog', { name: 'Duplicar producto' });
    const input = within(dialog).getByLabelText('Nombre de la copia');
    expect(input).toHaveValue('Producto A (copia)');
    await user.clear(input);
    await user.type(input, 'Copia E2E');
    await user.click(within(dialog).getByRole('button', { name: 'Duplicar producto' }));

    await waitFor(() => {
      expect(mockApi.createProduct).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'Copia E2E', price: 1000 })
      );
    });
    expect(await screen.findByText('Duplicado creado: Copia E2E ✓')).toBeInTheDocument();
    expect(promptSpy).not.toHaveBeenCalled();
    promptSpy.mockRestore();
  });

  test('purging confirms through a danger modal', async () => {
    const user = userEvent.setup();
    const confirmSpy = vi.spyOn(window, 'confirm');
    mockApi.deleteProduct.mockResolvedValue({ status: 'deleted' });
    renderWithRouter(<ProductsPage />);
    await waitFor(() => expect(screen.getByText('Producto A')).toBeInTheDocument());

    await user.click(screen.getByLabelText('Eliminar definitivamente Producto A'));
    const dialog = await screen.findByRole('dialog', { name: 'Eliminar definitivamente' });
    expect(dialog).toHaveTextContent('Esta acción no se puede deshacer');
    await user.click(within(dialog).getByRole('button', { name: 'Eliminar definitivamente' }));

    await waitFor(() => expect(mockApi.deleteProduct).toHaveBeenCalledWith('p1', 1));
    expect(await screen.findByText('Producto eliminado definitivamente ✓')).toBeInTheDocument();
    expect(confirmSpy).not.toHaveBeenCalled();
    confirmSpy.mockRestore();
  });

  test('restoring confirms through a modal and calls updateProduct', async () => {
    const user = userEvent.setup();
    const archived = { ...productA, is_archived: true };
    mockApi.getProducts.mockResolvedValue({ items: [archived], total: 1, page: 1, pageSize: 50 });
    mockApi.updateProduct.mockResolvedValue({ product: archived });
    renderWithRouter(<ProductsPage />);
    await waitFor(() => expect(screen.getByLabelText('Restaurar Producto A')).toBeInTheDocument());

    await user.click(screen.getByLabelText('Restaurar Producto A'));
    const dialog = await screen.findByRole('dialog', { name: 'Restaurar producto' });
    await user.click(within(dialog).getByRole('button', { name: 'Restaurar producto' }));

    await waitFor(() => {
      expect(mockApi.updateProduct).toHaveBeenCalledWith('p1', 1, { is_archived: false });
    });
    expect(await screen.findByText('Producto restaurado ✓')).toBeInTheDocument();
  });

  test('duplicate errors stay visible inside the modal', async () => {
    const user = userEvent.setup();
    mockApi.createProduct.mockRejectedValueOnce(new Error('El nombre ya existe'));
    renderWithRouter(<ProductsPage />);
    await waitFor(() => expect(screen.getByText('Producto A')).toBeInTheDocument());

    await user.click(screen.getByLabelText('Duplicar Producto A'));
    const dialog = await screen.findByRole('dialog', { name: 'Duplicar producto' });
    await user.click(within(dialog).getByRole('button', { name: 'Duplicar producto' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('El nombre ya existe');
    expect(screen.getByRole('dialog', { name: 'Duplicar producto' })).toBeInTheDocument();
  });
});
