// @vitest-environment jsdom
// Plan 317 (commit 3): Vitrina — separate dirty flags for combos vs featured,
// paginated product loading, visible category names with case-insensitive
// matching (raw key persisted), and accessible delete modal (no window.confirm).
import { screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import '@testing-library/jest-dom/vitest';
import { describe, test, expect, vi, beforeEach } from 'vitest';
import { renderWithRouter, mockApi } from './harness.tsx';
import { BundlesPage } from '@web/app/routes/BundlesPage.tsx';

beforeEach(() => {
  vi.clearAllMocks();
  mockApi.getBundles.mockResolvedValue({
    bundles: [
      {
        id: 'combo-desayuno',
        title: 'Desayuno',
        description: 'Café + pan',
        bundlePrice: 4500,
        items: [
          { category: 'Despensa', name: 'Café' },
          { category: 'Despensa', name: 'Pan' },
        ],
      },
    ],
  });
  mockApi.getFeatured.mockResolvedValue({
    featuredStaples: [{ category: 'Despensa', name: 'Café' }],
    primaryCategories: ['Despensa'],
    secondaryCategories: ['Bebidas'],
  });
  mockApi.getCategories.mockResolvedValue({
    categories: [{ key: 'Despensa' }, { key: 'Bebidas' }],
  });
  mockApi.getProducts.mockResolvedValue({
    items: [
      { id: 'p-1', name: 'Café', category: 'Despensa' },
      { id: 'p-2', name: 'Pan', category: 'Despensa' },
      { id: 'p-3', name: 'Jugo', category: 'Bebidas' },
    ],
    total: 3,
    page: 1,
    limit: 200,
  });
  mockApi.updateBundles.mockResolvedValue({ ok: true });
  mockApi.updateFeatured.mockResolvedValue({ ok: true });
});

describe('BundlesPage (component)', () => {
  test('loads bundles and featured data, allows editing, duplicating, and saving bundles', async () => {
    const user = userEvent.setup();
    renderWithRouter(<BundlesPage />);

    expect(await screen.findByDisplayValue('combo-desayuno')).toBeInTheDocument();

    // Edit title and price
    const titleInput = screen.getByLabelText('Título del combo 1');
    await user.clear(titleInput);
    await user.type(titleInput, 'Desayuno Especial');

    const priceInput = screen.getByLabelText('Precio del combo 1');
    await user.clear(priceInput);
    await user.type(priceInput, '4900');

    // Duplicate combo
    await user.click(screen.getByRole('button', { name: /Duplicar/i }));
    expect(screen.getByDisplayValue('combo-desayuno-copia')).toBeInTheDocument();

    // Save bundles
    await user.click(screen.getByRole('button', { name: 'Guardar combos' }));
    await waitFor(() => expect(mockApi.updateBundles).toHaveBeenCalledTimes(1));
    expect(await screen.findByRole('status')).toHaveTextContent('Bundles guardados');
    const [savedBundles] = mockApi.updateBundles.mock.calls[0];
    expect(savedBundles).toHaveLength(2);
    expect(savedBundles[0]).toMatchObject({ title: 'Desayuno Especial', bundlePrice: 4900 });
    expect(savedBundles[1]).toMatchObject({ id: 'combo-desayuno-copia' });
  });

  test('shows empty state when no bundles exist and lets operator create first combo', async () => {
    const user = userEvent.setup();
    mockApi.getBundles.mockResolvedValueOnce({ bundles: [] });
    renderWithRouter(<BundlesPage />);

    expect(await screen.findByText('No hay combos.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Guardar combos' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: /Crear primer combo/i }));
    expect(screen.getByLabelText('ID del combo 1')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Guardar combos' })).toBeEnabled();
  });

  test('header "Nuevo combo" marks bundles dirty only', async () => {
    const user = userEvent.setup();
    renderWithRouter(<BundlesPage />);
    await screen.findByDisplayValue('combo-desayuno');

    expect(screen.getByRole('button', { name: 'Guardar combos' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Guardar destacados' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: '+ Nuevo combo' }));
    expect(screen.getByLabelText('ID del combo 2')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Guardar combos' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Guardar destacados' })).toBeDisabled();
  });

  test('toggles primary/secondary categories and saves featured section', async () => {
    const user = userEvent.setup();
    renderWithRouter(<BundlesPage />);
    await screen.findByDisplayValue('combo-desayuno');

    const checkboxes = screen.getAllByRole('checkbox');
    expect(checkboxes.length).toBeGreaterThanOrEqual(2);
    expect(screen.getByRole('button', { name: 'Guardar destacados' })).toBeDisabled();
    await user.click(checkboxes[1]);
    expect(screen.getByRole('button', { name: 'Guardar destacados' })).toBeEnabled();

    await user.click(screen.getByRole('button', { name: /Guardar destacados/i }));
    await waitFor(() => expect(mockApi.updateFeatured).toHaveBeenCalledTimes(1));
    expect(await screen.findByRole('status')).toHaveTextContent('Destacados guardados');
    const [savedFeatured] = mockApi.updateFeatured.mock.calls[0];
    expect(savedFeatured.primaryCategories).toEqual(['Despensa', 'Bebidas']);
  });

  test('saving one section does not clear the other section dirty state', async () => {
    const user = userEvent.setup();
    renderWithRouter(<BundlesPage />);
    await screen.findByDisplayValue('combo-desayuno');

    // Make both sections dirty.
    const titleInput = screen.getByLabelText('Título del combo 1');
    await user.clear(titleInput);
    await user.type(titleInput, 'Desayuno Editado');
    await user.click(screen.getAllByRole('checkbox')[0]);
    expect(screen.getByRole('button', { name: 'Guardar combos' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Guardar destacados' })).toBeEnabled();

    // Saving combos clears only combos dirty; featured stays saveable.
    await user.click(screen.getByRole('button', { name: 'Guardar combos' }));
    await waitFor(() => expect(mockApi.updateBundles).toHaveBeenCalledTimes(1));
    expect(await screen.findByRole('status')).toHaveTextContent('Bundles guardados');
    expect(screen.getByRole('button', { name: 'Guardar combos' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Guardar destacados' })).toBeEnabled();

    // Saving featured clears only featured dirty.
    await user.click(screen.getByRole('button', { name: 'Guardar destacados' }));
    await waitFor(() => expect(mockApi.updateFeatured).toHaveBeenCalledTimes(1));
    expect(await screen.findByRole('status')).toHaveTextContent('Destacados guardados');
    expect(screen.getByRole('button', { name: 'Guardar destacados' })).toBeDisabled();

    // Reverse direction: save featured first, bundles must stay dirty.
    await user.click(screen.getAllByRole('checkbox')[0]);
    await user.type(screen.getByLabelText('Título del combo 1'), '!');
    expect(screen.getByRole('button', { name: 'Guardar combos' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Guardar destacados' })).toBeEnabled();

    await user.click(screen.getByRole('button', { name: 'Guardar destacados' }));
    await waitFor(() => expect(mockApi.updateFeatured).toHaveBeenCalledTimes(2));
    expect(await screen.findByRole('status')).toHaveTextContent('Destacados guardados');
    expect(screen.getByRole('button', { name: 'Guardar destacados' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Guardar combos' })).toBeEnabled();
  });

  test('removing a featured staple marks featured dirty and saves the removal', async () => {
    const user = userEvent.setup();
    renderWithRouter(<BundlesPage />);
    await screen.findByDisplayValue('combo-desayuno');

    expect(screen.getByRole('button', { name: 'Guardar destacados' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Quitar destacado Café' }));
    expect(screen.getByRole('button', { name: 'Guardar destacados' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Guardar combos' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Guardar destacados' }));
    await waitFor(() => expect(mockApi.updateFeatured).toHaveBeenCalledTimes(1));
    const [savedFeatured] = mockApi.updateFeatured.mock.calls[0];
    expect(savedFeatured.featuredStaples).toEqual([]);
  });

  test('paginates product loading with the API max limit and shows page 2 products', async () => {
    const user = userEvent.setup();
    mockApi.getProducts.mockImplementation((params: { page?: number; limit?: number } = {}) => {
      if (params.page === 2) {
        return Promise.resolve({
          items: [{ id: 'p-2', name: 'Yerba Mate', category: 'Despensa' }],
          total: 2,
          page: 2,
          limit: 200,
        });
      }
      return Promise.resolve({
        items: [{ id: 'p-1', name: 'Café Molido', category: 'Despensa' }],
        total: 2,
        page: 1,
        limit: 200,
      });
    });

    renderWithRouter(<BundlesPage />);
    await screen.findByDisplayValue('combo-desayuno');
    await waitFor(() => expect(mockApi.getProducts).toHaveBeenCalledTimes(2));
    expect(mockApi.getProducts).toHaveBeenNthCalledWith(1, { page: 1, limit: 200 });
    expect(mockApi.getProducts).toHaveBeenNthCalledWith(2, { page: 2, limit: 200 });

    await user.click(screen.getByRole('button', { name: '+ Agregar producto' }));
    expect(
      await screen.findByRole('button', { name: 'Yerba Mate (Despensa)' })
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Yerba Mate (Despensa)' }));

    const items = screen.getByRole('list', { name: 'Items del combo 1' });
    expect(within(items).getByText('Yerba Mate')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Guardar combos' }));
    await waitFor(() => expect(mockApi.updateBundles).toHaveBeenCalledTimes(1));
    const [savedBundles] = mockApi.updateBundles.mock.calls[0];
    expect(savedBundles[0].items).toContainEqual({ category: 'Despensa', name: 'Yerba Mate' });
  });

  test('product pagination stops at the deterministic cap when total is inconsistent', async () => {
    mockApi.getProducts.mockImplementation((params: { page?: number } = {}) =>
      Promise.resolve({
        items: [{ id: `p-${params.page}`, name: `Producto ${params.page}`, category: 'Despensa' }],
        total: 100000,
        page: params.page ?? 1,
        limit: 200,
      })
    );

    renderWithRouter(<BundlesPage />);
    await screen.findByDisplayValue('combo-desayuno');
    await waitFor(() => expect(mockApi.getProducts).toHaveBeenCalledTimes(50), { timeout: 3000 });
    expect(mockApi.getProducts).toHaveBeenLastCalledWith({ page: 50, limit: 200 });
  });

  test('shows visible category names and compares keys case-insensitively while saving raw keys', async () => {
    const user = userEvent.setup();
    mockApi.getCategories.mockResolvedValue({
      categories: [
        { key: 'despensa', display_name: { default: 'Almacén' } },
        { key: 'Bebidas', display_name: { default: 'Bebidas Frías' } },
        { key: 'otra' },
      ],
    });
    mockApi.getFeatured.mockResolvedValue({
      featuredStaples: [{ category: 'Despensa', name: 'Café' }],
      primaryCategories: ['DESPENSA'],
      secondaryCategories: ['Bebidas'],
    });
    mockApi.getProducts.mockResolvedValue({
      items: [
        { id: 'p-1', name: 'Café Molido', category: 'Despensa' },
        { id: 'p-2', name: 'Jugo Natural', category: 'bebidas' },
        { id: 'p-3', name: 'Producto Suelto', category: 'otra' },
      ],
      total: 3,
      page: 1,
      limit: 200,
    });

    renderWithRouter(<BundlesPage />);
    await screen.findByDisplayValue('combo-desayuno');

    // Badges show display_name.default, falling back to the raw key.
    const comboItems = screen.getByRole('list', { name: 'Items del combo 1' });
    expect(within(comboItems).getAllByText('Almacén').length).toBeGreaterThanOrEqual(1);
    const featuredList = screen.getByRole('list', { name: 'Productos destacados' });
    expect(within(featuredList).getByText('Almacén')).toBeInTheDocument();

    // Checkbox labels show visible names; checked state matches keys ignoring case.
    const almacenChecks = screen.getAllByLabelText('Almacén');
    expect(almacenChecks).toHaveLength(2);
    expect(almacenChecks[0]).toBeChecked(); // primary has 'DESPENSA' vs key 'despensa'
    expect(almacenChecks[1]).not.toBeChecked();
    // Category without display_name falls back to its raw key.
    expect(screen.getAllByLabelText('otra')).toHaveLength(2);

    const secundarias = screen.getByRole('group', { name: 'Secundarias' });
    const bebidasFrias = within(secundarias).getByLabelText('Bebidas Frías');
    expect(bebidasFrias).toBeChecked(); // secondary 'Bebidas' vs key 'Bebidas'

    // Picker select shows visible names and filters products case-insensitively.
    await user.click(screen.getByRole('button', { name: '+ Agregar producto' }));
    const filterSelect = screen.getByLabelText('Filtrar por categoría');
    expect(within(filterSelect).getByRole('option', { name: 'Almacén' })).toBeInTheDocument();
    expect(within(filterSelect).getByRole('option', { name: 'Bebidas Frías' })).toBeInTheDocument();
    await user.selectOptions(filterSelect, 'despensa');
    expect(
      await screen.findByRole('button', { name: 'Café Molido (Almacén)' })
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Jugo Natural (Bebidas Frías)' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Café Molido (Almacén)' }));

    // Added item persists the raw product category key.
    await user.click(screen.getByRole('button', { name: 'Guardar combos' }));
    await waitFor(() => expect(mockApi.updateBundles).toHaveBeenCalledTimes(1));
    expect(mockApi.updateBundles.mock.calls[0][0][0].items).toContainEqual({
      category: 'Despensa',
      name: 'Café Molido',
    });

    // Re-toggling a category stores the raw registry key, not the display name.
    await user.click(almacenChecks[0]);
    await user.click(almacenChecks[0]);
    await user.click(screen.getByRole('button', { name: 'Guardar destacados' }));
    await waitFor(() => expect(mockApi.updateFeatured).toHaveBeenCalledTimes(1));
    const [savedFeatured] = mockApi.updateFeatured.mock.calls[0];
    expect(savedFeatured.primaryCategories).toEqual(['despensa']);
  });

  test('deletes a combo through an accessible modal (no window.confirm)', async () => {
    const user = userEvent.setup();
    const confirmSpy = vi.spyOn(window, 'confirm');
    renderWithRouter(<BundlesPage />);
    await screen.findByDisplayValue('combo-desayuno');

    const deleteButton = screen.getByRole('button', { name: 'Eliminar combo 1' });
    await user.click(deleteButton);
    let modal = await screen.findByRole('dialog', { name: 'Eliminar combo' });
    expect(within(modal).getByText(/Desayuno/)).toBeInTheDocument();
    await waitFor(() => expect(modal.contains(document.activeElement)).toBe(true));

    // Cancel keeps the combo and leaves the section clean.
    await user.click(within(modal).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Eliminar combo' })).toBeNull()
    );
    expect(screen.getByDisplayValue('combo-desayuno')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Guardar combos' })).toBeDisabled();

    // Escape closes and returns focus to the opener.
    await user.click(deleteButton);
    modal = await screen.findByRole('dialog', { name: 'Eliminar combo' });
    await waitFor(() => expect(modal.contains(document.activeElement)).toBe(true));
    await user.keyboard('{Escape}');
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Eliminar combo' })).toBeNull()
    );
    expect(deleteButton).toHaveFocus();

    // Confirming removal marks bundles dirty and empties the section.
    await user.click(deleteButton);
    modal = await screen.findByRole('dialog', { name: 'Eliminar combo' });
    await user.click(within(modal).getByRole('button', { name: 'Eliminar combo' }));
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Eliminar combo' })).toBeNull()
    );
    expect(screen.getByText('No hay combos.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Guardar combos' })).toBeEnabled();

    await user.click(screen.getByRole('button', { name: 'Guardar combos' }));
    await waitFor(() => expect(mockApi.updateBundles).toHaveBeenCalledTimes(1));
    expect(mockApi.updateBundles).toHaveBeenCalledWith([]);
    expect(confirmSpy).not.toHaveBeenCalled();
    confirmSpy.mockRestore();
  });

  test('renders error banner when loading fails', async () => {
    mockApi.getBundles.mockRejectedValueOnce(new Error('Fallo de red'));
    renderWithRouter(<BundlesPage />);

    expect(await screen.findByRole('alert')).toHaveTextContent('Fallo de red');
  });
});
