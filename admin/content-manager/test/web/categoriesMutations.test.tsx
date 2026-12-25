// @vitest-environment jsdom
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import '@testing-library/jest-dom/vitest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mockApi, renderWithRouter } from './harness.tsx';
import { ApiRequestError } from '@web/api/client.ts';
import { CategoriesPage } from '@web/app/routes/CategoriesPage.tsx';

const FIXTURE = {
  rev: 5,
  nav_groups: [
    { id: 'alimentos', display_name: { default: 'Alimentos' }, active: true, sort_order: 10 },
    { id: 'bebidas', display_name: { default: 'Bebidas' }, active: true, sort_order: 20 },
  ],
  categories: [
    {
      id: 'cat-a',
      key: 'frutas',
      slug: 'frutas',
      display_name: { default: 'Frutas' },
      nav_group: 'alimentos',
      sort_order: 0,
      active: true,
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
  product_counts: { 'cat-a': 1 },
};

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  mockApi.getCategories.mockResolvedValue(FIXTURE as never);
  mockApi.createCategory.mockResolvedValue({ ok: true } as never);
  mockApi.updateCategory.mockResolvedValue({ ok: true } as never);
  mockApi.createNavGroup.mockResolvedValue({ ok: true } as never);
  mockApi.updateNavGroup.mockResolvedValue({ ok: true } as never);
  mockApi.deleteNavGroup.mockResolvedValue(undefined);
  mockApi.createSubcategory.mockResolvedValue({ ok: true } as never);
  mockApi.updateSubcategory.mockResolvedValue({ ok: true } as never);
  mockApi.deleteSubcategory.mockResolvedValue(undefined);
});

