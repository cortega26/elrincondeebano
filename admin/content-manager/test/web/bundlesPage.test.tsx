// @vitest-environment jsdom
import { screen, waitFor } from '@testing-library/react';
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
  });

  test('shows empty state when no bundles exist and lets operator create first combo', async () => {
    const user = userEvent.setup();
    mockApi.getBundles.mockResolvedValueOnce({ bundles: [] });
    renderWithRouter(<BundlesPage />);

    expect(await screen.findByText('No hay combos.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Crear primer combo/i }));
    expect(screen.getByLabelText('ID del combo 1')).toBeInTheDocument();
  });

  test('toggles primary/secondary categories and saves featured section', async () => {
    const user = userEvent.setup();
    renderWithRouter(<BundlesPage />);
    await screen.findByDisplayValue('combo-desayuno');

    const checkboxes = screen.getAllByRole('checkbox');
    expect(checkboxes.length).toBeGreaterThanOrEqual(2);
    await user.click(checkboxes[1]);

    await user.click(screen.getByRole('button', { name: /Guardar destacados/i }));
    await waitFor(() => expect(mockApi.updateFeatured).toHaveBeenCalledTimes(1));
    expect(await screen.findByRole('status')).toHaveTextContent('Destacados guardados');
  });

  test('renders error banner when loading fails', async () => {
    mockApi.getBundles.mockRejectedValueOnce(new Error('Fallo de red'));
    renderWithRouter(<BundlesPage />);

    expect(await screen.findByRole('alert')).toHaveTextContent('Fallo de red');
  });
});
