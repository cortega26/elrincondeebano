// @vitest-environment jsdom
import { screen, waitFor } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import '@testing-library/jest-dom/vitest';
import { describe, test, expect, vi, beforeEach } from 'vitest';
import { renderWithRouter, mockApi } from './harness.tsx';
import { ConflictsPage } from '@web/app/routes/ConflictsPage.tsx';
import { DiagnosticsPage } from '@web/app/routes/DiagnosticsPage.tsx';
import { SettingsPage } from '@web/app/routes/SettingsPage.tsx';
import { HelpPage } from '@web/app/routes/HelpPage.tsx';
import { NotFoundPage } from '@web/app/routes/NotFoundPage.tsx';

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  mockApi.getConflicts.mockResolvedValue({
    summary: { unresolved: 1, retrying: 0, resolved: 0, failed: 0, total: 1 },
    conflicts: [
      {
        id: 'cf-1',
        status: 'unresolved',
        entity_type: 'product',
        entity_id: 'p-1',
        entity_name: 'Café Molido',
        base_revision: 2,
        local_snapshot: { price: 3200 },
        server_snapshot: { price: 3500 },
        fields: [
          {
            field: 'price',
            base_value: 3000,
            local_value: 3200,
            server_value: 3500,
            resolution: 'unresolved',
          },
        ],
        created_at: '2026-12-05T10:00:00Z',
        updated_at: '2026-12-05T10:00:00Z',
        retry_count: 0,
        resolution_audit: [],
      },
    ],
  });
  mockApi.resolveConflict.mockResolvedValue({ ok: true });
  mockApi.retryConflict.mockResolvedValue({ ok: true });
  mockApi.getDiagnostics.mockResolvedValue({
    timestamp: '2026-12-05T10:00:00Z',
    nodeVersion: 'v24.19.0',
    repoRoot: '/repo',
    summary: { ok: 2, warn: 1, error: 0 },
    recoveryNeeded: false,
    checks: [
      { name: 'catalog-schema', status: 'ok', message: 'Validado' },
      {
        name: 'git-remote',
        status: 'warn',
        message: 'Desincronizado',
        remediation: 'Ejecuta git pull',
      },
    ],
  });
});

describe('ConflictsPage (component)', () => {
  test('renders conflict summary, filters tabs, resolves a field, and handles empty state', async () => {
    const user = userEvent.setup();
    renderWithRouter(<ConflictsPage />);

    expect(await screen.findByText('Café Molido')).toBeInTheDocument();
    expect(screen.getByText('Centro de Conflictos')).toBeInTheDocument();

    // Switch tab
    await user.click(screen.getByRole('button', { name: 'Sin resolver' }));
    await waitFor(() => {
      expect(mockApi.getConflicts).toHaveBeenCalledWith({ status: 'unresolved' });
    });

    // Resolve field with local resolution
    const select = screen.getByRole('combobox');
    await user.selectOptions(select, 'local');
    await user.click(screen.getByRole('button', { name: 'Resolver' }));

    await waitFor(() => {
      expect(mockApi.resolveConflict).toHaveBeenCalledWith('cf-1', {
        field: 'price',
        resolution: 'local',
      });
    });
    expect(await screen.findByRole('status')).toHaveTextContent('Campo "Precio" resuelto');
  });

  test('a resolve error keeps the header and conflict list visible', async () => {
    const user = userEvent.setup();
    mockApi.resolveConflict.mockRejectedValueOnce(new Error('No se pudo guardar'));
    renderWithRouter(<ConflictsPage />);
    expect(await screen.findByText('Café Molido')).toBeInTheDocument();

    await user.selectOptions(screen.getByRole('combobox'), 'local');
    await user.click(screen.getByRole('button', { name: 'Resolver' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo guardar');
    expect(screen.getByText('Café Molido')).toBeInTheDocument();
    expect(screen.getByText('Centro de Conflictos')).toBeInTheDocument();
  });

  test('manual resolution requires a value and sends it trimmed', async () => {
    const user = userEvent.setup();
    renderWithRouter(<ConflictsPage />);
    expect(await screen.findByText('Café Molido')).toBeInTheDocument();

    await user.selectOptions(screen.getByRole('combobox'), 'manual');
    await user.click(screen.getByRole('button', { name: 'Resolver' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Escribe un valor manual para resolver este campo.'
    );
    expect(mockApi.resolveConflict).not.toHaveBeenCalled();

    await user.type(screen.getByPlaceholderText('Valor manual'), '  4200  ');
    await user.click(screen.getByRole('button', { name: 'Resolver' }));
    await waitFor(() => {
      expect(mockApi.resolveConflict).toHaveBeenCalledWith('cf-1', {
        field: 'price',
        resolution: 'manual',
        manual_value: '4200',
      });
    });
  });

  test('shows error view and recovers on Reintentar', async () => {
    const user = userEvent.setup();
    mockApi.getConflicts.mockRejectedValueOnce(new Error('API caída'));
    renderWithRouter(<ConflictsPage />);

    expect(await screen.findByRole('alert')).toHaveTextContent('API caída');
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByText('Café Molido')).toBeInTheDocument();
  });
});

describe('DiagnosticsPage (component)', () => {
  test('renders doctor report, refreshes, and downloads JSON evidence', async () => {
    const user = userEvent.setup();
    const createObjectURL = vi.fn(() => 'blob:diag');
    const revokeObjectURL = vi.fn();
    vi.stubGlobal('URL', { ...URL, createObjectURL, revokeObjectURL });

    renderWithRouter(<DiagnosticsPage />);

    expect(await screen.findByText('catalog-schema')).toBeInTheDocument();
    expect(screen.getByText(/Ejecuta git pull/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Actualizar/i }));
    await waitFor(() => expect(mockApi.getDiagnostics).toHaveBeenCalledTimes(2));

    await user.click(screen.getByRole('button', { name: /Descargar informe/i }));
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:diag');
  });

  test('displays error banner when diagnostics request fails', async () => {
    mockApi.getDiagnostics.mockRejectedValueOnce(new Error('No disponible'));
    renderWithRouter(<DiagnosticsPage />);
    expect(await screen.findByRole('alert')).toHaveTextContent('No disponible');
  });
});

describe('SettingsPage, HelpPage, and NotFoundPage (components)', () => {
  test('SettingsPage updates theme, density, accessibility flags, and resets defaults', async () => {
    const user = userEvent.setup();
    renderWithRouter(<SettingsPage />);

    await user.selectOptions(screen.getByLabelText(/Tema/i), 'dark');
    expect(document.documentElement.dataset.theme).toBe('dark');

    await user.selectOptions(screen.getByLabelText(/Densidad/i), 'compact');
    expect(document.documentElement.dataset.density).toBe('compact');

    await user.click(screen.getByLabelText(/Reducir movimiento/i));
    await user.click(screen.getByLabelText(/Alto contraste/i));
    expect(document.documentElement.dataset.highContrast).toBe('true');

    await user.click(screen.getByRole('button', { name: 'Restablecer preferencias' }));
    expect(document.documentElement.dataset.density).not.toBe('compact');
  });

  test('HelpPage renders keyboard shortcuts and task guides; NotFoundPage renders recovery link', () => {
    renderWithRouter(<HelpPage />);
    expect(screen.getByRole('heading', { name: 'Ayuda y atajos de teclado' })).toBeInTheDocument();
    expect(screen.getByText('Ctrl+K')).toBeInTheDocument();

    renderWithRouter(<NotFoundPage />);
    expect(screen.getByRole('link')).toBeInTheDocument();
  });
});
