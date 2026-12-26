import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { AdminApiError, EbanoError } from '../errors.js';
import { evaluateMerge } from '../ghClient.js';
import {
  guarded,
  isProtectedBranch,
  jsonResult,
  requireConfirm,
  requireWrites,
  settleJob,
  type ToolContext,
  type ToolTextResult,
} from './helpers.js';

const publishPreviewInput = z.object({});

const publishInput = z.object({
  commit_message: z
    .string()
    .trim()
    .min(5)
    .max(200)
    .optional()
    .describe('Mensaje de commit; si se omite, el admin genera uno con la fecha.'),
  push: z
    .boolean()
    .default(false)
    .describe('Empuja al remoto tras commitear. Prohibido en main/master.'),
  publish_at: z
    .string()
    .datetime({ offset: true })
    .optional()
    .describe('ISO futuro para publicación programada; el job queda pendiente y cancelable.'),
  confirm: z.boolean().default(false).describe('Debe ser true. Publicar modifica el repositorio.'),
});

const gitActionInput = z.object({
  confirm: z.boolean().default(false),
});

const mergePrInput = z.object({
  pr: z.number().int().positive().describe('Número del pull request.'),
  method: z.enum(['squash', 'merge', 'rebase']).default('squash'),
  delete_branch: z.boolean().default(true),
  allow_no_checks: z
    .boolean()
    .default(false)
    .describe(
      'Solo para repos sin CI obligatorio; un PR sin checks se considera bloqueado por defecto.'
    ),
  confirm: z.boolean().default(false),
});

