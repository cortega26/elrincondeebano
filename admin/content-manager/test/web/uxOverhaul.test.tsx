// @vitest-environment jsdom
// Plan 297: unit tests for the new UX overhaul surfaces —
// CommandPalette, CatalogKpiStrip, ProductForm drawer + live pricing + dropzone.

import { screen, waitFor, fireEvent } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import '@testing-library/jest-dom/vitest';
import { describe, test, expect, vi, beforeEach } from 'vitest';
import { renderWithRouter, mockApi, productA } from './harness.tsx';
import { CommandPalette } from '@web/app/components/CommandPalette.tsx';
import { CatalogKpiStrip } from '@web/app/components/CatalogKpiStrip.tsx';
import { ProductForm, computeLivePricing } from '@web/app/components/ProductForm.tsx';
import { ProductImageUploader } from '@web/app/components/ProductImageUploader.tsx';
import { ProductsPage } from '@web/app/routes/ProductsPage.tsx';

beforeEach(() => {
  vi.clearAllMocks();
  mockApi.getProducts.mockResolvedValue({
    items: [productA],
    total: 1,
    page: 1,
    pageSize: 50,
  });
  mockApi.getCategories.mockResolvedValue({
    categories: [
      { id: 'c1', key: 'despensa', slug: 'despensa', display_name: { default: 'Despensa' } },
    ],
  } as unknown as Awaited<ReturnType<typeof mockApi.getCategories>>);
  mockApi.getMedia.mockResolvedValue({
    items: [],
    summary: { total: 0, active: 0, orphans: 0, generated: 0, staged: 0, missing: 0 },
    intents: [],
  } as unknown as Awaited<ReturnType<typeof mockApi.getMedia>>);
});

describe('computeLivePricing (plan 297)', () => {
  test('computes final price and discount percentage', () => {
    expect(computeLivePricing('5000', '1000')).toEqual({
      price: 5000,
      discount: 1000,
      finalPrice: 4000,
      discountPercent: 20,
      valid: true,
    });
  });

  test('marks invalid when discount >= price', () => {
    expect(computeLivePricing('1000', '1000').valid).toBe(false);
    expect(computeLivePricing('0', '0').valid).toBe(false);
  });
});

describe('CatalogKpiStrip (plan 297)', () => {
  test('renders KPI counts and invokes filter toggles including En stock', async () => {
    const user = userEvent.setup();
    const onShowAll = vi.fn();
    const onToggleInStock = vi.fn();
    const onToggleOutOfStock = vi.fn();
    const onToggleDiscounted = vi.fn();
    const onToggleMissingImage = vi.fn();

    renderWithRouter(
      <CatalogKpiStrip
        metrics={{
          total: 42,
          inStock: 39,
          outOfStock: 3,
          discounted: 7,
          missingImage: 2,
          sampled: false,
        }}
        inStockActive={false}
        outOfStockActive={false}
        discountedActive={false}
        missingImageActive={false}
        onShowAll={onShowAll}
        onToggleInStock={onToggleInStock}
        onToggleOutOfStock={onToggleOutOfStock}
        onToggleDiscounted={onToggleDiscounted}
        onToggleMissingImage={onToggleMissingImage}
      />
    );

    expect(screen.getByText('42')).toBeInTheDocument();
    expect(screen.getByText('39')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /En stock/i }));
    expect(onToggleInStock).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: /Sin stock/i }));
    expect(onToggleOutOfStock).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: /Con descuento/i }));
    expect(onToggleDiscounted).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: /Sin imagen/i }));
    expect(onToggleMissingImage).toHaveBeenCalledTimes(1);
  });
});

describe('Stock tri-state filter in ProductsPage (plan 297)', () => {
  test('filters in-stock (out_of_stock=false) and out-of-stock (out_of_stock=true)', async () => {
    const user = userEvent.setup();
    renderWithRouter(<ProductsPage />);
    await waitFor(() => expect(screen.getByText('Producto A')).toBeInTheDocument());

    const stockSelect = screen.getByLabelText('Filtrar por stock');
    mockApi.getProducts.mockClear();
    await user.selectOptions(stockSelect, 'false');
    await waitFor(() => {
      expect(mockApi.getProducts).toHaveBeenCalledWith(
        expect.objectContaining({ out_of_stock: false })
      );
    });

    mockApi.getProducts.mockClear();
    await user.selectOptions(stockSelect, 'true');
    await waitFor(() => {
      expect(mockApi.getProducts).toHaveBeenCalledWith(
        expect.objectContaining({ out_of_stock: true })
      );
    });
  });
});

