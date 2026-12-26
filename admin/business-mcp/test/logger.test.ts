import { afterEach, describe, expect, it, vi } from 'vitest';
import { logger } from '../src/logger.js';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('business MCP logger', () => {
  it('emite JSON con timestamp a stderr y nunca contamina stdout', () => {
    const stdoutSpy = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    const writes: string[] = [];
    vi.spyOn(process.stderr, 'write').mockImplementation(((
      chunk: string | Uint8Array
    ) => {
      writes.push(typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8'));
      return true;
    }) as typeof process.stderr.write);

    logger.info('iniciado');
    logger.warn('aviso');
    logger.error('fallo');

    expect(stdoutSpy).not.toHaveBeenCalled();
    expect(writes).toHaveLength(3);
    const levels = ['info', 'warn', 'error'];
    writes.forEach((line, index) => {
      const entry = JSON.parse(line) as { level: string; message: string; timestamp: string };
      expect(entry.level).toBe(levels[index]);
      expect(typeof entry.message).toBe('string');
      expect(Number.isNaN(Date.parse(entry.timestamp))).toBe(false);
    });
  });
});
