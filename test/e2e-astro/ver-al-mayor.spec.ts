import { expect, test, type Page } from '@playwright/test';

// Plan 313: Al Mayor es solo contra pedido — WhatsApp por ítem, sin carrito.

async function waitForReady(page: Page) {
  await page.waitForFunction(() => window.__APP_READY__ === true);
}

test.describe('Al Mayor (plan 313)', () => {
  test('/al-mayor/ renders encargo cards with WhatsApp CTAs and no cart buttons', async ({
    page,
  }) => {
    await page.goto('/al-mayor/', { waitUntil: 'domcontentloaded' });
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

    const links = await cards.evaluateAll((elements) =>
      elements.map((element) => ({
        href: element.getAttribute('href') ?? '',
        name: element.closest('article')?.querySelector('.card-title')?.textContent?.trim() ?? '',
      }))
    );
    for (const link of links) {
      expect(link.href).toMatch(/^https:\/\/wa\.me\//);
      const decoded = decodeURIComponent(link.href);
      expect(decoded).toContain('Al Mayor');
      expect(decoded).toContain(link.name);
      expect(decoded).toContain('Cantidad');
      expect(decoded).toContain('50% por adelantado');
      expect(decoded).toContain('50% al despacho');
      expect(decoded).toContain('24 horas de anticipación');
    }

    await expect(cards.first()).toHaveAttribute('target', '_blank');
  });

  test('searching «gato» shows Felix first and no Gatorade at all', async ({ page }) => {
    await page.goto('/buscar/?q=gato', { waitUntil: 'domcontentloaded' });
    await waitForReady(page);

    const titles = await page
      .locator('#product-container .producto:not(.is-hidden) .card-title')
      .evaluateAll((elements) => elements.map((el) => el.textContent?.trim() || ''));
    const felixIndex = titles.findIndex((title) => /Felix/.test(title));
    const gatoradeIndex = titles.findIndex((title) => /Gatorade/.test(title));
    expect(felixIndex).toBe(0);
    expect(gatoradeIndex).toBe(-1);
  });

  test('home Al Mayor band appears after featured deals and navigates to /al-mayor/', async ({
    page,
  }) => {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await waitForReady(page);

    const band = page.locator('#home-section-al-mayor');
    await expect(band).toBeVisible();
    const deals = page.locator('#home-section-ofertas');
    if ((await deals.count()) > 0) {
      const dealsBox = await deals.boundingBox();
      const bandBox = await band.boundingBox();
      if (!dealsBox || !bandBox) throw new Error('Expected deals and band bounding boxes');
      expect(bandBox.y).toBeGreaterThan(dealsBox.y + dealsBox.height);
    }
    await band.locator('a[href="/al-mayor/"]').click();
    await expect(page).toHaveURL(/\/al-mayor\/$/);
    await waitForReady(page);
    await expect(page.locator('#al-mayor-heading')).toBeVisible();
  });
});
