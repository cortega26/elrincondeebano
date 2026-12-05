import { useRef, useState } from 'react';
import { ContentManagerClient } from '../../api/client.ts';
import { Icon } from '../ui/Icon.tsx';

const client = new ContentManagerClient();

const ALLOWED_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/avif']);

type AllowedMime = 'image/png' | 'image/jpeg' | 'image/webp' | 'image/avif';

function inferMimeType(file: File): AllowedMime | null {
  if (ALLOWED_TYPES.has(file.type)) return file.type as AllowedMime;
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.avif')) return 'image/avif';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  return null;
}

function slugifyImageBase(input: string): string {
  const clean = input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return clean || `producto-${Date.now()}`;
}

function extFromMime(mime: string): string {
  switch (mime) {
    case 'image/png':
      return 'png';
    case 'image/jpeg':
      return 'jpg';
    case 'image/avif':
      return 'avif';
    default:
      return 'webp';
  }
}

async function readFileBase64(file: File): Promise<string> {
  return new Promise((resolvePromise, reject) => {
    const reader = new FileReader();
    reader.onload = (): void => {
      const result = String(reader.result ?? '');
      resolvePromise(result.split(',')[1] ?? '');
    };
    reader.onerror = (): void => reject(new Error('No se pudo leer el archivo seleccionado'));
    reader.readAsDataURL(file);
  });
}

const INTENT_POLL_MS = 180;
const INTENT_TIMEOUT_MS = 30_000;

async function waitForIntentSucceeded(intentId: string): Promise<void> {
  const deadline = Date.now() + INTENT_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const media = (await client.getMedia()) as {
      intents?: Array<{ id: string; status: string; errors?: string[] }>;
    };
    const current = media.intents?.find((item) => item.id === intentId);
    if (current) {
      if (current.status === 'succeeded' || current.status === 'applied') return;
      if (current.status === 'failed') {
        const detail = current.errors?.filter(Boolean).join('; ');
        throw new Error(detail || 'Falló el procesamiento de la imagen');
      }
      if (current.status === 'cancelled') {
        throw new Error('El procesamiento de la imagen fue cancelado');
      }
    }
    await new Promise((r) => window.setTimeout(r, INTENT_POLL_MS));
  }
  throw new Error('Tiempo de espera agotado al procesar la imagen');
}

async function runAndApplyIntent(
  type: 'variant' | 'avif',
  stagedFile: string,
  targetPath: string
): Promise<void> {
  const intent = await client.createIntent({
    type,
    staged_file: stagedFile,
    target_path: targetPath,
  });
  await client.runIntent(intent.id);
  await waitForIntentSucceeded(intent.id);
  await client.applyIntent(intent.id);
}

export function ProductImageUploader({
  productName,
  onUploaded,
}: {
  productName: string;
  onUploaded: (paths: { imagePath?: string; imageAvifPath?: string }) => void;
}): React.ReactElement {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function processFile(file: File | undefined): Promise<void> {
    if (!file) return;
    setError(null);
    const mimeType = inferMimeType(file);
    if (!mimeType) {
      setError('Formato no soportado. Usa PNG, JPG, WebP o AVIF.');
      return;
    }

    const base = slugifyImageBase(productName.trim() || file.name);
    const ext = extFromMime(mimeType);
    const targetPath = `assets/images/web/${base}.${ext}`;

    setBusy(true);
    try {
      setStatus('Subiendo imagen…');
      const data = await readFileBase64(file);
      const res = await client.uploadMedia({
        data,
        targetPath,
        content_type: mimeType,
      });
      const payload = (await res.json()) as {
        staged_file?: string;
        error?: { message?: string };
      };
      if (!res.ok || !payload.staged_file) {
        throw new Error(payload.error?.message ?? `Error al subir (${res.status})`);
      }

      if (ext === 'avif') {
        setStatus('Procesando AVIF…');
        await runAndApplyIntent('avif', payload.staged_file, targetPath);
        onUploaded({ imagePath: targetPath, imageAvifPath: targetPath });
      } else {
        setStatus('Optimizando versión web…');
        await runAndApplyIntent('variant', payload.staged_file, targetPath);
        const variantPath = targetPath.replace(/(\.[a-z0-9]+)$/i, '-480$1');

        setStatus('Generando versión AVIF…');
        await runAndApplyIntent('avif', payload.staged_file, targetPath);
        const avifPath = targetPath.replace(/\.(png|jpe?g|webp)$/i, '.avif');

        onUploaded({ imagePath: variantPath, imageAvifPath: avifPath });
      }

      setStatus('Imagen optimizada y adjuntada ✓');
      window.dispatchEvent(new CustomEvent('cm-catalog-changed'));
    } catch (err) {
      setStatus(null);
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
      <div
        className={`cm-dropzone${dragging ? ' is-dragover' : ''}`}
        role="button"
        tabIndex={0}
        aria-label="Subir o arrastrar imagen de producto"
        onClick={() => !busy && inputRef.current?.click()}
        onKeyDown={(e) => {
          if ((e.key === 'Enter' || e.key === ' ') && !busy) {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (!busy) void processFile(e.dataTransfer.files?.[0]);
        }}
      >
        <input
          ref={inputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/avif"
          style={{ display: 'none' }}
          disabled={busy}
          onChange={(e) => {
            void processFile(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        <div className="cm-dropzone__title">
          <Icon name="upload" size={16} />
          <span>{busy ? status : 'Arrastra una imagen aquí o haz clic para subir'}</span>
        </div>
        <div className="cm-dropzone__sub">
          PNG, JPG, WebP o AVIF · Genera automáticamente la versión web y AVIF
        </div>
      </div>

      {status && !busy && (
        <span role="status" className="cm-field__hint" style={{ color: 'var(--color-success)' }}>
          {status}
        </span>
      )}
      {error && (
        <span role="alert" className="cm-field__error">
          {error}
        </span>
      )}
    </div>
  );
}
