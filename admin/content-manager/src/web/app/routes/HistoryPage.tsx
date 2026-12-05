import { useState } from 'react';
import { ApiRequestError, ContentManagerClient } from '../../api/client.ts';
import { useFeedback } from '../hooks/useFeedback.ts';
import { useResource } from '../hooks/useResource.ts';
import { Badge } from '../ui/Badge.tsx';
import { EmptyState } from '../ui/EmptyState.tsx';
import { TableSkeleton } from '../ui/Skeleton.tsx';

const client = new ContentManagerClient();

interface HistoryEntry {
  product_name: string;
  product_id?: string;
  field: string;
  timestamp?: string;
  by?: string;
  rev?: number;
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
  change_set_id?: string;
  source_change_set_id?: string;
}

interface ChangeSetOp {
  action: string;
  product_id?: string;
  data: Record<string, unknown>;
  base_revision?: number;
  before: Record<string, unknown>;
  after: Record<string, unknown>;
  resulting_revision?: number;
}

interface ChangeSet {
  id: string;
  status: string;
  created_at: string;
  updated_at: string;
  product_ops: ChangeSetOp[];
  source_change_set_id?: string;
}

interface BackupEntry {
  id: string;
  timestamp: string;
  files: Array<{ name: string; size: number }>;
  backup_class?: string;
  protected_reason?: string;
  cleanup_warning?: string;
}

const ACTION_LABEL: Record<string, string> = {
  create: 'Crear',
  edit: 'Editar',
  archive: 'Archivar',
  restore: 'Restaurar',
};

