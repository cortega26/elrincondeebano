import type { FastifyInstance } from 'fastify';
import { ProductService } from '../../domain/products/productService.ts';
import type { CategoryService } from '../../domain/categories/categoryService.ts';
import type { Repositories } from './helpers.ts';
import { registerCategoryCrudRoutes } from './categoryCrudRoutes.ts';
import { registerCategoryNavGroupRoutes } from './categoryNavGroupRoutes.ts';
import { registerCategorySubcategoryRoutes } from './categorySubcategoryRoutes.ts';
import { MutationLock } from '../services/mutationLock.ts';

// Plan 198: thin registrar — the category/nav-group/subcategory slices live
// in categoryCrudRoutes / categoryNavGroupRoutes / categorySubcategoryRoutes
// (move-only split). app.ts registration is unchanged.
export async function categoryRoutes(
  app: FastifyInstance,
  repos: Repositories,
  productService: ProductService,
  categoryService: CategoryService,
  repoRoot: string
): Promise<void> {
  // Plan 317: serializa las mutaciones de taxonomía del proceso. El borrado
  // con reasignación escribe primero el catálogo y luego el registro; sin
  // este lock otra mutación (p. ej. borrar/renombrar la categoría destino)
  // podría intercalarse entre ambas escrituras. Los GET no se bloquean.
  const taxonomyLock = new MutationLock();
  const held = new WeakMap<object, () => void>();
  app.addHook('onRequest', async (request) => {
    if (request.method === 'GET' || request.method === 'HEAD' || request.method === 'OPTIONS') {
      return;
    }
    held.set(request, await taxonomyLock.acquire());
  });
  app.addHook('onResponse', async (request) => {
    const release = held.get(request);
    if (release) {
      held.delete(request);
      release();
    }
  });

  const ctx = { app, repos, productService, categoryService, repoRoot };
  await registerCategoryCrudRoutes(ctx);
  await registerCategoryNavGroupRoutes(ctx);
  await registerCategorySubcategoryRoutes(ctx);
}
