import Fastify from 'fastify';
import type { FastifyInstance, FastifyServerOptions } from 'fastify';
import { registerRoutes } from './routes/registerRoutes.ts';
import { ProductRepository } from './repositories/productRepository.ts';
import { CategoryRepository } from './repositories/categoryRepository.ts';
import { StorefrontRepository } from './repositories/storefrontRepository.ts';
import { PersistentIdempotencyStore } from './services/persistentIdempotencyStore.ts';
import { RecoveryJournal } from './services/recoveryJournal.ts';
import { ProductService } from '../domain/products/productService.ts';
import { CategoryService } from '../domain/categories/categoryService.ts';
import { HttpError } from '../shared/errors/AppError.ts';
import { isContainedWithin } from '../shared/identity.ts';
import { MediaRepository } from './repositories/mediaRepository.ts';
import { ChangeSetRepository } from './repositories/changeSetRepository.ts';
import { JobRunner, systemClock, type JobClock } from './services/jobRunner.ts';
import { ScheduledPublications } from './services/scheduledPublications.ts';
import { GitAdapter } from './adapters/gitAdapter.ts';
import { ConflictService } from '../domain/conflicts/conflictService.ts';
import { ConflictRepository } from './repositories/conflictRepository.ts';
import { SyncAdapter, syncConfigSchema, type SyncConfig } from './adapters/syncAdapter.ts';
import { SyncService } from './services/syncService.ts';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  generateCredential,
  validateCredential,
  extractCredential,
  isLoopbackRequest,
} from './security/launchCredential.ts';
import { classifyRoute } from './security/routePolicy.ts';

export interface AppOptions {
  repoRoot?: string;
  enableWrites?: boolean;
  logger?: FastifyServerOptions['logger'];
  launchCredential?: string;
  /** Dedicated HTTPS origin when run behind a loopback reverse tunnel. */
  remoteOrigin?: string;
  /** Loopback Vite origin used by `admin:dev` when `dist/web` is absent. */
  devWebOrigin?: string;
  /** Plan 248: injectable job clock — tests drive fire/recovery timing. */
  clock?: JobClock;
}

function loadSyncConfig(configPath: string): SyncConfig {
  try {
    if (existsSync(configPath)) {
      const raw = readFileSync(configPath, 'utf-8');
      const parsed = JSON.parse(raw);
      const result = syncConfigSchema.safeParse(parsed);
      if (result.success) return result.data;
    }
  } catch {
    /* use defaults */
  }
  return { enabled: false, poll_interval: 60, pull_interval: 300, timeout: 10 };
}

export type { SyncConfig };

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  // Plan 251: the PWA manifest served from dist/web needs its own type.
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

const ASSET_NOT_FOUND = { error: { code: 'NOT_FOUND', message: 'Asset not found' } };

// `admin:dev` starts Vite next to the API; when no built SPA exists, `/`
// redirects there instead of answering 404. Only an exact loopback HTTP
// origin is accepted so this can never become an open redirect.
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);

function resolveDevWebOrigin(configured: string | undefined): string | undefined {
  if (!configured) return undefined;
  let url: URL;
  try {
    url = new URL(configured);
  } catch {
    throw new Error('ADMIN_DEV_WEB_ORIGIN must be an exact loopback HTTP origin');
  }
  const validParts = [
    url.protocol === 'http:',
    LOOPBACK_HOSTS.has(url.hostname),
    url.username === '',
    url.password === '',
    url.pathname === '/',
    url.search === '',
    url.hash === '',
    configured === url.origin,
  ];
  if (validParts.includes(false)) {
    throw new Error('ADMIN_DEV_WEB_ORIGIN must be an exact loopback HTTP origin');
  }
  return url.origin;
}

// Plan 071/audit fix: request.url is raw (percent-encoded) — the SPA emits
// image srcs with spaces/unicode (e.g. "Nova Clásica 2x14m.webp"), which arrive
// encoded; resolve against the decoded path or every image 404s.
function decodeRequestPath(url: string): string {
  const rawPath = url.split('?')[0] ?? '/';
  try {
    return decodeURIComponent(rawPath);
  } catch {
    // Malformed encoding: keep the raw path.
    return rawPath;
  }
}

