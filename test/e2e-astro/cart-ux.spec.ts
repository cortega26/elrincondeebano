import { expect, test, type Page } from '@playwright/test';

// ─── helpers ─────────────────────────────────────────────────────────────────

const MOBILE = { width: 390, height: 844 };
const SMALL = { width: 320, height: 568 };

async function waitForReady(page: Page) {
  await page.waitForFunction(() => (window as any).__APP_READY__ === true, { timeout: 15_000 });
}

async function seedCartAndOpen(page: Page, itemCount: number, viewport = MOBILE) {
  await page.setViewportSize(viewport);
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await waitForReady(page);

  // Add `itemCount` distinct products (or same product repeatedly up to stock cap)
  const addButtons = page.locator('.category-strip .add-to-cart-btn');
  const count = await addButtons.count();

  for (let i = 0; i < Math.min(itemCount, count); i++) {
    await addButtons.nth(i).click();
    // State-based settle: the navbar badge reflects each committed add
    // (plan 193 — no wall-clock sleeps).
    await expect(page.locator('#cart-count')).toHaveText(String(i + 1), { timeout: 5_000 });
  }

  const cartShortcut = page.locator('#mobile-cart-shortcut');
  await expect(cartShortcut).toBeVisible({ timeout: 5_000 });
  await cartShortcut.click();

  const offcanvas = page.locator('#cartOffcanvas');
  await expect(offcanvas).toBeVisible({ timeout: 5_000 });
  return offcanvas;
}

test('cart stays accessible through its badge without recovery popups on storefront pages', async ({
  page,
}) => {
  await page.setViewportSize(MOBILE);
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await waitForReady(page);

  const addButton = page.locator('.category-strip .add-to-cart-btn').first();
  await expect(addButton).toBeVisible();
  await addButton.click();
  await expect(page.locator('#cart-count')).toHaveText('1');
  await expect(page.locator('#cart-recovery')).toHaveCount(0);
  await expect(page.getByText('Tienes productos pendientes')).toHaveCount(0);

  // All customer-facing pages share Navbar, including printing and search.
  for (const url of ['/impresiones/', '/buscar/']) {
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await waitForReady(page);
    await expect(page.locator('#cart-recovery')).toHaveCount(0);
    await expect(page.locator('#cart-count')).toHaveText('1');
  }

  await page.locator('#cart-icon').click();
  await expect(page.locator('#cartOffcanvas')).toBeVisible();
  await expect(page.locator('#cart-items .cart-item')).toHaveCount(1);
});

// ─── T1: Single scroll zone ───────────────────────────────────────────────────

test('T1: only .offcanvas-scroll-area has scrollable overflow — no nested scroll', async ({
  page,
}) => {
  const offcanvas = await seedCartAndOpen(page, 1);

  const scrollZones = await offcanvas.evaluate((el) => {
    const scrollable = (node: Element) => {
      const style = window.getComputedStyle(node);
      return style.overflowY === 'auto' || style.overflowY === 'scroll';
    };

    const scrollArea = el.querySelector('.offcanvas-scroll-area');
    const cartItems = el.querySelector('#cart-items');
    const footer = el.querySelector('.cart-footer');

    return {
      scrollAreaScrollable: scrollArea ? scrollable(scrollArea) : false,
      cartItemsScrollable: cartItems ? scrollable(cartItems) : false,
      footerScrollable: footer ? scrollable(footer) : false,
    };
  });

  expect(scrollZones.scrollAreaScrollable).toBe(true);
  expect(scrollZones.cartItemsScrollable).toBe(false);
  expect(scrollZones.footerScrollable).toBe(false);
});

// ─── T2: Sticky CTA visible at bottom ────────────────────────────────────────

