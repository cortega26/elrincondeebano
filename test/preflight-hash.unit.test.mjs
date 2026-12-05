import { afterEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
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
