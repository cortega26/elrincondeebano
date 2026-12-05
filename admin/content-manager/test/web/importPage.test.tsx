// @vitest-environment jsdom
// Plan 013 Step 1: paste-path cap + file-picker cap share MAX_IMPORT_BYTES.
import { screen, waitFor, fireEvent } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import '@testing-library/jest-dom/vitest';
import { describe, test, expect, vi, beforeEach } from 'vitest';
import { renderWithRouter, mockApi } from './harness.tsx';
import { ImportPage } from '@web/app/routes/ImportPage.tsx';
import { MAX_IMPORT_BYTES } from '@shared/schemas/importExport.ts';

beforeEach(() => {
  vi.clearAllMocks();
  mockApi.importPreview.mockResolvedValue({
    preview_id: 'import-test',
    input_hash: 'abc',
    base_rev: 0,
    summary: { additions: 0, updates: 0, unchanged: 0, invalid: 0, conflicts: 0 },
    additions: [],
    updates: [],
    conflicts: [],
    validation_errors: [],
  } as unknown as Awaited<ReturnType<typeof mockApi.importPreview>>);
});

describe('ImportPage size caps (plan 013)', () => {
  test('oversize file is rejected with the limit message and never previews', async () => {
    const user = userEvent.setup();
    renderWithRouter(<ImportPage />);

    const fileInput = document.getElementById('import-file') as HTMLInputElement;
    const file = new File(['{}'], 'big.json', { type: 'application/json' });
    Object.defineProperty(file, 'size', { value: MAX_IMPORT_BYTES + 1 });
    await user.upload(fileInput, file);

    expect(screen.getByRole('alert')).toHaveTextContent(/supera el límite de 5 MB/);
    expect(mockApi.importPreview).not.toHaveBeenCalled();
  });

  test('oversize paste is rejected before parsing with the same limit', async () => {
    const user = userEvent.setup();
    renderWithRouter(<ImportPage />);

    const textarea = screen.getByLabelText('Pegar catálogo JSON') as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: 'x'.repeat(MAX_IMPORT_BYTES + 1) } });

    await user.click(screen.getByRole('button', { name: 'Vista previa' }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/supera el límite de 5 MB/);
    });
    expect(mockApi.importPreview).not.toHaveBeenCalled();
  });

  test('payload at the real-catalog scale passes the client cap', async () => {
    const user = userEvent.setup();
    renderWithRouter(<ImportPage />);

    const payload = JSON.stringify({ products: [{ name: 'Ok', price: 100 }] });
    expect(new TextEncoder().encode(payload).length).toBeLessThan(MAX_IMPORT_BYTES);

    const textarea = screen.getByLabelText('Pegar catálogo JSON') as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: payload } });
    await user.click(screen.getByRole('button', { name: 'Vista previa' }));

    await waitFor(() => {
      expect(mockApi.importPreview).toHaveBeenCalledTimes(1);
    });
  });

  test('shows JSON inválido for malformed input and surfaces preview API errors', async () => {
    const user = userEvent.setup();
    renderWithRouter(<ImportPage />);

    const textarea = screen.getByLabelText('Pegar catálogo JSON') as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: '{broken' } });
    await user.click(screen.getByRole('button', { name: 'Vista previa' }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('JSON inválido'));

    mockApi.importPreview.mockRejectedValueOnce(new Error('Preview server error'));
    fireEvent.change(textarea, { target: { value: '{"products":[]}' } });
    await user.click(screen.getByRole('button', { name: 'Vista previa' }));
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent('Preview server error')
    );
  });

  test('resolves conflicts, approves and applies import, and downloads error report', async () => {
    const user = userEvent.setup();
    mockApi.importPreview.mockResolvedValueOnce({
      preview_id: 'prev-42',
      input_hash: 'h1',
      base_rev: 3,
      summary: { additions: 1, updates: 1, unchanged: 0, invalid: 1, conflicts: 1 },
      additions: [],
      updates: [],
      conflicts: [
        {
          product_id: 'p1',
          product_name: 'Café',
          field: 'price',
          local_value: 1000,
          incoming_value: 1200,
        },
      ],
      validation_errors: [{ product_name: 'Malo', message: 'Precio negativo' }],
    } as never);
    mockApi.importApply.mockResolvedValueOnce({
      applied: 2,
      added: 1,
      updated: 1,
      skipped: 0,
      new_rev: 4,
      errors: ['Fila 3 inválida'],
    } as never);
    URL.createObjectURL = vi.fn(() => 'blob:err');
    URL.revokeObjectURL = vi.fn();

    renderWithRouter(<ImportPage />);
    const textarea = screen.getByLabelText('Pegar catálogo JSON') as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: '{"products":[{"name":"Café"}]}' } });
    await user.click(screen.getByRole('button', { name: 'Vista previa' }));

    await waitFor(() =>
      expect(screen.getByText(/1 creaciones, 1 actualizaciones/)).toBeInTheDocument()
    );
    expect(screen.getByText(/Malo: Precio negativo/)).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Resolución de Café / price'), 'use_incoming');
    await user.click(screen.getByRole('button', { name: 'Revisar y aprobar aplicación' }));
    await user.click(screen.getByRole('button', { name: 'Confirmar aplicación' }));

    await waitFor(() => {
      expect(mockApi.importApply).toHaveBeenCalledWith('prev-42', [
        { product_id: 'p1', field: 'price', resolution: 'use_incoming' },
      ]);
    });
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(/1 productos con errores/)
    );
  });
});
