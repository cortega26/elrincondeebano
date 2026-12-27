import {
  createBrowserRouter,
  RouterProvider,
  useNavigate,
  Outlet,
  NavLink,
} from 'react-router-dom';
import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { RecoveryBanner } from './components/RecoveryBanner.tsx';
import { ProductsPage } from './routes/ProductsPage.tsx';
import { RouteErrorPage } from './RouteErrorPage.tsx';
import { CredentialPrompt } from './CredentialPrompt.tsx';
import { SyncStoreButton } from './components/SyncStoreButton.tsx';
import { Feedback } from './components/Feedback.tsx';
import { CommandPalette } from './components/CommandPalette.tsx';
import { Icon, type IconName } from './ui/Icon.tsx';
import {
  loadPreferences,
  savePreferences,
  applyPreferences,
  resolvedTheme,
} from './preferences.ts';

// Plan 241: solo ProductsPage viaja en el chunk inicial (index + /products);
// el resto de las rutas se descargan por demanda (React.lazy + Suspense).
const CategoriesPage = lazy(() =>
  import('./routes/CategoriesPage.tsx').then((m) => ({ default: m.CategoriesPage }))
);
const MediaPage = lazy(() =>
  import('./routes/MediaPage.tsx').then((m) => ({ default: m.MediaPage }))
);
const HistoryPage = lazy(() =>
  import('./routes/HistoryPage.tsx').then((m) => ({ default: m.HistoryPage }))
);
const BundlesPage = lazy(() =>
  import('./routes/BundlesPage.tsx').then((m) => ({ default: m.BundlesPage }))
);
const ImportPage = lazy(() =>
  import('./routes/ImportPage.tsx').then((m) => ({ default: m.ImportPage }))
);
const ConflictsPage = lazy(() =>
  import('./routes/ConflictsPage.tsx').then((m) => ({ default: m.ConflictsPage }))
);
const NotFoundPage = lazy(() =>
  import('./routes/NotFoundPage.tsx').then((m) => ({ default: m.NotFoundPage }))
);
const PublicationPage = lazy(() =>
  import('./routes/PublicationPage.tsx').then((m) => ({ default: m.PublicationPage }))
);
const DiagnosticsPage = lazy(() =>
  import('./routes/DiagnosticsPage.tsx').then((m) => ({ default: m.DiagnosticsPage }))
);
const SettingsPage = lazy(() =>
  import('./routes/SettingsPage.tsx').then((m) => ({ default: m.SettingsPage }))
);
const HelpPage = lazy(() => import('./routes/HelpPage.tsx').then((m) => ({ default: m.HelpPage })));
const CommsPage = lazy(() =>
  import('./routes/CommsPage.tsx').then((m) => ({ default: m.CommsPage }))
);
const PricingPage = lazy(() =>
  import('./routes/PricingPage.tsx').then((m) => ({ default: m.PricingPage }))
);

function RoutePending(): React.ReactElement {
  return (
    <div className="route-loading" role="status">
      Cargando…
    </div>
  );
}

function routePage(page: React.ReactElement): React.ReactElement {
  return <Suspense fallback={<RoutePending />}>{page}</Suspense>;
}

const router = createBrowserRouter([
  {
    path: '/',
    element: <Layout />,
    errorElement: <RouteErrorPage />,
    children: [
      { index: true, element: <ProductsPage /> },
      { path: 'products', element: <ProductsPage /> },
      { path: 'categories', element: routePage(<CategoriesPage />) },
      { path: 'media', element: routePage(<MediaPage />) },
      { path: 'history', element: routePage(<HistoryPage />) },
      { path: 'bundles', element: routePage(<BundlesPage />) },
      { path: 'import', element: routePage(<ImportPage />) },
      { path: 'conflicts', element: routePage(<ConflictsPage />) },
      { path: 'publish', element: routePage(<PublicationPage />) },
      { path: 'diagnostics', element: routePage(<DiagnosticsPage />) },
      { path: 'settings', element: routePage(<SettingsPage />) },
      { path: 'comms', element: routePage(<CommsPage />) },
      { path: 'pricing', element: routePage(<PricingPage />) },
      { path: 'help', element: routePage(<HelpPage />) },
      { path: '*', element: routePage(<NotFoundPage />) },
    ],
  },
]);

