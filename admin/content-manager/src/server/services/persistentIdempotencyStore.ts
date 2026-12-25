import { existsSync, readFileSync, mkdirSync, unlinkSync } from 'node:fs';
import { resolve } from 'node:path';

import type { CommandResult } from '../../shared/commands/envelope.ts';
import { writeJsonFileAtomic } from './atomicFileWriter.ts';
import { quarantineCorruptFile } from './corruptFileQuarantine.ts';

export class PersistentIdempotencyStore {
  private readonly cache = new Map<string, CommandResult>();
  private readonly maxEntries: number;
  private readonly filePath: string;

  constructor(repoRoot: string, maxEntries = 200) {
    this.maxEntries = maxEntries;
    const dir = resolve(repoRoot, 'data');
    mkdirSync(dir, { recursive: true });
    this.filePath = resolve(dir, 'idempotency.json');
    this.load();
  }

  get(commandId: string): CommandResult | undefined {
    return this.cache.get(commandId);
  }

  set(commandId: string, result: CommandResult): void {
    if (this.cache.size >= this.maxEntries) {
      const firstKey = this.cache.keys().next().value;
      if (firstKey !== undefined) {
        this.cache.delete(firstKey);
      }
    }
    this.cache.set(commandId, result);
    this.persist();
  }

  has(commandId: string): boolean {
    return this.cache.has(commandId);
  }

  get size(): number {
    return this.cache.size;
  }

  clear(): void {
    this.cache.clear();
    try {
      unlinkSync(this.filePath);
    } catch {
      /* ignore */
    }
  }

  private persist(): void {
    try {
      const data = Object.fromEntries(this.cache);
      // Plan 298: tmp+rename via the shared atomic writer; maxBackups 0 keeps
      // the historical single-file layout for this journal.
      writeJsonFileAtomic(this.filePath, data, { maxBackups: 0 });
    } catch (err) {
      // Best-effort persistence, but never silent: publication recovery
      // trusts this journal as crash evidence.
      console.warn(
        `[persistentIdempotencyStore] failed to persist ${this.filePath}: ${(err as Error).message}`
      );
    }
  }

  private load(): void {
    if (!existsSync(this.filePath)) return;
    try {
      const raw = readFileSync(this.filePath, 'utf-8');
      const data = JSON.parse(raw) as unknown;
      if (!data || typeof data !== 'object' || Array.isArray(data)) {
        throw new Error('idempotency journal root is not an object');
      }
      for (const [key, value] of Object.entries(data as Record<string, CommandResult>)) {
        this.cache.set(key, value);
      }
    } catch (err) {
      // Plan 298: quarantine instead of unlinking silently.
      quarantineCorruptFile(this.filePath, 'persistentIdempotencyStore', err);
    }
  }
}