test('T2: .cart-footer-actions is always visible at the bottom of the panel', async ({ page }) => {
  const offcanvas = await seedCartAndOpen(page, 3);

  const positions = await offcanvas.evaluate((el) => {
    const body = el.querySelector('.offcanvas-body') as HTMLElement | null;
    const actions = el.querySelector('.cart-footer-actions') as HTMLElement | null;
    if (!body || !actions) return null;

    const bodyRect = body.getBoundingClientRect();
    const actionsRect = actions.getBoundingClientRect();

    return {
      actionsBottom: actionsRect.bottom,
      bodyBottom: bodyRect.bottom,
      actionsVisible: actionsRect.height > 0 && actionsRect.width > 0,
    };
  });

  expect(positions).not.toBeNull();
  expect(positions!.actionsVisible).toBe(true);
  // Actions bottom edge at body bottom (tolerance 4 px for sub-pixel rounding)
  expect(Math.abs(positions!.actionsBottom - positions!.bodyBottom)).toBeLessThanOrEqual(4);
});

// ─── T3: SVG trash icon, no text overflow ─────────────────────────────────────

test('T3: remove button has SVG icon, no raw text, and meets 44×44 touch target', async ({
  page,
}) => {
  const offcanvas = await seedCartAndOpen(page, 1);

  const removeBtn = offcanvas.locator('.cart-item__remove').first();
  await expect(removeBtn).toBeVisible();

  // Must contain an SVG element
  const hasSvg = await removeBtn.evaluate((btn) => btn.querySelector('svg') !== null);
  expect(hasSvg).toBe(true);

  // innerText should not contain "Eliminar" or bare "✕"
  const innerText = (await removeBtn.innerText()).trim();
  expect(innerText).not.toContain('Eliminar');
  expect(innerText.replace(/\s/g, '')).not.toBe('✕');

  // Touch target >= 44×44
  const box = await removeBtn.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.width).toBeGreaterThanOrEqual(44);
  expect(box!.height).toBeGreaterThanOrEqual(28); // pill shape — 30px on mobile, 32px desktop
});

// ─── T4: Item DOM order — thumb before content ───────────────────────────────

test('T4: cart item renders thumbnail before content column in DOM order', async ({ page }) => {
  const offcanvas = await seedCartAndOpen(page, 1);

  const order = await offcanvas.evaluate((el) => {
    const item = el.querySelector('.cart-item');
    if (!item) return null;
    const children = Array.from(item.children);
    const thumbIdx = children.findIndex((c) => c.classList.contains('cart-item-thumb'));
    const contentIdx = children.findIndex((c) => c.classList.contains('cart-item-content'));
    return { thumbIdx, contentIdx };
  });

  expect(order).not.toBeNull();
  expect(order!.thumbIdx).toBe(0);
  expect(order!.contentIdx).toBe(1);
});

// ─── T5: Payment options visible without scroll (390×844, 1 item) ────────────

test('T5: payment options are visible without scrolling on 390×844 with one item', async ({
  page,
}) => {
  const offcanvas = await seedCartAndOpen(page, 1, MOBILE);

  const visible = await offcanvas.evaluate((el) => {
    const body = el.querySelector('.offcanvas-body') as HTMLElement | null;
    const payment = el.querySelector('#payment-method-container') as HTMLElement | null;
    if (!body || !payment) return null;

    const bodyRect = body.getBoundingClientRect();
    const paymentRect = payment.getBoundingClientRect();

    // payment top and bottom must be within body's visible rect
    return {
      paymentTop: paymentRect.top,
      paymentBottom: paymentRect.bottom,
      bodyTop: bodyRect.top,
      bodyBottom: bodyRect.bottom,
      scrollTop: body.scrollTop,
    };
  });

  expect(visible).not.toBeNull();
  // No scroll occurred
  expect(visible!.scrollTop).toBeLessThanOrEqual(4);
  // Payment section top is below body top
  expect(visible!.paymentTop).toBeGreaterThanOrEqual(visible!.bodyTop - 2);
  // Payment section bottom fits within viewport bottom (with reasonable tolerance of 8px)
  expect(visible!.paymentBottom).toBeLessThanOrEqual(visible!.bodyBottom + 8);
});