const GOTO_MAP: Record<string, string> = {
  p: '/products',
  c: '/categories',
  m: '/media',
  h: '/history',
  b: '/bundles',
  i: '/import',
  f: '/conflicts',
  u: '/publish',
  d: '/diagnostics',
  s: '/settings',
  w: '/comms',
  r: '/pricing',
  '?': '/help',
};

interface NavGroup {
  label: string;
  items: Array<{ to: string; label: string; icon: IconName; kbd: string }>;
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Catálogo',
    items: [
      { to: '/products', label: 'Productos', icon: 'package', kbd: 'g p' },
      { to: '/categories', label: 'Categorías', icon: 'layers', kbd: 'g c' },
      { to: '/bundles', label: 'Vitrina', icon: 'sparkles', kbd: 'g b' },
      { to: '/media', label: 'Medios', icon: 'image', kbd: 'g m' },
    ],
  },
  {
    label: 'Operación',
    items: [
      { to: '/publish', label: 'Publicación', icon: 'send', kbd: 'g u' },
      { to: '/import', label: 'Importar', icon: 'upload', kbd: 'g i' },
      { to: '/comms', label: 'Mensajes', icon: 'message', kbd: 'g w' },
      { to: '/pricing', label: 'Precios', icon: 'sliders', kbd: 'g r' },
    ],
  },
  {
    label: 'Sistema',
    items: [
      { to: '/history', label: 'Cambios y recuperación', icon: 'history', kbd: 'g h' },
      { to: '/conflicts', label: 'Conflictos', icon: 'alert-triangle', kbd: 'g f' },
      { to: '/diagnostics', label: 'Diagnósticos', icon: 'activity', kbd: 'g d' },
      { to: '/settings', label: 'Ajustes', icon: 'settings', kbd: 'g s' },
      { to: '/help', label: 'Ayuda', icon: 'help', kbd: '?' },
    ],
  },
];

function isTypingTarget(target: HTMLElement | null): boolean {
  return (
    target?.tagName === 'INPUT' ||
    target?.tagName === 'TEXTAREA' ||
    target?.tagName === 'SELECT' ||
    Boolean(target?.isContentEditable)
  );
}

function handleCtrlShortcut(
  event: KeyboardEvent,
  navigate: ReturnType<typeof useNavigate>,
  onOpenPalette: () => void
): boolean {
  const key = event.key.toLowerCase();
  if (key === 'k' && (event.ctrlKey || event.metaKey) && !event.altKey) {
    event.preventDefault();
    onOpenPalette();
    return true;
  }
  if (!event.ctrlKey || event.altKey || event.metaKey) return false;
  switch (key) {
    case 'n':
      event.preventDefault();
      navigate('/products?new=1');
      return true;
    case 'e':
      event.preventDefault();
      window.dispatchEvent(new CustomEvent('cm-edit-selected'));
      return true;
    case 'd':
      event.preventDefault();
      window.dispatchEvent(new CustomEvent('cm-duplicate-selected'));
      return true;
    case 'f':
      event.preventDefault();
      window.dispatchEvent(new CustomEvent('cm-focus-search'));
      return true;
    case 'p':
      if (event.shiftKey) {
        event.preventDefault();
        navigate('/publish');
        return true;
      }
      return false;
    case 'c':
      if (event.shiftKey) {
        event.preventDefault();
        navigate('/publish?commit=1');
        return true;
      }
      return false;
    default:
      return false;
  }
}

function ShortcutLayer({ onOpenPalette }: { onOpenPalette: () => void }): null {
  const navigate = useNavigate();
  useEffect(() => {
    let gPressed = false;
    const onKeyDown = (event: KeyboardEvent): void => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k' && !event.altKey) {
        event.preventDefault();
        onOpenPalette();
        return;
      }
      if (isTypingTarget(event.target as HTMLElement | null)) {
        gPressed = false;
        return;
      }
      if (event.key === '?') {
        navigate('/help');
        return;
      }
      if (handleCtrlShortcut(event, navigate, onOpenPalette)) return;
      if (event.key === 'Delete' || event.key === 'Del') {
        window.dispatchEvent(new CustomEvent('cm-archive-selected'));
        return;
      }
      const lower = event.key.toLowerCase();
      if (lower === 'g') {
        gPressed = true;
        return;
      }
      if (gPressed && lower in GOTO_MAP) {
        navigate(GOTO_MAP[lower]);
        gPressed = false;
        return;
      }
      gPressed = false;
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [navigate, onOpenPalette]);
  return null;
}

