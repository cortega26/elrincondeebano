import { EbanoError } from './errors.js';

export interface EbanoConfig {
  adminUrl: string;
  adminCredential?: string;
  allowWrites: boolean;
  allowRemoteAdmin: boolean;
  timeoutMs: number;
  jobWaitMs: number;
  ghBin: string;
  ghRepo?: string;
}

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

function parseBoolean(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value.trim() === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(value.trim().toLowerCase());
}

interface IntegerBounds {
  fallback: number;
  min: number;
  max: number;
  name: string;
}

function parseInteger(value: string | undefined, bounds: IntegerBounds): number {
  if (value === undefined || value.trim() === '') return bounds.fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < bounds.min || parsed > bounds.max) {
    throw new EbanoError(
      'CONFIG_ERROR',
      `${bounds.name} debe ser un entero entre ${bounds.min} y ${bounds.max}; recibido "${value}".`
    );
  }
  return parsed;
}

const GH_REPO_PATTERN = /^([A-Za-z0-9.-]+\/)?[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

function parseGhRepo(raw: string | undefined): string | undefined {
  const value = raw?.trim();
  if (!value) return undefined;
  if (!GH_REPO_PATTERN.test(value)) {
    throw new EbanoError(
      'CONFIG_ERROR',
      'EBANO_GH_REPO debe tener la forma "owner/repo" (o "host/owner/repo").'
    );
  }
  return value;
}

function normalizeAdminUrl(raw: string, allowRemoteAdmin: boolean): string {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new EbanoError(
      'CONFIG_ERROR',
      `EBANO_ADMIN_URL no es una URL válida: "${raw}". Ejemplo: http://127.0.0.1:3000`
    );
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new EbanoError('CONFIG_ERROR', 'EBANO_ADMIN_URL debe usar http o https.');
  }

  const path = url.pathname.replace(/\/+$/, '');
  if (path !== '' && path !== '/api/v1') {
    throw new EbanoError(
      'CONFIG_ERROR',
      'EBANO_ADMIN_URL debe ser el origen del admin (por ejemplo http://127.0.0.1:3000).'
    );
  }

  const loopback = LOOPBACK_HOSTS.has(url.hostname);
  if (!loopback) {
    if (!allowRemoteAdmin) {
      throw new EbanoError(
        'CONFIG_ERROR',
        'Por seguridad el MCP solo habla con loopback. Para un admin remoto define EBANO_ALLOW_REMOTE_ADMIN=1.'
      );
    }
    if (url.protocol !== 'https:') {
      throw new EbanoError(
        'CONFIG_ERROR',
        'Un admin remoto exige https. Usa un túnel o un proxy con TLS.'
      );
    }
  }

  return url.origin;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): EbanoConfig {
  const allowRemoteAdmin = parseBoolean(env.EBANO_ALLOW_REMOTE_ADMIN, false);
  const adminUrl = normalizeAdminUrl(
    env.EBANO_ADMIN_URL?.trim() || 'http://127.0.0.1:3000',
    allowRemoteAdmin
  );
  const credential = env.EBANO_ADMIN_CREDENTIAL?.trim();
  const ghRepo = parseGhRepo(env.EBANO_GH_REPO);

  return {
    adminUrl,
    ...(credential ? { adminCredential: credential } : {}),
    allowWrites: parseBoolean(env.EBANO_ALLOW_WRITES, false),
    allowRemoteAdmin,
    timeoutMs: parseInteger(env.EBANO_TIMEOUT_MS, {
      fallback: 30_000,
      min: 1_000,
      max: 120_000,
      name: 'EBANO_TIMEOUT_MS',
    }),
    jobWaitMs: parseInteger(env.EBANO_JOB_WAIT_MS, {
      fallback: 30_000,
      min: 0,
      max: 300_000,
      name: 'EBANO_JOB_WAIT_MS',
    }),
    ghBin: env.EBANO_GH_BIN?.trim() || 'gh',
    ...(ghRepo ? { ghRepo } : {}),
  };
}