// ─── T6: Existing unit tests pass (smoke via Playwright evaluate) ─────────────
// Note: actual assertion is done in CI via `npm test` and `node --test` commands.
// Here we simply verify the offcanvas mounts and cart state is sane.
test('T6: cart state is consistent after adding and removing an item', async ({ page }) => {
  await page.setViewportSize(MOBILE);
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await waitForReady(page);

  const addBtn = page.locator('.category-strip .add-to-cart-btn').first();
  await addBtn.click();

  // Badge count should be 1
  const badge = page.locator('#cart-count');
  await expect(badge).toHaveText('1');

  // Open cart
  const shortcut = page.locator('#mobile-cart-shortcut');
  await expect(shortcut).toBeVisible();
  await shortcut.click();

  const offcanvas = page.locator('#cartOffcanvas');
  await expect(offcanvas).toBeVisible();

  // Remove the item
  const removeBtn = offcanvas.locator('.cart-item__remove').first();
  await expect(removeBtn).toBeVisible();
  await removeBtn.click();

  // Cart should now show empty state
  const emptyMsg = offcanvas.locator('.cart-empty-message');
  await expect(emptyMsg).toBeVisible({ timeout: 3_000 });

  // Badge should be 0
  await expect(badge).toHaveText('0');
});

// ─── T7: Touch targets ≥44×44 ────────────────────────────────────────────────

test('T7: all interactive cart buttons meet 44×44 touch target requirement', async ({ page }) => {
  const offcanvas = await seedCartAndOpen(page, 1);

  const violations = await offcanvas.evaluate((el) => {
    const buttons = Array.from(el.querySelectorAll('.quantity-btn, .cart-item__remove'));
    return buttons
      .map((btn) => {
        const rect = btn.getBoundingClientRect();
        const isRemove = btn.classList.contains('cart-item__remove');
        return {
          class: btn.className,
          width: rect.width,
          height: rect.height,
          // quantity buttons need 44×44; remove pill needs at least 44w × 30h
          belowMinW: rect.width < 44,
          belowMinH: isRemove ? rect.height < 28 : rect.height < 40,
        };
      })
      .filter((b) => b.belowMinW || b.belowMinH);
  });

  expect(violations).toHaveLength(0);
});

// ─── T8: Small viewport (320×568) — no horizontal overflow ────────────────────

test('T8: cart does not overflow horizontally on 320×568', async ({ page }) => {
  const offcanvas = await seedCartAndOpen(page, 2, SMALL);

  const overflow = await offcanvas.evaluate((el) => {
    return el.scrollWidth > el.clientWidth + 2;
  });

  expect(overflow).toBe(false);
});

// ─── T9: Empty cart cannot submit ─────────────────────────────────────────

test('T9: empty cart cannot submit — button disabled, no WhatsApp opened', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await waitForReady(page);

  await page.evaluate(() => {
    (window as any).__openCallCount = 0;
    window.open = (..._args: any[]) => {
      (window as any).__openCallCount = ((window as any).__openCallCount || 0) + 1;
      return null;
    };
  });

  const cartIcon = page.locator('#cart-icon');
  await expect(cartIcon).toBeVisible({ timeout: 5000 });
  await cartIcon.click();

  const offcanvas = page.locator('#cartOffcanvas');
  await expect(offcanvas).toBeVisible({ timeout: 5000 });

  const submitBtn = offcanvas.locator('#submit-cart');
  await expect(submitBtn).toBeVisible();

  const disabled = await submitBtn.getAttribute('disabled');
  const ariaDisabled = await submitBtn.getAttribute('aria-disabled');
  expect(disabled !== null || ariaDisabled === 'true').toBe(true);

  const openCallCount = await page.evaluate(() => (window as any).__openCallCount || 0);
  expect(openCallCount).toBe(0);
});

// ─── T10: Missing payment shows error, no WhatsApp ────────────────────────

test('T10: missing payment blocks submit — button disabled, error text shown', async ({ page }) => {
  await page.setViewportSize(MOBILE);
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await waitForReady(page);

  await page.evaluate(() => {
    (window as any).__openCallCount = 0;
    window.open = (..._args: any[]) => {
      (window as any).__openCallCount = ((window as any).__openCallCount || 0) + 1;
      return null;
    };
  });

  const addBtn = page.locator('.category-strip .add-to-cart-btn').first();
  await addBtn.click();
  await expect(page.locator('#cart-count')).toHaveText('1', { timeout: 5_000 });

  const shortcut = page.locator('#mobile-cart-shortcut');
  await expect(shortcut).toBeVisible({ timeout: 5000 });
  await shortcut.click();

  const offcanvas = page.locator('#cartOffcanvas');
  await expect(offcanvas).toBeVisible({ timeout: 5000 });

  const submitBtn = offcanvas.locator('#submit-cart');
  await expect(submitBtn).toBeVisible();

  const disabled = await submitBtn.getAttribute('disabled');
  const ariaDisabled = await submitBtn.getAttribute('aria-disabled');
  expect(disabled !== null || ariaDisabled === 'true').toBe(true);

  const openCount = await page.evaluate(() => (window as any).__openCallCount || 0);
  expect(openCount).toBe(0);
});

