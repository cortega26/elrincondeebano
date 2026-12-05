// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  canCopyImage,
  canShareFiles,
  convertImage,
  copyImage,
  copyText,
  downloadBlob,
  fetchImage,
  openWhatsApp,
  OWN_IMAGE_MAX_BYTES,
  safeFileName,
  shareWithFiles,
  validateOwnImage,
} from '@web/app/comms/handoff.ts';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('comms handoff utilities', () => {
  it('validates image MIME type, max size, and non-empty size', () => {
    expect(validateOwnImage({ type: 'image/gif', size: 100 })).toMatch(/Formato no admitido/);
    expect(validateOwnImage({ type: 'image/jpeg', size: OWN_IMAGE_MAX_BYTES + 1 })).toMatch(
      /supera 10 MB/
    );
    expect(validateOwnImage({ type: 'image/png', size: 0 })).toMatch(/vacía/);
    expect(validateOwnImage({ type: 'image/webp', size: 1024 })).toBeNull();
  });

  it('converts blobs to jpeg (white fill) and png via canvas and handles errors', async () => {
    const close = vi.fn();
    globalThis.createImageBitmap = vi.fn(async () => ({
      width: 3200,
      height: 1600,
      close,
    })) as unknown as typeof createImageBitmap;

    const fillRect = vi.fn();
    const drawImage = vi.fn();
    const origCreate = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
      if (tag === 'canvas') {
        return {
          width: 0,
          height: 0,
          getContext: () => ({ fillStyle: '', fillRect, drawImage }),
          toBlob: (cb: (b: Blob | null) => void, type: string) => cb(new Blob(['img'], { type })),
        } as unknown as HTMLCanvasElement;
      }
      return origCreate(tag);
    });

    const jpeg = await convertImage(new Blob(['x']), 'image/jpeg');
    expect(jpeg.type).toBe('image/jpeg');
    expect(fillRect).toHaveBeenCalledWith(0, 0, 1600, 800);
    expect(drawImage).toHaveBeenCalled();
    expect(close).toHaveBeenCalled();

    const png = await convertImage(new Blob(['x']), 'image/png');
    expect(png.type).toBe('image/png');
  });

  it('fetches images and throws on non-OK HTTP responses', async () => {
    globalThis.fetch = vi.fn(
      async () => new Response('bytes', { status: 200 })
    ) as unknown as typeof fetch;
    const blob = await fetchImage('/assets/images/web/logo.webp');
    expect(blob).toBeInstanceOf(Blob);

    globalThis.fetch = vi.fn(
      async () => new Response('missing', { status: 404 })
    ) as unknown as typeof fetch;
    await expect(fetchImage('/missing.webp')).rejects.toThrow(/404/);
  });

  it('checks share capability and maps shareWithFiles outcomes', async () => {
    const file = new File(['x'], 'a.jpg', { type: 'image/jpeg' });
    Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true });
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
    expect(canShareFiles([file])).toBe(false);
    expect(await shareWithFiles('hi', [file])).toBe('no_disponible');

    Object.defineProperty(navigator, 'canShare', { value: () => true, configurable: true });
    Object.defineProperty(navigator, 'share', {
      value: vi.fn(async () => {}),
      configurable: true,
    });
    expect(await shareWithFiles('hi', [file])).toBe('compartir_iniciado');

    Object.defineProperty(navigator, 'share', {
      value: vi.fn(async () => {
        const err = new DOMException('cancelled', 'AbortError');
        throw err;
      }),
      configurable: true,
    });
    expect(await shareWithFiles('hi', [file])).toBe('cancelado');

    Object.defineProperty(navigator, 'share', {
      value: vi.fn(async () => {
        throw new Error('boom');
      }),
      configurable: true,
    });
    expect(await shareWithFiles('hi', [file])).toBe('error');
  });

  it('copies text and images, downloads blobs, opens WhatsApp, and formats safe file names', async () => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: vi.fn(async () => {}),
        write: vi.fn(async () => {}),
      },
      configurable: true,
    });
    expect(await copyText('hola')).toBe(true);

    (globalThis as Record<string, unknown>).ClipboardItem = class {
      items: Record<string, Blob>;
      constructor(items: Record<string, Blob>) {
        this.items = items;
      }
    };
    expect(canCopyImage()).toBe(true);
    expect(await copyImage(new Blob(['png'], { type: 'image/png' }))).toBe(true);

    URL.createObjectURL = vi.fn(() => 'blob:mock');
    URL.revokeObjectURL = vi.fn();
    downloadBlob(new Blob(['x']), 'test.jpg');
    expect(URL.createObjectURL).toHaveBeenCalled();

    const fakeWin = { opener: window };
    vi.spyOn(window, 'open').mockReturnValueOnce(fakeWin as unknown as Window);
    expect(openWhatsApp('https://wa.me/123')).toBe(true);
    expect(fakeWin.opener).toBeNull();
    vi.spyOn(window, 'open').mockReturnValueOnce(null);
    expect(openWhatsApp('https://wa.me/123')).toBe(false);

    expect(safeFileName('Café con Leche!!', 'jpg')).toBe('cafe-con-leche.jpg');
    expect(safeFileName('!!!', 'png')).toBe('imagen.png');
  });
});
