import { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ContentManagerClient, type ConflictResolveRequest } from '../../api/client.ts';
import { Badge } from '../ui/Badge.tsx';
import { EmptyState } from '../ui/EmptyState.tsx';
import { Icon } from '../ui/Icon.tsx';
import { TableSkeleton } from '../ui/Skeleton.tsx';

const client = new ContentManagerClient();

interface FieldConflict {
  field: string;
  base_value: unknown;
  local_value: unknown;
  server_value: unknown;
  resolution: string;
  manual_value?: unknown;
  resolved_at?: string;
}

interface Conflict {
  id: string;
  status: string;
  entity_type: string;
  entity_id: string;
  entity_name?: string;
  base_revision: number;
  local_snapshot: Record<string, unknown>;
  server_snapshot: Record<string, unknown>;
  fields: FieldConflict[];
  created_at: string;
  updated_at: string;
  retry_count: number;
  last_error?: string;
  resolution_audit: Array<{ timestamp: string; field: string; from: string; to: string }>;
}

interface ConflictsSummary {
  unresolved: number;
  retrying: number;
  resolved: number;
  failed: number;
  total: number;
}

interface ConflictsResponse {
  conflicts: Conflict[];
  summary: ConflictsSummary;
}

function statusBadge(status: string): React.ReactElement {
  const colors: Record<string, string> = {
    unresolved: '#fff3e0',
    resolving: '#e3f2fd',
    resolved: '#e8f5e9',
    retrying: '#f3e5f5',
    failed: '#ffebee',
  };
  return (
    <span
      style={{
        background: colors[status] ?? '#eee',
        padding: '0.1rem 0.4rem',
        borderRadius: '3px',
        fontSize: '0.8rem',
        fontWeight: 'bold',
      }}
    >
      {status}
    </span>
  );
}

