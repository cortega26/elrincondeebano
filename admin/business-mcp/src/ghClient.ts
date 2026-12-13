import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { EbanoError } from './errors.js';

const execFileAsync = promisify(execFile);

export interface CommandResult {
  stdout: string;
  stderr: string;
}

export type CommandRunner = (bin: string, args: string[]) => Promise<CommandResult>;

export interface CheckContext {
  __typename?: string;
  name?: string;
  context?: string;
  status?: string;
  conclusion?: string;
  state?: string;
  detailsUrl?: string;
}

export interface PrView {
  number: number;
  state: string;
  isDraft: boolean;
  mergeable: string;
  mergeStateStatus: string;
  reviewDecision?: string | null;
  statusCheckRollup?: CheckContext[] | null;
  headRefName?: string;
  headRefOid?: string;
  baseRefName?: string;
  url?: string;
}

export type MergeMethod = 'squash' | 'merge' | 'rebase';

export interface MergeOptions {
  method: MergeMethod;
  deleteBranch: boolean;
  matchHeadCommit?: string;
}

export interface GhApi {
  view(prNumber: number): Promise<PrView>;
  merge(prNumber: number, options: MergeOptions): Promise<string>;
}

export interface MergeEvaluation {
  ok: boolean;
  blockers: string[];
  checks: { total: number; green: number; failed: number; pending: number };
}

const GREEN_CONCLUSIONS = new Set(['SUCCESS', 'NEUTRAL', 'SKIPPED']);
const GREEN_STATES = new Set(['SUCCESS']);
const PENDING_CHECK_STATUSES = new Set([
  'QUEUED',
  'IN_PROGRESS',
  'WAITING',
  'PENDING',
  'REQUESTED',
]);
const PENDING_STATES = new Set(['PENDING', 'EXPECTED']);

const PR_VIEW_FIELDS = [
  'number',
  'state',
  'isDraft',
  'mergeable',
  'mergeStateStatus',
  'reviewDecision',
  'statusCheckRollup',
  'headRefName',
  'headRefOid',
  'baseRefName',
  'url',
].join(',');

function checkIsGreen(check: CheckContext): boolean {
  if (check.conclusion) return GREEN_CONCLUSIONS.has(check.conclusion.toUpperCase());
  if (check.state) return GREEN_STATES.has(check.state.toUpperCase());
  if (check.status) return false;
  return false;
}

function checkIsPending(check: CheckContext): boolean {
  if (check.status && PENDING_CHECK_STATUSES.has(check.status.toUpperCase())) return true;
  if (check.state && PENDING_STATES.has(check.state.toUpperCase())) return true;
  return false;
}

function evaluatePrState(pr: PrView, blockers: string[]): void {
  if (pr.state !== 'OPEN') blockers.push(`El PR no está abierto (estado: ${pr.state}).`);
  if (pr.isDraft) blockers.push('El PR está en borrador.');
  if (pr.mergeable !== 'MERGEABLE') {
    blockers.push(`GitHub no reporta el PR como MERGEABLE (mergeable: ${pr.mergeable}).`);
  }
  if (pr.mergeStateStatus !== 'CLEAN') {
    blockers.push(`El estado de merge no es CLEAN (mergeStateStatus: ${pr.mergeStateStatus}).`);
  }
  if (pr.reviewDecision === 'CHANGES_REQUESTED') {
    blockers.push('El PR tiene cambios solicitados.');
  }
  if (pr.reviewDecision === 'REVIEW_REQUIRED') {
    blockers.push('El PR requiere una revisión aprobada.');
  }
  if (!pr.headRefOid || !/^[0-9a-f]{7,40}$/i.test(pr.headRefOid)) {
    blockers.push(
      'GitHub no devolvió un SHA válido para el head del PR; no se puede fijar el commit a fusionar.'
    );
  }
}

function evaluateChecks(
  pr: PrView,
  allowNoChecks: boolean,
  blockers: string[]
): MergeEvaluation['checks'] {
  const rollup = pr.statusCheckRollup ?? [];
  const total = rollup.length;
  const green = rollup.filter(checkIsGreen).length;
  const pending = rollup.filter((check) => !checkIsGreen(check) && checkIsPending(check)).length;
  const failed = total - green - pending;

  if (total === 0 && !allowNoChecks) {
    blockers.push('El PR no tiene checks; usa allow_no_checks=true solo si el repo no exige CI.');
  }
  if (failed > 0) blockers.push(`${failed} check(s) fallaron.`);
  if (pending > 0) blockers.push(`${pending} check(s) siguen pendientes.`);
  return { total, green, failed, pending };
}

export function evaluateMerge(pr: PrView, allowNoChecks = false): MergeEvaluation {
  const blockers: string[] = [];
  evaluatePrState(pr, blockers);
  const checks = evaluateChecks(pr, allowNoChecks, blockers);
  return { ok: blockers.length === 0, blockers, checks };
}

export class GhClient implements GhApi {
  private readonly bin: string;
  private readonly runner: CommandRunner;
  private readonly repo?: string;

  constructor(bin = 'gh', runner: CommandRunner = defaultRunner, repo?: string) {
    this.bin = bin;
    this.runner = runner;
    this.repo = repo;
  }

  async view(prNumber: number): Promise<PrView> {
    const result = await this.run(['pr', 'view', String(prNumber), '--json', PR_VIEW_FIELDS]);
    try {
      return JSON.parse(result.stdout) as PrView;
    } catch {
      throw new EbanoError('GH_ERROR', `gh pr view ${prNumber} no devolvió JSON válido.`);
    }
  }

  async merge(prNumber: number, options: MergeOptions): Promise<string> {
    const args = ['pr', 'merge', String(prNumber), `--${options.method}`];
    if (options.deleteBranch) args.push('--delete-branch');
    if (options.matchHeadCommit) args.push('--match-head-commit', options.matchHeadCommit);
    const result = await this.run(args);
    return result.stdout.trim() || 'PR fusionado.';
  }

  private async run(args: string[]): Promise<CommandResult> {
    const fullArgs = this.repo ? [...args, '--repo', this.repo] : args;
    try {
      return await this.runner(this.bin, fullArgs);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === 'ENOENT') {
        throw new EbanoError(
          'GH_UNAVAILABLE',
          'No se encontró "gh". Instala GitHub CLI y ejecuta "gh auth login".'
        );
      }
      throw new EbanoError('GH_ERROR', (error as Error).message || 'gh falló.');
    }
  }
}

function defaultRunner(bin: string, args: string[]): Promise<CommandResult> {
  return execFileAsync(bin, args, { timeout: 60_000, maxBuffer: 10 * 1024 * 1024 }).then(
    ({ stdout, stderr }) => ({ stdout: String(stdout), stderr: String(stderr) })
  );
}
