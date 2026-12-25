import { existsSync, renameSync } from 'node:fs';
import { uniqueTimestamp } from './uniqueTimestamp.ts';

// Plan 298: corrupt durable stores must leave recoverable evidence instead of
// being deleted silently. Rename the unusable file next to the canonical path
// and log; callers start from an empty store and the next write recreates the
// canonical file. Returns the quarantine path, or null when nothing could be
// preserved.
export function quarantineCorruptFile(
  filePath: string,
  storeName: string,
  reason: unknown
): string | null {
  if (!existsSync(filePath)) return null;
  const quarantinePath = `${filePath}.corrupt-${uniqueTimestamp()}`;
  const detail = reason instanceof Error ? reason.message : String(reason);
  try {
    renameSync(filePath, quarantinePath);
    console.warn(`[${storeName}] corrupt file moved to ${quarantinePath}: ${detail}`);
    return quarantinePath;
  } catch (err) {
    console.warn(
      `[${storeName}] failed to quarantine corrupt file ${filePath}: ${(err as Error).message}`
    );
    return null;
  }
}