export function registerPublicationTools(server: McpServer, ctx: ToolContext): void {
  server.registerTool(
    'publish_preview',
    {
      title: 'Previsualizar publicación',
      description:
        'Ejecuta el preflight del admin sin escribir: valida schemas, revisa el estado de git y muestra qué rutas del catálogo cambiarían. Úsalo antes de publish.',
      inputSchema: publishPreviewInput,
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    guarded(async (): Promise<ToolTextResult> => {
      let preview;
      try {
        preview = await ctx.admin.publicationPreview();
      } catch (error) {
        if (error instanceof AdminApiError && error.status === 403) {
          throw new EbanoError(
            'CONFIG_ERROR',
            'publish_preview usa una ruta POST del admin y este está en modo read-only. Inicia el admin con ADMIN_MODE=operator para previsualizar publicaciones.'
          );
        }
        throw error;
      }
      const { preflight, git } = preview;
      const lines = preflight.checks.map(
        (check) => `${check.status.toUpperCase()} ${check.name}: ${check.message}`
      );
      return jsonResult(
        {
          ok: preflight.ok,
          checks: preflight.checks,
          errors: preflight.errors,
          warnings: preflight.warnings,
          validations: preflight.validations ?? null,
          git: {
            branch: git.branch,
            dirty: git.dirty,
            ahead: git.ahead,
            behind: git.behind,
            has_conflicts: git.hasConflicts,
            staged: git.staged,
            unstaged: git.unstaged,
            untracked: git.untracked,
          },
        },
        preflight.ok
          ? `Preflight OK en ${git.branch}${git.dirty ? ' (árbol sucio)' : ''}.`
          : `Preflight con errores: ${[...preflight.errors, ...lines].slice(0, 3).join(' | ')}`
      );
    })
  );

  server.registerTool(
    'publish',
    {
      title: 'Publicar catálogo',
      description:
        'Commitea y opcionalmente empuja los cambios del catálogo usando el flujo del admin. Exige confirm: true. Con push: true rechaza ramas protegidas (main/master): usa una rama y un PR. Devuelve el job y espera acotada.',
      inputSchema: publishInput,
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    },
    guarded(async (args: z.infer<typeof publishInput>): Promise<ToolTextResult> => {
      requireWrites(ctx);
      requireConfirm(args.confirm, 'publish');

      const git = await ctx.admin.gitStatus();
      if (git.hasConflicts) {
        throw new EbanoError(
          'CONFLICT',
          'El repositorio tiene conflictos sin resolver; no se puede publicar.'
        );
      }
      if (args.push && isProtectedBranch(git.branch)) {
        throw new EbanoError(
          'VALIDATION_ERROR',
          `No se publica con push directo a "${git.branch}". Crea una rama, publica ahí y abre un PR; el merge se hace con merge_pr o en GitHub.`
        );
      }

      const ref = await ctx.admin.publish({
        ...(args.commit_message ? { commitMessage: args.commit_message } : {}),
        push: args.push,
        ...(args.publish_at ? { publishAt: args.publish_at } : {}),
      });
      const settled = await settleJob(ctx, ref);
      return jsonResult(
        {
          branch: git.branch,
          push: args.push,
          scheduled_at: args.publish_at ?? null,
          ...settled,
        },
        `Publicación ${settled.status === 'completed' ? 'completada' : `en estado ${settled.status}`} en ${git.branch} (job ${ref.job_id}).`
      );
    })
  );

  server.registerTool(
    'git_sync',
    {
      title: 'Sincronizar repositorio',
      description:
        'Ejecuta `git pull --rebase` a través del admin. Exige confirm: true y un árbol limpio; un conflicto deja el repo a mitad de rebase y se informa. Úsalo antes de publicar si la rama está atrás.',
      inputSchema: gitActionInput,
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    },
    guarded(async (args: z.infer<typeof gitActionInput>): Promise<ToolTextResult> => {
      requireWrites(ctx);
      requireConfirm(args.confirm, 'git_sync');
      const ref = await ctx.admin.pull();
      const settled = await settleJob(ctx, ref);
      return jsonResult(settled, `Sincronización ${settled.status} (job ${ref.job_id}).`);
    })
  );

  server.registerTool(
    'git_push_pending',
    {
      title: 'Empujar commits pendientes',
      description:
        'Recupera commits locales que quedaron sin push tras una publicación fallida. Exige confirm: true y rechaza ramas protegidas (main/master). No crea ni fusiona PRs.',
      inputSchema: gitActionInput,
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    },
    guarded(async (args: z.infer<typeof gitActionInput>): Promise<ToolTextResult> => {
      requireWrites(ctx);
      requireConfirm(args.confirm, 'git_push_pending');
      const git = await ctx.admin.gitStatus();
      if (isProtectedBranch(git.branch)) {
        throw new EbanoError(
          'VALIDATION_ERROR',
          `No se hace push directo desde "${git.branch}". Crea una rama de trabajo, publica ahí y abre un PR; el merge se hace con merge_pr o en GitHub.`
        );
      }
      if (git.ahead <= 0) {
        throw new EbanoError('VALIDATION_ERROR', 'No hay commits pendientes de push.');
      }
      const ref = await ctx.admin.pushPending();
      const settled = await settleJob(ctx, ref);
      return jsonResult(
        { branch: git.branch, ahead: git.ahead, ...settled },
        `Push de ${git.ahead} commit(s) en ${git.branch}: ${settled.status}.`
      );
    })
  );

  server.registerTool(
    'merge_pr',
    {
      title: 'Fusionar pull request',
      description:
        'Fusiona un PR con `gh` solo si está abierto, MERGEABLE/CLEAN, sin cambios solicitados, con todos los checks verdes y fijando el commit del head. Exige confirm: true. No usa --force ni --admin.',
      inputSchema: mergePrInput,
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    },
    guarded(async (args: z.infer<typeof mergePrInput>): Promise<ToolTextResult> => {
      requireWrites(ctx);
      requireConfirm(args.confirm, 'merge_pr');

      const pr = await ctx.gh.view(args.pr);
      const evaluation = evaluateMerge(pr, args.allow_no_checks);
      if (!evaluation.ok) {
        throw new EbanoError(
          'MERGE_BLOCKED',
          `El PR #${args.pr} no cumple las condiciones de merge: ${evaluation.blockers.join(' ')}`,
          {
            pr: args.pr,
            checks: evaluation.checks,
            blockers: evaluation.blockers,
            url: pr.url ?? null,
          }
        );
      }

      const output = await ctx.gh.merge(args.pr, {
        method: args.method,
        deleteBranch: args.delete_branch,
        matchHeadCommit: pr.headRefOid,
      });
      return jsonResult(
        {
          merged: true,
          pr: args.pr,
          url: pr.url ?? null,
          method: args.method,
          deleted_branch: args.delete_branch,
          head_commit: pr.headRefOid,
          checks: evaluation.checks,
          output,
        },
        `PR #${args.pr} fusionado con ${args.method} sobre ${pr.headRefOid?.slice(0, 7)}.`
      );
    })
  );
}
