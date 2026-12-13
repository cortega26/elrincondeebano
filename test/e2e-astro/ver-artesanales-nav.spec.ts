import { expect, test, type Page } from '@playwright/test';

async function waitForReady(page: Page) {
  await page.waitForFunction(() => window.__APP_READY__ === true);
}

async function visibleCatalogCount(page: Page) {
  return await page.evaluate(
    () => document.querySelectorAll('.category-strip [data-product-id]:not(.is-hidden)').length
  );
}

test.describe('Ver combos navigation', () => {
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

    await page.goto('/', { waitUntil: 'networkidle' });
    await waitForReady(page);

    const countAfter = await visibleCatalogCount(page);
    expect(countAfter).toBe(countBefore);
  });

  test('home teaser stays compact and its CTAs navigate to /combos/', async ({ page }) => {
    await page.goto('/', { waitUntil: 'networkidle' });
    await waitForReady(page);

    const countBefore = await visibleCatalogCount(page);
    expect(countBefore).toBeGreaterThan(0);

    // Plan 187 trimmed the embedded experience JSON to companionRules
    // (bundles render server-side), so the total comes from the combos
    // page full list — not from the inline payload.
    const teaserState = await page.evaluate(() => {
      const cards = document.querySelectorAll('.home-layout__bundles .bundle-card');
      const introLink = document.querySelector('.home-layout__bundles .home-section__link');
      const footerLink = document.querySelector('.home-layout__bundles .home-section__footer a');

      return {
        cardCount: cards.length,
        introHref: introLink?.getAttribute('href') || '',
        footerHref: footerLink?.getAttribute('href') || '',
      };
    });

    expect(teaserState.introHref).toBe('/combos/');
    expect(teaserState.footerHref).toBe('/combos/');

    await page.locator('.home-layout__bundles .home-section__footer a').click();
    await expect(page).toHaveURL(/\/combos\/$/);
    await waitForReady(page);
    await expect(page.locator('#combos-list-heading')).toBeVisible();

    const totalBundles = await page.locator('.home-layout__bundles .bundle-card').count();
    expect(teaserState.cardCount).toBe(Math.min(3, totalBundles));

    await page.goto('/', { waitUntil: 'networkidle' });
    await waitForReady(page);

    const countAfter = await visibleCatalogCount(page);
    expect(countAfter).toBe(countBefore);
  });

  test('combos page renders the full list, adds a combo to the cart, and links back to the catalog', async ({
    page,
  }) => {
    await page.goto('/combos/', { waitUntil: 'networkidle' });
    await waitForReady(page);

    const pageState = await page.evaluate(() => {
      const cards = document.querySelectorAll('.bundle-card');
      const backLink = document.querySelector('a[href="/#catalog-section"]');
      return {
        cardCount: cards.length,
        backHref: backLink?.getAttribute('href') || '',
      };
    });

    expect(pageState.cardCount).toBeGreaterThan(0);
    expect(pageState.backHref).toBe('/#catalog-section');

    await page.locator('.bundle-card__action').first().click();
    await expect(page.locator('#cartOffcanvas')).toBeVisible();
    await expect(page.locator('#cart-items .cart-item').first()).toBeVisible();

    await page.locator('#continue-shopping').click();
    await expect(page.locator('#cartOffcanvas')).toBeHidden();

    await page.getByRole('link', { name: 'Volver al catálogo principal' }).click();
    await expect(page).toHaveURL(/\/#catalog-section$/);
    await waitForReady(page);
    await expect(page.locator('#catalog-section')).toBeVisible();
  });
});