function cacheControlFor(urlPath: string): string {
  // Plan 092: hashed bundle filenames are immutable; media images are
  // cacheable (revalidated by mtime on deploy).
  return /-([A-Za-z0-9_-]{8,})\.[a-z0-9]+$/i.test(urlPath)
    ? 'public, max-age=31536000, immutable'
    : 'public, max-age=600';
}

// Built-in fonts shipped with the main repository so isolated temp-repo test
// runs never 404 on /assets/fonts/archivo.woff2.
const BUILTIN_FONTS_DIR = resolve(import.meta.dirname, '..', '..', '..', '..', 'assets', 'fonts');

// Built bundles win when they exist; repo-root media is the fallback. Decoded
// paths must stay inside the serving root — containment by segment, not
// prefix (plan 090).
function findAssetFile(
  urlPath: string,
  repoRoot: string,
  webDist: string,
  webDistExists: boolean
): string | undefined {
  const candidates = [
    ...(webDistExists ? [resolve(webDist, `.${urlPath}`)] : []),
    resolve(repoRoot, `.${urlPath}`),
  ];
  const found = candidates.find(
    (assetPath) => isContainedWithin(repoRoot, assetPath) && existsSync(assetPath)
  );
  if (found) return found;
  if (urlPath.startsWith('/assets/fonts/')) {
    const fontName = urlPath.slice('/assets/fonts/'.length);
    const builtinCandidate = resolve(BUILTIN_FONTS_DIR, fontName);
    if (isContainedWithin(BUILTIN_FONTS_DIR, builtinCandidate) && existsSync(builtinCandidate)) {
      return builtinCandidate;
    }
  }
  return undefined;
}

function contentTypeFor(assetPath: string): string {
  const ext = assetPath.includes('.') ? `.${assetPath.split('.').pop() ?? ''}` : '';
  return MIME_TYPES[ext] ?? 'application/octet-stream';
}

// SPA bundles live in dist/web/assets; media images live at the repo root
// assets/. Serve both even without a build: `admin:dev` serves the SPA from
// Vite and proxies /assets here, so product images must load before the first
// `admin:build`.
function registerAssetRoutes(app: FastifyInstance, repoRoot: string, webDist: string): void {
  const webDistExists = existsSync(webDist);
  app.get('/assets/*', async (request, reply) => {
    const urlPath = decodeRequestPath(request.url);

    // Plan 090: reject any decoded parent-segment before resolving —
    // resolve() collapses `..` BEFORE a containment check could see it
    // (verified via inject: /assets/%2e%2e/secret.txt resolved to the
    // repo root and served the file).
    if (urlPath.split('/').includes('..')) {
      return reply.status(404).send(ASSET_NOT_FOUND);
    }

    const assetPath = findAssetFile(urlPath, repoRoot, webDist, webDistExists);
    if (!assetPath) {
      // Never fall back to the SPA for missing assets — a broken image
      // should 404, not return HTML.
      return reply.status(404).send(ASSET_NOT_FOUND);
    }

    try {
      return reply
        .header('Content-Type', contentTypeFor(assetPath))
        .header('Cache-Control', cacheControlFor(urlPath))
        .send(readFileSync(assetPath));
    } catch {
      return reply.status(404).send(ASSET_NOT_FOUND);
    }
  });
}

