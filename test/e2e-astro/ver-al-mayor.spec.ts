import { expect, test, type Page } from '@playwright/test';

// Plan 313: Al Mayor es solo contra pedido — WhatsApp por ítem, sin carrito.

async function waitForReady(page: Page) {
  await page.waitForFunction(() => window.__APP_READY__ === true);
}

test.describe('Al Mayor (plan 313)', () => {
  test('/al-mayor/ renders encargo cards with WhatsApp CTAs and no cart buttons', async ({
    page,
  }) => {
    await page.goto('/al-mayor/', { waitUntil: 'networkidle' });
    await waitForReady(page);

    await expect(page.locator('#al-mayor-heading')).toBeVisible();
    await expect(page.locator('.category-summary')).toContainText(/miércoles/i);
    // Condición de pago Al Mayor: 50% por adelantado, 50% al despacho.
    await expect(page.locator('.category-summary')).toContainText(/50% por adelantado/);
    await expect(page.locator('.category-summary')).toContainText(/50% al despacho/);
    // Regla sin excepción: al menos 24 horas de anticipación.
    await expect(page.locator('.category-summary')).toContainText(/24 horas de anticipación/);
    await expect(page.locator('.category-summary')).toContainText(/sin excepción/);

    // Lista del operador: harina de trigo (sin stock en menoreo) y Felix
    // (SKU único de catálogo con los sabores en la descripción).
    await expect(
      page.getByRole('heading', { name: /Mont Blanc • Harina sin polvos/ })
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: /Felix • Alimento para gatos/ })).toBeVisible();
    await expect(page.locator('.card-text', { hasText: 'pescado blanco' }).first()).toBeVisible();

    const cards = page.locator('.al-mayor-order-btn');
    const count = await cards.count();
    expect(count).toBeGreaterThan(0);

    // Sin carrito en esta página: el encargo es contra pedido por WhatsApp.
    await expect(page.locator('.add-to-cart-btn')).toHaveCount(0);

    const firstHref = await cards.first().getAttribute('href');
    expect(firstHref).toMatch(/^https:\/\/wa\.me\//);
    const decoded = decodeURIComponent(firstHref ?? '');
    expect(decoded).toContain('Al Mayor');
    expect(decoded).toContain('Cantidad');
    expect(decoded).toContain('50% por adelantado');
    expect(decoded).toContain('50% al despacho');
    expect(decoded).toContain('24 horas de anticipación');

    await expect(cards.first()).toHaveAttribute('target', '_blank');
  });

  test('searching «gato» ranks Felix cat food above Gatorade', async ({ page }) => {
    await page.goto('/buscar/?q=gato', { waitUntil: 'networkidle' });
    await waitForReady(page);

    const titles = await page
      .locator('#product-container .producto:not(.is-hidden) .card-title')
      .evaluateAll((elements) => elements.map((el) => el.textContent?.trim() || ''));
    const felixIndex = titles.findIndex((title) => /Felix/.test(title));
    const gatoradeIndex = titles.findIndex((title) => /Gatorade/.test(title));
    expect(felixIndex).toBeGreaterThanOrEqual(0);
    if (gatoradeIndex >= 0) {
      expect(felixIndex).toBeLessThan(gatoradeIndex);
    }
  });

  test('home Al Mayor band navigates to /al-mayor/', async ({ page }) => {
    await page.goto('/', { waitUntil: 'networkidle' });
    await waitForReady(page);

    const band = page.locator('#home-section-al-mayor');
    await expect(band).toBeVisible();
    await band.locator('a[href="/al-mayor/"]').click();
    await expect(page).toHaveURL(/\/al-mayor\/$/);
    await waitForReady(page);
    await expect(page.locator('#al-mayor-heading')).toBeVisible();
  });
});
