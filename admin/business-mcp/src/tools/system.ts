import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { errorMessage } from '../errors.js';
import type { BootstrapResponse, GitStatusResponse, HealthResponse } from '../types.js';
import { guarded, jsonResult, type ToolContext, type ToolTextResult } from './helpers.js';

function settledValue<T>(result: PromiseSettledResult<T>): T | undefined {
  return result.status === 'fulfilled' ? result.value : undefined;
}

function settledError(result: PromiseSettledResult<unknown>): string | undefined {
  return result.status === 'rejected' ? errorMessage(result.reason) : undefined;
}

function buildWarnings(allowWrites: boolean, git: GitStatusResponse | undefined): string[] {
  const warnings: string[] = [];
  if (!allowWrites) warnings.push('MCP en modo lectura (EBANO_ALLOW_WRITES=0).');
  if (git?.hasConflicts) warnings.push('El repositorio tiene conflictos sin resolver.');
  if (git?.dirty) warnings.push('El árbol tiene cambios sin publicar.');
  if (git && git.behind > 0) {
    warnings.push(`La rama está ${git.behind} commit(s) atrás del remoto.`);
  }
  return warnings;
}

interface StatusPayloadInput {
  reachable: boolean;
  adminUrl: string;
  allowWrites: boolean;
  healthValue: HealthResponse | undefined;
  bootstrapValue: BootstrapResponse | undefined;
  gitValue: GitStatusResponse | undefined;
  warnings: string[];
  errors: string[];
}

function buildStatusPayload(input: StatusPayloadInput): Record<string, unknown> {
  const { healthValue, bootstrapValue, gitValue } = input;
  return {
    reachable: input.reachable,
    admin_url: input.adminUrl,
    mcp: { writes_enabled: input.allowWrites },
    admin: healthValue
      ? { version: healthValue.version, node: healthValue.node, uptime_s: healthValue.uptime }
      : null,
    catalog: bootstrapValue
      ? {
          revision: bootstrapValue.revision.products,
          last_updated: bootstrapValue.revision.last_updated,
          counts: bootstrapValue.counts,
        }
      : null,
    git: gitValue
      ? {
          branch: gitValue.branch,
          dirty: gitValue.dirty,
          catalog_dirty: gitValue.catalog_dirty,
          ahead: gitValue.ahead,
          behind: gitValue.behind,
          has_conflicts: gitValue.hasConflicts,
          catalog_changes: gitValue.catalog_changes,
        }
      : null,
    warnings: input.warnings,
    errors: input.errors,
  };
}

export function registerSystemTools(server: McpServer, ctx: ToolContext): void {
  server.registerTool(
    'system_status',
    {
      title: 'Estado del sistema',
      description:
        'Diagnóstico de solo lectura: salud del Content Manager, revisión del catálogo, rama/estado de git y si el MCP puede escribir. Úsalo antes de operar si algo falla.',
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    guarded(async (): Promise<ToolTextResult> => {
      const [health, bootstrap, git] = await Promise.allSettled([
        ctx.admin.health(),
        ctx.admin.bootstrap(),
        ctx.admin.gitStatus(),
      ]);

      const healthValue = settledValue<HealthResponse>(health);
      const bootstrapValue = settledValue<BootstrapResponse>(bootstrap);
      const gitValue = settledValue<GitStatusResponse>(git);
      const errors = [settledError(health), settledError(bootstrap), settledError(git)].filter(
        (value): value is string => Boolean(value)
      );
      const reachable = Boolean(healthValue);
      const warnings = buildWarnings(ctx.config.allowWrites, gitValue);
      const payload = buildStatusPayload({
        reachable,
        adminUrl: ctx.config.adminUrl,
        allowWrites: ctx.config.allowWrites,
        healthValue,
        bootstrapValue,
        gitValue,
        warnings,
        errors,
      });

      if (!reachable) {
        return {
          ...jsonResult(
            payload,
            'El Content Manager no responde. Inicia el admin con "npm run admin:start" y verifica EBANO_ADMIN_URL.'
          ),
          isError: true,
        };
      }

      return jsonResult(
        payload,
        `Content Manager operativo en ${ctx.config.adminUrl}; catálogo rev ${bootstrapValue?.revision.products ?? '?'} y rama ${gitValue?.branch ?? '?'}.`
      );
    })
  );

  server.registerTool(
    'catalog_overview',
    {
      title: 'Resumen del catálogo',
      description:
        'Conteos de solo lectura: productos activos/archivados, agotados, sin imagen y categorías. No descarga el catálogo completo si supera 200 productos (marca la muestra).',
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    guarded(async (): Promise<ToolTextResult> => {
      const [bootstrap, active, archived, categories] = await Promise.all([
        ctx.admin.bootstrap(),
        ctx.admin.listProducts({ archived: false, limit: 200, page: 1 }),
        ctx.admin.listProducts({ archived: true, limit: 1, page: 1 }),
        ctx.admin.getCategories(),
      ]);

      const outOfStock = active.items.filter((product) => !product.stock).length;
      const withoutImage = active.items.filter((product) => !product.image_path).length;
      const sampledAll = active.items.length >= active.total;

      return jsonResult(
        {
          revision: bootstrap.revision.products,
          last_updated: bootstrap.revision.last_updated,
          products: {
            total: bootstrap.counts.products,
            active: active.total,
            archived: archived.total,
            out_of_stock_in_sample: outOfStock,
            without_image_in_sample: withoutImage,
            sample_size: active.items.length,
            sample_complete: sampledAll,
          },
          categories: {
            total: categories.categories.length,
            nav_groups: categories.nav_groups.length,
            revision: categories.rev,
          },
        },
        `Catálogo: ${active.total} activos, ${archived.total} archivados, ${outOfStock} agotados en la muestra.`
      );
    })
  );

  const jobStatusInput = z.object({
    job_id: z.string().min(1).optional().describe('Id del job devuelto por publish/git_sync.'),
  });

  server.registerTool(
    'job_status',
    {
      title: 'Estado de jobs',
      description:
        'Consulta un job de publicación/sync por id, o lista los jobs pendientes/en curso y las publicaciones recuperadas o perdidas.',
      inputSchema: jobStatusInput,
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    guarded(async ({ job_id }: z.infer<typeof jobStatusInput>): Promise<ToolTextResult> => {
      if (job_id) {
        const job = await ctx.admin.getJob(job_id);
        return jsonResult(
          {
            id: job.id,
            type: job.type,
            status: job.status,
            progress: job.progress,
            started_at: job.started_at ?? null,
            completed_at: job.completed_at ?? null,
            scheduled_at: job.scheduled_at ?? null,
            result: job.result ?? null,
            error: job.error ?? null,
          },
          `Job ${job.id}: ${job.status} (${job.progress}%).`
        );
      }

      const jobs = await ctx.admin.listJobs();
      return jsonResult(
        {
          active: jobs.jobs,
          recovered: jobs.recovered,
          missed: jobs.missed,
        },
        `${jobs.jobs.length} job(s) pendientes o en curso.`
      );
    })
  );
}