export function HistoryPage(): React.ReactElement {
  // Plan 242: one mount read through useResource (same three requests, same
  // order) + useFeedback for the action notices; the busy flag stays local
  // because it spans action + refresh, not just the read.
  const page = useResource<{
    entries: HistoryEntry[];
    summary: Record<string, unknown>;
    changeSets: ChangeSet[];
    backups: BackupEntry[];
  }>(async () => {
    const [history, csData, backupData] = await Promise.all([
      client.getHistory(),
      client.getChangeSets(),
      client.getBackups(),
    ]);
    return {
      entries: history.entries as unknown as HistoryEntry[],
      summary: history as unknown as Record<string, unknown>,
      changeSets: csData.items as unknown as ChangeSet[],
      backups: backupData.backups.entries as unknown as BackupEntry[],
    };
  }, []);
  const { feedback, notify, clear } = useFeedback();
  const [busy, setBusy] = useState(false);
  const [restoreTarget, setRestoreTarget] = useState<BackupEntry | null>(null);
  const [prunePreview, setPrunePreview] = useState<Array<{ id: string; reason: string }>>([]);

  const entries = page.data?.entries ?? [];
  const summary = page.data?.summary ?? {};
  const changeSets = page.data?.changeSets ?? [];
  const backups = page.data?.backups ?? [];
  const loading = page.loading;

  // Plan 229: the HTTP goes through the typed client; this helper only owns
  // the busy/error/refresh UI feedback (same lifecycle as the old post()).
  const post = async (action: () => Promise<unknown>): Promise<boolean> => {
    setBusy(true);
    clear();
    try {
      await action();
      await page.reload();
      return true;
    } catch (err) {
      notify('error', (err as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleApply = (id: string): void => {
    if (!window.confirm('Aplicar este change set al catálogo?')) return;
    void post(() => client.applyChangeSet(id)).then((ok) => {
      if (ok) notify('success', 'Change set aplicado ✓');
    });
  };

  const handleDiscard = (id: string): void => {
    if (!window.confirm('Descartar este change set? Esta acción no se puede deshacer.')) return;
    void post(() => client.discardChangeSet(id)).then((ok) => {
      if (ok) notify('success', 'Change set descartado');
    });
  };

  const handleValidate = async (id: string): Promise<void> => {
    setBusy(true);
    clear();
    try {
      for (const status of ['validating', 'validated'] as const) {
        await client.updateChangeSet(id, { status });
      }
      notify('success', 'Change set validado');
      await page.reload();
    } catch (err) {
      notify('error', (err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleRevert = async (productId: string, rev: number, name: string): Promise<void> => {
    if (!window.confirm(`¿Revertir "${name}" al estado de la revisión ${rev}?`)) return;
    setBusy(true);
    try {
      await client.revertHistory(productId, rev);
      notify('success', 'Producto revertido ✓');
      await page.reload();
    } catch (err) {
      notify('error', (err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleUndo = (id: string): void => {
    if (!window.confirm('Crear un change set inverso para deshacer este cambio?')) return;
    void post(() => client.undoChangeSet(id)).then((ok) => {
      if (ok) notify('success', 'Change set inverso creado (validated) — revisa y aplica');
    });
  };

  const handleRedo = (id: string): void => {
    if (!window.confirm('Reaplicar la operación original (redo)?')) return;
    void post(() => client.redoChangeSet(id)).then((ok) => {
      if (ok) notify('success', 'Change set de redo creado — revisa y aplica');
    });
  };

  const loadPrunePreview = async (): Promise<void> => {
    clear();
    try {
      const data = await client.prunePreview();
      setPrunePreview(data.prunable);
    } catch (err) {
      // The old wire stayed silent on non-ok responses (only transport
      // errors reached the error banner) — keep that exact display.
      if (!(err instanceof ApiRequestError)) notify('error', (err as Error).message);
    }
  };

  const handlePrune = async (): Promise<void> => {
    if (prunePreview.length === 0) return;
    if (
      !window.confirm(
        `Eliminar ${prunePreview.length} backup(s) según la política de retención? Los puntos protegidos no se tocan.`
      )
    ) {
      setPrunePreview([]);
      return;
    }
    const ok = await post(() => client.pruneBackups(prunePreview.map((p) => p.id)));
    setPrunePreview([]);
    if (ok) notify('success', 'Backups limpiados según política ✓');
  };

  const handleRestore = async (): Promise<void> => {
    if (!restoreTarget) return;
    if (
      !window.confirm(
        `Restaurar el backup ${restoreTarget.id}? Se sobrescribirán los archivos canónicos (se crea un snapshot pre-restore).`
      )
    ) {
      setRestoreTarget(null);
      return;
    }
    const ok = await post(() => client.restoreBackup(restoreTarget.id));
    setRestoreTarget(null);
    if (ok) notify('success', 'Backup restaurado ✓');
  };

  const pending = changeSets.filter((cs) => cs.status === 'draft' || cs.status === 'validated');
  const publishedIds = new Set(
    changeSets.filter((cs) => cs.status === 'published').map((cs) => cs.id)
  );

  // Plan 242: one alert + one status banner, same roles/styles as the
  // previous setError/setFeedback pair; action notices win over the load
  // error, matching the old last-write-wins display.
  const actionError = feedback?.kind === 'error' ? feedback.message : null;
  const alertMessage = actionError ?? page.error;
  const statusMessage = feedback && feedback.kind !== 'error' ? feedback.message : null;

  return (
    <main role="main" aria-label="Cambios y recuperación">
      <div className="cm-page-header">
        <div className="cm-page-header__title">
          <h1>Cambios y recuperación</h1>
          <span className="cm-page-header__subtitle">
            Change sets pendientes, copias de respaldo e historial de modificaciones del catálogo
          </span>
        </div>
      </div>

      {alertMessage && (
        <div className="cm-feedback cm-feedback--error" role="alert">
          <span>{alertMessage}</span>
        </div>
      )}
      {statusMessage && (
        <div className="cm-feedback cm-feedback--success" role="status">
          <span>{statusMessage}</span>
        </div>
      )}
      {loading && <TableSkeleton rows={5} label="Cargando…" />}

      <section aria-label="Change sets pendientes" className="cm-section">
        <div className="cm-card__header">
          <h2>Change sets pendientes ({pending.length})</h2>
        </div>
        {pending.length === 0 && <p className="cm-field__hint">No hay change sets pendientes.</p>}
        {pending.length > 0 && (
          <div className="cm-table-wrap">
            <table className="cm-table" aria-label="Change sets pendientes">
              <thead>
                <tr>
                  <th>Id</th>
                  <th>Estado</th>
                  <th>Operaciones</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {pending.map((cs) => (
                  <tr key={cs.id}>
                    <td>
                      <code>{cs.id}</code>
                    </td>
                    <td>
                      <Badge tone={cs.status === 'validated' ? 'success' : 'warning'}>
                        {cs.status}
                      </Badge>
                    </td>
                    <td>
                      {cs.product_ops
                        .map((op) => `${ACTION_LABEL[op.action] ?? op.action}`)
                        .join(', ') || '—'}
                    </td>
                    <td>
                      <div className="cm-row-actions">
                        {cs.status === 'draft' && (
                          <button
                            type="button"
                            className="btn--sm btn--primary"
                            onClick={() => void handleValidate(cs.id)}
                            disabled={busy}
                          >
                            Validar
                          </button>
                        )}
                        {cs.status === 'validated' && (
                          <button
                            type="button"
                            className="btn--sm btn--primary"
                            onClick={() => handleApply(cs.id)}
                            disabled={busy}
                          >
                            Aplicar
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn--sm btn--ghost"
                          onClick={() => handleDiscard(cs.id)}
                          disabled={busy}
                        >
                          Descartar
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-label="Backups" className="cm-section">
        <div className="cm-card__header">
          <h2>Backups ({backups.length})</h2>
          {backups.length > 0 && (
            <div
              style={{ display: 'flex', gap: '0.45rem', alignItems: 'center', flexWrap: 'wrap' }}
            >
              <button
                type="button"
                className="btn--sm"
                onClick={() => void loadPrunePreview()}
                disabled={busy}
              >
                Previsualizar limpieza
              </button>
              {prunePreview.length > 0 && (
                <span className="cm-field__hint">
                  {prunePreview.length} elegibles:{' '}
                  {prunePreview
                    .slice(0, 3)
                    .map((p) => p.id)
                    .join(', ')}
                  {prunePreview.length > 3 ? '…' : ''}
                </span>
              )}
              {prunePreview.length > 0 && (
                <button
                  type="button"
                  className="btn--sm btn--danger"
                  onClick={() => void handlePrune()}
                  disabled={busy}
                >
                  Confirmar limpieza
                </button>
              )}
            </div>
          )}
        </div>
        {backups.length === 0 && <p className="cm-field__hint">No hay backups.</p>}
        {backups.length > 0 && (
          <div className="cm-table-wrap">
            <table className="cm-table" aria-label="Backups">
              <thead>
                <tr>
                  <th>Id</th>
                  <th>Clase</th>
                  <th>Archivos</th>
                  <th>Protección</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {backups.map((b) => (
                  <tr key={b.id}>
                    <td>
                      <code>{b.id}</code>
                      {b.cleanup_warning && (
                        <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-warning)' }}>
                          {b.cleanup_warning}
                        </div>
                      )}
                    </td>
                    <td>{b.backup_class ? <Badge tone="neutral">{b.backup_class}</Badge> : '—'}</td>
                    <td>
                      {b.files
                        .map((f) => `${f.name} (${Math.round(f.size / 1024)} KB)`)
                        .join(', ') || '—'}
                    </td>
                    <td>{b.protected_reason ?? '—'}</td>
                    <td>
                      <button
                        type="button"
                        className="btn--sm"
                        onClick={() => setRestoreTarget(b)}
                        disabled={busy}
                      >
                        Restaurar…
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {restoreTarget && (
          <div
            role="dialog"
            aria-label="Confirmar restauración de backup"
            className="cm-section"
            style={{ marginTop: '1rem', background: 'var(--color-surface-subtle)' }}
          >
            <p style={{ marginBottom: '0.75rem' }}>
              Restaurar <strong>{restoreTarget.id}</strong> ({restoreTarget.files.join(', ')}):
              sobrescribirá los archivos canónicos.
            </p>
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <button
                type="button"
                className="btn--danger"
                onClick={() => void handleRestore()}
                disabled={busy}
                autoFocus
              >
                Confirmar restauración
              </button>
              <button type="button" onClick={() => setRestoreTarget(null)} disabled={busy}>
                Cancelar
              </button>
            </div>
          </div>
        )}
      </section>

      <section aria-label="Historial" className="cm-section">
        <div className="cm-card__header">
          <h2>Historial</h2>
          <span className="cm-field__hint">
            {String(summary.products_with_history ?? 0)} de {String(summary.total_products ?? 0)}{' '}
            productos con historial
          </span>
        </div>
        {entries.length > 0 && (
          <div className="cm-table-wrap">
            <table className="cm-table" aria-label="Historial de cambios">
              <thead>
                <tr>
                  <th>Producto</th>
                  <th>Campo</th>
                  <th>Antes → Después</th>
                  <th>Fecha</th>
                  <th className="is-num">Rev</th>
                  <th>Acción</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((e, i) => (
                  <tr key={i}>
                    <td>{e.product_name}</td>
                    <td>
                      <code>{e.field}</code>
                      {e.change_set_id && (
                        <div className="cm-field__hint" style={{ marginTop: '0.2rem' }}>
                          <code>{e.change_set_id}</code>
                          {publishedIds.has(e.change_set_id) && (
                            <button
                              type="button"
                              className="btn--sm btn--ghost"
                              onClick={() => handleUndo(e.change_set_id!)}
                              disabled={busy}
                              style={{ marginLeft: '0.35rem' }}
                            >
                              Deshacer
                            </button>
                          )}
                          {publishedIds.has(e.change_set_id) && e.source_change_set_id && (
                            <button
                              type="button"
                              className="btn--sm btn--ghost"
                              onClick={() => handleRedo(e.change_set_id!)}
                              disabled={busy}
                              style={{ marginLeft: '0.25rem' }}
                            >
                              Rehacer
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                    <td style={{ fontSize: 'var(--text-xs)' }}>
                      {e.before !== undefined || e.after !== undefined ? (
                        <>
                          <code>{JSON.stringify(e.before)}</code> →{' '}
                          <code>{JSON.stringify(e.after)}</code>
                        </>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td>{e.timestamp ?? '—'}</td>
                    <td className="is-num">{e.rev ?? '—'}</td>
                    <td>
                      {e.product_id && e.rev !== undefined && e.before !== undefined && (
                        <button
                          type="button"
                          className="btn--sm"
                          onClick={() => {
                            if (e.product_id && e.rev !== undefined)
                              void handleRevert(e.product_id, e.rev, e.product_name);
                          }}
                          disabled={busy}
                          title={`Restaurar "${e.product_name}" al estado de la rev ${e.rev}`}
                        >
                          Revertir
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {!loading && entries.length === 0 && (
          <EmptyState
            icon="history"
            title="No hay entradas de historial."
            description="Los cambios que guardes en el catálogo aparecerán aquí con opción de revertir."
          />
        )}
      </section>
    </main>
  );
}