describe('CommandPalette (plan 297)', () => {
  test('filters actions and live products when opened', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const onToggleTheme = vi.fn();

    renderWithRouter(
      <CommandPalette
        open
        onClose={onClose}
        onToggleTheme={onToggleTheme}
        themeLabel="Cambiar a tema oscuro"
      />
    );

    const input = screen.getByLabelText('Buscar comando o producto');
    await waitFor(() => expect(mockApi.getProducts).toHaveBeenCalled());

    await user.type(input, 'Producto A');
    expect(await screen.findByRole('option', { name: /Producto A/i })).toBeInTheDocument();

    await user.clear(input);
    await user.type(input, 'tema oscuro');
    await user.click(screen.getByRole('option', { name: /Cambiar a tema oscuro/i }));
    expect(onToggleTheme).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('ProductForm drawer + live percentage discount (plan 297)', () => {
  test('opens inside an accessible dialog drawer and converts % discount to CLP', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn().mockResolvedValue(undefined);
    const onCancel = vi.fn();

    renderWithRouter(<ProductForm onSave={onSave} onCancel={onCancel} />);

    expect(screen.getByRole('dialog', { name: 'Nuevo producto' })).toBeInTheDocument();

    await user.type(screen.getByLabelText(/Nombre \*/), 'Café Molido 250g');
    await user.type(screen.getByLabelText(/Precio \*/), '4000');

    // Switch discount entry to percentage and enter 25% -> $1.000 CLP discount -> $3.000 final
    await user.click(screen.getByRole('button', { name: '%' }));
    const discountInput = screen.getByLabelText(/Descuento \(%\)/);
    await user.clear(discountInput);
    await user.type(discountInput, '25');

    expect(screen.getByText('$3.000')).toBeInTheDocument();
    expect(screen.getByText(/-25%/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Crear producto' }));
    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Café Molido 250g',
          price: 4000,
          discount: 1000,
        })
      );
    });
  });
});

