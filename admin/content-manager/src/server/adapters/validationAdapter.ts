import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { ProductRepository } from '../repositories/productRepository.ts';
import { CategoryRepository } from '../repositories/categoryRepository.ts';
import { StorefrontRepository } from '../repositories/storefrontRepository.ts';

const execFileAsync = promisify(execFile);

export interface ValidationResult {
  step: string;
  status: 'pass' | 'fail' | 'skipped';
  output?: string;
  error?: string;
  duration_ms: number;
}

export class ValidationAdapter {
  validateProducts(repoRoot: string): ValidationResult {
    const start = Date.now();
    try {
      const repo = new ProductRepository({ repoRoot });
      const issues = repo.validate();
      const errors = issues.filter((i) => i.severity === 'error');
      return {
        step: 'products-schema',
        status: errors.length === 0 ? 'pass' : 'fail',
        output: `${issues.length} issues (${errors.length} errors)`,
        duration_ms: Date.now() - start,
      };
    } catch (err) {
      return {
        step: 'products-schema',
        status: 'fail',
        error: (err as Error).message,
        duration_ms: Date.now() - start,
      };
    }
  }

  validateCategories(repoRoot: string): ValidationResult {
    const start = Date.now();
    try {
      const repo = new CategoryRepository({ repoRoot });
      const issues = repo.validate();
      const errors = issues.filter((i) => i.severity === 'error');
      return {
        step: 'categories-schema',
        status: errors.length === 0 ? 'pass' : 'fail',
        output: `${issues.length} issues (${errors.length} errors)`,
        duration_ms: Date.now() - start,
      };
    } catch (err) {
      return {
        step: 'categories-schema',
        status: 'fail',
        error: (err as Error).message,
        duration_ms: Date.now() - start,
      };
    }
  }

  validateStorefront(repoRoot: string): ValidationResult {
    const start = Date.now();
    try {
      const repo = new StorefrontRepository({ repoRoot });
      const issues = repo.validate();
      const errors = issues.filter((i) => i.severity === 'error');
      return {
        step: 'storefront-schema',
        status: errors.length === 0 ? 'pass' : 'fail',
        output: `${issues.length} issues (${errors.length} errors)`,
        duration_ms: Date.now() - start,
      };
    } catch (err) {
      return {
        step: 'storefront-schema',
        status: 'fail',
        error: (err as Error).message,
        duration_ms: Date.now() - start,
      };
    }
  }

  async runTool(
    repoRoot: string,
    command: string,
    args: string[],
    step: string = command
  ): Promise<ValidationResult> {
    const start = Date.now();
    try {
      const { stdout } = await execFileAsync(command, args, {
        cwd: repoRoot,
        encoding: 'utf-8',
        timeout: 60_000,
        maxBuffer: 1024 * 1024,
        shell: false,
      });
      return {
        step,
        status: 'pass',
        output: stdout.trim().slice(0, 500),
        duration_ms: Date.now() - start,
      };
    } catch (err) {
      const execErr = err as { stderr?: string; stdout?: string; code?: number; message?: string };
      return {
        step,
        status: 'fail',
        // Las herramientas del repo (logger) escriben el detalle por stdout o
        // stderr según el nivel; `??` dejaba pasar un stderr vacío y el
        // operador veía un error en blanco.
        error: (execErr.stderr || execErr.stdout || execErr.message || '')
          .toString()
          .slice(0, 2000),
        duration_ms: Date.now() - start,
      };
    }
  }

  async runAllValidations(repoRoot: string): Promise<ValidationResult[]> {
    const results: ValidationResult[] = [];

    results.push(this.validateProducts(repoRoot));
    results.push(this.validateCategories(repoRoot));
    results.push(this.validateStorefront(repoRoot));

    const packageJson = resolve(repoRoot, 'package.json');
    if (existsSync(packageJson)) {
      // Plan 316: las validaciones de arriba miran cada archivo por separado;
      // esta cruza productos contra categorías (la misma regla que corta el
      // build: "references unknown category"). Va ANTES de cualquier paso que
      // escriba archivos y antes del commit/push.
      const crossRefTool = resolve(repoRoot, 'tools', 'validate-category-registry.js');
      if (existsSync(crossRefTool)) {
        results.push(
          await this.runTool(repoRoot, process.execPath, [crossRefTool], 'category-references')
        );
      }
      results.push(await this.runTool(repoRoot, 'npm', ['run', 'categories:sync']));
      results.push(await this.runTool(repoRoot, 'npm', ['run', 'images:avif']));
      // Los variantes responsive (assets/images/variants/w*) son derivados que
      // el build de CI regenera. Si la publicación no los genera y commitea,
      // "Verify catalog build artifacts" falla por deriva tras cada foto nueva.
      // Mismo orden que el preflight: gap-fill va después de images:avif.
      results.push(
        await this.runTool(repoRoot, 'npm', ['run', 'images:gap-fill'], 'images:gap-fill')
      );
    }

    return results;
  }
}
