import { useState } from 'react';
import { ContentManagerClient } from '../../api/client.ts';
import { Badge } from '../ui/Badge.tsx';
import { Icon } from '../ui/Icon.tsx';
import { TableSkeleton } from '../ui/Skeleton.tsx';

const client = new ContentManagerClient();
import type {
  ImportPreviewResponse,
  ImportApplyResponse,
  ImportResolution,
} from '../../../shared/schemas/importExport.ts';
import { MAX_IMPORT_BYTES } from '../../../shared/schemas/importExport.ts';

const MAX_FILE_SIZE = MAX_IMPORT_BYTES;

export function ImportPage(): React.ReactElement {
  const [input, setInput] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [fileSize, setFileSize] = useState<number | null>(null);
  const [preview, setPreview] = useState<ImportPreviewResponse | null>(null);
  const [resolutions, setResolutions] = useState<
    Record<string, Record<string, 'keep_local' | 'use_incoming'>>
  >({});
  const [approvalPending, setApprovalPending] = useState(false);
  const [result, setResult] = useState<ImportApplyResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const hasInput = input.trim().length > 0 || fileName !== null;

  const handleFile = (file: File | undefined): void => {
    if (!file) {
      setFileName(null);
      setFileSize(null);
      return;
    }
    setError(null);
    setResult(null);
    setPreview(null);

    if (file.size > MAX_FILE_SIZE) {
      setFileName(file.name);
      setFileSize(file.size);
      setError(`El archivo supera el límite de ${Math.round(MAX_FILE_SIZE / 1024 / 1024)} MB`);
      return;
    }

    setFileName(file.name);
    setFileSize(file.size);
    const reader = new FileReader();
    reader.onload = (): void => {
      setInput(String(reader.result ?? ''));
    };
    reader.onerror = (): void => {
      setError('No se pudo leer el archivo');
    };
    reader.readAsText(file, 'utf-8');
  };

  const handlePreview = async (): Promise<void> => {
    setError(null);
    setResult(null);
    setApprovalPending(false);
    setLoading(true);
    try {
      // Plan 013: same byte cap as the file picker — reject before parsing
      // so oversized pastes never reach the preview service.
      if (new TextEncoder().encode(input).length > MAX_FILE_SIZE) {
        setError(`El archivo supera el límite de ${Math.round(MAX_FILE_SIZE / 1024 / 1024)} MB`);
        setLoading(false);
        return;
      }
      let parsed: unknown;
      try {
        parsed = JSON.parse(input);
      } catch {
        setError('JSON inválido');
        setLoading(false);
        return;
      }

      const products = (parsed as Record<string, unknown>)?.products ?? parsed;

      // Plan 115: typed client.
      const previewData = await client.importPreview({ products });
      setPreview(previewData as ImportPreviewResponse);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const handleResolution = (
    productId: string,
    field: string,
    resolution: 'keep_local' | 'use_incoming'
  ): void => {
    setResolutions((prev) => ({
      ...prev,
      [productId]: { ...(prev[productId] ?? {}), [field]: resolution },
    }));
  };

  const conflicts = preview?.conflicts ?? [];
  const resolvedCount = conflicts.filter(
    (c) => resolutions[c.product_id]?.[c.field] !== undefined
  ).length;
  const allResolved = resolvedCount === conflicts.length;
  const pendingCount = conflicts.length - resolvedCount;
  const actionable = (preview?.summary.additions ?? 0) + (preview?.summary.updates ?? 0) > 0;

  const handleApply = async (): Promise<void> => {
    if (!preview || !allResolved) return;

    setError(null);
    setResult(null);
    setLoading(true);
    try {
      const resolutionList: ImportResolution[] = conflicts
        .filter((c) => resolutions[c.product_id]?.[c.field] !== undefined)
        .map((c) => ({
          product_id: c.product_id,
          field: c.field,
          resolution: resolutions[c.product_id][c.field],
        }));

      // Plan 115: typed client.
      const data = (await client.importApply(
        preview.preview_id,
        resolutionList
      )) as ImportApplyResponse;
      setResult(data);
      setPreview(null);
      setResolutions({});
      setApprovalPending(false);
      if (data.errors && data.errors.length > 0) {
        setError(`${data.errors.length} productos con errores — descarga el informe.`);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const downloadErrorReport = (): void => {
    if (!result?.errors?.length) return;
    const blob = new Blob([result.errors.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'import-error-report.txt';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <main role="main" aria-label="Importar catálogo">
      <div className="cm-page-header">
        <div className="cm-page-header__title">
          <h1>Importar catálogo</h1>
          <span className="cm-page-header__subtitle">
            Sube o pega un JSON del catálogo, previsualiza diferencias y resuelve conflictos antes
            de aplicar
          </span>
        </div>
      </div>

      {error && (
        <div className="cm-feedback cm-feedback--error" role="alert">
          <span className="cm-feedback__content">
            <Icon name="alert-triangle" size={15} />
            <span>{error}</span>
          </span>
        </div>
      )}

      {result && (
        <div className="cm-feedback cm-feedback--success" role="status">
          <span className="cm-feedback__content">
            <Icon name="check" size={15} />
            <span>
              Creados: {result.created}, actualizados: {result.updated}, omitidos: {result.skipped}{' '}
              — revisión {result.resulting_revision}
            </span>
          </span>
          {result.errors && result.errors.length > 0 && (
            <button type="button" className="btn--sm" onClick={downloadErrorReport}>
              Descargar informe de errores
            </button>
          )}
        </div>
      )}

      <section className="cm-section">
        <div className="cm-form">
          <div className="cm-dropzone" style={{ textAlign: 'left' }}>
            <label
              htmlFor="import-file"
              className="cm-dropzone__title"
              style={{ cursor: 'pointer' }}
            >
              <Icon name="upload" size={16} />
              <span>Archivo JSON del catálogo</span>
            </label>
            <div
              style={{
                marginTop: '0.6rem',
                display: 'flex',
                gap: '0.6rem',
                alignItems: 'center',
                flexWrap: 'wrap',
              }}
            >
              <input
                id="import-file"
                type="file"
                accept=".json,application/json"
                onChange={(e) => handleFile(e.currentTarget.files?.[0])}
              />
              {fileName && (
                <Badge tone="brand">
                  {fileName}
                  {fileSize !== null ? ` — ${Math.round(fileSize / 1024)} KB` : ''}
                </Badge>
              )}
            </div>
          </div>

          <details>
            <summary className="cm-field__hint" style={{ cursor: 'pointer', fontWeight: 600 }}>
              Pegar JSON (ruta experta)
            </summary>
            <textarea
              aria-label="Pegar catálogo JSON"
              rows={10}
              cols={80}
              value={input}
              onChange={(e) => setInput(e.currentTarget.value)}
              placeholder='Pega aquí el catálogo JSON... Ej: { "products": [...] }'
              style={{
                width: '100%',
                fontFamily: 'var(--font-mono)',
                fontSize: 'var(--text-xs)',
                marginTop: '0.5rem',
              }}
            />
          </details>

          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn--primary"
              onClick={handlePreview}
              disabled={loading || !hasInput}
            >
              Vista previa
            </button>
            {preview && actionable && allResolved && !approvalPending && (
              <button
                type="button"
                className="btn--primary"
                onClick={() => setApprovalPending(true)}
                disabled={loading}
              >
                Revisar y aprobar aplicación
              </button>
            )}
          </div>
        </div>
      </section>

      {loading && <TableSkeleton rows={4} label="Cargando…" />}

      {preview && (
        <section className="cm-section" style={{ marginTop: '1rem' }}>
          <div className="cm-card__header">
            <h2>Vista previa de importación</h2>
            <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
              <Badge tone="success">{preview.summary.additions} creaciones</Badge>
              <Badge tone="brand">{preview.summary.updates} actualizaciones</Badge>
              <Badge tone="neutral">{preview.summary.unchanged} sin cambios</Badge>
              {preview.summary.invalid > 0 && (
                <Badge tone="danger">{preview.summary.invalid} inválidos</Badge>
              )}
              {preview.summary.conflicts > 0 && (
                <Badge tone="warning">
                  {preview.summary.conflicts} conflictos ({resolvedCount} resueltos, {pendingCount}{' '}
                  pendientes)
                </Badge>
              )}
            </div>
          </div>

          <p className="cm-sr-only">
            {preview.summary.additions} creaciones, {preview.summary.updates} actualizaciones,{' '}
            {preview.summary.unchanged} sin cambios, {preview.summary.invalid} inválidos —{' '}
            {preview.summary.conflicts} conflictos, {resolvedCount} resueltos, {pendingCount}{' '}
            pendientes
          </p>

          {preview.validation_errors.length > 0 && (
            <div className="cm-feedback cm-feedback--error" style={{ display: 'block' }}>
              <ul role="list" aria-label="Errores de validación" style={{ paddingLeft: '1.25rem' }}>
                {preview.validation_errors.map((v) => (
                  <li key={`${v.product_name}-${v.message}`}>
                    {v.product_name}: {v.message}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {conflicts.length > 0 && (
            <div className="cm-table-wrap">
              <table className="cm-table" aria-label="Conflictos de importación">
                <thead>
                  <tr>
                    <th>Producto</th>
                    <th>Campo</th>
                    <th>Valor actual</th>
                    <th>Valor entrante</th>
                    <th>Resolución</th>
                  </tr>
                </thead>
                <tbody>
                  {conflicts.map((c) => (
                    <tr key={`${c.product_id}-${c.field}`}>
                      <td>{c.product_name}</td>
                      <td>
                        <code>{c.field}</code>
                      </td>
                      <td>{String(c.local_value)}</td>
                      <td>{String(c.incoming_value)}</td>
                      <td>
                        <select
                          aria-label={`Resolución de ${c.product_name} / ${c.field}`}
                          value={resolutions[c.product_id]?.[c.field] ?? ''}
                          onChange={(e) =>
                            handleResolution(
                              c.product_id,
                              c.field,
                              e.currentTarget.value as 'keep_local' | 'use_incoming'
                            )
                          }
                        >
                          <option value="">Elegir…</option>
                          <option value="keep_local">Mantener local</option>
                          <option value="use_incoming">Usar entrante</option>
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {approvalPending && (
            <div
              role="dialog"
              aria-label="Confirmar aplicación de importación"
              className="cm-section"
              style={{ marginTop: '1rem', background: 'var(--color-surface-subtle)' }}
            >
              <h2 style={{ marginBottom: '0.4rem' }}>Confirmar aplicación</h2>
              <p style={{ marginBottom: '0.75rem' }}>
                Se crearán <strong>{preview.summary.additions}</strong> productos y se actualizarán{' '}
                <strong>{preview.summary.updates}</strong>. Los campos{' '}
                <strong>Mantener local</strong> no se tocan.
              </p>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <button
                  type="button"
                  className="btn--primary"
                  onClick={handleApply}
                  disabled={loading}
                  autoFocus
                >
                  Confirmar aplicación
                </button>
                <button type="button" onClick={() => setApprovalPending(false)} disabled={loading}>
                  Cancelar
                </button>
              </div>
            </div>
          )}
        </section>
      )}
    </main>
  );
}
