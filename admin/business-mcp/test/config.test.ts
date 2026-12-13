import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';
import { EbanoError } from '../src/errors.js';

describe('loadConfig', () => {
  it('aplica defaults seguros: loopback y solo lectura', () => {
    const config = loadConfig({});
    expect(config.adminUrl).toBe('http://127.0.0.1:3000');
    expect(config.allowWrites).toBe(false);
    expect(config.allowRemoteAdmin).toBe(false);
    expect(config.timeoutMs).toBe(30_000);
    expect(config.jobWaitMs).toBe(30_000);
    expect(config.ghBin).toBe('gh');
    expect(config.adminCredential).toBeUndefined();
    expect(config.ghRepo).toBeUndefined();
  });

  it('acepta la URL con /api/v1 y normaliza al origen', () => {
    const config = loadConfig({ EBANO_ADMIN_URL: 'http://127.0.0.1:3000/api/v1/' });
    expect(config.adminUrl).toBe('http://127.0.0.1:3000');
  });

  it('acepta localhost y ::1 como loopback', () => {
    expect(loadConfig({ EBANO_ADMIN_URL: 'http://localhost:3001' }).adminUrl).toBe(
      'http://localhost:3001'
    );
    expect(loadConfig({ EBANO_ADMIN_URL: 'http://[::1]:3001' }).adminUrl).toBe('http://[::1]:3001');
  });

  it('rechaza un admin remoto sin flag explícito', () => {
    expect(() => loadConfig({ EBANO_ADMIN_URL: 'https://admin.example.com' })).toThrow(EbanoError);
    expect(() => loadConfig({ EBANO_ADMIN_URL: 'https://admin.example.com' })).toThrow(
      /EBANO_ALLOW_REMOTE_ADMIN/
    );
  });

  it('rechaza un admin remoto sin https aunque el flag esté activo', () => {
    expect(() =>
      loadConfig({
        EBANO_ADMIN_URL: 'http://admin.example.com',
        EBANO_ALLOW_REMOTE_ADMIN: '1',
      })
    ).toThrow(/https/);
  });

  it('acepta un admin remoto https con flag', () => {
    const config = loadConfig({
      EBANO_ADMIN_URL: 'https://admin.example.com',
      EBANO_ALLOW_REMOTE_ADMIN: '1',
    });
    expect(config.adminUrl).toBe('https://admin.example.com');
    expect(config.allowRemoteAdmin).toBe(true);
  });

  it('rechaza una ruta distinta del origen', () => {
    expect(() => loadConfig({ EBANO_ADMIN_URL: 'http://127.0.0.1:3000/admin' })).toThrow(
      /origen del admin/
    );
  });

  it('rechaza protocolos no http', () => {
    expect(() => loadConfig({ EBANO_ADMIN_URL: 'file:///tmp/admin' })).toThrow(/http o https/);
  });

  it('parsea flags booleanos y entornos inválidos', () => {
    expect(loadConfig({ EBANO_ALLOW_WRITES: 'YES' }).allowWrites).toBe(true);
    expect(loadConfig({ EBANO_ALLOW_WRITES: '0' }).allowWrites).toBe(false);
    expect(() => loadConfig({ EBANO_TIMEOUT_MS: '10' })).toThrow(/entre 1000 y 120000/);
    expect(() => loadConfig({ EBANO_JOB_WAIT_MS: 'mucho' })).toThrow(EbanoError);
  });

  it('valida el repo de gh', () => {
    expect(loadConfig({ EBANO_GH_REPO: 'cortega26/elrincondeebano' }).ghRepo).toBe(
      'cortega26/elrincondeebano'
    );
    expect(() => loadConfig({ EBANO_GH_REPO: 'sin-slash' })).toThrow(/owner\/repo/);
    expect(() => loadConfig({ EBANO_GH_REPO: 'a/b/c/d' })).toThrow(EbanoError);
  });
});
