import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ContentManagerClient } from '../../api/client.ts';
import type { ProductResponse } from '../../api/client.ts';
import { Modal } from '../ui/Modal.tsx';
import { effectivePrice } from '../pricing.ts';

const client = new ContentManagerClient();

export interface CommandEntry {
  id: string;
  section: 'Acciones' | 'Navegación' | 'Productos';
  label: string;
  meta?: string;
  keywords: string;
  run: () => void;
}

const ROUTE_COMMANDS: Array<{ to: string; label: string; kbd: string; keywords: string }> = [
  { to: '/products', label: 'Productos', kbd: 'g p', keywords: 'catalogo precios stock lista' },
  { to: '/categories', label: 'Categorías', kbd: 'g c', keywords: 'taxonomia grupos nav' },
  { to: '/bundles', label: 'Vitrina', kbd: 'g b', keywords: 'bundles destacados storefront' },
  { to: '/media', label: 'Medios', kbd: 'g m', keywords: 'imagenes fotos avif webp subir' },
  { to: '/publish', label: 'Publicación', kbd: 'g u', keywords: 'git commit push preview' },
  { to: '/import', label: 'Importar', kbd: 'g i', keywords: 'csv json carga masiva' },
  { to: '/comms', label: 'Mensajes', kbd: 'g w', keywords: 'whatsapp plantillas comms' },
  { to: '/pricing', label: 'Precios', kbd: 'g r', keywords: 'costos margen competencia ofertas' },
  { to: '/history', label: 'Cambios y recuperación', kbd: 'g h', keywords: 'historial backup' },
  { to: '/conflicts', label: 'Conflictos', kbd: 'g f', keywords: 'merge diff' },
  { to: '/diagnostics', label: 'Diagnósticos', kbd: 'g d', keywords: 'salud doctor estado' },
  { to: '/settings', label: 'Ajustes', kbd: 'g s', keywords: 'preferencias tema densidad' },
  { to: '/help', label: 'Ayuda', kbd: '?', keywords: 'atajos teclado guias' },
];

export function CommandPalette({
  open,
  onClose,
  onToggleTheme,
  themeLabel,
}: {
  open: boolean;
  onClose: () => void;
  onToggleTheme: () => void;
  themeLabel: string;
}): React.ReactElement | null {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [highlightIndex, setHighlightIndex] = useState(0);
  const [products, setProducts] = useState<ProductResponse[]>([]);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setHighlightIndex(0);
      return;
    }
    let cancelled = false;
    void client
      .getProducts({ limit: 200, archived: false })
      .then((res) => {
        if (!cancelled) setProducts(res.items ?? []);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [open]);

  const entries = useMemo<CommandEntry[]>(() => {
    const actions: CommandEntry[] = [
      {
        id: 'act-new-product',
        section: 'Acciones',
        label: 'Crear nuevo producto',
        meta: 'Ctrl+N',
        keywords: 'nuevo crear agregar producto',
        run: () => navigate('/products?new=1'),
      },
      {
        id: 'act-toggle-theme',
        section: 'Acciones',
        label: themeLabel,
        meta: 'Tema',
        keywords: 'tema oscuro claro dark light modo',
        run: onToggleTheme,
      },
      {
        id: 'act-publish',
        section: 'Acciones',
        label: 'Abrir publicación y vista previa',
        meta: 'Ctrl+Shift+P',
        keywords: 'publicar sincronizar deploy preview',
        run: () => navigate('/publish'),
      },
    ];

    const routes: CommandEntry[] = ROUTE_COMMANDS.map((r) => ({
      id: `route-${r.to}`,
      section: 'Navegación',
      label: r.label,
      meta: r.kbd,
      keywords: `${r.label} ${r.keywords}`.toLowerCase(),
      run: () => navigate(r.to),
    }));

    const q = query.trim().toLowerCase();
    const filteredActions = q
      ? actions.filter((a) => `${a.label} ${a.keywords}`.toLowerCase().includes(q))
      : actions;
    const filteredRoutes = q
      ? routes.filter((r) => `${r.label} ${r.keywords}`.toLowerCase().includes(q))
      : routes;

    const matchedProducts: CommandEntry[] = q
      ? products
          .filter(
            (p) =>
              p.name.toLowerCase().includes(q) ||
              (p.category ?? '').toLowerCase().includes(q) ||
              (p.description ?? '').toLowerCase().includes(q)
          )
          .slice(0, 8)
          .map((p) => {
            const finalPrice = effectivePrice(p);
            return {
              id: `prod-${p.id ?? p.name}`,
              section: 'Productos' as const,
              label: p.name,
              meta: `$${finalPrice.toLocaleString('es-CL')} · ${p.stock ? 'Stock' : 'Agotado'}`,
              keywords: p.name.toLowerCase(),
              run: () => navigate(`/products?q=${encodeURIComponent(p.name)}`),
            };
          })
      : [];

    return [...matchedProducts, ...filteredActions, ...filteredRoutes];
  }, [navigate, onToggleTheme, products, query, themeLabel]);

  useEffect(() => {
    setHighlightIndex(0);
  }, [query]);

  function execute(entry: CommandEntry): void {
    onClose();
    entry.run();
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>): void {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setHighlightIndex((i) => (entries.length === 0 ? 0 : (i + 1) % entries.length));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setHighlightIndex((i) =>
        entries.length === 0 ? 0 : (i - 1 + entries.length) % entries.length
      );
    } else if (event.key === 'Enter' && entries[highlightIndex]) {
      event.preventDefault();
      execute(entries[highlightIndex]);
    }
  }

  return (
    <Modal open={open} title="Ir a o ejecutar acción" onClose={onClose} className="cm-cmd-modal">
      <input
        type="search"
        className="cm-cmd-input"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={handleKeyDown}
        placeholder="Busca un producto, página o acción…"
        aria-label="Buscar comando o producto"
        autoFocus
      />
      {entries.length === 0 ? (
        <p className="cm-field__hint">No hay coincidencias para &ldquo;{query}&rdquo;.</p>
      ) : (
        <ul className="cm-cmd-list" role="listbox" aria-label="Resultados rápidos">
          {entries.map((entry, index) => {
            const prevSection = index > 0 ? entries[index - 1].section : null;
            return (
              <li key={entry.id}>
                {entry.section !== prevSection && (
                  <div className="cm-cmd-section">{entry.section}</div>
                )}
                <button
                  type="button"
                  role="option"
                  aria-selected={index === highlightIndex}
                  className={`cm-cmd-item${index === highlightIndex ? ' is-highlighted' : ''}`}
                  onMouseEnter={() => setHighlightIndex(index)}
                  onClick={() => execute(entry)}
                >
                  <span>{entry.label}</span>
                  {entry.meta && <span className="cm-cmd-item__meta">{entry.meta}</span>}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Modal>
  );
}
