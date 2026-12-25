// @vitest-environment jsdom
// Plan 192 + 317: CategoriesPage coverage — search (accent-insensitive, groups
// and subcategories), status filter, expand-all, Drawer form / auto-slug, all
// fields on create, delete via accessible Modal with reassignment, usage
// warning, reorder, action errors that keep the table, and keyboard/focus
// behavior of overlays.

import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import '@testing-library/jest-dom/vitest';
import { describe, test, expect, vi, beforeEach } from 'vitest';
import { renderWithRouter, mockApi } from './harness.tsx';
import { CategoriesPage } from '@web/app/routes/CategoriesPage.tsx';

function categoryFixture(overrides: Record<string, unknown> = {}) {
  return {
    id: 'cat-a',
    key: 'frutas',
    slug: 'frutas',
    display_name: { default: 'Frutas' },
    nav_group: undefined,
    sort_order: 0,
    active: true,
    subcategories: [],
    ...overrides,
  };
}

const CATEGORIES_FIXTURE = {
  rev: 7,
  categories: [
    categoryFixture(),
    categoryFixture({
      id: 'cat-b',
      key: 'verduras',
      slug: 'verduras',
      display_name: { default: 'Verduras' },
      sort_order: 1,
    }),
    categoryFixture({
      id: 'cat-c',
      key: 'lacteos',
      slug: 'lacteos',
      display_name: { default: 'Lácteos' },
      sort_order: 2,
      active: false,
    }),
  ],
  nav_groups: [],
  product_counts: { 'cat-a': 2, 'cat-b': 0, 'cat-c': 0 },
};

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  mockApi.getCategories.mockResolvedValue(
    CATEGORIES_FIXTURE as unknown as Awaited<ReturnType<typeof mockApi.getCategories>>
  );
  mockApi.deleteCategory.mockResolvedValue(undefined);
  mockApi.createCategory.mockResolvedValue({ ok: true } as never);
  mockApi.reorderCategories.mockResolvedValue({
    status: 'ok',
    reordered: 3,
    rev: 8,
  } as never);
  mockApi.reorderSubcategories.mockResolvedValue({
    status: 'ok',
    reordered: 2,
    rev: 8,
  } as never);
});