describe('ProductImageUploader AVIF polling and path wiring (plan 297)', () => {
  test('waits for running intent to reach succeeded before applying and sets both paths for AVIF', async () => {
    const onUploaded = vi.fn();
    mockApi.uploadMedia.mockResolvedValue(
      new Response(JSON.stringify({ staged_file: 'abc123.avif' }), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      })
    );
    mockApi.createIntent.mockResolvedValue({
      id: 'intent-avif-1',
      type: 'avif',
      status: 'pending',
      // Plan 315: el servidor devuelve el destino ya reubicado por categoría.
      target_path: 'assets/images/despensa/crazy-glue.avif',
    } as unknown as Awaited<ReturnType<typeof mockApi.createIntent>>);
    mockApi.runIntent.mockResolvedValue({
      status: 'started',
      intent_id: 'intent-avif-1',
    } as unknown as Awaited<ReturnType<typeof mockApi.runIntent>>);

    let pollCount = 0;
    mockApi.getMedia.mockImplementation(async () => {
      pollCount += 1;
      return {
        items: [],
        summary: { total: 0, active: 0, orphans: 0, generated: 0, staged: 0, missing: 0 },
        intents: [
          {
            id: 'intent-avif-1',
            type: 'avif',
            status: pollCount === 1 ? 'running' : 'succeeded',
            progress: pollCount === 1 ? 50 : 100,
            errors: [],
          },
        ],
      } as unknown as Awaited<ReturnType<typeof mockApi.getMedia>>;
    });

    mockApi.applyIntent.mockResolvedValue({
      status: 'applied',
      intent_id: 'intent-avif-1',
      promoted: 1,
    } as unknown as Awaited<ReturnType<typeof mockApi.applyIntent>>);

    const { container } = renderWithRouter(
      <ProductImageUploader productName="Crazy Glue" category="Despensa" onUploaded={onUploaded} />
    );

    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    // Simulate a Linux browser that leaves file.type empty for .avif files
    const avifFile = new File(
      [new Uint8Array([0, 0, 0, 20, 0x66, 0x74, 0x79, 0x70])],
      'crazy-glue.avif',
      {
        type: '',
      }
    );
    fireEvent.change(fileInput, { target: { files: [avifFile] } });

    await waitFor(() => {
      expect(mockApi.applyIntent).toHaveBeenCalledWith('intent-avif-1');
    });
    expect(pollCount).toBeGreaterThanOrEqual(2);
    expect(mockApi.createIntent).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'avif', category_key: 'Despensa' })
    );
    // Las rutas salen de lo que el servidor colocó, no de lo que el cliente envió.
    expect(onUploaded).toHaveBeenCalledWith({
      imagePath: 'assets/images/despensa/crazy-glue.avif',
      imageAvifPath: 'assets/images/despensa/crazy-glue.avif',
    });
  });

  // Plan 315 (fase 2): JPG → variante WebP + AVIF en la carpeta de la categoría.
  test('a JPG ends up in the category folder (variant -480.webp + avif) with no web/ path', async () => {
    const onUploaded = vi.fn();
    mockApi.uploadMedia.mockResolvedValue(
      new Response(JSON.stringify({ staged_file: 'abc123.jpg' }), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      })
    );
    let n = 0;
    mockApi.createIntent.mockImplementation(async (body) => {
      n += 1;
      return {
        id: `intent-jpg-${n}`,
        type: body.type,
        status: 'pending',
        target_path: body.target_path.replace('assets/images/', 'assets/images/frutossecos/'),
      } as unknown as Awaited<ReturnType<typeof mockApi.createIntent>>;
    });
    mockApi.runIntent.mockResolvedValue({
      status: 'started',
    } as unknown as Awaited<ReturnType<typeof mockApi.runIntent>>);
    mockApi.getMedia.mockImplementation(async () => {
      return {
        items: [],
        summary: { total: 0, active: 0, orphans: 0, generated: 0, staged: 0, missing: 0 },
        intents: [1, 2].map((i) => ({
          id: `intent-jpg-${i}`,
          type: 'x',
          status: 'succeeded',
          progress: 100,
          errors: [],
        })),
      } as unknown as Awaited<ReturnType<typeof mockApi.getMedia>>;
    });
    mockApi.applyIntent.mockResolvedValue({
      status: 'applied',
    } as unknown as Awaited<ReturnType<typeof mockApi.applyIntent>>);

    const { container } = renderWithRouter(
      <ProductImageUploader
        productName="Pistacho salado"
        category="FrutosSecos"
        onUploaded={onUploaded}
      />
    );
    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    const jpg = new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], 'foto.jpg', {
      type: 'image/jpeg',
    });
    fireEvent.change(fileInput, { target: { files: [jpg] } });

    await waitFor(() => expect(onUploaded).toHaveBeenCalled());
    expect(onUploaded).toHaveBeenCalledWith({
      imagePath: 'assets/images/frutossecos/pistacho-salado-480.webp',
      imageAvifPath: 'assets/images/frutossecos/pistacho-salado.avif',
    });
    for (const call of mockApi.createIntent.mock.calls) {
      expect(call[0].target_path).not.toContain('/web/');
      expect(call[0].category_key).toBe('FrutosSecos');
    }
  });

  test('refuses to upload without a category (nothing is sent)', async () => {
    const onUploaded = vi.fn();
    const { container } = renderWithRouter(
      <ProductImageUploader productName="Algo" category="" onUploaded={onUploaded} />
    );
    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    const jpg = new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], 'foto.jpg', {
      type: 'image/jpeg',
    });
    mockApi.uploadMedia.mockClear();
    fireEvent.change(fileInput, { target: { files: [jpg] } });

    expect(await screen.findByRole('alert')).toHaveTextContent(/categoría/i);
    expect(mockApi.uploadMedia).not.toHaveBeenCalled();
    expect(onUploaded).not.toHaveBeenCalled();
  });
});
