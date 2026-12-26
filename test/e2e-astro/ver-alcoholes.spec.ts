import { expect, test, type Page } from '@playwright/test';

// Plan 314: hub /alcoholes/ (noindex) + salto entre categorías de alcohol.
// La home sigue sin alcohol (exclusión intencional, operador 2026-08-29).

async function waitForReady(page: Page) {
  await page.waitForFunction(() => window.__APP_READY__ === true);
}

test.describe('Alcoholes hub (plan 314)', () => {
  test('/alcoholes/ lists every alcohol category, is noindex, and stays out of the sitemap', async ({
    page,
  }) => {
    await page.goto('/alcoholes/', { waitUntil: 'domcontentloaded' });
    await waitForReady(page);

    await expect(page.locator('#alcoholes-heading')).toBeVisible();
    await expect(page.locator('.alcoholes-age-note')).toContainText(/18 años/);

    const robots = await page.locator('meta[name="robots"]').getAttribute('content');
    expect(robots).toContain('noindex');

    const cards = page.locator('.alcohol-card__title-link');
    await expect(cards).toHaveCount(5);
    for (const label of ['Cervezas', 'Vinos', 'Espumantes', 'Piscos', 'Rones y Whiskies']) {
      await expect(page.getByRole('heading', { name: label, exact: true })).toBeVisible();
    }
    // Rones y Whiskies todavía no tiene productos: la card lo dice en vez de mentir.
    await expect(page.locator('.card-text', { hasText: 'Pronto' }).first()).toBeVisible();

    const sitemap = await page.request.get('/sitemap-0.xml');
    expect(sitemap.status()).toBe(200);
    const xml = await sitemap.text();
    expect(xml).not.toContain('/alcoholes/');
    expect(xml).toContain('/cervezas/');
  });

  test('category pages cross-link via chips: Cervezas -> Vinos -> hub', async ({ page }) => {
    await page.goto('/cervezas/', { waitUntil: 'domcontentloaded' });
    await waitForReady(page);

    const subnav = page.locator('.alcohol-subnav');
    await expect(subnav).toBeVisible();
    await expect(subnav.locator('a[aria-current="page"]')).toHaveText(/Cervezas/);

    await subnav.getByRole('link', { name: 'Vinos' }).click();
    await expect(page).toHaveURL(/\/vinos\/$/);
    await waitForReady(page);
    await expect(page.locator('.alcohol-subnav a[aria-current="page"]')).toHaveText(/Vinos/);

    await page.locator('.alcohol-subnav').getByRole('link', { name: 'Alcoholes' }).click();
    await expect(page).toHaveURL(/\/alcoholes\/$/);
    await waitForReady(page);
    await expect(page.locator('#alcoholes-heading')).toBeVisible();
  });

  test('non-alcohol category pages do not render the alcohol subnav or nav dropdown', async ({
    page,
  }) => {
    await page.goto('/despensa/', { waitUntil: 'domcontentloaded' });
    await waitForReady(page);
    await expect(page.locator('.alcohol-subnav')).toHaveCount(0);
    // Plan 314 rev: solo las páginas de alcohol enlazan alcohol.
    await expect(
      page.locator('.storefront-navbar__group-toggle', { hasText: 'Alcohol' })
    ).toHaveCount(0);
    await expect(page.locator('a[href="/alcoholes/"]')).toHaveCount(0);
    await expect(page.locator('a[href="/cervezas/"]')).toHaveCount(0);
  });

  test('alcohol category pages do show the Alcohol nav dropdown', async ({ page }) => {
    await page.goto('/cervezas/', { waitUntil: 'domcontentloaded' });
    await waitForReady(page);
    await expect(
      page.locator('.storefront-navbar__group-toggle', { hasText: 'Alcohol' })
    ).toBeVisible();
  });

  test('the 404 page does not show Alcohol anywhere in the nav', async ({ page }) => {
    const response = await page.goto('/esta-pagina-no-existe-314/', {
      waitUntil: 'domcontentloaded',
    });
    expect(response?.status()).toBe(404);
    // Sin waitForReady: la 404 no levanta __APP_READY__.
    await expect(
      page.locator('.storefront-navbar__group-toggle', { hasText: 'Alcohol' })
    ).toHaveCount(0);
    await expect(page.locator('a[href="/alcoholes/"]')).toHaveCount(0);
    await expect(page.locator('a[href="/cervezas/"]')).toHaveCount(0);
  });

  test('home stays alcohol-free: no hub link anywhere on /', async ({ page }) => {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await waitForReady(page);
    await expect(page.locator('a[href="/alcoholes/"]')).toHaveCount(0);
    await expect(page.locator('a[href="/cervezas/"]')).toHaveCount(0);
  });
});
