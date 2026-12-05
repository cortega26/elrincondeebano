const SHORTCUTS: Array<{ keys: string; action: string }> = [
  { keys: 'Ctrl+K', action: 'Abrir paleta de comandos (buscar productos o páginas)' },
  { keys: 'Ctrl+N', action: 'Crear nuevo producto' },
  { keys: 'Ctrl+F', action: 'Enfocar buscador de productos' },
  { keys: 'g p', action: 'Ir a Productos' },
  { keys: 'g c', action: 'Ir a Categorías' },
  { keys: 'g m', action: 'Ir a Medios' },
  { keys: 'g i', action: 'Ir a Importar' },
  { keys: 'g u', action: 'Ir a Publicación' },
  { keys: 'g d', action: 'Ir a Diagnóstico' },
  { keys: 'g s', action: 'Ir a Preferencias' },
  { keys: '?', action: 'Abrir esta ayuda' },
];

const TASKS: Array<{ task: string; steps: string[] }> = [
  {
    task: 'Explorar y filtrar el catálogo',
    steps: [
      'En Productos, usa las tarjetas KPI superiores para filtrar Sin stock, Con descuento o Sin imagen en un clic.',
      'Los filtros viven en la URL: se restauran al recargar.',
    ],
  },
  {
    task: 'Crear o duplicar un producto',
    steps: [
      'Botón "+ Nuevo" (Ctrl+N) o "Dup." en la fila de un producto; el editor se abre en un panel lateral sin perder tu posición.',
      'Arrastra una imagen directamente al editor para subirla y generar AVIF automáticamente.',
      'El duplicado crea una identidad nueva (id, revisión y metadata propias).',
    ],
  },
  {
    task: 'Editar precios y stock rápidamente',
    steps: [
      'Haz doble clic en cualquier precio o descuento de la tabla para editar en línea (Enter guarda, Esc cancela).',
      'Haz clic en la pastilla de stock para alternar disponible/agotado al instante.',
    ],
  },
  {
    task: 'Revisar y aplicar una importación',
    steps: [
      'Sube el JSON del catálogo (o pégalo) y presiona "Vista previa".',
      'Resuelve cada conflicto y confirma la aplicación en el diálogo de aprobación.',
    ],
  },
  {
    task: 'Recuperar tras un error de escritura',
    steps: [
      'Revisa Diagnóstico: el informe indica qué chequeos fallaron y cómo remediarlos.',
      'Para conflictos de rebase de Git: `git rebase --abort` en el repo.',
    ],
  },
  {
    task: 'Publicar el catálogo',
    steps: [
      'Usa el botón persistente "Sincronizar tienda" en la barra superior para validar, hacer commit y push desde cualquier pantalla.',
      'Para control avanzado (pull, vista previa del build o publicación programada), abre Publicación.',
    ],
  },
];

export function HelpPage(): React.ReactElement {
  return (
    <main role="main" aria-label="Ayuda">
      <div className="cm-page-header">
        <div className="cm-page-header__title">
          <h1>Ayuda y atajos de teclado</h1>
        </div>
      </div>

      <div className="cm-two-col">
        <section aria-label="Atajos de teclado" className="cm-card">
          <div className="cm-card__header">
            <h2>Atajos de teclado</h2>
          </div>
          <div className="cm-table-wrap">
            <table className="cm-table" aria-label="Atajos de teclado">
              <thead>
                <tr>
                  <th>Teclas</th>
                  <th>Acción</th>
                </tr>
              </thead>
              <tbody>
                {SHORTCUTS.map((s) => (
                  <tr key={s.keys}>
                    <td>
                      <kbd className="cm-kbd">{s.keys}</kbd>
                    </td>
                    <td>{s.action}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="cm-field__hint" style={{ marginTop: '0.75rem' }}>
            Los atajos solo navegan: ninguna acción destructiva está ligada a teclas.
          </p>
        </section>

        <section aria-label="Guías por tarea" className="cm-card">
          <div className="cm-card__header">
            <h2>Guías por tarea</h2>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {TASKS.map((t) => (
              <article key={t.task}>
                <h3 style={{ marginBottom: '0.25rem' }}>{t.task}</h3>
                <ul
                  style={{
                    paddingLeft: '1.25rem',
                    fontSize: '0.88rem',
                    color: 'var(--color-muted)',
                  }}
                >
                  {t.steps.map((s) => (
                    <li key={s} style={{ marginBottom: '0.2rem' }}>
                      {s}
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}
