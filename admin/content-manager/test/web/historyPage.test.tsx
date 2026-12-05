// @vitest-environment jsdom
import { screen, waitFor } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import '@testing-library/jest-dom/vitest';
import { describe, test, expect, vi, beforeEach } from 'vitest';
import { renderWithRouter, mockApi } from './harness.tsx';
import { HistoryPage } from '@web/app/routes/HistoryPage.tsx';

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  mockApi.getHistory.mockResolvedValue({
    products_with_history: 1,
    total_products: 10,
    entries: [
      {
        product_name: 'Café',
        product_id: 'p-1',
        field: 'price',
        timestamp: '2026-12-05T10:00:00Z',
        rev: 3,
        before: { price: 1500 },
        after: { price: 1800 },
        change_set_id: 'cs-pub-1',
        source_change_set_id: 'cs-orig-0',
      },
    ],
  });
  mockApi.getChangeSets.mockResolvedValue({
    items: [
      {
        id: 'cs-draft-1',
        status: 'draft',
        created_at: '2026-12-05T10:00:00Z',
        updated_at: '2026-12-05T10:00:00Z',
        product_ops: [{ action: 'edit', data: {}, before: {}, after: {} }],
      },
      {
        id: 'cs-val-1',
        status: 'validated',
        created_at: '2026-12-05T10:05:00Z',
        updated_at: '2026-12-05T10:05:00Z',
        product_ops: [{ action: 'create', data: {}, before: {}, after: {} }],
      },
      {
        id: 'cs-pub-1',
        status: 'published',
        created_at: '2026-12-05T09:00:00Z',
        updated_at: '2026-12-05T09:00:00Z',
        product_ops: [],
      },
    ],
  });
  mockApi.getBackups.mockResolvedValue({
    backups: {
      entries: [
        {
          id: 'bak-1',
          timestamp: '2026-12-05T08:00:00Z',
          files: [{ name: 'product_data.json', size: 102400 }],
          backup_class: 'auto',
        },
      ],
    },
  });
  mockApi.updateChangeSet.mockResolvedValue({ ok: true });
  mockApi.applyChangeSet.mockResolvedValue({ ok: true });
  mockApi.discardChangeSet.mockResolvedValue({ ok: true });
  mockApi.undoChangeSet.mockResolvedValue({ ok: true });
  mockApi.redoChangeSet.mockResolvedValue({ ok: true });
  mockApi.revertHistory.mockResolvedValue({ ok: true });
  mockApi.prunePreview.mockResolvedValue({ prunable: [{ id: 'bak-old', reason: 'age' }] });
  mockApi.pruneBackups.mockResolvedValue({ ok: true });
  mockApi.restoreBackup.mockResolvedValue({ ok: true });
});

describe('HistoryPage (component)', () => {
  test('validates draft change set, applies validated change set, and discards', async () => {
    const user = userEvent.setup();
    renderWithRouter(<HistoryPage />);

    expect(await screen.findByText('cs-draft-1')).toBeInTheDocument();
    expect(screen.getByText('cs-val-1')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Validar' }));
    await waitFor(() => {
      expect(mockApi.updateChangeSet).toHaveBeenCalledWith('cs-draft-1', { status: 'validating' });
      expect(mockApi.updateChangeSet).toHaveBeenCalledWith('cs-draft-1', { status: 'validated' });
    });

    await user.click(screen.getByRole('button', { name: 'Aplicar' }));
    await waitFor(() => expect(mockApi.applyChangeSet).toHaveBeenCalledWith('cs-val-1'));

    const discardBtns = screen.getAllByRole('button', { name: 'Descartar' });
    await user.click(discardBtns[0]);
    await waitFor(() => expect(mockApi.discardChangeSet).toHaveBeenCalledWith('cs-draft-1'));
  });

  test('supports undo, redo, and revert on history entries', async () => {
    const user = userEvent.setup();
    renderWithRouter(<HistoryPage />);
    await screen.findByText('Café');

    await user.click(screen.getByRole('button', { name: 'Deshacer' }));
    await waitFor(() => expect(mockApi.undoChangeSet).toHaveBeenCalledWith('cs-pub-1'));

    await user.click(screen.getByRole('button', { name: 'Rehacer' }));
    await waitFor(() => expect(mockApi.redoChangeSet).toHaveBeenCalledWith('cs-pub-1'));

    await user.click(screen.getByRole('button', { name: 'Revertir' }));
    await waitFor(() => expect(mockApi.revertHistory).toHaveBeenCalledWith('p-1', 3));
  });

  test('previews and executes backup pruning, and restores a backup via confirmation dialog', async () => {
    const user = userEvent.setup();
    renderWithRouter(<HistoryPage />);
    await screen.findByText('bak-1');

    await user.click(screen.getByRole('button', { name: 'Previsualizar limpieza' }));
    expect(await screen.findByText(/1 elegibles: bak-old/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Confirmar limpieza' }));
    await waitFor(() => expect(mockApi.pruneBackups).toHaveBeenCalledWith(['bak-old']));

    await user.click(screen.getByRole('button', { name: 'Restaurar…' }));
    expect(
      screen.getByRole('dialog', { name: 'Confirmar restauración de backup' })
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Confirmar restauración' }));
    await waitFor(() => expect(mockApi.restoreBackup).toHaveBeenCalledWith('bak-1'));
  });

  test('renders empty states when no history or backups exist', async () => {
    mockApi.getHistory.mockResolvedValueOnce({
      entries: [],
      products_with_history: 0,
      total_products: 0,
    });
    mockApi.getChangeSets.mockResolvedValueOnce({ items: [] });
    mockApi.getBackups.mockResolvedValueOnce({ backups: { entries: [] } });

    renderWithRouter(<HistoryPage />);
    expect(await screen.findByText('No hay entradas de historial.')).toBeInTheDocument();
    expect(screen.getByText('No hay backups.')).toBeInTheDocument();
  });
});
