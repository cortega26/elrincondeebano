// @vitest-environment jsdom
// Plan 127 F2.1 + 317: category undo/redo at the component level — create a
// category, undo it (delete op through the batch endpoint), redo it, plus the
// explanation shown when an undo conflicts (key/slug now in use).

import { screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import '@testing-library/jest-dom/vitest';
import { describe, test, expect, beforeEach } from 'vitest';
import { renderWithRouter, mockApi } from './harness.tsx';
import { ApiRequestError } from '@web/api/client.ts';
import { CategoriesPage } from '@web/app/routes/CategoriesPage.tsx';
import { CATEGORY_REDO_KEY, CATEGORY_UNDO_KEY } from '@web/app/routes/categoryUndo.ts';

beforeEach(() => {
  window.sessionStorage.clear();
  mockApi.batchUpdateCategories.mockClear();
  mockApi.updateCategory.mockClear();
  mockApi.createCategory.mockClear();
  mockApi.deleteCategory.mockClear();
  mockApi.getCategories.mockReset();
  mockApi.getCategories.mockResolvedValue({
    rev: 5,
    nav_groups: [],
    categories: [
      {
        id: 'cat-a',
        key: 'cata',
        slug: 'cat-a',
        display_name: { default: 'Cat A' },
        active: true,
        sort_order: 0,
      },
    ],
  } as never);
  mockApi.createCategory.mockResolvedValue({});
  mockApi.deleteCategory.mockResolvedValue({});
  mockApi.updateCategory.mockResolvedValue({});
  mockApi.batchUpdateCategories.mockResolvedValue({ command_id: 'x', status: 'ok', applied: 1 });
  mockApi.createNavGroup.mockResolvedValue({});
  mockApi.updateNavGroup.mockResolvedValue({});
  mockApi.deleteNavGroup.mockResolvedValue({});
  mockApi.createSubcategory.mockResolvedValue({});
  mockApi.updateSubcategory.mockResolvedValue({});
  mockApi.deleteSubcategory.mockResolvedValue({});
});

describe('CategoriesPage undo/redo (plan 127 F2.1)', () => {
  test('creating a category enables undo; undo sends a delete op', async () => {
    const user = userEvent.setup();
    renderWithRouter(<CategoriesPage />);
    await waitFor(() => {
      expect(screen.getByText('Cat A')).toBeInTheDocument();
    });

    const undoBtn = screen.getByRole('button', { name: '↩ Deshacer categoría' });
    expect(undoBtn).toBeDisabled();

    const categoriesSection = screen.getByRole('region', { name: 'Categorías' });
    await user.click(within(categoriesSection).getByRole('button', { name: '+ Añadir' }));
    const dialog = await screen.findByRole('dialog', { name: 'Nueva categoría' });
    await user.type(within(dialog).getByLabelText('Identificador'), 'cat-b');
    await user.type(within(dialog).getByLabelText('Clave para productos'), 'catb');
    await user.type(within(dialog).getByLabelText('Slug'), 'cat-b');
    await user.type(within(dialog).getByLabelText('Nombre visible'), 'Cat B');
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));

    await waitFor(() => expect(mockApi.createCategory).toHaveBeenCalled());
    expect(undoBtn).toBeEnabled();

    await user.click(undoBtn);
    await waitFor(() => {
      expect(mockApi.batchUpdateCategories).toHaveBeenCalled();
    });
    const [ops] = mockApi.batchUpdateCategories.mock.calls[0];
    expect(ops).toEqual([{ type: 'delete', category: { id: 'cat-b' } }]);
  });

  test('update → undo → redo restores the post-edit record (plan 129)', async () => {
    const user = userEvent.setup();
    renderWithRouter(<CategoriesPage />);
    await waitFor(() => {
      expect(screen.getByText('Cat A')).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: 'Editar' }));
    const dialog = await screen.findByRole('dialog', { name: 'Editar categoría' });
    const displayName = within(dialog).getByLabelText('Nombre visible');
    await user.clear(displayName);
    await user.type(displayName, 'Cat A Editada');
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));

    await waitFor(() => expect(mockApi.updateCategory).toHaveBeenCalled());

    await user.click(screen.getByRole('button', { name: '↩ Deshacer categoría' }));
    await waitFor(() => {
      expect(mockApi.batchUpdateCategories).toHaveBeenCalledTimes(1);
    });
    const [undoOps] = mockApi.batchUpdateCategories.mock.calls[0];
    expect(undoOps).toEqual([
      {
        type: 'upsert',
        category: expect.objectContaining({ id: 'cat-a', display_name: { default: 'Cat A' } }),
      },
    ]);

    const redoBtn = screen.getByRole('button', { name: '↪ Rehacer categoría' });
    await waitFor(() => {
      expect(redoBtn).toBeEnabled();
    });
    await user.click(redoBtn);
    await waitFor(() => {
      expect(mockApi.batchUpdateCategories).toHaveBeenCalledTimes(2);
    });
    const [redoOps] = mockApi.batchUpdateCategories.mock.calls[1];
    expect(redoOps).toEqual([
      {
        type: 'upsert',
        category: expect.objectContaining({
          id: 'cat-a',
          display_name: { default: 'Cat A Editada' },
        }),
      },
    ]);
  });

  test('redo of a legacy update entry (no next) falls back to previous (plan 129)', async () => {
    window.sessionStorage.setItem(
      CATEGORY_REDO_KEY,
      JSON.stringify([
        {
          op: 'update',
          id: 'cat-a',
          previous: { key: 'cata', slug: 'cat-a', display_name: { default: 'Cat A' } },
        },
      ])
    );

    const user = userEvent.setup();
    renderWithRouter(<CategoriesPage />);
    await waitFor(() => {
      expect(screen.getByText('Cat A')).toBeInTheDocument();
    });

    const redoBtn = screen.getByRole('button', { name: '↪ Rehacer categoría' });
    expect(redoBtn).toBeEnabled();
    await user.click(redoBtn);
    await waitFor(() => {
      expect(mockApi.batchUpdateCategories).toHaveBeenCalledTimes(1);
    });
    const [ops] = mockApi.batchUpdateCategories.mock.calls[0];
    expect(ops).toEqual([
      {
        type: 'upsert',
        category: expect.objectContaining({ key: 'cata', slug: 'cat-a' }),
      },
    ]);
  });

  test('undo conflict (409) explains the collision and keeps the page usable', async () => {
    window.sessionStorage.setItem(
      CATEGORY_UNDO_KEY,
      JSON.stringify([
        {
          op: 'update',
          id: 'cat-a',
          previous: {
            id: 'cat-a',
            key: 'cata',
            slug: 'cat-a',
            display_name: { default: 'Cat A' },
          },
          next: {
            id: 'cat-a',
            key: 'cata',
            slug: 'cat-a',
            display_name: { default: 'Cat A 2' },
          },
        },
      ])
    );
    mockApi.batchUpdateCategories.mockRejectedValueOnce(new ApiRequestError('conflict', 409));

    const user = userEvent.setup();
    renderWithRouter(<CategoriesPage />);
    await waitFor(() => expect(screen.getByText('Cat A')).toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: '↩ Deshacer categoría' }));
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(
        /No se pudo deshacer: la clave o el slug ya está en uso/
      )
    );
    expect(screen.getByRole('table', { name: 'Categorías' })).toBeInTheDocument();
    expect(mockApi.getCategories).toHaveBeenCalledTimes(2);
  });
});