export function createApp(opts?: AppOptions): FastifyInstance {
  const repoRoot = opts?.repoRoot ?? process.env.REPO_ROOT ?? process.cwd();
  const enableWrites = opts?.enableWrites ?? false;
  const configuredOrigin = opts?.remoteOrigin ?? process.env.ADMIN_REMOTE_ORIGIN;
  // The tunnel connects to loopback, but the browser's Host/Origin use HTTPS.
  // Reject malformed or non-HTTPS origins before any route is registered.
  let remoteOrigin: string | undefined;
  let remoteHost: string | undefined;
  if (configuredOrigin) {
    const url = new URL(configuredOrigin);
    if (
      url.protocol !== 'https:' ||
      url.username ||
      url.password ||
      url.pathname !== '/' ||
      url.search ||
      url.hash ||
      configuredOrigin !== url.origin
    ) {
      throw new Error('ADMIN_REMOTE_ORIGIN must be an exact HTTPS origin without path/query');
    }
    remoteOrigin = url.origin;
    remoteHost = url.host;
  }
  const devWebOrigin = resolveDevWebOrigin(opts?.devWebOrigin ?? process.env.ADMIN_DEV_WEB_ORIGIN);
  // The launch credential is never served over HTTP (see bootstrap.ts); the
  // operator supplies it via ADMIN_CREDENTIAL or it is read/generated via
  // data/.admin-credential (0600, plan 125/127 — see start.ts).
  const launchCredential =
    opts?.launchCredential ?? process.env.ADMIN_CREDENTIAL ?? generateCredential();

  const idempotencyStore = new PersistentIdempotencyStore(repoRoot, 200);
  const productService = new ProductService();
  const categoryService = new CategoryService();

  if (enableWrites) {
    productService.enable();
  }

  const fastifyOpts: FastifyServerOptions = {
    bodyLimit: 20 * 1024 * 1024,
    // The local Admin is not a long-running public service: close browser
    // keep-alive connections promptly so SIGINT/SIGTERM can finish.
    forceCloseConnections: true,
  };
  if (opts?.logger === false) {
    fastifyOpts.logger = false;
  } else if (opts?.logger && typeof opts.logger === 'object') {
    // Plan 127 F3.2: tests inject a pino options object (level + stream).
    fastifyOpts.logger = opts.logger;
  } else {
    fastifyOpts.logger = { level: 'info' };
  }

  const app = Fastify(fastifyOpts);

  // Only ProductRepository is wired to the journal: it's the only
  // repository built on AtomicWriter. CategoryRepository and
  // StorefrontRepository have their own inline write() implementations
  // (see plan 078) and are out of scope for journal wiring.
  const recoveryJournal = new RecoveryJournal(repoRoot);
  const repos = {
    products: new ProductRepository({ repoRoot, recoveryJournal }, idempotencyStore),
    categories: new CategoryRepository({ repoRoot }),
    storefront: new StorefrontRepository({ repoRoot }),
  };

  const media = new MediaRepository({ repoRoot });
  const changeSets = new ChangeSetRepository(repoRoot);
  const conflictService = new ConflictService();
  const conflicts = new ConflictRepository(repoRoot);
  const syncConfigPath = resolve(repoRoot, 'data', 'sync-config.json');
  const syncConfig = loadSyncConfig(syncConfigPath);
  const syncAdapter = new SyncAdapter(syncConfig);
  const syncService = new SyncService(repoRoot, syncAdapter, repos);

  const jobRunner = new JobRunner(opts?.clock ?? systemClock);
  // Plan 248: durable outbox for scheduled publications (gitignored runtime
  // state) — shared by the routes and the boot recovery in publicationRoutes.
  const scheduledPublications = new ScheduledPublications(repoRoot);

  // Plan 097: background auto-sync — polls the queue (push) and pulls remote
  // changes while sync is enabled and not paused. The adapter config is
  // re-read each tick, so enabling/disabling via /sync/config takes effect
  // without a restart.
  const syncTimer = setInterval(async () => {
    if (syncService.isPaused() || !syncAdapter.isConfigured) return;
    try {
      await syncService.processOnce();
      await syncService.pullOnce();
    } catch (err) {
      app.log.error({ err }, 'sync interval failed');
    }
  }, 60_000);
  app.addHook('onClose', async () => {
    clearInterval(syncTimer);
    await jobRunner.shutdown();
  });

  const git = new GitAdapter(repoRoot);

  app.decorate('repos', repos);
  app.decorate('recoveryJournal', recoveryJournal);
  app.decorate('media', media);
  app.decorate('enableWrites', enableWrites);
  app.decorate('launchCredential', launchCredential);

  // Plan 243: route registration lives in routes/registerRoutes.ts; the
  // order there is the contract (diff it one-by-one against the previous
  // inline sequence when editing).
  registerRoutes(app, {
    repoRoot,
    enableWrites,
    repos,
    media,
    changeSets,
    productService,
    categoryService,
    conflictService,
    conflicts,
    syncAdapter,
    syncConfigPath,
    syncService,
    jobRunner,
    scheduledPublications,
    idempotencyStore,
    git,
  });

  app.addHook('preHandler', async (request, reply) => {
    const url = request.url.split('?')[0] ?? '';
    // Plan 223: health is credential-free only when remote mode is off;
    // remote mode gates it like every other /api/v1 route (no unauthenticated
    // version/node/uptime recon through the tunnel).
    if (!remoteOrigin && url.startsWith('/api/v1/health')) return;

    const routeClass = classifyRoute(request.method, url);
    // Remote-mode requests all need a credential, even if the proxy connects
    // from 127.0.0.1. A proxy's source IP is NOT an operator authentication.
    if (remoteOrigin && url.startsWith('/api/v1/')) {
      const credential = extractCredential(
        request.headers as Record<string, string | string[] | undefined>
      );
      if (!validateCredential(credential, launchCredential)) {
        return reply.status(401).send({
          error: { code: 'UNAUTHORIZED', message: 'Valid launch credential required' },
        });
      }
    }

    if (routeClass.class === 'mutation' || routeClass.class === 'preview') {
      if (!enableWrites) {
        return reply.status(405).send({
          error: { code: 'READ_ONLY', message: 'Write operations are disabled in read-only mode' },
        });
      }
    }

    if (routeClass.class === 'mutation') {
      // 127.0.0.1 bypass per operator single-PC, 2026-08-29, plan 071 still
      // loopback-only — HOST is loopback-only (start.ts) and Host allowlist
      // (onRequest) rejects non-loopback Host; this bypass skips the
      // credential only for loopback requests (defense-in-depth retains the
      // check for any non-loopback ip/host that somehow reaches this hook).
      if (
        !remoteOrigin &&
        isLoopbackRequest(request.ip, request.headers.host as string | string[] | undefined)
      ) {
        return;
      }
      const credential = extractCredential(
        request.headers as Record<string, string | string[] | undefined>
      );
      if (!validateCredential(credential, launchCredential)) {
        return reply.status(401).send({
          error: {
            code: 'UNAUTHORIZED',
            message: 'Valid launch credential required for write operations',
          },
        });
      }
    }
  });

  app.addHook('onRequest', async (request, reply) => {
    // Host-header allowlist (DNS rebinding protection): the admin app is a
    // loopback-only control plane, so any other Host is rejected before any
    // origin/method logic runs — including on /health.
    const rawHost = request.headers.host ?? '';
    const host = rawHost.replace(/:\d+$/, '').replace(/^\[|\]$/g, '');
    if (!['localhost', '127.0.0.1', '::1'].includes(host) && rawHost !== remoteHost) {
      return reply.status(403).send({
        error: { code: 'FORBIDDEN', message: 'Invalid Host header' },
      });
    }

    const url = request.url.split('?')[0] ?? '';
    if (url === '/api/v1/health') return;

    const method = request.method;
    if (!['POST', 'PATCH', 'PUT', 'DELETE'].includes(method)) return;

    const secFetchSite = request.headers['sec-fetch-site'];
    const origin = request.headers['origin'];

    if (secFetchSite === undefined && origin === undefined) return;

    if (secFetchSite !== undefined && secFetchSite !== 'same-origin') {
      return reply.status(403).send({
        error: { code: 'FORBIDDEN', message: 'Cross-site requests are not allowed' },
      });
    }

    if (origin !== undefined) {
      // Use the raw Host header, not request.hostname: Fastify's hostname
      // getter strips the port (and un-brackets IPv6), but a browser's
      // Origin header always includes the port for non-default ports and
      // keeps IPv6 brackets — reconstructing from hostname alone rejected
      // every real same-origin request on any non-default port (this admin
      // app defaults to :3000). The Host header was already validated
      // against the loopback allowlist above, so it's safe to reuse as-is.
      const expectedOrigin =
        rawHost === remoteHost ? remoteOrigin : `${request.protocol}://${rawHost}`;
      // `admin:dev` serves the SPA from Vite (:5173), so the browser's Origin
      // is the dev origin rather than the API's host. It is validated as an
      // exact loopback HTTP origin at startup and is unset in production.
      if (origin !== expectedOrigin && origin !== devWebOrigin) {
        return reply.status(403).send({
          error: { code: 'FORBIDDEN', message: 'Invalid origin' },
        });
      }
    }
  });

  app.addHook('onSend', async (_request, reply, payload) => {
    // Plan 184: align with the public-surface baseline — deny plugin
    // execution and base-URL hijacking outright (no admin view uses
    // <object> or <base>; DENY already covers framing).
    reply.header(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; " +
        "object-src 'none'; base-uri 'self'; frame-ancestors 'none'"
    );
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('X-Frame-Options', 'DENY');
    reply.header('Referrer-Policy', 'strict-origin-when-cross-origin');
    return payload;
  });

  const webDist = resolve(repoRoot, 'admin', 'content-manager', 'dist', 'web');
  const webDistExists = existsSync(webDist);
  registerAssetRoutes(app, repoRoot, webDist);

  if (webDistExists) {
    app.get('/*', async (request, reply) => {
      const urlPath = decodeRequestPath(request.url);
      if (urlPath.startsWith('/api/')) return reply.callNotFound();

      if (urlPath.split('/').includes('..')) {
        return reply.status(404).send(ASSET_NOT_FOUND);
      }

      let filePath = resolve(webDist, urlPath === '/' ? 'index.html' : `.${urlPath}`);
      if (!isContainedWithin(webDist, filePath) || !existsSync(filePath)) {
        filePath = resolve(webDist, 'index.html');
      }

      try {
        const ext = filePath.includes('.') ? `.${filePath.split('.').pop() ?? ''}` : '';
        return reply
          .header('Content-Type', MIME_TYPES[ext] ?? 'application/octet-stream')
          .send(readFileSync(filePath));
      } catch {
        return reply.status(404).send({ error: { code: 'NOT_FOUND', message: 'File not found' } });
      }
    });
  } else if (devWebOrigin) {
    // Fresh clone + `npm run admin:dev`: there is no dist/web yet. Send the
    // browser to the Vite dev server instead of answering the API 404, so both
    // http://127.0.0.1:3000 and the Vite URL open the app. API routes keep
    // priority over this wildcard. The target is the startup-validated
    // devWebOrigin constant — never user-supplied input — so this cannot be
    // an open redirect.
    app.get('/*', async (request, reply) => {
      if (request.url.startsWith('/api/')) return reply.callNotFound();
      return reply.redirect(devWebOrigin, 302);
    });
  }

  // Plan 090: central error envelope — HttpError carries its public
  // code/message; everything else is logged with details and answered with a
  // generic message (no operator paths, no stack traces).
  // Plan 127 F3.2: every response carries the request id (Fastify's pino
  // reqId) so operators can correlate UI errors with the server log.
  app.addHook('onRequest', async (request, reply) => {
    reply.header('x-request-id', request.id);
  });

  // Plan 090: central error envelope — HttpError carries its public
  // code/message; everything else is logged (structured, with the request
  // id) and answered with a generic message.
  app.setErrorHandler((err, request, reply) => {
    if (err instanceof HttpError) {
      return reply.status(err.statusCode).send({ error: { code: err.code, message: err.message } });
    }
    const status = (err as { statusCode?: number }).statusCode ?? 500;
    if (status < 500) {
      // Plan 261: Fastify 4xx errors (e.g. the body parser's
      // FST_ERR_CTP_EMPTY_JSON_BODY) carry a public code/message and no
      // internal details — preserve them so contract failures stay
      // debuggable. 5xx details below remain masked.
      const rawCode = (err as { code?: unknown }).code;
      const rawMessage = (err as { message?: unknown }).message;
      const code = typeof rawCode === 'string' && rawCode ? rawCode : 'BAD_REQUEST';
      const message = typeof rawMessage === 'string' && rawMessage ? rawMessage : 'Bad request';
      return reply.status(status).send({ error: { code, message } });
    }
    request.log.error(
      {
        err,
        route: request.routeOptions?.url ?? request.url,
        req_id: request.id,
      },
      'unhandled error'
    );
    return reply.status(500).send({
      error: { code: 'INTERNAL_ERROR', message: 'Internal server error' },
    });
  });

  return app;
}
