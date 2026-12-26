import { test, expect } from 'vitest';
import { createApp } from '../../src/server/app.ts';
import { mkdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { tmpdir } from 'node:os';

// Plan 127 F3.2: every response carries x-request-id; 500s are logged
// (structured, with the same id) and answered with a generic message.

const setupRepo = () => {
  const dir = resolve(tmpdir(), `cm-obs-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  mkdirSync(resolve(dir, 'data'), { recursive: true });
  mkdirSync(resolve(dir, 'assets', 'images'), { recursive: true });
  return dir;
};

test('responses carry x-request-id; 404s are not logged as unhandled errors', async () => {
  const dir = setupRepo();
  const lines: string[] = [];
  const stream = {
    write: (line: string) => {
      lines.push(line);
      return true;
    },
  };
  try {
    const app = createApp({
      repoRoot: dir,
      enableWrites: true,
      logger: { level: 'error', stream },
    });
    await app.ready();

    const res = await app.inject({ method: 'GET', url: '/api/v1/health' });
    expect(res.statusCode).toBe(200);
    const reqId = res.headers['x-request-id'] as string | undefined;
    expect(typeof reqId).toBe('string');
    expect(reqId!.length).toBeGreaterThan(0);

    // A missing route is a 404, not a 500: it carries a request id but must
    // not emit an unhandled-error log line. The real 500 correlation is
    // covered by the test below.
    const boom = await app.inject({ method: 'GET', url: '/api/v1/nonexistent-route-xyz' });
    expect(boom.statusCode).toBe(404);
    const boomReqId = boom.headers['x-request-id'] as string | undefined;
    expect(typeof boomReqId).toBe('string');
    expect(boomReqId!.length).toBeGreaterThan(0);
    expect(lines.filter((line) => line.includes('unhandled error'))).toEqual([]);
    expect(lines.some((line) => line.includes(boomReqId!))).toBe(false);

    await app.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('an internal 500 logs a structured entry with the same request id', async () => {
  const dir = setupRepo();
  const lines: string[] = [];
  const stream = {
    write: (line: string) => {
      lines.push(line);
      return true;
    },
  };
  try {
    const app = createApp({
      repoRoot: dir,
      enableWrites: true,
      logger: { level: 'error', stream },
    });
    await app.ready();

    // Force an internal error through a write against a broken catalog file.
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/products',
    });
    expect(res.statusCode).toBe(500);
    expect(res.body).toContain('Internal server error');

    const reqId = res.headers['x-request-id'];
    const correlated = lines.some(
      (l) => l.includes('unhandled error') && l.includes(String(reqId))
    );
    expect(correlated).toBe(true);

    await app.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
