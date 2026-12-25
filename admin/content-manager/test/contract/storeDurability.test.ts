// Plan 298: durable idempotency/history stores write atomically and quarantine
// corrupt files instead of unlinking them silently.
import { test, expect, vi, beforeEach, afterEach } from 'vitest';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { PersistentIdempotencyStore } from '../../src/server/services/persistentIdempotencyStore.ts';
import { HistoryRepository } from '../../src/server/repositories/historyRepository.ts';

const { fsState } = vi.hoisted(() => ({
  fsState: { writes: [] as string[], failNextRename: false },
}));

vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs')>();
  return {
    ...actual,
    writeFileSync: (...args: Parameters<typeof actual.writeFileSync>) => {
      fsState.writes.push(String(args[0]));
      return actual.writeFileSync(...args);
    },
    renameSync: (...args: Parameters<typeof actual.renameSync>) => {
      if (fsState.failNextRename) {
        fsState.failNextRename = false;
        throw new Error('simulated interrupted write');
      }
      return actual.renameSync(...args);
    },
  };
});

function createTempDir(): string {
  const dir = resolve(tmpdir(), `cm-store-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  mkdirSync(resolve(dir, 'data'), { recursive: true });
  return dir;
}

let warnSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  fsState.writes = [];
  fsState.failNextRename = false;
  warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  warnSpy.mockRestore();
});

test('PersistentIdempotencyStore writes via tmp+rename, never directly on the target', () => {
  const dir = createTempDir();
  try {
    const store = new PersistentIdempotencyStore(dir, 200);
    fsState.writes = [];
    store.set('cmd-1', { command_id: 'cmd-1', status: 'ok', resulting_revision: 1 });

    expect(fsState.writes.length).toBeGreaterThan(0);
    expect(fsState.writes.every((path) => path.endsWith('.tmp'))).toBe(true);
    expect(existsSync(resolve(dir, 'data', 'idempotency.json'))).toBe(true);
    expect(existsSync(resolve(dir, 'data', 'idempotency.json.tmp'))).toBe(false);
    const reloaded = new PersistentIdempotencyStore(dir, 200);
    expect(reloaded.get('cmd-1')?.status).toBe('ok');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('PersistentIdempotencyStore quarantines a corrupt journal and keeps operating', () => {
  const dir = createTempDir();
  try {
    const file = resolve(dir, 'data', 'idempotency.json');
    writeFileSync(file, '{"truncated":', 'utf-8');
    const store = new PersistentIdempotencyStore(dir, 200);
    expect(store.size).toBe(0);
    expect(existsSync(file)).toBe(false);
    const quarantined = readdirSync(resolve(dir, 'data')).filter((name) =>
      name.startsWith('idempotency.json.corrupt-')
    );
    expect(quarantined).toHaveLength(1);
    expect(readFileSync(resolve(dir, 'data', quarantined[0]), 'utf-8')).toBe('{"truncated":');

    store.set('cmd-after', { command_id: 'cmd-after', status: 'ok' });
    expect(existsSync(file)).toBe(true);
    const reloaded = new PersistentIdempotencyStore(dir, 200);
    expect(reloaded.has('cmd-after')).toBe(true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('an interrupted idempotency write logs and leaves the previous journal parseable', () => {
  const dir = createTempDir();
  try {
    const store = new PersistentIdempotencyStore(dir, 200);
    store.set('cmd-old', { command_id: 'cmd-old', status: 'ok' });
    fsState.failNextRename = true;
    store.set('cmd-new', { command_id: 'cmd-new', status: 'ok' });
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('[persistentIdempotencyStore]'));
    const reloaded = new PersistentIdempotencyStore(dir, 200);
    expect(reloaded.has('cmd-old')).toBe(true);
    expect(reloaded.has('cmd-new')).toBe(false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('HistoryRepository appends atomically and quarantines a corrupt log', () => {
  const dir = createTempDir();
  try {
    const file = resolve(dir, 'data', 'history.json');
    const repo = new HistoryRepository(dir);
    fsState.writes = [];
    repo.append({
      id: 'h-1',
      timestamp: '2026-12-25T00:00:00.000Z',
      kind: 'purge',
      change_set_id: 'cs-1',
      summary: { product_ids: ['p-1'] },
      ops: [],
    });
    expect(fsState.writes.length).toBeGreaterThan(0);
    expect(fsState.writes.every((path) => path.endsWith('.tmp'))).toBe(true);
    expect(new HistoryRepository(dir).load()).toHaveLength(1);

    writeFileSync(file, '{corrupted-json', 'utf-8');
    const corruptLoad = new HistoryRepository(dir).load();
    expect(corruptLoad).toEqual([]);
    expect(existsSync(file)).toBe(false);
    const quarantined = readdirSync(resolve(dir, 'data')).filter((name) =>
      name.startsWith('history.json.corrupt-')
    );
    expect(quarantined).toHaveLength(1);
    expect(readFileSync(resolve(dir, 'data', quarantined[0]), 'utf-8')).toBe('{corrupted-json');

    new HistoryRepository(dir).append({
      id: 'h-2',
      timestamp: '2026-12-25T00:01:00.000Z',
      kind: 'undo',
      change_set_id: 'cs-2',
      summary: { product_ids: ['p-2'] },
      ops: [],
    });
    expect(new HistoryRepository(dir).load().map((entry) => entry.id)).toEqual(['h-2']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('an interrupted history append leaves the previous history parseable', () => {
  const dir = createTempDir();
  try {
    const repo = new HistoryRepository(dir);
    repo.append({
      id: 'h-old',
      timestamp: '2026-12-25T00:00:00.000Z',
      kind: 'purge',
      change_set_id: 'cs-1',
      summary: { product_ids: [] },
      ops: [],
    });
    fsState.failNextRename = true;
    expect(() =>
      repo.append({
        id: 'h-new',
        timestamp: '2026-12-25T00:02:00.000Z',
        kind: 'undo',
        change_set_id: 'cs-2',
        summary: { product_ids: [] },
        ops: [],
      })
    ).toThrow(/simulated interrupted write/);
    expect(new HistoryRepository(dir).load().map((entry) => entry.id)).toEqual(['h-old']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
