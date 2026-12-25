import { readFileSync, existsSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { writeJsonFileAtomic } from '../services/atomicFileWriter.ts';
import { quarantineCorruptFile } from '../services/corruptFileQuarantine.ts';

export interface HistoryEntry {
  id: string;
  timestamp: string;
  kind:
    'change-set-applied' | 'change-set-discarded' | 'undo' | 'redo' | 'import-applied' | 'purge';
  change_set_id: string;
  source_change_set_id?: string;
  summary: {
    created?: number;
    updated?: number;
    archived?: number;
    restored?: number;
    product_ids: string[];
  };
  ops: Array<{
    product_id?: string;
    action: string;
    before: Record<string, unknown>;
    after: Record<string, unknown>;
    base_revision?: number;
    resulting_revision?: number;
  }>;
}

const MAX_ENTRIES = 1000;

// Append-only, bounded, restart-safe history log (plan 062 step 4). History
// reads from recorded operations — never reconstructed from current metadata.
export class HistoryRepository {
  private readonly path: string;

  constructor(repoRoot: string) {
    this.path = resolve(repoRoot, 'data', 'history.json');
    mkdirSync(resolve(repoRoot, 'data'), { recursive: true });
  }

  load(): HistoryEntry[] {
    if (!existsSync(this.path)) return [];
    try {
      const parsed = JSON.parse(readFileSync(this.path, 'utf-8'));
      if (!Array.isArray(parsed)) {
        throw new Error('history log root is not an array');
      }
      return parsed as HistoryEntry[];
    } catch (err) {
      // Plan 298: quarantine instead of silently starting empty.
      quarantineCorruptFile(this.path, 'historyRepository', err);
      return [];
    }
  }

  append(entry: HistoryEntry): void {
    const entries = this.load();
    entries.push(entry);
    // Bounded: keep the newest MAX_ENTRIES.
    const trimmed = entries.slice(-MAX_ENTRIES);
    // Plan 298: tmp+rename (maxBackups 0 preserves the single-file layout).
    writeJsonFileAtomic(this.path, trimmed, { maxBackups: 0 });
  }
}
