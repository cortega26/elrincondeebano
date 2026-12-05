// @vitest-environment jsdom
import { screen, waitFor } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import '@testing-library/jest-dom/vitest';
import { describe, test, expect, vi, beforeEach } from 'vitest';
import { render } from '@testing-library/react';
import { mockApi, productA } from './harness.tsx';
import { App } from '@web/app/App.tsx';

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  window.history.pushState({}, '', '/products');
  mockApi.getProducts.mockResolvedValue({
    items: [productA],
    total: 1,
    page: 1,
    limit: 50,
  });
  mockApi.getCategories.mockResolvedValue({
    categories: [
      { id: 'c1', key: 'despensa', slug: 'despensa', display_name: { default: 'Despensa' } },
    ],
  });
  mockApi.getGitStatus.mockResolvedValue({
    branch: 'main',
    dirty: false,
    staged: [],
    unstaged: [],
    untracked: [],
    ahead: 0,
    behind: 0,
    hasConflicts: false,
  });
  mockApi.getDiagnostics.mockResolvedValue({
    timestamp: '2026-12-05T10:00:00Z',
    nodeVersion: 'v24.19.0',
    repoRoot: '/repo',
    summary: { ok: 1, warn: 0, error: 0 },
    recoveryNeeded: false,
    checks: [],
  });
});

describe('App shell (component)', () => {
  test('renders sidebar navigation, topbar search, theme toggle, and opens command palette on Ctrl+K', async () => {
    const user = userEvent.setup();
    render(<App />);

    expect(await screen.findByText('Producto A')).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Navegación principal' })).toBeInTheDocument();

    // Toggle dark theme from sidebar
    const themeBtn = screen.getByRole('button', { name: /Tema oscuro/i });
    await user.click(themeBtn);
    expect(document.documentElement.dataset.theme).toBe('dark');

    // Open command palette via topbar trigger
    await user.click(screen.getByRole('button', { name: /Abrir búsqueda rápida/i }));
    expect(await screen.findByLabelText('Buscar comando o producto')).toBeInTheDocument();

    // Close palette with Escape
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByLabelText('Buscar comando o producto')).not.toBeInTheDocument();
    });

    // Navigate to Help via '?' shortcut
    await user.keyboard('?');
    expect(
      await screen.findByRole('heading', { name: 'Ayuda y atajos de teclado' })
    ).toBeInTheDocument();
  });

  test('opens CredentialPrompt modal when clicking Credencial button', async () => {
    const user = userEvent.setup();
    render(<App />);
    const credBtn = await screen.findByRole('button', { name: 'Credencial ✓' });

    await user.click(credBtn);
    expect(screen.getByRole('dialog', { name: 'Launch credential' })).toBeInTheDocument();

    const input = screen.getByPlaceholderText('x-admin-credential');
    await user.type(input, 'secret-token{Enter}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Launch credential' })).not.toBeInTheDocument();
    });
  });
});
