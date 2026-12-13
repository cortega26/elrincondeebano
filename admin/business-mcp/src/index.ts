#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { AdminClient } from './adminClient.js';
import { loadConfig } from './config.js';
import { errorMessage } from './errors.js';
import { GhClient } from './ghClient.js';
import { logger } from './logger.js';
import { createEbanoServer } from './server.js';

const USAGE = `ebano-mcp — MCP local de El Rincón de Ébano

Uso:
  ebano-mcp              Inicia el servidor MCP por stdio.
  ebano-mcp --help       Muestra esta ayuda.
  ebano-mcp --version    Muestra la versión.

Variables de entorno:
  EBANO_ADMIN_URL          Admin local (default http://127.0.0.1:3000).
  EBANO_ADMIN_CREDENTIAL   Credencial si el admin no está en loopback.
  EBANO_ALLOW_WRITES       "1" para habilitar escrituras (default: solo lectura).
  EBANO_ALLOW_REMOTE_ADMIN "1" para permitir un admin remoto por https.
  EBANO_TIMEOUT_MS         Timeout HTTP (default 30000).
  EBANO_JOB_WAIT_MS        Espera máxima de jobs (default 30000; 0 = no esperar).
  EBANO_GH_BIN             Binario de GitHub CLI (default "gh").
  EBANO_GH_REPO            Repo explícito "owner/repo" para merge_pr.
`;

function readVersion(): string {
  try {
    const raw = readFileSync(new URL('../package.json', import.meta.url), 'utf8');
    return (JSON.parse(raw) as { version?: string }).version ?? '0.0.0';
  } catch {
    return '0.0.0';
  }
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  if (argv.includes('--help') || argv.includes('-h')) {
    process.stdout.write(USAGE);
    return;
  }
  if (argv.includes('--version') || argv.includes('-v')) {
    process.stdout.write(`${readVersion()}\n`);
    return;
  }

  const config = loadConfig();
  const admin = new AdminClient(config);
  const gh = new GhClient(config.ghBin, undefined, config.ghRepo);
  const server = createEbanoServer(
    {
      admin,
      gh,
      config: {
        allowWrites: config.allowWrites,
        jobWaitMs: config.jobWaitMs,
        adminUrl: config.adminUrl,
      },
    },
    { name: 'el-rincon-de-ebano', version: readVersion() }
  );

  const transport = new StdioServerTransport();
  await server.connect(transport);

  logger.info(`iniciado; admin=${config.adminUrl} escrituras=${config.allowWrites ? 'on' : 'off'}`);

  const shutdown = async (signal: string): Promise<void> => {
    logger.info(`cerrando por ${signal}`);
    await server.close().catch(() => undefined);
    process.exit(0);
  };

  process.once('SIGINT', () => void shutdown('SIGINT'));
  process.once('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((error: unknown) => {
  logger.error(`no se pudo iniciar: ${errorMessage(error)}`);
  process.exit(1);
});
