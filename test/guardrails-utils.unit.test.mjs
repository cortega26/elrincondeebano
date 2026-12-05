import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, test, vi } from 'vitest';
import {
  sh,
  readFile,
  chooseBaseRef,
  getBaseRef,
  getDiffRange,
  changedFiles,
  readFileFromGit,
  fail,
  ok,
  escapeRegExp,
  extractBlock,
  extractObjectPairs,
  findSelectorBlock,
  extractDeclaration,
} from '../tools/guardrails/_utils.mjs';

describe('tools/guardrails/_utils.mjs', () => {
  test('sh runs shell commands and surfaces stderr details on failure', () => {
    assert.equal(sh('node -e "console.log(42)"'), '42');
    assert.throws(
      () => sh('node -e "console.error(\'boom\'); process.exit(2)"'),
      /Command failed:[\s\S]*boom/
    );
  });

  test('readFile reads UTF-8 file contents', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gr-utils-'));
    try {
      const file = path.join(tmp, 'sample.txt');
      fs.writeFileSync(file, 'hola ébano', 'utf8');
      assert.equal(readFile(file), 'hola ébano');
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  test('chooseBaseRef, getBaseRef, getDiffRange, changedFiles, and readFileFromGit', () => {
    assert.equal(chooseBaseRef({ hasOriginMain: false }), 'HEAD~1');
    assert.equal(
      chooseBaseRef({ hasOriginMain: true, headSha: 'abc', originMainSha: 'abc' }),
      'HEAD~1'
    );
    assert.equal(
      chooseBaseRef({ hasOriginMain: true, headSha: 'abc', originMainSha: 'def' }),
      'origin/main'
    );

    const base = getBaseRef();
    assert.ok(base === 'origin/main' || base === 'HEAD~1');
    assert.equal(getDiffRange(), `${base}...HEAD`);

    const files = changedFiles('HEAD', 'HEAD');
    assert.deepEqual(files, []);

    // Fallback when invalid baseRef is supplied (only when HEAD~1 exists, e.g. non-shallow clone)
    try {
      sh('git rev-parse --verify HEAD~1');
      assert.ok(Array.isArray(changedFiles('nonexistent-ref-xyz', 'HEAD')));
    } catch {
      /* shallow CI clone without HEAD~1 */
    }

    const pkgRaw = readFileFromGit('HEAD', 'package.json');
    assert.ok(pkgRaw.includes('"elrincondeebano"'));
  });

  test('escapeRegExp, extractBlock, extractObjectPairs, findSelectorBlock, extractDeclaration', () => {
    assert.equal(escapeRegExp('a.b+c?'), 'a\\.b\\+c\\?');

    const js = `
      const cfg = {
        colors: { primary: '#1b5e4b', bg: "#ffffff" },
        items: ['a', 'b']
      };
    `;
    const objBlock = extractBlock(js, 'colors', 'object');
    assert.ok(objBlock && objBlock.includes('#1b5e4b'));
    assert.deepEqual(extractObjectPairs(objBlock), { primary: '#1b5e4b', bg: '#ffffff' });
    assert.deepEqual(extractObjectPairs(null), {});

    const arrBlock = extractBlock(js, 'items', 'array');
    assert.ok(arrBlock && arrBlock.includes("'a'"));
    assert.equal(extractBlock(js, 'missing', 'object'), null);

    const css = `.card { color: #141d19; padding: 1rem; }`;
    const block = findSelectorBlock(css, '.card');
    assert.ok(block);
    assert.equal(extractDeclaration(block, 'color'), '#141d19');
    assert.equal(extractDeclaration(block, 'margin'), null);
    assert.equal(extractDeclaration(null, 'color'), null);
    assert.equal(findSelectorBlock(css, '.missing'), null);
  });

  test('fail exits with code 1 and ok exits with code 0', () => {
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation((code) => {
      throw new Error(`EXIT:${code}`);
    });
    try {
      assert.throws(() => fail('guard failed'), /EXIT:1/);
      assert.throws(() => ok('guard ok'), /EXIT:0/);
      assert.throws(() => ok(), /EXIT:0/);
    } finally {
      exitSpy.mockRestore();
    }
  });
});