describe('CategoriesPage (component)', () => {
  test('search filters by name, key, slug and folds accents', async () => {
    const user = userEvent.setup();
    renderWithRouter(<CategoriesPage />);
    await waitFor(() => expect(screen.getByText('Categorías (3)')).toBeInTheDocument());

    await user.type(screen.getByLabelText('Buscar categoría'), 'verd');
    await waitFor(() => expect(screen.getByText('Categorías (1)')).toBeInTheDocument());
    expect(screen.getByText('Verduras')).toBeInTheDocument();
    expect(screen.queryByText('Frutas')).not.toBeInTheDocument();

    await user.clear(screen.getByLabelText('Buscar categoría'));
    await user.type(screen.getByLabelText('Buscar categoría'), 'lacteos');
    await waitFor(() => expect(screen.getByText('Categorías (1)')).toBeInTheDocument());
    expect(screen.getByText('Lácteos')).toBeInTheDocument();
  });

  test('search also matches nav group display names and subcategory titles', async () => {
    const user = userEvent.setup();
    mockApi.getCategories.mockResolvedValue({
      rev: 7,
      nav_groups: [{ id: 'despensa', display_name: { default: 'Despensa' }, sort_order: 0 }],
      categories: [
        categoryFixture({
          nav_group: 'despensa',
          subcategories: [
            {
              id: 'sub-1',
              title: 'Cítricos',
              product_key: 'Citricos',
              slug: 'citricos',
              order: 0,
              enabled: true,
            },
          ],
        }),
        categoryFixture({
          id: 'cat-b',
          key: 'aseo',
          slug: 'aseo',
          display_name: { default: 'Aseo' },
          sort_order: 1,
        }),
      ],
      product_counts: {},
    } as unknown as Awaited<ReturnType<typeof mockApi.getCategories>>);

    renderWithRouter(<CategoriesPage />);
    await waitFor(() => expect(screen.getByText('Categorías (2)')).toBeInTheDocument());

    await user.type(screen.getByLabelText('Buscar categoría'), 'despensa');
    await waitFor(() => expect(screen.getByText('Categorías (1)')).toBeInTheDocument());
    expect(screen.getByText('Frutas')).toBeInTheDocument();

    await user.clear(screen.getByLabelText('Buscar categoría'));
    await user.type(screen.getByLabelText('Buscar categoría'), 'citricos');
    await waitFor(() => expect(screen.getByText('Categorías (1)')).toBeInTheDocument());
    expect(screen.getByText('Frutas')).toBeInTheDocument();
  });

  test('status filter narrows to active or inactive only', async () => {
    const user = userEvent.setup();
    renderWithRouter(<CategoriesPage />);
    await waitFor(() => expect(screen.getByText('Categorías (3)')).toBeInTheDocument());

    await user.selectOptions(screen.getByLabelText('Filtrar por estado'), 'inactive');
    await waitFor(() => expect(screen.getByText('Categorías (1)')).toBeInTheDocument());
    expect(screen.getByText('Lácteos')).toBeInTheDocument();
    expect(screen.queryByText('Frutas')).not.toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Filtrar por estado'), 'active');
    await waitFor(() => expect(screen.getByText('Categorías (2)')).toBeInTheDocument());
  });

  test('expand-all reveals subcategories inside a single colSpan detail row', async () => {
    const user = userEvent.setup();
    mockApi.getCategories.mockResolvedValue({
      rev: 7,
      categories: [
        {
          ...categoryFixture(),
          subcategories: [
            {
              id: 'sub-1',
              title: 'Cítricos',
              product_key: 'Citricos',
              slug: 'citricos',
              order: 0,
              enabled: true,
            },
          ],
        },
      ],
      nav_groups: [],
      product_counts: {},
    } as unknown as Awaited<ReturnType<typeof mockApi.getCategories>>);

    renderWithRouter(<CategoriesPage />);
    await waitFor(() => expect(screen.getByText('Categorías (1)')).toBeInTheDocument());
    expect(screen.queryByText(/Subcategorías \(1\)/)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Expandir todo' }));
    await waitFor(() => expect(screen.getByText(/Subcategorías \(1\)/)).toBeInTheDocument());
    expect(screen.getByText('Cítricos')).toBeInTheDocument();

    const table = screen.getByRole('table', { name: 'Categorías' });
    const detailRows = table.querySelectorAll('tbody tr:has(td[colspan])');
    expect(detailRows).toHaveLength(1);
    expect(table.querySelectorAll('tbody tr:not(:has(td[colspan]))')).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: 'Colapsar todo' }));
    await waitFor(() => expect(screen.queryByText(/Subcategorías \(1\)/)).not.toBeInTheDocument());
  });

  test('auto-slug folds accents when adding a category', async () => {
    const user = userEvent.setup();
    renderWithRouter(<CategoriesPage />);
    await waitFor(() => expect(screen.getByText('Categorías (3)')).toBeInTheDocument());

    const region = within(screen.getByRole('region', { name: 'Categorías' }));
    await user.click(region.getByRole('button', { name: '+ Añadir' }));
    const dialog = await screen.findByRole('dialog', { name: 'Nueva categoría' });

    fireEvent.change(within(dialog).getByLabelText('Nombre visible'), {
      target: { value: 'Lácteos Ñandú' },
    });

    expect(within(dialog).getByLabelText('Identificador')).toHaveValue('lacteos-nandu');
    expect(within(dialog).getByLabelText('Clave para productos')).toHaveValue('lacteos-nandu');
    expect(within(dialog).getByLabelText('Slug')).toHaveValue('lacteos-nandu');
  });

  test('creating a category sends all form fields', async () => {
    const user = userEvent.setup();
    mockApi.getCategories.mockResolvedValue({
      ...CATEGORIES_FIXTURE,
      nav_groups: [
        { id: 'alimentos', display_name: { default: 'Alimentos' }, sort_order: 0, active: true },
      ],
    } as unknown as Awaited<ReturnType<typeof mockApi.getCategories>>);
    renderWithRouter(<CategoriesPage />);
    await waitFor(() => expect(screen.getByText('Categorías (3)')).toBeInTheDocument());

    const region = within(screen.getByRole('region', { name: 'Categorías' }));
    await user.click(region.getByRole('button', { name: '+ Añadir' }));
    const dialog = await screen.findByRole('dialog', { name: 'Nueva categoría' });
    const form = within(dialog);

    await user.type(form.getByLabelText('Nombre visible'), 'Snacks');
    await user.selectOptions(form.getByLabelText('Grupo de navegación'), 'alimentos');
    await user.type(form.getByLabelText('Descripción'), 'Botanas y galletas');
    await user.clear(form.getByLabelText('Orden'));
    await user.type(form.getByLabelText('Orden'), '25');
    await user.click(form.getByLabelText('Activa'));
    await user.click(form.getByRole('button', { name: 'Guardar' }));

    await waitFor(() => expect(mockApi.createCategory).toHaveBeenCalled());
    expect(mockApi.createCategory).toHaveBeenCalledWith(
      {
        id: 'snacks',
        key: 'snacks',
        slug: 'snacks',
        display_name: { default: 'Snacks' },
        nav_group: 'alimentos',
        description: 'Botanas y galletas',
        sort_order: 25,
        active: false,
      },
      7
    );
  });

  test('drawer traps focus and closes with Escape returning focus to opener', async () => {
    const user = userEvent.setup();
    renderWithRouter(<CategoriesPage />);
    await waitFor(() => expect(screen.getByText('Categorías (3)')).toBeInTheDocument());

    const region = within(screen.getByRole('region', { name: 'Categorías' }));
    const addButton = region.getByRole('button', { name: '+ Añadir' });
    await user.click(addButton);
    const dialog = await screen.findByRole('dialog', { name: 'Nueva categoría' });
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));

    await user.keyboard('{Escape}');
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Nueva categoría' })).not.toBeInTheDocument()
    );
    expect(addButton).toHaveFocus();
  });

  test('delete offers reassignment via modal, warns about use and reports the target', async () => {
    const user = userEvent.setup();
    const promptSpy = vi.spyOn(window, 'prompt');
    mockApi.getCategories.mockResolvedValue({
      ...CATEGORIES_FIXTURE,
      categories: [
        {
          ...categoryFixture(),
          subcategories: [
            {
              id: 'sub-1',
              title: 'Cítricos',
              product_key: 'Citricos',
              slug: 'citricos',
              order: 0,
              enabled: true,
            },
          ],
        },
        ...CATEGORIES_FIXTURE.categories.slice(1),
      ],
    } as unknown as Awaited<ReturnType<typeof mockApi.getCategories>>);

    renderWithRouter(<CategoriesPage />);
    await waitFor(() => expect(screen.getByText('Categorías (3)')).toBeInTheDocument());

    // Usage indicator in the row from product_counts.
    const table = within(screen.getByRole('table', { name: 'Categorías' }));
    const firstRow = table.getAllByRole('row')[1];
    expect(within(firstRow).getByText('2')).toBeInTheDocument();

    await user.click(within(firstRow).getByRole('button', { name: 'Eliminar' }));
    const modal = await screen.findByRole('dialog', { name: 'Eliminar categoría' });
    expect(within(modal).getByText(/tiene 2 productos/)).toBeInTheDocument();
    expect(within(modal).getByText(/1 subcategoría/)).toBeInTheDocument();
    await waitFor(() => expect(modal.contains(document.activeElement)).toBe(true));

    const confirm = within(modal).getByRole('button', { name: 'Eliminar categoría' });
    expect(confirm).toBeDisabled();
    await user.selectOptions(within(modal).getByLabelText('Categoría destino'), 'cat-b');
    expect(confirm).toBeEnabled();
    await user.click(confirm);

    await waitFor(() => {
      expect(mockApi.deleteCategory).toHaveBeenCalledWith('cat-a', 7, 'cat-b');
    });
    await waitFor(() =>
      expect(
        screen.getByText('Categoría eliminada, productos reasignados a Verduras ✓')
      ).toBeInTheDocument()
    );
    expect(promptSpy).not.toHaveBeenCalled();
    promptSpy.mockRestore();
  });

  test('delete without reassignment reports the plain message', async () => {
    const user = userEvent.setup();
    mockApi.getCategories.mockResolvedValue({
      ...CATEGORIES_FIXTURE,
      product_counts: { 'cat-a': 0, 'cat-b': 0, 'cat-c': 0 },
    } as unknown as Awaited<ReturnType<typeof mockApi.getCategories>>);
    renderWithRouter(<CategoriesPage />);
    await waitFor(() => expect(screen.getByText('Categorías (3)')).toBeInTheDocument());

    await user.click(screen.getAllByRole('button', { name: 'Eliminar' })[0]);
    const modal = await screen.findByRole('dialog', { name: 'Eliminar categoría' });
    expect(within(modal).getByText(/no tiene productos asociados/)).toBeInTheDocument();
    await user.click(within(modal).getByRole('button', { name: 'Eliminar categoría' }));

    await waitFor(() => {
      expect(mockApi.deleteCategory).toHaveBeenCalledWith('cat-a', 7, undefined);
    });
    await waitFor(() => expect(screen.getByText('Categoría eliminada ✓')).toBeInTheDocument());
  });

  test('action errors stay inline and do not replace the page or table', async () => {
    const user = userEvent.setup();
    mockApi.deleteCategory.mockRejectedValueOnce(
      new Error('La categoría está en uso por productos')
    );
    renderWithRouter(<CategoriesPage />);
    await waitFor(() => expect(screen.getByText('Categorías (3)')).toBeInTheDocument());

    await user.click(screen.getAllByRole('button', { name: 'Eliminar' })[0]);
    const modal = await screen.findByRole('dialog', { name: 'Eliminar categoría' });
    await user.selectOptions(within(modal).getByLabelText('Categoría destino'), 'cat-b');
    await user.click(within(modal).getByRole('button', { name: 'Eliminar categoría' }));

    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent('La categoría está en uso por productos')
    );
    expect(screen.getByRole('table', { name: 'Categorías' })).toBeInTheDocument();
    expect(screen.getByText('Frutas')).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Eliminar categoría' })).not.toBeInTheDocument();
  });

  test('initial load error keeps the page header and offers retry', async () => {
    const user = userEvent.setup();
    mockApi.getCategories.mockRejectedValueOnce(new Error('Sin conexión con el servidor'));
    renderWithRouter(<CategoriesPage />);

    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent('Sin conexión con el servidor')
    );
    expect(screen.getByRole('main', { name: 'Categorías' })).toBeInTheDocument();
    expect(screen.queryByRole('table', { name: 'Categorías' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    await waitFor(() => expect(screen.getByText('Categorías (3)')).toBeInTheDocument());
    expect(screen.getByRole('table', { name: 'Categorías' })).toBeInTheDocument();
  });

  test('reorder calls reorderCategories only when unfiltered', async () => {
    const user = userEvent.setup();
    renderWithRouter(<CategoriesPage />);
    await waitFor(() => expect(screen.getByText('Categorías (3)')).toBeInTheDocument());

    expect(screen.getByRole('button', { name: 'Subir Frutas' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Bajar Frutas' }));
    await waitFor(() =>
      expect(mockApi.reorderCategories).toHaveBeenCalledWith(['cat-b', 'cat-a', 'cat-c'], 7)
    );
    await waitFor(() => expect(screen.getByText('Categorías reordenadas ✓')).toBeInTheDocument());

    await user.type(screen.getByLabelText('Buscar categoría'), 'ver');
    await waitFor(() => expect(screen.getByText('Categorías (1)')).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: 'Bajar Frutas' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Subir Verduras' })).not.toBeInTheDocument();
  });

  test('subcategory reorder calls reorderSubcategories', async () => {
    const user = userEvent.setup();
    mockApi.getCategories.mockResolvedValue({
      rev: 7,
      categories: [
        {
          ...categoryFixture(),
          subcategories: [
            {
              id: 'sub-1',
              title: 'Cítricos',
              product_key: 'Citricos',
              slug: 'citricos',
              order: 0,
              enabled: true,
            },
            {
              id: 'sub-2',
              title: 'Tropicales',
              product_key: 'Tropicales',
              slug: 'tropicales',
              order: 10,
              enabled: true,
            },
          ],
        },
      ],
      nav_groups: [],
      product_counts: {},
    } as unknown as Awaited<ReturnType<typeof mockApi.getCategories>>);

    renderWithRouter(<CategoriesPage />);
    await waitFor(() => expect(screen.getByText('Categorías (1)')).toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: 'Expandir todo' }));
    await waitFor(() => expect(screen.getByText('Cítricos')).toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: 'Bajar Cítricos' }));
    await waitFor(() =>
      expect(mockApi.reorderSubcategories).toHaveBeenCalledWith('cat-a', ['sub-2', 'sub-1'], 7)
    );
  });
});
