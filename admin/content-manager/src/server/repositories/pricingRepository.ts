import { chmodSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import type { z } from 'zod';
import { JsonFileRepository } from './jsonFileRepository.ts';
import {
  pricingDocumentSchema,
  seedPricingDocument,
  type PricingDocument,
} from '../../shared/schemas/pricing.ts';

// Plan 296 Fase 2: datos privados de costos/competencia/ofertas.
// Viven en data/.pricing/ (gitignored completo, 0700 dir / 0600 file) y
// quedan fuera del manifiesto de publicación y del storefront.
export const PRICING_RELATIVE_PATH = 'data/.pricing/pricing.json';

export class PricingConflictError extends Error {
  public readonly currentRev: number;

  constructor(currentRev: number) {
    super(`La revisión de pricing cambió (actual: ${currentRev}); recarga antes de guardar`);
    this.name = 'PricingConflictError';
    this.currentRev = currentRev;
  }
}

export class PricingRepository extends JsonFileRepository<PricingDocument> {
  private readonly filePath: string;

  constructor(repoRoot: string) {
    super();
    this.filePath = resolve(repoRoot, PRICING_RELATIVE_PATH);
  }

  getFilePath(): string {
    return this.filePath;
  }

  protected getSchema(): z.ZodType<PricingDocument> {
    return pricingDocumentSchema as z.ZodType<PricingDocument>;
  }

  /** Documento actual, o el inicial (sin persistir) si aún no existe. */
  read(): PricingDocument {
    if (!existsSync(this.filePath)) return seedPricingDocument();
    return this.load();
  }

  save(next: PricingDocument, expectedRev: number): PricingDocument {
    const current = this.read();
    if (current.rev !== expectedRev) {
      throw new PricingConflictError(current.rev);
    }
    const stored: PricingDocument = {
      ...next,
      schema_version: 1,
      rev: current.rev + 1,
      updated_at: new Date().toISOString(),
    };
    const directory = dirname(this.filePath);
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    this.saveAtomic(stored, { maxBackups: 10, filePrefix: 'pricing.json' });
    // Plan 319: re-endurece también directorios/archivos/backups preexistentes
    // con permisos laxos (best-effort en sistemas sin permisos POSIX).
    try {
      chmodSync(directory, 0o700);
      chmodSync(this.filePath, 0o600);
      for (const entry of readdirSync(directory)) {
        if (entry.startsWith('pricing.json.backup_')) {
          chmodSync(resolve(directory, entry), 0o600);
        }
      }
    } catch {
      /* best-effort */
    }
    return stored;
  }
}
