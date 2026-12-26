import { afterEach, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {
  HASH_VERSION,
  assertSafeStepName,
  hashInputFiles,
  readStepState,
  shouldSkipStep,
  writeStepState,
} from '../tools/preflight-hash.mjs';

const REPO_ROOT = process.cwd();
const STATE_DIR = path.join(REPO_ROOT, 'reports', 'preflight-hashes');
const TEST_STEP = 'vitest-hash-gate-coverage-tmp';
const TMP_REL_DIR = 'reports/preflight-hashes/_vitest-dir-tmp';
const TMP_ABS_DIR = path.join(REPO_ROOT, TMP_REL_DIR);

afterEach(() => {
  fs.rmSync(path.join(STATE_DIR, `${TEST_STEP}.json`), { force: true });
  fs.rmSync(TMP_ABS_DIR, { recursive: true, force: true });
});

describe('preflight-hash unit coverage', () => {
  it('validates safe step names and rejects traversal or invalid characters', () => {
    expect(assertSafeStepName('step-1_ok')).toBe('step-1_ok');
    expect(() => assertSafeStepName('../escape')).toThrow(/Invalid step name/);
    expect(() => assertSafeStepName('')).toThrow(/Invalid step name/);
    expect(() => assertSafeStepName(null)).toThrow(/Invalid step name/);
  });

  it('hashes files and nested directories deterministically and returns null on missing paths', () => {
    fs.mkdirSync(path.join(TMP_ABS_DIR, 'nested'), { recursive: true });
    fs.writeFileSync(path.join(TMP_ABS_DIR, 'a.txt'), 'hello');
    fs.writeFileSync(path.join(TMP_ABS_DIR, 'nested', 'b.txt'), 'world');

    const h1 = hashInputFiles([TMP_REL_DIR, 'package.json']);
    const h2 = hashInputFiles(['package.json', TMP_REL_DIR]);
    expect(h1).toMatch(/^[a-f0-9]{64}$/);
    expect(h1).toBe(h2);
    expect(hashInputFiles(['does-not-exist-xyz.txt'])).toBeNull();
  });

  it('hashes directory file contents and ignores mtime-only changes', () => {
    fs.mkdirSync(TMP_ABS_DIR, { recursive: true });
    const file = path.join(TMP_ABS_DIR, 'a.txt');
    const fixedTime = new Date('2024-01-01T00:00:00Z');
    fs.writeFileSync(file, 'hello');
    fs.utimesSync(file, fixedTime, fixedTime);
    const original = hashInputFiles([TMP_REL_DIR]);

    fs.utimesSync(file, new Date('2025-06-01T00:00:00Z'), new Date('2025-06-01T00:00:00Z'));
    expect(hashInputFiles([TMP_REL_DIR])).toBe(original);

    // Same size and same mtime as the original read, different bytes.
    fs.writeFileSync(file, 'world');
    fs.utimesSync(file, fixedTime, fixedTime);
    expect(hashInputFiles([TMP_REL_DIR])).not.toBe(original);
  });

  it('invalidates state written without the current hash version', () => {
    const hash = hashInputFiles(['package.json']);
    fs.mkdirSync(STATE_DIR, { recursive: true });
    fs.writeFileSync(
      path.join(STATE_DIR, `${TEST_STEP}.json`),
      JSON.stringify({ step: TEST_STEP, hash, updatedAt: new Date().toISOString() })
    );
    expect(shouldSkipStep(TEST_STEP, ['package.json'])).toMatchObject({
      skip: false,
      reason: 'inputs-changed',
    });

    writeStepState(TEST_STEP, hash);
    expect(readStepState(TEST_STEP)?.version).toBe(HASH_VERSION);
    expect(shouldSkipStep(TEST_STEP, ['package.json'])).toMatchObject({
      skip: true,
      reason: 'unchanged',
    });
  });

  it('persists the post-command hash so a self-referential step skips next time', () => {
    const step = 'vitest-preflight-rehash-tmp';
    const markerAbs = path.join(TMP_ABS_DIR, 'marker.txt');
    const stateFile = path.join(STATE_DIR, `${step}.json`);
    fs.mkdirSync(TMP_ABS_DIR, { recursive: true });
    fs.writeFileSync(markerAbs, 'before');
    const script = path.join(REPO_ROOT, 'tools', 'preflight-hash.mjs');
    const runStep = (value) =>
      spawnSync(
        process.execPath,
        [
          script,
          '--step',
          step,
          '--inputs',
          TMP_REL_DIR,
          '--',
          process.execPath,
          '-e',
          `require('node:fs').writeFileSync(${JSON.stringify(markerAbs)}, ${JSON.stringify(value)})`,
        ],
        { cwd: REPO_ROOT, encoding: 'utf8' }
      );
    try {
      const first = runStep('after');
      expect(first.status).toBe(0);
      expect(fs.readFileSync(markerAbs, 'utf8')).toBe('after');

      const second = runStep('never');
      expect(second.status).toBe(0);
      expect(`${second.stdout}${second.stderr}`).toContain('inputs unchanged, skipping');
      expect(fs.readFileSync(markerAbs, 'utf8')).toBe('after');
    } finally {
      fs.rmSync(stateFile, { force: true });
    }
  });

  it('persists step state and evaluates skip decisions across all reasons', () => {
    expect(readStepState(TEST_STEP)).toBeNull();
    expect(shouldSkipStep(TEST_STEP, ['does-not-exist-xyz.txt'])).toEqual({
      skip: false,
      hash: null,
      reason: 'unobservable-inputs',
    });

    const first = shouldSkipStep(TEST_STEP, ['package.json']);
    expect(first.skip).toBe(false);
    expect(first.reason).toBe('inputs-changed');
    expect(first.hash).toBeTruthy();

    writeStepState(TEST_STEP, first.hash);
    expect(readStepState(TEST_STEP)?.hash).toBe(first.hash);

    expect(shouldSkipStep(TEST_STEP, ['package.json'], ['missing-output-xyz.txt'])).toMatchObject({
      skip: false,
      reason: 'outputs-missing',
    });

    expect(shouldSkipStep(TEST_STEP, ['package.json'], ['package.json'])).toMatchObject({
      skip: true,
      reason: 'unchanged',
    });
  });
});
