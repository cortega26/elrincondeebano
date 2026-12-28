import { test, expect, type Page } from '@playwright/test';

// Plan 296 Fase 2: flujo de la UI /pricing con la API interceptada (nunca toca
// data/.pricing/ del operador). Cubre auditoría con bajo costo/bajo piso,
// cobertura, mapeo persistido vía API y modo solo lectura.

const NOW = '2026-12-27T12:00:00.000Z';

function item(overrides: Record<string, unknown>) {
  return {
    product_id: 'p1',
    name: 'Producto',
    category: 'aseo',
    price: 1000,
    discount: 0,
    effective_price: 1000,
    cost: null,
    floor: null,
    regular_floor: null,
    margin: null,
    max_discount: null,
    competitor_savings: 0,
    offer_100: 1000,
    offer_aggressive: null,
    offer_sustainable: null,
    promo_active: false,
    risk_end_of_promo: false,
    state: 'ok',
    warnings: [],
    mapped: false,
    comparable: false,
    stale: false,
    cost_source: null,
    competitor_source: null,
    pack_quantity: null,
    unit: null,
    ...overrides,
  };
}

const summary = {
  total: 2,
  with_cost: 2,
  mapped: 1,
  comparable: 1,
  fresh: 1,
  stale: 0,
  by_state: {
    bajo_costo: 1,
    bajo_piso: 1,
    riesgo_fin_promo: 0,
    dato_vencido: 0,
    sin_mapeo: 0,
    no_comparable: 0,
    ok: 0,
  },
  average_margin: -50,
};

const audit = {
  rev: 3,
  generated_at: NOW,
  settings: { min_markup_percent: 20, fixed_fee_clp: 500, stale_after_days: 7 },
  summary,
  items: [
    item({
      product_id: 'p1',
      name: 'Toalla Nova',
      effective_price: 1000,
      cost: 900,
      floor: 1580,
      margin: 100,
      state: 'bajo_piso',
      warnings: ['precio_bajo_piso_regular'],
      cost_source: 'manual',
    }),
    item({
      product_id: 'p2',
      name: 'Detergente',
      price: 500,
      effective_price: 500,
      cost: 700,
      floor: 1340,
      margin: -200,
      state: 'bajo_costo',
      warnings: ['margen_negativo'],
      mapped: true,
      comparable: true,
      cost_source: 'manual',
      competitor_source: 'manual',
    }),
  ],
  total_filtered: 2,
};

function initialDoc() {
  return {
    schema_version: 1,
    rev: 3,
    updated_at: NOW,
    settings: { min_markup_percent: 20, fixed_fee_clp: 500, stale_after_days: 7 },
    products: [
      {
        product_id: 'p2',
        cost_source: 'manual',
        manual_cost: 700,
        landed_cost: null,
        tax_included: true,
        pack_quantity: 1,
        unit: 'unidad',
        competitor_source: 'manual',
        competitor_name: 'Líder',
        competitor_ean: null,
        competitor_sku: null,
        competitor_url: null,
        competitor_regular_price: 800,
        competitor_promo_price: null,
        promo_type: 'none',
        promo_limit_qty: null,
        promo_ends_at: null,
        competitor_updated_at: NOW,
        notes: null,
      },
    ],
    offers: [
      {
        offer_id: 'offer-1',
        product_id: 'p2',
        status: 'applied',
        discount: 100,
        previous_discount: 0,
        catalog_rev_at_apply: 2,
        created_at: NOW,
        updated_at: NOW,
        applied_at: NOW,
        expires_at: '2099-01-10T00:00:00.000Z',
        reverted_at: null,
        error: null,
      },
    ],
    outbox: [],
  };
}

interface Harness {
  mappedBodies: Array<Record<string, unknown>>;
  doc: ReturnType<typeof initialDoc>;
}