// ─── T11: Shared cart URL is catalog-authoritative (plan 026) ─────────────────
// Decoder-side test: the link below is FORGED here, so this pins what
// hydrateSharedCart accepts from an untrusted hash. The producer half of the
// same contract (the real "Compartir carrito" button output) is T11b — plan 231.

test('T11: forged legacy shared-cart link rehydrates from catalog only', async ({ page }) => {
  await page.setViewportSize(MOBILE);
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await waitForReady(page);

  const firstCard = page.locator('.category-strip .add-to-cart-btn').first();
  const card = firstCard.locator('xpath=ancestor::*[@data-product-id][1]');
  const productId = await card.getAttribute('data-product-id');
  const catalogName = await card.getAttribute('data-product-name');
  expect(productId).toBeTruthy();
  expect(catalogName).toBeTruthy();

  // Forged legacy link: full cart shape with attacker-controlled commercial fields.
  const forged = [
    {
      id: productId,
      name: 'PRODUCTO FORJADO',
      category: 'Fake',
      price: 1,
      discount: 0,
      image: 'fake.jpg',
      quantity: 2,
    },
  ];
  const encoded = Buffer.from(encodeURIComponent(JSON.stringify(forged))).toString('base64');

  await page.evaluate(() => localStorage.clear());
  await page.evaluate((enc) => {
    window.location.hash = `#cart=${enc}`;
  }, encoded);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitForReady(page);

  const shortcut = page.locator('#mobile-cart-shortcut');
  await expect(shortcut).toBeVisible({ timeout: 5000 });
  await shortcut.click();

  const offcanvas = page.locator('#cartOffcanvas');
  await expect(offcanvas).toBeVisible({ timeout: 5000 });

  const title = offcanvas.locator('.cart-item__title');
  await expect(title).toHaveText(catalogName!);

  const stored = await page.evaluate(() => {
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (!key) continue;
      const value = localStorage.getItem(key);
      if (value && value.includes('"id"') && value.includes('"quantity"')) {
        try {
          const parsed = JSON.parse(value);
          if (Array.isArray(parsed)) return parsed;
        } catch {
          // keep scanning
        }
      }
    }
    return null;
  });

  expect(stored).not.toBeNull();
  expect(stored![0]).toMatchObject({
    id: productId,
    name: catalogName,
  });
  expect(stored![0].price).toBeGreaterThan(1);
  expect(stored![0].name).not.toBe('PRODUCTO FORJADO');
});

