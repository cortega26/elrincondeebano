import { expect, test, type Page } from '@playwright/test';

async function waitForReady(page: Page) {
  await page.waitForFunction(() => window.__APP_READY__ === true);
}

async function visibleCatalogCount(page: Page) {
  return await page.evaluate(
    () => document.querySelectorAll('.category-strip [data-product-id]:not(.is-hidden)').length
  );
}

test.describe('Artesanales navigation (plan 312)', () => {
  test('primary home search takes a shopper straight to matching products without mutating the home catalog', async ({
    page,
  }) => {
    await page.goto('/', { waitUntil: 'domcontentloaded' });

    const countBefore = await visibleCatalogCount(page);
    expect(countBefore).toBeGreaterThan(0);

    await page.locator('#home-product-search').fill('café');
    await page.locator('[data-home-primary-search] button[type="submit"]').click();
    await expect(page).toHaveURL(/\/buscar\/\?q=caf(?:%C3%A9|é)$/);
    await waitForReady(page);
    await expect(page.getByRole('heading', { name: 'Buscar productos' })).toBeVisible();
    await expect(page.locator('#filter-keyword')).toHaveValue('café');
    await expect(
      page.locator('#product-container .producto:not(.is-hidden)').first()
    ).toBeVisible();

    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await waitForReady(page);

    const countAfter = await visibleCatalogCount(page);
    expect(countAfter).toBe(countBefore);
  });

  test('home Artesanales strip shows the 3 preparations, Casa Bea banner, and navigates to /artesanal/', async ({
    page,
  }) => {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await waitForReady(page);

    const strip = page.locator('#home-section-artesanal');
    await expect(strip).toBeVisible();
    await expect(strip.locator('.strip-card.producto')).toHaveCount(3);

    const casaBeaCta = page.locator('.casabea-banner__cta');
    await expect(casaBeaCta).toBeVisible();
    await expect(casaBeaCta).toHaveAttribute('href', /casabea\.cl/);
    await expect(casaBeaCta).toHaveAttribute('target', '_blank');

    await strip.locator('.category-strip__view-all').click();
    await expect(page).toHaveURL(/\/artesanal\/$/);
    await waitForReady(page);
    await expect(page.locator('#category-heading')).toBeVisible();
  });

  test('/artesanal/ renders the preparations and adds one to the cart', async ({ page }) => {
    await page.goto('/artesanal/', { waitUntil: 'domcontentloaded' });
    await waitForReady(page);
    await expect(page.locator('#category-heading')).toBeVisible();

    const cards = page.locator('#product-container .producto');
    await expect(cards).toHaveCount(3);

    await cards.first().locator('.add-to-cart-btn').click();
    // En grilla de categoría agregar cambia a control de cantidad y badge;
    // el offcanvas se abre al tocar el botón del carrito.
    await expect(
      page.getByRole('button', { name: /Carrito de compras — 1 producto/ })
    ).toBeVisible();
    await page.getByRole('button', { name: /Carrito de compras/ }).click();
    await expect(page.locator('#cartOffcanvas')).toBeVisible();
    await expect(page.locator('#cart-items .cart-item').first()).toBeVisible();

    await page.locator('#continue-shopping').click();
    await expect(page.locator('#cartOffcanvas')).toBeHidden();
  });

  test('/combos/ redirects to /artesanal/ and stays out of the sitemap', async ({ page }) => {
    await page.goto('/combos/', { waitUntil: 'domcontentloaded' });
    await expect(page).toHaveURL(/\/artesanal\/$/);
    await waitForReady(page);
    await expect(page.locator('#category-heading')).toBeVisible();

    const sitemap = await page.request.get('/sitemap-0.xml');
    expect(sitemap.status()).toBe(200);
    const xml = await sitemap.text();
    expect(xml).toContain('/artesanal/');
    expect(xml).not.toContain('/combos/');
  });
});