async function setup(page: Page, opts: { readOnly?: boolean } = {}): Promise<Harness> {
  const harness: Harness = { mappedBodies: [], doc: initialDoc() };
  let rev = 3;
  await page.route('**/api/v1/pricing**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname;
    if (req.method() === 'POST' && path === '/api/v1/pricing/map') {
      if (opts.readOnly) {
        await route.fulfill({
          status: 405,
          json: {
            error: {
              code: 'READ_ONLY',
              message: 'Write operations are disabled in read-only mode',
            },
          },
        });
        return;
      }
      const body = req.postDataJSON() as Record<string, unknown>;
      harness.mappedBodies.push(body);
      rev += 1;
      const product = {
        ...harness.doc.products[0],
        ...body,
        product_id: String(body.product_id),
        competitor_updated_at: NOW,
      };
      delete (product as { expected_rev?: unknown }).expected_rev;
      const index = harness.doc.products.findIndex(
        (entry) => entry.product_id === product.product_id
      );
      if (index >= 0) harness.doc.products[index] = product as (typeof harness.doc.products)[0];
      else harness.doc.products.push(product as (typeof harness.doc.products)[0]);
      await route.fulfill({ json: { rev, product } });
      return;
    }
    if (req.method() === 'GET' && path === '/api/v1/pricing/audit') {
      await route.fulfill({ json: { ...audit, rev } });
      return;
    }
    if (req.method() === 'GET' && path === '/api/v1/pricing/coverage') {
      await route.fulfill({
        json: {
          rev,
          generated_at: NOW,
          summary,
          by_category: [{ category: 'aseo', summary }],
          active_products: 2,
          total_catalog: 3,
        },
      });
      return;
    }
    if (req.method() === 'GET' && path === '/api/v1/pricing/offers') {
      await route.fulfill({
        json: { rev, offers: harness.doc.offers, outbox: harness.doc.outbox },
      });
      return;
    }
    if (req.method() === 'GET' && path === '/api/v1/pricing') {
      await route.fulfill({ json: { ...harness.doc, rev } });
      return;
    }
    await route.fulfill({
      status: 404,
      json: { error: { code: 'NOT_FOUND', message: `mock sin ruta ${req.method()} ${path}` } },
    });
  });
  await page.addInitScript(() => {
    localStorage.setItem('ebano-credential', 'e2e');
  });
  await page.goto('/pricing');
  const credential = page.getByPlaceholder('x-admin-credential');
  if (await credential.isVisible().catch(() => false)) {
    await credential.fill('e2e');
    await page.getByRole('button', { name: 'Guardar' }).click();
  }
  await expect(page.getByRole('heading', { name: 'Precios y márgenes' })).toBeVisible();
  return harness;
}

test('auditoría muestra bajo costo, bajo piso, cobertura y margen; mapeo persiste por la API', async ({
  page,
}) => {
  const harness = await setup(page);

  await expect(page.getByText('2/2')).toBeVisible();
  await expect(page.getByText('Toalla Nova')).toBeVisible();
  await expect(page.getByText('Detergente')).toBeVisible();
  await expect(page.getByText('Margen negativo', { exact: true })).toBeVisible();

  await page.getByRole('tab', { name: 'Dashboard' }).click();
  await expect(
    page.getByRole('heading', { name: 'Cobertura y margen por categoría' })
  ).toBeVisible();
  await expect(page.getByRole('cell', { name: 'aseo', exact: true })).toBeVisible();

  await page.getByRole('tab', { name: 'Mapeo' }).click();
  await page.getByLabel('Producto').selectOption('p1');
  await page.getByLabel('Costo manual').fill('800');
  await page.getByLabel('Precio regular competencia').fill('1500');
  await page.getByRole('button', { name: 'Guardar mapeo' }).click();

  await expect(page.getByRole('status').filter({ hasText: 'Mapeo guardado.' })).toBeVisible();
  expect(harness.mappedBodies).toHaveLength(1);
  expect(harness.mappedBodies[0]).toMatchObject({
    product_id: 'p1',
    manual_cost: 800,
    competitor_regular_price: 1500,
  });
  const persisted = harness.doc.products.find((entry) => entry.product_id === 'p1');
  expect(persisted).toMatchObject({ manual_cost: 800, competitor_regular_price: 1500 });

  await page.getByRole('tab', { name: 'Ajustes' }).click();
  await expect(page.getByRole('heading', { name: 'Ajustes de fórmula' })).toBeVisible();
  await expect(page.getByText(/piso = ceil/)).toBeVisible();
  await expect(page.getByText('offer-1')).toBeVisible();
});

test('modo read-only: la vista carga y un intento de escritura muestra aviso accionable', async ({
  page,
}) => {
  await setup(page, { readOnly: true });

  await expect(page.getByText('2/2')).toBeVisible();
  await page.getByRole('tab', { name: 'Mapeo' }).click();
  await page.getByLabel('Producto').selectOption('p1');
  await page.getByLabel('Costo manual').fill('800');
  await page.getByRole('button', { name: 'Guardar mapeo' }).click();

  await expect(page.getByRole('alert')).toContainText(/modo solo lectura/i);
  await expect(page.getByRole('heading', { name: 'Precios y márgenes' })).toBeVisible();
});