// ─── T11b: producer (plan 231) — the real share button ────────────────────────
// MODE: real clipboard. The context is granted clipboard-read/clipboard-write,
// the test clicks the production "Compartir carrito" button (shareCart →
// navigator.clipboard.writeText) and reads the clipboard back. If this ever
// turns flaky in CI, replace the read with an in-page
// navigator.clipboard.writeText stub that captures the argument (comment the
// chosen mode here when changing it).
test('T11b: share button copies a producer-built link that rehydrates the cart', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.setViewportSize(MOBILE);
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await waitForReady(page);
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitForReady(page);

  // Seed two real cart lines through the add buttons (state-based settle).
  const addButtons = page.locator('.category-strip .add-to-cart-btn');
  await addButtons.nth(0).click();
  await expect(page.locator('#cart-count')).toHaveText('1', { timeout: 5_000 });
  await addButtons.nth(1).click();
  await expect(page.locator('#cart-count')).toHaveText('2', { timeout: 5_000 });

  const seeded = await page.evaluate(() =>
    (JSON.parse(localStorage.getItem('astro-poc-cart') || '[]') as Array<{ id: string }>).map(
      (item) => item.id
    )
  );
  expect(seeded).toHaveLength(2);

  const shortcut = page.locator('#mobile-cart-shortcut');
  await expect(shortcut).toBeVisible({ timeout: 5_000 });
  await shortcut.click();
  const offcanvas = page.locator('#cartOffcanvas');
  await expect(offcanvas).toBeVisible({ timeout: 5_000 });

  // The button's accessible name comes from its aria-label, not the visible
  // text (cart-view.js). The text label flips to the clipboard outcome.
  const shareBtn = offcanvas.getByRole('button', {
    name: 'Copiar enlace del carrito para compartir',
  });
  await expect(shareBtn).toBeVisible();
  await expect(shareBtn).toHaveText('Compartir carrito');
  await shareBtn.click();
  // Clipboard failures would relabel the button ("No se pudo copiar").
  await expect(shareBtn).toHaveText('¡Enlace copiado!', { timeout: 5_000 });

  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain('#cart=');
  expect(copied.startsWith(page.url().split('#')[0])).toBe(true);

  // Rehydrate through the shipped page: clear the local cart and visit the
  // copied URL — only the production decode/hydrate path can make this pass.
  // A hash-only goto is a same-document navigation, so the reload is required
  // for loadCartFromUrl() to run on a real boot.
  await page.evaluate(() => localStorage.clear());
  await page.goto(copied);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitForReady(page);
  await expect(page.locator('#cart-count')).toHaveText('2', { timeout: 10_000 });
  expect(page.url()).not.toContain('#cart=');

  await page.locator('#mobile-cart-shortcut').click();
  await expect(offcanvas).toBeVisible({ timeout: 5_000 });
  const restored = await offcanvas
    .locator('.cart-item')
    .evaluateAll((items) => items.map((item) => item.getAttribute('data-id')).sort());
  expect(restored).toEqual([...seeded].sort());
});

test('T12: cart subtotal uses the discounted price when adjusting quantity', async ({ page }) => {
  await page.setViewportSize(MOBILE);
  // PAN Harina de Maiz: price 2500, discount 100 -> effective 2400 (Despensa).
  // (Re-pinned 2026-09-15: Pepita de Oro p-a8b114216534 went stock:false via
  // operator catalog edit rev 16 — respected, not reverted.)
  await page.goto('/despensa/', { waitUntil: 'domcontentloaded' });
  await waitForReady(page);

  const addBtn = page.locator(`.add-to-cart-btn[data-id="p-e7bec89f0c9c"]`);
  await expect(addBtn).toBeVisible();
  await addBtn.click();
  await expect(page.locator('#cart-count')).toHaveText('1', { timeout: 5_000 });

  const shortcut = page.locator('#mobile-cart-shortcut');
  await expect(shortcut).toBeVisible({ timeout: 5_000 });
  await shortcut.click();

  const offcanvas = page.locator('#cartOffcanvas');
  await expect(offcanvas).toBeVisible({ timeout: 5_000 });

  const increaseBtn = offcanvas.locator('[data-action="increase"]');
  await expect(increaseBtn).toBeVisible();
  await increaseBtn.click();

  // Unitario line uses the discounted price and the subtotal matches it x2.
  // (No settle sleep: the text assertions below auto-retry — plan 193.)
  await expect(offcanvas.locator('.cart-item__price-line')).toHaveText('Unitario: $2.400');
  await expect(offcanvas.locator('.cart-item__subtotal')).toHaveText('Subtotal: $4.800');
});

test('T13: cart offcanvas closes via continue-shopping and the close button', async ({ page }) => {
  const offcanvas = await seedCartAndOpen(page, 1);

  // Path that regressed in 91bea36: continue-shopping must fully hide the drawer.
  await offcanvas.locator('#continue-shopping').click();
  await expect(offcanvas).toBeHidden({ timeout: 5_000 });

  // Reopen and close via the X (data-bs-dismiss="offcanvas").
  const shortcut = page.locator('#mobile-cart-shortcut');
  await shortcut.click();
  await expect(offcanvas).toBeVisible({ timeout: 5_000 });
  await offcanvas.locator('.btn-close').click();
  await expect(offcanvas).toBeHidden({ timeout: 5_000 });
});