describe('CategoriesPage mutations', () => {
  it('creates and edits nav groups (order + active) via drawers and deletes via modal', async () => {
    const user = userEvent.setup();
    const promptSpy = vi.spyOn(window, 'prompt');
    const confirmSpy = vi.spyOn(window, 'confirm');

    renderWithRouter(<CategoriesPage />);
    await waitFor(() => expect(screen.getByText('Grupos (2)')).toBeInTheDocument());

    const groupSection = within(screen.getByRole('region', { name: 'Grupos de navegación' }));
    await user.click(groupSection.getByRole('button', { name: '+ Añadir' }));
    const createDialog = await screen.findByRole('dialog', { name: 'Nuevo grupo de navegación' });
    await user.type(within(createDialog).getByLabelText('Nombre visible'), 'Lácteos Fríos');
    await user.click(within(createDialog).getByRole('button', { name: 'Guardar' }));
    await waitFor(() =>
      expect(mockApi.createNavGroup).toHaveBeenCalledWith(
        {
          id: 'lacteos-frios',
          display_name: { default: 'Lácteos Fríos' },
          sort_order: 21,
          active: true,
        },
        5
      )
    );

    const groupsTable = within(groupSection.getByRole('table', { name: 'Grupos' }));
    const alimentosRow = groupsTable.getByText('Alimentos').closest('tr') as HTMLElement;
    await user.click(within(alimentosRow).getByRole('button', { name: 'Editar' }));
    const editDialog = await screen.findByRole('dialog', { name: 'Editar grupo de navegación' });
    const editForm = within(editDialog);
    const nameInput = editForm.getByLabelText('Nombre visible');
    await user.clear(nameInput);
    await user.type(nameInput, 'Alimentos Frescos');
    const orderInput = editForm.getByLabelText('Orden');
    await user.clear(orderInput);
    await user.type(orderInput, '15');
    await user.click(editForm.getByLabelText('Activo'));
    await user.click(editForm.getByRole('button', { name: 'Guardar' }));
    await waitFor(() =>
      expect(mockApi.updateNavGroup).toHaveBeenCalledWith('alimentos', 5, {
        display_name: { default: 'Alimentos Frescos' },
        active: false,
        sort_order: 15,
      })
    );

    // In-use group explains how many categories block deletion.
    const alimentosEditedRow = groupsTable.getByText('Alimentos').closest('tr') as HTMLElement;
    await user.click(within(alimentosEditedRow).getByRole('button', { name: 'Eliminar' }));
    const inUseModal = await screen.findByRole('dialog', { name: 'Eliminar grupo de navegación' });
    expect(within(inUseModal).getByText(/tiene 1 categoría asignada/)).toBeInTheDocument();
    expect(within(inUseModal).getByRole('button', { name: 'Eliminar grupo' })).toBeDisabled();
    await user.click(within(inUseModal).getByRole('button', { name: 'Cancelar' }));

    const bebidasRow = groupsTable.getByText('Bebidas').closest('tr') as HTMLElement;
    await user.click(within(bebidasRow).getByRole('button', { name: 'Eliminar' }));
    const deleteModal = await screen.findByRole('dialog', { name: 'Eliminar grupo de navegación' });
    await user.click(within(deleteModal).getByRole('button', { name: 'Eliminar grupo' }));
    await waitFor(() => expect(mockApi.deleteNavGroup).toHaveBeenCalledWith('bebidas', 5));
    expect(promptSpy).not.toHaveBeenCalled();
    expect(confirmSpy).not.toHaveBeenCalled();
  });

  it('creates and edits a category, and handles 409 conflicts inline with retry', async () => {
    const user = userEvent.setup();
    renderWithRouter(<CategoriesPage />);
    await waitFor(() => expect(screen.getByText('Categorías (1)')).toBeInTheDocument());

    const catSection = within(screen.getByRole('region', { name: 'Categorías' }));
    await user.click(catSection.getByRole('button', { name: '+ Añadir' }));
    const createDialog = await screen.findByRole('dialog', { name: 'Nueva categoría' });
    await user.type(within(createDialog).getByLabelText('Nombre visible'), 'Snacks');
    await user.click(within(createDialog).getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(mockApi.createCategory).toHaveBeenCalled());
    expect(mockApi.createCategory).toHaveBeenCalledWith(
      {
        id: 'snacks',
        key: 'snacks',
        slug: 'snacks',
        display_name: { default: 'Snacks' },
        nav_group: '',
        description: '',
        sort_order: 1,
        active: true,
      },
      5
    );

    await user.click(catSection.getByRole('button', { name: 'Editar' }));
    const editDialog = await screen.findByRole('dialog', { name: 'Editar categoría' });
    const editForm = within(editDialog);
    expect(editForm.queryByLabelText('Identificador')).not.toBeInTheDocument();
    const nameInput = editForm.getByLabelText('Nombre visible');
    await user.clear(nameInput);
    await user.type(nameInput, 'Frutas Editadas');
    await user.click(editForm.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(mockApi.updateCategory).toHaveBeenCalledTimes(1));
    const [editedId, changes, editedRev] = mockApi.updateCategory.mock.calls[0];
    expect(editedId).toBe('cat-a');
    expect(editedRev).toBe(5);
    expect(changes).toMatchObject({
      display_name: { default: 'Frutas Editadas' },
      slug: 'frutas',
      nav_group: 'alimentos',
      active: true,
    });
    expect(changes).not.toHaveProperty('id');
    expect(changes).not.toHaveProperty('key');

    mockApi.updateCategory.mockRejectedValueOnce(new ApiRequestError('stale', 409));
    await user.click(catSection.getByRole('button', { name: 'Editar' }));
    const conflictDialog = await screen.findByRole('dialog', { name: 'Editar categoría' });
    const conflictForm = within(conflictDialog);
    const conflictName = conflictForm.getByLabelText('Nombre visible');
    await user.clear(conflictName);
    await user.type(conflictName, 'Frutas Nuevas');
    await user.click(conflictForm.getByRole('button', { name: 'Guardar' }));
    await waitFor(() =>
      expect(conflictForm.getByRole('alert')).toHaveTextContent(/La categoría cambió/)
    );
    expect(catSection.getByRole('table', { name: 'Categorías' })).toBeInTheDocument();

    await user.click(conflictForm.getByRole('button', { name: 'Reintentar' }));
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Editar categoría' })).not.toBeInTheDocument()
    );
    expect(mockApi.updateCategory).toHaveBeenCalledTimes(3);
    expect(catSection.getByRole('table', { name: 'Categorías' })).toBeInTheDocument();
  });

  it('edits, creates and deletes subcategories (PATCH omits id, includes description)', async () => {
    const user = userEvent.setup();
    const confirmSpy = vi.spyOn(window, 'confirm');

    renderWithRouter(<CategoriesPage />);
    await waitFor(() => expect(screen.getByText('Categorías (1)')).toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: 'Expandir todo' }));
    await waitFor(() => expect(screen.getByText('Cítricos')).toBeInTheDocument());
    const list = screen.getByRole('list', { name: 'Subcategorías de Frutas' });

    // Edit: id is immutable and never sent in the PATCH; description is.
    await user.click(within(list).getByRole('button', { name: 'Editar' }));
    expect(
      screen.getByText(/Clave que usan los productos para esta subcategoría/)
    ).toBeInTheDocument();
    const titleInput = screen.getByLabelText('Título');
    await user.clear(titleInput);
    await user.type(titleInput, 'Cítricos Dulces');
    await user.type(screen.getByLabelText('Descripción'), 'Con cáscara dulce');
    await user.click(screen.getByLabelText('Activa'));
    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(mockApi.updateSubcategory).toHaveBeenCalledTimes(1));
    const [, subId, payload, rev] = mockApi.updateSubcategory.mock.calls[0];
    expect(mockApi.updateSubcategory.mock.calls[0][0]).toBe('cat-a');
    expect(subId).toBe('sub-1');
    expect(rev).toBe(5);
    expect(payload).not.toHaveProperty('id');
    expect(payload).toEqual({
      title: 'Cítricos Dulces',
      product_key: 'Citricos',
      slug: 'citricos',
      description: 'Con cáscara dulce',
      order: 0,
      enabled: false,
    });

    // Create: all fields, including description/order/enabled.
    await user.click(screen.getByRole('button', { name: '+ Añadir subcategoría' }));
    fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'Tropicales' } });
    await user.type(screen.getByLabelText('Clave para productos'), 'Tropicales');
    await user.type(screen.getByLabelText('Descripción'), 'Frutas tropicales');
    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(mockApi.createSubcategory).toHaveBeenCalledTimes(1));
    expect(mockApi.createSubcategory).toHaveBeenCalledWith(
      'cat-a',
      {
        id: 'tropicales',
        title: 'Tropicales',
        product_key: 'Tropicales',
        slug: 'tropicales',
        description: 'Frutas tropicales',
        order: 10,
        enabled: true,
      },
      5
    );

    // Delete goes through an accessible Modal (no window.confirm).
    const refreshedList = screen.getByRole('list', { name: 'Subcategorías de Frutas' });
    await user.click(within(refreshedList).getByRole('button', { name: 'Eliminar' }));
    const modal = await screen.findByRole('dialog', { name: 'Eliminar subcategoría' });
    await user.click(within(modal).getByRole('button', { name: 'Eliminar subcategoría' }));
    await waitFor(() =>
      expect(mockApi.deleteSubcategory).toHaveBeenCalledWith('cat-a', 'sub-1', 5)
    );
    expect(confirmSpy).not.toHaveBeenCalled();
  });
});
