import { describe, expect, it } from 'vitest';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CategoryRepository } from '../../src/server/repositories/categoryRepository.ts';

describe('CategoryRepository metadata preservation', () => {
  it('preserves schema_version, source, version, and refreshes last_updated on write', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'cm-cat-meta-'));
    try {
      mkdirSync(join(dir, 'data'), { recursive: true });
      const registryPath = join(dir, 'data', 'category_registry.json');
      writeFileSync(
        registryPath,
        JSON.stringify(
          {
            schema_version: '1.0',
            source: 'categories.json',
            version: '20260213-145517',
            last_updated: '2026-01-01T00:00:00.000Z',
            rev: 2,
            nav_groups: [
              {
                id: 'alimentos',
                display_name: { default: 'Alimentos' },
                active: true,
                sort_order: 10,
                description: 'Grupo base',
              },
            ],
            categories: [],
          },
          null,
          2
        )
      );

      const repo = new CategoryRepository({ repoRoot: dir });
      const current = repo.load();
      expect(current.schema_version).toBe('1.0');

      const res = await repo.write(
        {
          rev: current.rev,
          nav_groups: current.nav_groups,
          categories: [
            {
              id: 'despensa',
              key: 'Despensa',
              slug: 'despensa',
              display_name: { default: 'Despensa' },
              nav_group: 'alimentos',
              active: true,
              sort_order: 10,
            },
          ],
        },
        2
      );
      expect(res.ok).toBe(true);
      expect(res.rev).toBe(3);

      const persisted = JSON.parse(readFileSync(registryPath, 'utf-8'));
      expect(persisted.schema_version).toBe('1.0');
      expect(persisted.source).toBe('categories.json');
      expect(persisted.version).toBe('20260213-145517');
      expect(persisted.last_updated).not.toBe('2026-01-01T00:00:00.000Z');
      expect(persisted.nav_groups[0].description).toBe('Grupo base');
      expect(persisted.categories).toHaveLength(1);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
