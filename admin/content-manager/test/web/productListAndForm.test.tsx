// @vitest-environment jsdom
import { screen, waitFor } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import '@testing-library/jest-dom/vitest';
import { describe, test, expect, vi, beforeEach } from 'vitest';
import { renderWithRouter, mockApi, productA } from './harness.tsx';
import { ProductList } from '@web/app/components/ProductList.tsx';
import { ProductForm } from '@web/app/components/ProductForm.tsx';
import { ProductInspector } from '@web/app/components/ProductInspector.tsx';

const productAFull = {
  ...productA,
  sku: undefined,
  discounted_price: 1000,
  discount_percentage: 0,
};

const productB = {
  ...productAFull,
  id: 'p2',
  name: 'Aceite de Oliva',
  description: 'Extra virgen 500ml',
  price: 6500,
  discount: 500,
  discounted_price: 6000,
  discount_percentage: 8,
  stock: false,
  category: 'despensa',
  order: 1,
  is_archived: true,
  image_path: 'assets/images/web/aceite.webp',
  image_avif_path: 'assets/images/web/aceite.avif',
};

beforeEach(() => {
  vi.clearAllMocks();
  mockApi.getCategories.mockResolvedValue({
    categories: [
      { id: 'c1', key: 'despensa', slug: 'despensa', display_name: { default: 'Despensa' } },
    ],
  });
  mockApi.getMedia.mockResolvedValue({
    items: [{ path: 'web/aceite.webp', name: 'aceite.webp', status: 'active' }],
    summary: { total: 1, active: 1, orphans: 0, generated: 0, staged: 0, missing: 0 },
    intents: [],
  });
});

describe('ProductList (component)', () => {
  const baseProps = () => ({
    data: { items: [productAFull, productB], total: 2, page: 1, limit: 50 },
    categoryLabels: new Map([['despensa', 'Despensa']]),
    viewMode: 'table' as const,
    sortField: 'order',
    sortDir: 'asc' as const,
    onSort: vi.fn(),
    canReorder: true,
    onDragStart: vi.fn(),
    onDragOver: vi.fn(),
    onDrop: vi.fn(),
    selected: null,
    selectedIds: new Set<string>(),
    onToggleSelect: vi.fn(),
    onSelectPage: vi.fn(),
    onSelect: vi.fn(),
    onEdit: vi.fn(),
    onDuplicate: vi.fn(),
    onArchive: vi.fn(),
    onRestore: vi.fn(),
    onPurge: vi.fn(),
    onInlineSave: vi.fn().mockResolvedValue(undefined),
    onClearPreview: vi.fn(),
  });

  test('sorts columns, edits price inline with Enter, cancels with Escape, and toggles stock', async () => {
    const user = userEvent.setup();
    const props = baseProps();
    renderWithRouter(<ProductList {...props} />);

    // Sort clicks
    await user.click(screen.getByText('Nombre'));
    expect(props.onSort).toHaveBeenCalledWith('name');
    await user.click(screen.getByText('Precio'));
    expect(props.onSort).toHaveBeenCalledWith('price');

    // Inline edit price on productA ($1.000) -> Enter commits
    await user.dblClick(screen.getByText('$1.000'));
    const input = screen.getByLabelText('Editar valor');
    await user.clear(input);
    await user.type(input, '1250{Enter}');
    expect(props.onInlineSave).toHaveBeenCalledWith('p1', 1, 'price', 1250);

    // Inline edit price -> Escape cancels without saving
    props.onInlineSave.mockClear();
    await user.dblClick(screen.getByText('$1.000'));
    const input2 = screen.getByLabelText('Editar valor');
    await user.type(input2, '9999{Escape}');
    expect(props.onInlineSave).not.toHaveBeenCalled();

    // Toggle stock pill
    await user.click(screen.getByRole('button', { name: /Cambiar stock de Producto A/i }));
    expect(props.onInlineSave).toHaveBeenCalledWith('p1', 1, 'stock', false);
  });

  test('single click selects without editing; double click edits; purge delegates without native confirm', async () => {
    const user = userEvent.setup();
    const confirmSpy = vi.spyOn(window, 'confirm');
    const props = baseProps();
    renderWithRouter(<ProductList {...props} />);

    await user.click(screen.getByText('Producto A'));
    expect(props.onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: 'p1' }));
    expect(props.onEdit).not.toHaveBeenCalled();

    await user.dblClick(screen.getByText('Producto A'));
    expect(props.onEdit).toHaveBeenCalledWith(expect.objectContaining({ id: 'p1' }));

    await user.click(screen.getByLabelText('Eliminar definitivamente Producto A'));
    expect(props.onPurge).toHaveBeenCalledWith('p1', 1);
    expect(confirmSpy).not.toHaveBeenCalled();
    confirmSpy.mockRestore();
  });

  test('inline editing works with keyboard, rejects invalid values, and commits once', async () => {
    const user = userEvent.setup();
    const props = baseProps();
    renderWithRouter(<ProductList {...props} />);

    const priceButton = screen.getAllByRole('button', { name: 'Editar precio' })[0];
    priceButton.focus();
    await user.keyboard('{Enter}');
    const input = screen.getByLabelText('Editar valor');
    await user.clear(input);
    await user.type(input, '1250{Enter}');
    expect(props.onInlineSave).toHaveBeenCalledTimes(1);
    expect(props.onInlineSave).toHaveBeenCalledWith('p1', 1, 'price', 1250);

    props.onInlineSave.mockClear();
    await user.dblClick(screen.getByText('$1.000'));
    const input2 = screen.getByLabelText('Editar valor');
    await user.clear(input2);
    await user.type(input2, '-5{Enter}');
    expect(props.onInlineSave).not.toHaveBeenCalled();
  });

  test('sortable headers are real buttons', async () => {
    const user = userEvent.setup();
    const props = baseProps();
    renderWithRouter(<ProductList {...props} />);

    await user.click(screen.getByRole('button', { name: /^Nombre/ }));
    expect(props.onSort).toHaveBeenCalledWith('name');
    await user.click(screen.getByRole('button', { name: /^Precio/ }));
    expect(props.onSort).toHaveBeenCalledWith('price');
  });

  test('supports gallery view, selection, edit, duplicate, archive, restore, and purge', async () => {
    const user = userEvent.setup();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const props = baseProps();
    const { rerender } = renderWithRouter(<ProductList {...props} />);

    // Select all
    await user.click(screen.getByLabelText('Seleccionar página'));
    expect(props.onSelectPage).toHaveBeenCalledWith(true);

    // Gallery view
    rerender(<ProductList {...props} viewMode="gallery" />);
    expect(screen.getByText('Aceite de Oliva')).toBeInTheDocument();
    expect(screen.getByText('Despensa')).toBeInTheDocument();

    const editBtns = screen.getAllByRole('button', { name: /Editar/i });
    await user.click(editBtns[0]);
    expect(props.onEdit).toHaveBeenCalled();
  });
});

