/* eslint-disable max-lines-per-function -- safeScriptJSON parser fixture suite (plan 299) */
import { describe, it, expect } from 'vitest';
import { JSDOM } from 'jsdom';
import { safeScriptJSON } from '../astro-poc/src/lib/serialization';

describe('safeScriptJSON', () => {
  it('neutralizes closing script tags while preserving the JSON value', () => {
    const input = { name: 'test</script><script>alert(1)' };
    const result = safeScriptJSON(input);
    expect(result.toLowerCase()).not.toContain('</script');
    expect(JSON.parse(result)).toEqual(input);
  });

  it('handles normal JSON unchanged', () => {
    const input = { a: 1, b: 'hello' };
    const result = safeScriptJSON(input);
    expect(JSON.parse(result)).toEqual(input);
  });

  it('handles nested objects with closing tags', () => {
    const input = { items: [{ name: 'x</p>' }, { name: 'y</div>' }] };
    const result = safeScriptJSON(input);
    expect(result).not.toContain('</p>');
    expect(result).not.toContain('</div>');
    expect(JSON.parse(result)).toEqual(input);
  });

  it('handles empty and primitive values', () => {
    expect(safeScriptJSON(null)).toBe('null');
    expect(safeScriptJSON('hello')).toBe('"hello"');
    expect(safeScriptJSON(42)).toBe('42');
  });

  // Plan 184: hostile catalog strings must not break out of the inline
  // script data blocks (index/combos experience JSON, JSON-LD). Inside a
  // classic script block only a literal </script matters for breakout;
  // comment and legacy-escape sequences are inert there — pinned here so a
  // future "improvement" to the escaper cannot silently narrow it, and so
  // any change that DOES let a breakout through fails loudly.
  it('parse-level fixture: embedded JSON blocks survive hostile catalog strings in JSDOM (plan 299)', () => {
    const hostileStrings = [
      '</script><script>alert(document.domain)</script>',
      '</SCRIPT><SCRIPT>alert(1)</SCRIPT>',
      '<\\/script>',
      '<!--',
      '-->',
      '<!--<script',
      '<script><!--',
      '<!--<script>alert(1)</script>-->',
      '<img src=x onerror=alert(1)>',
      '<script>',
      '<script src="https://evil.example/x.js"></script>',
      '--><script>',
      '</script><!--',
    ];
    const payload = {
      products: hostileStrings.map((name, index) => ({
        id: `p-${index}`,
        name,
        description: `desc ${name} tail`,
        category: 'x',
        price: 1000 + index,
      })),
      marker: 'after-payload',
    };

    for (const scriptType of ['application/json', 'application/ld+json']) {
      const embedded = safeScriptJSON(payload);
      const html = `<!doctype html><html><body><div id="before-marker">before</div><script type="${scriptType}" id="embedded-json">${embedded}</script><div id="after-marker">after</div></body></html>`;
      const dom = new JSDOM(html);
      const doc = dom.window.document;

      const scripts = doc.querySelectorAll('script');
      expect(scripts).toHaveLength(1);
      const script = doc.getElementById('embedded-json');
      expect(script).not.toBeNull();
      expect(JSON.parse(script?.textContent ?? '')).toEqual(payload);
      expect(doc.getElementById('before-marker')?.textContent).toBe('before');
      expect(doc.getElementById('after-marker')?.textContent).toBe('after');
      dom.window.close();
    }
  });

  it('neutralizes every script-breakout shape in hostile catalog strings', () => {
    const hostile = {
      breakout: '</script><script>alert(document.domain)</script>',
      upper: '</SCRIPT><SCRIPT>alert(1)</SCRIPT>',
      split: '<\\/script>',
      commentOpen: '<!--',
      commentClose: '-->',
      legacyCombo: '<!--<script>alert(1)</script>-->',
      eventHandler: '<img src=x onerror=alert(1)>',
      separators: 'a b c',
    };
    const result = safeScriptJSON(hostile);
    expect(result.toLowerCase()).not.toContain('</script');
    expect(JSON.parse(result)).toEqual(hostile);
  });
});