function BrandMark(): React.ReactElement {
  return (
    <div className="cm-sidebar__mark" aria-hidden="true">
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.1"
      >
        <path d="M13 3.5 16 1.8" strokeLinecap="round" />
        <path d="M18 7H7v13h11" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M7 13.5h9" strokeLinecap="round" />
      </svg>
    </div>
  );
}

function Layout(): React.ReactElement {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [syncFeedback, setSyncFeedback] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => resolvedTheme(loadPreferences()));

  const toggleTheme = useCallback(() => {
    const prefs = loadPreferences();
    const nextTheme: 'light' | 'dark' = resolvedTheme(prefs) === 'dark' ? 'light' : 'dark';
    const nextPrefs = { ...prefs, theme: nextTheme };
    savePreferences(nextPrefs);
    applyPreferences(nextPrefs);
    setTheme(nextTheme);
  }, []);

  const openPalette = useCallback(() => setPaletteOpen(true), []);

  return (
    <div className="cm-shell">
      <ShortcutLayer onOpenPalette={openPalette} />
      {sidebarOpen && (
        <div
          className="cm-sidebar-scrim"
          aria-hidden="true"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <aside className={`cm-sidebar${sidebarOpen ? ' is-open' : ''}`}>
        <div className="cm-sidebar__brand">
          <BrandMark />
          <div style={{ minWidth: 0 }}>
            <div className="cm-sidebar__brand-name">El Rincón de Ébano</div>
            <div className="cm-sidebar__brand-sub">Content Manager</div>
          </div>
        </div>

        <nav className="cm-nav" aria-label="Navegación principal">
          {NAV_GROUPS.map((group) => (
            <div key={group.label} className="cm-nav__group">
              <div className="cm-nav__group-label">{group.label}</div>
              {group.items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === '/products'}
                  onClick={() => setSidebarOpen(false)}
                >
                  {({ isActive }) => (
                    <>
                      <span
                        className="cm-nav__item-left"
                        aria-current={isActive ? 'page' : undefined}
                      >
                        <Icon name={item.icon} size={15} />
                        <span>{item.label}</span>
                      </span>
                      <span className="cm-nav__kbd" aria-hidden="true">
                        {item.kbd}
                      </span>
                    </>
                  )}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>

        <div className="cm-sidebar__footer">
          <button
            type="button"
            className="cm-rail-btn"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
          >
            <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={15} />
            <span>{theme === 'dark' ? 'Tema claro' : 'Tema oscuro'}</span>
          </button>
        </div>
      </aside>

      <div className="cm-main-column">
        <RecoveryBanner />
        <header className="cm-topbar">
          <div className="cm-topbar__left">
            <button
              type="button"
              className="btn--ghost btn--icon cm-menu-btn"
              onClick={() => setSidebarOpen((v) => !v)}
              aria-label="Abrir menú de navegación"
              aria-expanded={sidebarOpen}
            >
              <Icon name="menu" size={18} />
            </button>
            <button
              type="button"
              className="cm-cmd-trigger"
              onClick={openPalette}
              aria-label="Abrir búsqueda rápida (Ctrl+K)"
            >
              <span className="cm-cmd-trigger__left">
                <Icon name="search" size={14} />
                <span>Buscar producto o ir a…</span>
              </span>
              <kbd className="cm-kbd">Ctrl+K</kbd>
            </button>
          </div>
          <div className="cm-topbar__right">
            <SyncStoreButton setFeedback={setSyncFeedback} setOpError={setSyncError} />
          </div>
        </header>

        {(syncError || syncFeedback) && (
          <div className="cm-topbar-feedback">
            {syncError && (
              <Feedback kind="error" onDismiss={() => setSyncError(null)}>
                {syncError}
              </Feedback>
            )}
            {syncFeedback && (
              <Feedback kind="success" onDismiss={() => setSyncFeedback(null)}>
                {syncFeedback}
              </Feedback>
            )}
          </div>
        )}

        <div className="cm-content">
          <Outlet />
        </div>
      </div>

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onToggleTheme={toggleTheme}
        themeLabel={theme === 'dark' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
      />
    </div>
  );
}

export function App(): React.ReactElement {
  useEffect(() => {
    applyPreferences(loadPreferences());
  }, []);

  return (
    <>
      <RouterProvider router={router} />
      <CredentialPrompt />
    </>
  );
}