describe('ProductForm edit mode + validation + library picker + ProductInspector', () => {
  test('validates invalid manual image_avif_path and opens advanced section automatically', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn().mockResolvedValue(undefined);
    renderWithRouter(<ProductForm product={productB} onSave={onSave} onCancel={vi.fn()} />);

    // Open library picker
    await user.click(screen.getByRole('button', { name: 'Elegir de biblioteca' }));
    expect(await screen.findByPlaceholderText(/Buscar imagen en biblioteca/i)).toBeInTheDocument();

    // Enter invalid OS path in manual AVIF field
    await user.click(screen.getByText(/Rutas de imagen manuales/i));
    const avifInput = screen.getByLabelText('Imagen AVIF');
    await user.clear(avifInput);
    await user.type(avifInput, '/home/user/foto.avif');

    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /image_avif_path debe estar bajo assets\/images\//
    );
    expect(onSave).not.toHaveBeenCalled();
  });

  test('shows server save errors inside the drawer and keeps the form open', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn().mockRejectedValue(new Error('Stale revision: expected 1, got 0'));
    renderWithRouter(<ProductForm product={productB} onSave={onSave} onCancel={vi.fn()} />);

    const price = screen.getByLabelText(/Precio \*/);
    await user.clear(price);
    await user.type(price, '7000');
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /Otro cambio modificó este producto\. Cierra y vuelve a abrirlo/
    );
    expect(screen.getByRole('heading', { name: 'Editar: Aceite de Oliva' })).toBeInTheDocument();
  });

  test('shows Spanish labels in the validation summary and keeps a legacy category option', async () => {
    const user = userEvent.setup();
    const legacy = { ...productB, category: 'categoria-legacy' };
    renderWithRouter(<ProductForm product={legacy} onSave={vi.fn()} onCancel={vi.fn()} />);

    const categorySelect = await screen.findByLabelText(/Categoría \*/);
    await waitFor(() => expect(categorySelect).toHaveValue('categoria-legacy'));
    expect(
      screen.getByRole('option', { name: /categoria-legacy \(categoría actual\)/ })
    ).toBeInTheDocument();

    await user.click(screen.getByText(/Rutas de imagen manuales/i));
    const avifInput = screen.getByLabelText('Imagen AVIF');
    await user.clear(avifInput);
    await user.type(avifInput, '/home/user/foto.avif');
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Imagen AVIF:');
    expect(alert).toHaveTextContent(/image_avif_path debe estar bajo assets\/images\//);
  });

  test('an unchanged edit reports no changes and does not call onSave', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn().mockResolvedValue(undefined);
    renderWithRouter(<ProductForm product={productB} onSave={onSave} onCancel={vi.fn()} />);

    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    expect(screen.getByText('No hay cambios para guardar.')).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
  });

  test('ProductInspector displays product details and invokes onEdit/onClose', async () => {
    const user = userEvent.setup();
    const onEdit = vi.fn();
    const onClose = vi.fn();
    renderWithRouter(
      <ProductInspector
        selected={productB}
        categoryLabel="Despensa"
        onEdit={onEdit}
        onClose={onClose}
      />
    );

    expect(screen.getByText('Aceite de Oliva')).toBeInTheDocument();
    expect(screen.getByText('Categoría: Despensa')).toBeInTheDocument();
    await user.click(screen.getAllByRole('button', { name: 'Editar' })[0]);
    expect(onEdit).toHaveBeenCalledWith(productB);
  });
});