export function ConflictsPage(): React.ReactElement {
  const [searchParams, setSearchParams] = useSearchParams();
  const [data, setData] = useState<ConflictsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [fieldResolutions, setFieldResolutions] = useState<
    Record<string, { resolution: string; manualValue: string }>
  >({});

  const activeTab = searchParams.get('status') ?? '';

  const fetchConflicts = async (): Promise<void> => {
    setLoading(true);
    setError(null);
    try {
      const result = (await client.getConflicts(
        activeTab ? { status: activeTab } : undefined
      )) as unknown as ConflictsResponse;
      setData(result);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchConflicts();
  }, [activeTab]);

  function setTab(status: string): void {
    const next = new URLSearchParams(searchParams);
    if (status) {
      next.set('status', status);
    } else {
      next.delete('status');
    }
    setSearchParams(next);
  }

  function getFieldResolution(
    conflictId: string,
    field: string
  ): { resolution: string; manualValue: string } {
    return fieldResolutions[`${conflictId}::${field}`] ?? { resolution: '', manualValue: '' };
  }

  function setFieldResolution(
    conflictId: string,
    field: string,
    value: { resolution: string; manualValue: string }
  ): void {
    setFieldResolutions((prev) => ({ ...prev, [`${conflictId}::${field}`]: value }));
  }

  async function handleResolveField(conflictId: string, field: string): Promise<void> {
    const fr = getFieldResolution(conflictId, field);
    if (!fr.resolution) {
      setError('Selecciona una resolución (local, server o manual)');
      return;
    }

    try {
      const body: ConflictResolveRequest = {
        field,
        resolution: fr.resolution as ConflictResolveRequest['resolution'],
      };
      if (fr.resolution === 'manual' && fr.manualValue) {
        body.manual_value = fr.manualValue;
      }
      await client.resolveConflict(conflictId, body);

      setFeedback(`Campo "${field}" resuelto`);
      void fetchConflicts();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function handleRetry(conflictId: string): Promise<void> {
    try {
      await client.retryConflict(conflictId);

      setFeedback('Conflicto reenviado para reintento');
      void fetchConflicts();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  if (error) {
    return (
      <main role="main" aria-label="Conflictos">
        <h1>Conflictos</h1>
        <p role="alert">{error}</p>
        <button
          onClick={() => {
            setError(null);
            void fetchConflicts();
          }}
        >
          Reintentar
        </button>
      </main>
    );
  }

  const tabs = [
    { key: '', label: 'Todos' },
    { key: 'unresolved', label: 'Sin resolver' },
    { key: 'resolved', label: 'Resueltos' },
    { key: 'failed', label: 'Fallidos' },
  ];

  return (
    <main role="main" aria-label="Conflictos">
      <div className="cm-page-header">
        <div className="cm-page-header__title">
          <h1>Centro de Conflictos</h1>
          <span className="cm-page-header__subtitle">
            Resuelve colisiones campo por campo entre cambios locales y remotos
          </span>
        </div>
      </div>

      {feedback && (
        <div role="status" aria-live="polite" className="cm-feedback cm-feedback--success">
          <span>{feedback}</span>
          <button
            type="button"
            className="cm-feedback__close"
            onClick={() => setFeedback(null)}
            aria-label="Cerrar"
          >
            <Icon name="x" size={14} />
          </button>
        </div>
      )}

      {/* Summary strip */}
      {data && (
        <div className="cm-kpi-grid" aria-label="Resumen de conflictos">
          {[
            { key: 'unresolved', label: 'Sin resolver', tone: 'warning' },
            { key: 'retrying', label: 'Reintentando', tone: 'brand' },
            { key: 'resolved', label: 'Resueltos', tone: 'success' },
            { key: 'failed', label: 'Fallidos', tone: 'danger' },
          ].map((s) => (
            <div key={s.key} className={`cm-kpi-card cm-kpi-card--${s.tone}`}>
              <span className="cm-kpi-card__label">{s.label}</span>
              <strong className="cm-kpi-card__value">
                {data.summary[s.key as keyof ConflictsSummary]}
              </strong>
            </div>
          ))}
        </div>
      )}

      {/* Tabs */}
      <nav aria-label="Filtros de conflictos" className="cm-segment-rail">
        {tabs.map((t) => (
          <button
            type="button"
            key={t.key}
            className={`cm-segment-tab${activeTab === t.key ? ' is-active' : ''}`}
            onClick={() => setTab(t.key)}
          >
            {t.label}
          </button>
        ))}
      </nav>

      {loading && <TableSkeleton rows={4} label="Cargando…" />}

      {!loading && data && data.conflicts.length === 0 && (
        <EmptyState
          icon="check"
          title="No hay conflictos."
          description="El catálogo local y el servidor están en sintonía sin colisiones pendientes."
        />
      )}

      {/* Conflict list */}
      {!loading &&
        data &&
        data.conflicts.map((conflict) => (
          <section key={conflict.id} className="cm-section">
            <div className="cm-card__header">
              <div
                style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}
              >
                <strong>{conflict.entity_name ?? conflict.entity_id}</strong>
                <Badge tone="info">{conflict.entity_type}</Badge>
                {statusBadge(conflict.status)}
              </div>
              <span className="cm-field__hint">
                rev {conflict.base_revision} ·{' '}
                {new Date(conflict.created_at).toLocaleString('es-CL')}
              </span>
            </div>

            {conflict.retry_count > 0 && (
              <div className="cm-field__hint" style={{ marginBottom: '0.5rem' }}>
                Reintentos: {conflict.retry_count}
                {conflict.last_error && (
                  <div className="cm-field__error" style={{ marginTop: '0.2rem' }}>
                    Último error: {conflict.last_error}
                  </div>
                )}
              </div>
            )}

            <div className="cm-table-wrap">
              <table className="cm-table">
                <thead>
                  <tr>
                    <th>Campo</th>
                    <th>Base</th>
                    <th>Local</th>
                    <th>Servidor</th>
                    <th style={{ textAlign: 'center' }}>Resolución</th>
                  </tr>
                </thead>
                <tbody>
                  {conflict.fields.map((fc) => {
                    const fr = getFieldResolution(conflict.id, fc.field);
                    const isResolved = fc.resolution !== 'unresolved';
                    return (
                      <tr
                        key={fc.field}
                        style={{
                          background: isResolved ? 'var(--color-success-bg)' : undefined,
                        }}
                      >
                        <td style={{ fontWeight: 600 }}>{fc.field}</td>
                        <td
                          style={{
                            maxWidth: '180px',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          <code>{JSON.stringify(fc.base_value)}</code>
                        </td>
                        <td
                          style={{
                            maxWidth: '180px',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          <code>{JSON.stringify(fc.local_value)}</code>
                        </td>
                        <td
                          style={{
                            maxWidth: '180px',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          <code>{JSON.stringify(fc.server_value)}</code>
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          {isResolved ? (
                            <Badge tone="success">
                              {fc.resolution}
                              {fc.manual_value !== undefined
                                ? `: ${JSON.stringify(fc.manual_value)}`
                                : ''}
                            </Badge>
                          ) : conflict.status !== 'resolved' ? (
                            <div className="cm-row-actions" style={{ justifyContent: 'center' }}>
                              <select
                                value={fr.resolution}
                                onChange={(e) =>
                                  setFieldResolution(conflict.id, fc.field, {
                                    ...fr,
                                    resolution: e.target.value,
                                  })
                                }
                                style={{ minHeight: '28px' }}
                                aria-label={`Resolución para ${fc.field}`}
                              >
                                <option value="">—</option>
                                <option value="local">Usar local</option>
                                <option value="server">Usar servidor</option>
                                <option value="manual">Manual</option>
                              </select>
                              {fr.resolution === 'manual' && (
                                <input
                                  type="text"
                                  value={fr.manualValue}
                                  onChange={(e) =>
                                    setFieldResolution(conflict.id, fc.field, {
                                      ...fr,
                                      manualValue: e.target.value,
                                    })
                                  }
                                  placeholder="Valor manual"
                                  style={{ width: '90px', minHeight: '28px' }}
                                />
                              )}
                              <button
                                type="button"
                                className="btn--sm btn--primary"
                                onClick={() => {
                                  void handleResolveField(conflict.id, fc.field);
                                }}
                              >
                                Resolver
                              </button>
                            </div>
                          ) : null}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {conflict.status === 'failed' && (
              <div style={{ marginTop: '0.75rem' }}>
                <button
                  type="button"
                  className="btn--sm"
                  onClick={() => {
                    void handleRetry(conflict.id);
                  }}
                >
                  Reintentar sincronización
                </button>
              </div>
            )}

            {conflict.resolution_audit.length > 0 && (
              <details style={{ marginTop: '0.85rem' }}>
                <summary className="cm-field__hint" style={{ cursor: 'pointer', fontWeight: 600 }}>
                  Historial de resoluciones ({conflict.resolution_audit.length})
                </summary>
                <table className="cm-table" style={{ marginTop: '0.5rem' }}>
                  <thead>
                    <tr>
                      <th>Timestamp</th>
                      <th>Campo</th>
                      <th>De</th>
                      <th>A</th>
                    </tr>
                  </thead>
                  <tbody>
                    {conflict.resolution_audit.map((entry, i) => (
                      <tr key={i}>
                        <td>{new Date(entry.timestamp).toLocaleString('es-CL')}</td>
                        <td>{entry.field}</td>
                        <td>{entry.from}</td>
                        <td>{entry.to}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </details>
            )}
          </section>
        ))}
    </main>
  );
}
