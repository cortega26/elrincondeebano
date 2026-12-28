// @vitest-environment jsdom
import { screen, waitFor } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import '@testing-library/jest-dom/vitest';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { renderWithRouter, mockApi } from './harness.tsx';
import { PricingPage } from '@web/app/routes/PricingPage.tsx';
import { ApiRequestError } from '@web/api/requestCore.ts';
import {
  coveragePercent,
  formatClp,
  formatPercent,
  offerReminders,
  warningLabel,
} from '@web/app/pricing/pricingView.ts';
import { CategoryDashboard } from '@web/app/pricing/CategoryDashboard.tsx';
import { pricingErrorMessage } from '@web/app/pricing/usePricingWorkspace.ts';

const NOW = '2026-12-27T12:00:00.000Z';

function evaluation(overrides: Record<string, unknown>) {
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

const items = [
  evaluation({
    product_id: 'p1',
    name: 'Toalla Nova',
    effective_price: 1000,
    cost: 900,
    floor: 1580,
    margin: 100,
    max_discount: 0,
    state: 'bajo_piso',
    warnings: ['precio_bajo_piso_regular'],
    cost_source: 'manual',
    pack_quantity: 1,
    unit: 'unidad',
  }),
  evaluation({
    product_id: 'p2',
    name: 'Detergente',
    price: 500,
    effective_price: 500,
    cost: 700,
    floor: 1340,
    margin: -200,
    max_discount: 0,
    state: 'bajo_costo',
    warnings: ['margen_negativo'],
    mapped: true,
    comparable: true,
    cost_source: 'manual',
    competitor_source: 'manual',
  }),
];

const settings = { min_markup_percent: 20, fixed_fee_clp: 500, stale_after_days: 7 };

const pricingDoc = {
  schema_version: 1,
  rev: 3,
  updated_at: NOW,
  settings,
  products: [
    {
      product_id: 'p2',
      cost_source: 'manual',
      manual_cost: 250,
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
  offers: [],
  outbox: [],
};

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
  settings,
  summary,
  items,
  total_filtered: 2,
};

const coverage = {
  rev: 3,
  generated_at: NOW,
  summary,
  by_category: [{ category: 'aseo', summary }],
  active_products: 2,
  total_catalog: 3,
};

const offersResponse = {
  rev: 3,
  offers: [
    {
      offer_id: 'offer-1',
      product_id: 'p1',
      status: 'applied',
      discount: 200,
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

beforeEach(() => {
  vi.clearAllMocks();
  mockApi.getPricing.mockResolvedValue(structuredClone(pricingDoc));
  mockApi.getPricingAudit.mockResolvedValue(structuredClone(audit));
  mockApi.getPricingCoverage.mockResolvedValue(structuredClone(coverage));
  mockApi.getPricingOffers.mockResolvedValue(structuredClone(offersResponse));
  mockApi.mapPricingProduct.mockResolvedValue({ rev: 4, product: pricingDoc.products[0] });
  mockApi.unmapPricingProduct.mockResolvedValue({ rev: 4, product: null });
  mockApi.importPricingCsv.mockResolvedValue({ rev: 4, imported: 1 });
  mockApi.exportPricingCsv.mockResolvedValue(new Response('product_id\np1\n', { status: 200 }));
  mockApi.updatePricingSettings.mockResolvedValue({ rev: 4, settings });
  mockApi.revertPricingOffer.mockResolvedValue({ rev: 4, offer: offersResponse.offers[0] });
  mockApi.reconcilePricingOffers.mockResolvedValue({ rev: 4, offers: [] });
});

describe('pricing view helpers', () => {
  test('formatos CLP/porcentaje, cobertura y mensajes accionables', () => {
    expect(formatClp(1500)).toMatch(/1\.500/);
    expect(formatClp(null)).toBe('—');
    expect(formatPercent(50)).toBe('50%');
    expect(formatPercent(undefined)).toBe('—');
    expect(coveragePercent(2, 4)).toBe(50);
    expect(coveragePercent(0, 0)).toBe(0);
    expect(warningLabel('margen_negativo')).toBe('Margen negativo');
    expect(warningLabel('desconocida')).toBe('desconocida');
    expect(pricingErrorMessage(new ApiRequestError('x', 405))).toMatch(/solo lectura/i);
    expect(pricingErrorMessage(new ApiRequestError('x', 409))).toMatch(/otra pestaña/i);
    expect(pricingErrorMessage(new ApiRequestError('x', 401))).toMatch(/credencial/i);
    expect(pricingErrorMessage(new ApiRequestError('x', 403))).toMatch(/bloqueada/i);
    expect(pricingErrorMessage(new Error('Boom'))).toBe('Boom');
  });

  test('offerReminders separa vencidas sin revertir y por vencer (72 h)', () => {
    const base = offersResponse.offers[0];
    const reminders = offerReminders(
      [
        { ...base, offer_id: 'past', status: 'applied', expires_at: '2026-12-27T11:00:00.000Z' },
        { ...base, offer_id: 'expired', status: 'expired', expires_at: null },
        { ...base, offer_id: 'soon', status: 'applied', expires_at: '2026-12-28T12:00:00.000Z' },
        { ...base, offer_id: 'far', status: 'applied', expires_at: '2027-01-10T00:00:00.000Z' },
        { ...base, offer_id: 'open', status: 'applied', expires_at: null },
        {
          ...base,
          offer_id: 'reverted',
          status: 'reverted',
          expires_at: '2026-12-28T12:00:00.000Z',
        },
        { ...base, offer_id: 'failed', status: 'failed', expires_at: '2026-12-28T12:00:00.000Z' },
      ],
      new Date('2026-12-27T12:00:00.000Z')
    );
    expect(reminders.vencidas_sin_revertir.map((offer) => offer.offer_id)).toEqual([
      'past',
      'expired',
    ]);
    expect(reminders.por_vencer.map((offer) => offer.offer_id)).toEqual(['soon']);
  });
});

describe('PricingPage (plan 296 Fase 2)', () => {
  test('muestra cobertura, margen, bajo costo/bajo piso y auditoría filtrable', async () => {
    const user = userEvent.setup();
    renderWithRouter(<PricingPage />);

    expect(await screen.findByRole('heading', { name: 'Precios y márgenes' })).toBeInTheDocument();
    expect(screen.getByText('Cobertura de costo')).toBeInTheDocument();
    expect(screen.getByText('2/2')).toBeInTheDocument();
    expect(screen.getByText('Toalla Nova')).toBeInTheDocument();
    expect(screen.getByText('Detergente')).toBeInTheDocument();
    expect(screen.getByText('Margen negativo')).toBeInTheDocument();
    expect(screen.getAllByText('Bajo piso').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Bajo costo').length).toBeGreaterThanOrEqual(1);

    await user.selectOptions(screen.getByLabelText('Filtrar por estado'), 'bajo_costo');
    expect(screen.getByText('Detergente')).toBeInTheDocument();
    expect(screen.queryByText('Toalla Nova')).not.toBeInTheDocument();
  });

  test('mapea costo/competencia, desmapea, importa y exporta CSV', async () => {
    const user = userEvent.setup();
    renderWithRouter(<PricingPage />);
    await screen.findByRole('heading', { name: 'Precios y márgenes' });

    await user.click(screen.getByRole('tab', { name: 'Mapeo' }));
    const productSelect = screen.getByLabelText('Producto');
    await user.selectOptions(productSelect, 'p1');
    await user.type(screen.getByLabelText('Costo manual'), '800');
    await user.type(screen.getByLabelText('Precio regular competencia'), '1500');
    await user.click(screen.getByRole('button', { name: 'Guardar mapeo' }));

    await waitFor(() =>
      expect(mockApi.mapPricingProduct).toHaveBeenCalledWith(
        3,
        expect.objectContaining({
          product_id: 'p1',
          manual_cost: 800,
          competitor_source: 'manual',
          competitor_regular_price: 1500,
          cost_source: 'manual',
          unit: 'unidad',
        })
      )
    );
    expect(await screen.findByText('Mapeo guardado.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Quitar mapeo/ }));
    await waitFor(() => expect(mockApi.unmapPricingProduct).toHaveBeenCalledWith(3, 'p2'));

    await user.type(
      screen.getByLabelText('CSV de mapeo y costos'),
      'product_id,manual_cost\np1,700'
    );
    await user.click(screen.getByRole('button', { name: 'Importar CSV' }));
    await waitFor(() =>
      expect(mockApi.importPricingCsv).toHaveBeenCalledWith(
        3,
        'product_id,manual_cost\np1,700',
        false
      )
    );

    await user.click(screen.getByRole('button', { name: /Exportar CSV/ }));
    await waitFor(() => expect(mockApi.exportPricingCsv).toHaveBeenCalled());
  });

  test('ajustes guarda fórmula, reconcilia y revierte ofertas', async () => {
    const user = userEvent.setup();
    renderWithRouter(<PricingPage />);
    await screen.findByRole('heading', { name: 'Precios y márgenes' });

    await user.click(screen.getByRole('tab', { name: 'Ajustes' }));
    const markup = screen.getByLabelText('Markup mínimo (%)');
    await user.clear(markup);
    await user.type(markup, '25');
    expect(screen.getByText(/\$1\.750/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Guardar ajustes' }));
    await waitFor(() =>
      expect(mockApi.updatePricingSettings).toHaveBeenCalledWith(3, {
        min_markup_percent: 25,
        fixed_fee_clp: 500,
        stale_after_days: 7,
      })
    );
    expect(await screen.findByText('Ajustes de precios guardados.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Reconciliar ofertas' }));
    await waitFor(() => expect(mockApi.reconcilePricingOffers).toHaveBeenCalledWith(3));
    await user.click(screen.getByRole('button', { name: 'Revertir' }));
    await waitFor(() => expect(mockApi.revertPricingOffer).toHaveBeenCalledWith(3, 'offer-1'));
  });

  test('modo solo lectura: un 405 se muestra como aviso accionable sin romper la vista', async () => {
    const user = userEvent.setup();
    mockApi.mapPricingProduct.mockRejectedValue(
      new ApiRequestError('Write operations are disabled in read-only mode', 405)
    );
    renderWithRouter(<PricingPage />);
    await screen.findByRole('heading', { name: 'Precios y márgenes' });
    await user.click(screen.getByRole('tab', { name: 'Mapeo' }));
    await user.selectOptions(screen.getByLabelText('Producto'), 'p1');
    await user.type(screen.getByLabelText('Costo manual'), '800');
    await user.click(screen.getByRole('button', { name: 'Guardar mapeo' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/modo solo lectura/i);
    expect(screen.getByRole('heading', { name: 'Precios y márgenes' })).toBeInTheDocument();
    expect(screen.getByLabelText('Producto')).toBeInTheDocument();
  });

  test('Dashboard muestra cobertura/margen por categoría y marca Sin cobertura sin inventar margen', async () => {
    const user = userEvent.setup();
    const zeroSummary = {
      ...summary,
      total: 1,
      with_cost: 0,
      mapped: 0,
      comparable: 0,
      fresh: 0,
      stale: 0,
      average_margin: null,
      by_state: { ...summary.by_state, bajo_costo: 0, bajo_piso: 0 },
    };
    mockApi.getPricingCoverage.mockResolvedValueOnce({
      ...coverage,
      by_category: [
        { category: 'aseo', summary },
        { category: 'despensa', summary: zeroSummary },
      ],
    });
    renderWithRouter(<PricingPage />);
    await screen.findByRole('heading', { name: 'Precios y márgenes' });
    await user.click(screen.getByRole('tab', { name: 'Dashboard' }));
    expect(
      await screen.findByRole('heading', { name: 'Cobertura y margen por categoría' })
    ).toBeInTheDocument();
    expect(screen.getByText('aseo')).toBeInTheDocument();
    expect(screen.getByText('despensa')).toBeInTheDocument();
    expect(screen.getByText('Sin cobertura')).toBeInTheDocument();
    expect(screen.getByText('Total')).toBeInTheDocument();

    const { container } = renderWithRouter(
      <CategoryDashboard coverage={{ ...coverage, by_category: [] }} />
    );
    expect(container).toHaveTextContent('Sin categorías para mostrar');
  });

  test('notificaciones derivadas: oferta vencida bloquea publish, próxima a vencer y contador', async () => {
    const user = userEvent.setup();
    const now = Date.now();
    const base = offersResponse.offers[0];
    mockApi.getPricingOffers.mockResolvedValueOnce({
      rev: 4,
      offers: [
        {
          ...base,
          offer_id: 'offer-expired',
          status: 'applied',
          expires_at: new Date(now - 3600_000).toISOString(),
        },
        {
          ...base,
          offer_id: 'offer-soon',
          product_id: 'p2',
          status: 'applied',
          expires_at: new Date(now + 3600_000).toISOString(),
        },
        {
          ...base,
          offer_id: 'offer-far',
          product_id: 'p2',
          status: 'applied',
          expires_at: new Date(now + 30 * 24 * 3600_000).toISOString(),
        },
      ],
      outbox: [],
    });
    renderWithRouter(<PricingPage />);
    await screen.findByRole('heading', { name: 'Precios y márgenes' });
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Publicación bloqueada');
    expect(alert).toHaveTextContent('offer-expired');
    expect(alert).not.toHaveTextContent('offer-far');
    expect(screen.getByText(/offer-soon/)).toBeInTheDocument();
    expect(screen.getByLabelText('3 alertas de precios')).toBeInTheDocument();

    await user.click(screen.getAllByRole('button', { name: 'Revisar ofertas' })[0]);
    expect(await screen.findByRole('heading', { name: 'Ofertas y outbox' })).toBeInTheDocument();
  });

  test('error de carga permite reintentar', async () => {
    const user = userEvent.setup();
    mockApi.getPricing.mockRejectedValueOnce(new Error('Sin conexión'));
    mockApi.getPricingAudit.mockRejectedValueOnce(new Error('Sin conexión'));
    mockApi.getPricingCoverage.mockRejectedValueOnce(new Error('Sin conexión'));
    mockApi.getPricingOffers.mockRejectedValueOnce(new Error('Sin conexión'));
    renderWithRouter(<PricingPage />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Sin conexión');
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByRole('heading', { name: 'Precios y márgenes' })).toBeInTheDocument();
  });
});
