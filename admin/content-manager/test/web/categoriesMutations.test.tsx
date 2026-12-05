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
  it('creates and edits nav groups and deletes a nav group when confirmed', async () => {
    const user = userEvent.setup();
    vi.spyOn(window, 'prompt').mockReturnValue('Alimentos Frescos');
    vi.spyOn(window, 'confirm').mockReturnValue(true);

    renderWithRouter(<CategoriesPage />);
    await waitFor(() => expect(screen.getByText('Grupos (1)')).toBeInTheDocument());

    const groupSection = within(screen.getByRole('region', { name: 'Grupos de navegación' }));
    await user.click(groupSection.getByRole('button', { name: '+ Añadir' }));
    fireEvent.change(groupSection.getByLabelText('id:'), { target: { value: 'bebidas' } });
    fireEvent.change(groupSection.getByLabelText('display_name:'), {
      target: { value: 'Bebidas' },
    });
    await user.click(groupSection.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(mockApi.createNavGroup).toHaveBeenCalled());

    await user.click(groupSection.getByRole('button', { name: 'Editar' }));
    await waitFor(() =>
      expect(mockApi.updateNavGroup).toHaveBeenCalledWith('alimentos', 5, {
        display_name: { default: 'Alimentos Frescos' },
        active: true,
      })
    );

    await user.click(groupSection.getByRole('button', { name: 'Eliminar' }));
    await waitFor(() => expect(mockApi.deleteNavGroup).toHaveBeenCalledWith('alimentos', 5));
  });

  it('creates and edits a category, and handles 409 conflicts with retry', async () => {
    const user = userEvent.setup();
    renderWithRouter(<CategoriesPage />);
    await waitFor(() => expect(screen.getByText('Categorías (1)')).toBeInTheDocument());

    const catSection = within(screen.getByRole('region', { name: 'Categorías' }));
    await user.click(catSection.getByRole('button', { name: '+ Añadir' }));
    fireEvent.change(catSection.getByLabelText('id:'), { target: { value: 'snacks' } });
    fireEvent.change(catSection.getByLabelText('display_name:'), { target: { value: 'Snacks' } });
    await user.click(catSection.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(mockApi.createCategory).toHaveBeenCalled());

    await user.click(catSection.getByRole('button', { name: 'Editar' }));
    await user.click(catSection.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(mockApi.updateCategory).toHaveBeenCalled());

    mockApi.updateCategory.mockRejectedValueOnce(new ApiRequestError('stale', 409));
    await user.click(catSection.getByRole('button', { name: 'Editar' }));
    await user.click(catSection.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/La categoría cambió/));
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    await waitFor(() => expect(screen.getByText('Categorías (1)')).toBeInTheDocument());
  });

  it('expands subcategories and deletes a subcategory when confirmed', async () => {
    const user = userEvent.setup();
    vi.spyOn(window, 'confirm').mockReturnValue(true);

    renderWithRouter(<CategoriesPage />);
    await waitFor(() => expect(screen.getByText('Categorías (1)')).toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: 'Expandir todo' }));
    await waitFor(() => expect(screen.getByText('Cítricos')).toBeInTheDocument());

    const deleteButtons = screen.getAllByRole('button', { name: 'Eliminar' });
    await user.click(deleteButtons[deleteButtons.length - 1]);
    await waitFor(() =>
      expect(mockApi.deleteSubcategory).toHaveBeenCalledWith('cat-a', 'sub-1', 5)
    );
  });
});
