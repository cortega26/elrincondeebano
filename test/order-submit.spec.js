/* eslint-disable max-lines-per-function -- order-submit golden + plan 299 handoff suite */
/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createOrderSubmitController,
  executeOrderSendFlow,
} from '../astro-poc/src/scripts/storefront/order-submit.js';
import { createPersonalizationEngine } from '../astro-poc/src/scripts/storefront/personalization.js';
import { formatCurrency } from '../astro-poc/src/lib/formatting.ts';
import { getCartState } from '../astro-poc/src/scripts/storefront/storefront-state.ts';

function createTestElement(tagName, { className = '', text = '', attrs = {} } = {}) {
  const element = document.createElement(tagName);
  if (className) element.className = className;
  if (text) element.textContent = text;
  Object.entries(attrs).forEach(([key, value]) => {
    if (value !== null && value !== undefined) element.setAttribute(key, String(value));
  });
  return element;
}

function makeController(overrides = {}) {
  return createOrderSubmitController({
    createElement: createTestElement,
    formatCurrency,
    getCartState,
    getSelectedPaymentValue: () => 'Efectivo',
    readProfileForm: () => ({ deliveryNote: '' }),
    getSelectedSubstitutionPreference: () => 'similar',
    saveProfile: vi.fn(),
    savePreferredPayment: vi.fn(),
    saveSubstitutionPreference: vi.fn(),
    buildWhatsAppPreview: vi.fn(),
    showOrderConfirmationDialog: vi.fn(),
    ...overrides,
  });
}

beforeEach(() => {
  localStorage.clear();
  document.body.innerHTML = `
    <div id="payment-error"></div>
    <div id="order-confirm-summary"></div>
    <input type="radio" name="paymentMethod" value="Efectivo" />
    <dialog id="order-confirm-dialog" aria-hidden="false">
      <div class="order-confirm__surface">
        <p id="order-confirm-error" class="text-danger small mt-2" role="alert" aria-live="assertive"></p>
        <div class="order-confirm__actions"></div>
      </div>
    </dialog>
  `;
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

describe('order-submit buildWhatsAppMessageText', () => {
  it('applies discount as price - discount', () => {
    const controller = makeController();
    const cart = [{ name: 'Aceite', price: 2000, discount: 500, quantity: 1 }];
    const text = controller.buildWhatsAppMessageText(cart, 1500, 'Efectivo', 'similar', '');
    const eff = (1500).toLocaleString('es-CL');
    const raw = (2000).toLocaleString('es-CL');
    expect(text).toContain(`$${eff}`);
    expect(text).not.toContain(`$${raw} =`);
  });

  it('clamps effective price to $0 when discount equals price', () => {
    const controller = makeController();
    const cart = [{ name: 'Pan', price: 1000, discount: 1000, quantity: 1 }];
    const text = controller.buildWhatsAppMessageText(cart, 0, 'Efectivo', 'similar', '');
    expect(text).toContain('$0');
    expect(text).toContain('1 × $0 = $0');
  });

  it('clamps effective price to $0 when discount exceeds price', () => {
    const controller = makeController();
    const cart = [{ name: 'Leche', price: 1000, discount: 1500, quantity: 2 }];
    const text = controller.buildWhatsAppMessageText(cart, 0, 'Efectivo', 'similar', '');
    expect(text).toContain('$0');
  });

  it('calculates qty * effectivePrice subtotal with es-CL formatting', () => {
    const controller = makeController();
    const cart = [{ name: 'Café', price: 1500, discount: 300, quantity: 2 }];
    // effective 1200 *2 =2400
    const text = controller.buildWhatsAppMessageText(cart, 2400, 'Efectivo', 'similar', '');
    const pricePart = (1200).toLocaleString('es-CL');
    const subtotalPart = (2400).toLocaleString('es-CL');
    expect(text).toContain(`2 × $${pricePart} = $${subtotalPart}`);
  });

  it('includes delivery note when present', () => {
    const controller = makeController();
    const cart = [{ name: 'Azúcar', price: 1000, quantity: 1 }];
    const text = controller.buildWhatsAppMessageText(cart, 1000, 'Efectivo', 'similar', 'Puerta 3');
    expect(text).toContain('Nota:');
    expect(text).toContain('Puerta 3');
  });

  it('omits note line when deliveryNote is empty', () => {
    const controller = makeController();
    const cart = [{ name: 'Azúcar', price: 1000, quantity: 1 }];
    const text = controller.buildWhatsAppMessageText(cart, 1000, 'Efectivo', 'similar', '');
    expect(text).not.toContain('Nota:');
  });

  it('omits note line when deliveryNote is falsy', () => {
    const controller = makeController();
    const cart = [{ name: 'Azúcar', price: 1000, quantity: 1 }];
    const text = controller.buildWhatsAppMessageText(cart, 1000, 'Efectivo', 'similar', undefined);
    expect(text).not.toContain('Nota:');
  });

  it('marks only the lines reported as unavailable', () => {
    const controller = makeController();
    const marker = '   ⚠️ Sin stock en el catálogo';
    const cart = [
      { id: 'a', name: 'Aceite', price: 1000, quantity: 1 },
      { id: 'b', name: 'Pan', price: 2000, quantity: 2 },
    ];

    const plain = controller.buildWhatsAppMessageText(cart, 5000, 'Efectivo', 'similar', '');
    expect(plain).not.toContain(marker);

    const text = controller.buildWhatsAppMessageText(
      cart,
      5000,
      'Efectivo',
      'similar',
      '',
      new Set(['b'])
    );
    expect(text.split(marker)).toHaveLength(2);
    const aBlock = text.slice(text.indexOf('*Aceite*'), text.indexOf('*Pan*'));
    const bBlock = text.slice(text.indexOf('*Pan*'));
    expect(aBlock).not.toContain(marker);
    expect(bBlock).toContain(marker);
  });
});

describe('order-submit submitCartOrder', () => {
  it('shows error and does not capture pending order when no payment selected', () => {
    const controller = makeController({
      getSelectedPaymentValue: () => '',
    });
    const cart = [{ id: 'p1', name: 'Pan', price: 1000, quantity: 1 }];
    controller.submitCartOrder(cart);
    const errEl = document.getElementById('payment-error');
    expect(errEl.textContent).toBe('Selecciona un método de pago antes de enviar el pedido.');
    expect(controller.takePendingOrder()).toBeNull();
  });

  it('captures pending order with payment and uses effective total', () => {
    const saveProfile = vi.fn();
    const savePreferredPayment = vi.fn();
    const saveSubstitutionPreference = vi.fn();
    const buildWhatsAppPreview = vi.fn();
    const showOrderConfirmationDialog = vi.fn();
    const getSelectedPaymentValue = () => 'Transferencia';
    const readProfileForm = () => ({ name: 'Ana', deliveryNote: 'Timbre 2' });
    const getSelectedSubstitutionPreference = () => 'exacto';

    const controller = makeController({
      getSelectedPaymentValue,
      readProfileForm,
      getSelectedSubstitutionPreference,
      saveProfile,
      savePreferredPayment,
      saveSubstitutionPreference,
      buildWhatsAppPreview,
      showOrderConfirmationDialog,
    });

    const cart = [{ id: 'p1', name: 'Aceite', price: 2000, discount: 500, quantity: 2 }];
    // Fixture total computed with the PRODUCTION cart math (no local doubles).
    const expectedTotal = getCartState(cart).totalAmount;
    expect(expectedTotal).toBe(3000);
    controller.submitCartOrder(cart);
    const pending = controller.takePendingOrder();
    expect(pending).not.toBeNull();
    expect(pending.selectedPayment).toBe('Transferencia');
    expect(pending.totalAmount).toBe(expectedTotal);
    expect(pending.message).toContain((1500).toLocaleString('es-CL'));
    expect(pending.message).toContain((3000).toLocaleString('es-CL'));
    expect(saveProfile).toHaveBeenCalledWith({ name: 'Ana', deliveryNote: 'Timbre 2' });
    expect(savePreferredPayment).toHaveBeenCalledWith('Transferencia');
    expect(saveSubstitutionPreference).toHaveBeenCalledWith('exacto');
    // Plan 231: the preview is wired to the production cart math. Pin the
    // exact positional call the composition root makes and prove the message
    // those arguments render carries the fixture total (a wrong or truncated
    // total cannot pass any more).
    expect(buildWhatsAppPreview).toHaveBeenCalledTimes(1);
    const previewArgs = buildWhatsAppPreview.mock.calls[0];
    // Plan 282 adds the optional unavailable-id Set as the last argument.
    expect(previewArgs).toEqual([
      cart,
      expectedTotal,
      'Transferencia',
      'exacto',
      'Timbre 2',
      new Set(),
    ]);
    const previewMessage = controller.buildWhatsAppMessageText(...previewArgs);
    expect(previewMessage).toContain(`*Total:* $${expectedTotal.toLocaleString('es-CL')}`);
    expect(document.getElementById('order-confirm-summary').textContent).toContain(
      formatCurrency(expectedTotal)
    );
    expect(showOrderConfirmationDialog).toHaveBeenCalled();
    expect(controller.takePendingOrder()).toBeNull();
  });

  it('does nothing for empty cart', () => {
    const controller = makeController();
    controller.submitCartOrder([]);
    expect(controller.takePendingOrder()).toBeNull();
    const errEl = document.getElementById('payment-error');
    expect(errEl.textContent).toBe('');
  });

  it('tolerates missing payment error slot and payment inputs', () => {
    document.body.innerHTML = '';
    const validController = makeController({ getSelectedPaymentValue: () => 'Efectivo' });
    expect(() =>
      validController.submitCartOrder([{ id: 'p1', name: 'Pan', price: 1000, quantity: 1 }])
    ).not.toThrow();
    expect(validController.takePendingOrder()).not.toBeNull();

    const noPaymentController = makeController({ getSelectedPaymentValue: () => '' });
    expect(() =>
      noPaymentController.submitCartOrder([{ id: 'p1', name: 'Pan', price: 1000, quantity: 1 }])
    ).not.toThrow();
    expect(noPaymentController.takePendingOrder()).toBeNull();
  });
});

describe('order-submit confirm summary kill-cases (plan 193)', () => {
  it('clamps over-discounted rows to $0 instead of negative (Math.max, not min)', () => {
    const controller = makeController();
    const cart = [{ name: 'Leche', price: 1000, discount: 1500, quantity: 1 }];
    controller.buildOrderConfirmSummary(cart, 0, 'Efectivo', 'similar', '');
    const summary = document.getElementById('order-confirm-summary');
    expect(summary.textContent).toContain('1 × $0');
    expect(summary.textContent).not.toMatch(/\$-\d/);
  });

  it('returns silently when the summary container is absent', () => {
    const controller = makeController();
    document.getElementById('order-confirm-summary')?.remove();
    const cart = [{ name: 'Leche', price: 1000, discount: 0, quantity: 1 }];
    expect(() =>
      controller.buildOrderConfirmSummary(cart, 1000, 'Efectivo', 'similar', '')
    ).not.toThrow();
  });

  it('omits the Nota line when no delivery note is given', () => {
    const controller = makeController();
    const cart = [{ name: 'Azúcar', price: 1000, quantity: 1 }];
    controller.buildOrderConfirmSummary(cart, 1000, 'Efectivo', 'similar', '');
    const summary = document.getElementById('order-confirm-summary');
    expect(summary.textContent).not.toContain('Nota:');
  });

  it('clears a stale payment error on successful submit', () => {
    const controller = makeController();
    const errEl = document.getElementById('payment-error');
    errEl.textContent = 'stale error';
    controller.submitCartOrder([{ name: 'Aceite', price: 2000, discount: 0, quantity: 1 }]);
    expect(errEl.textContent).toBe('');
  });

  it('appends · Sin stock to the reported summary line only', () => {
    const controller = makeController();
    const cart = [
      { id: 'a', name: 'Aceite', price: 1000, quantity: 1 },
      { id: 'b', name: 'Pan', price: 2000, quantity: 1 },
    ];
    controller.buildOrderConfirmSummary(cart, 3000, 'Efectivo', 'similar', '', new Set(['b']));
    const summary = document.getElementById('order-confirm-summary');
    expect(summary.textContent.match(/Sin stock/g)).toHaveLength(1);
    expect(summary.textContent).toContain(`${formatCurrency(2000)} · Sin stock`);
    expect(summary.textContent).toContain(formatCurrency(1000));
  });

  it('renders the full summary DOM contract with qty > 1, exact labels and stale cleanup', () => {
    const controller = makeController();
    const summary = document.getElementById('order-confirm-summary');
    const stale = document.createElement('div');
    stale.id = 'stale-summary';
    summary.appendChild(stale);

    const cart = [
      { id: 'a', name: 'Aceite', price: 2000, discount: 500, quantity: 2 },
      { id: 'b', name: 'Pan', price: 1200, discount: 0, quantity: 1 },
    ];
    controller.buildOrderConfirmSummary(
      cart,
      4100,
      'Transferencia',
      'similar',
      'Depto 302',
      new Set(['b'])
    );

    expect(summary.querySelector('#stale-summary')).toBeNull();
    const rows = summary.querySelectorAll('.order-confirm__summary-row');
    expect(rows).toHaveLength(2);
    const first = rows[0];
    expect(first.querySelector('.order-confirm__summary-item')).not.toBeNull();
    expect(first.querySelector('.order-confirm__summary-item-name').textContent).toBe('Aceite');
    expect(first.querySelector('.order-confirm__summary-item-meta').textContent).toBe(
      `2 × ${formatCurrency(1500)}`
    );
    expect(first.querySelector('.order-confirm__summary-item-total').textContent).toBe(
      formatCurrency(3000)
    );
    expect(rows[1].querySelector('.order-confirm__summary-item-meta').textContent).toBe(
      `1 × ${formatCurrency(1200)} · Sin stock`
    );
    expect(rows[1].querySelector('.order-confirm__summary-item-total').textContent).toBe(
      formatCurrency(1200)
    );

    const totalRow = summary.querySelector('.order-confirm__summary-total-row');
    expect(totalRow).not.toBeNull();
    expect(totalRow.children).toHaveLength(2);
    expect(totalRow.children[0].textContent).toBe('Total');
    expect(totalRow.querySelector('.order-confirm__summary-total-amount').textContent).toBe(
      formatCurrency(4100)
    );

    const meta = summary.querySelector('.order-confirm__summary-meta');
    const metaLines = Array.from(meta.children).map((line) => line.textContent);
    expect(metaLines).toEqual(['Pago: Transferencia', 'Nota: “Depto 302”', 'Stock: similar']);
    expect(meta.children[0].querySelector('strong').textContent).toBe('Pago: ');
    expect(meta.children[1].querySelector('strong').textContent).toBe('Nota: ');
  });

  it('renders only Pago and Stock meta lines when there is no delivery note', () => {
    const controller = makeController();
    controller.buildOrderConfirmSummary(
      [{ id: 'a', name: 'Aceite', price: 1000, quantity: 1 }],
      1000,
      'Efectivo',
      'exacto',
      ''
    );
    const meta = document.querySelector('#order-confirm-summary .order-confirm__summary-meta');
    expect(Array.from(meta.children).map((line) => line.textContent)).toEqual([
      'Pago: Efectivo',
      'Stock: exacto',
    ]);
  });
});

describe('order-submit WhatsApp golden message (plan 293)', () => {
  const cart = [
    { id: 'aceite', name: 'Aceite Maravilla 900 mL', price: 3600, discount: 0, quantity: 2 },
    { id: 'leche', name: 'Leche', price: 1200, discount: 300, quantity: 1 },
  ];

  test('builds the full WhatsApp message with literal strings', () => {
    const controller = makeController();
    const text = controller.buildWhatsAppMessageText(
      cart,
      8100,
      'Efectivo',
      'Sustituir por similar',
      'Depto 302'
    );

    expect(text).toBe(
      [
        '🛒 *Nuevo Pedido - El Rincón de Ébano*',
        '',
        '*Aceite Maravilla 900 mL*',
        '   2 × $3.600 = $7.200',
        '',
        '*Leche*',
        '   1 × $900 = $900',
        '',
        '_ _ _ _ _ _ _ _ _ _ _ _ _ _ _',
        '',
        '*Total:* $8.100',
        '*Pago:* Efectivo',
        '*Stock:* Sustituir por similar',
        '📝 *Nota:* Depto 302',
      ].join('\n')
    );
  });

  test('places the unavailable marker on the exact line', () => {
    const controller = makeController();
    const text = controller.buildWhatsAppMessageText(
      cart,
      8100,
      'Efectivo',
      'Sustituir por similar',
      'Depto 302',
      new Set(['leche'])
    );

    expect(text).toBe(
      [
        '🛒 *Nuevo Pedido - El Rincón de Ébano*',
        '',
        '*Aceite Maravilla 900 mL*',
        '   2 × $3.600 = $7.200',
        '',
        '*Leche*',
        '   1 × $900 = $900',
        '   ⚠️ Sin stock en el catálogo',
        '',
        '_ _ _ _ _ _ _ _ _ _ _ _ _ _ _',
        '',
        '*Total:* $8.100',
        '*Pago:* Efectivo',
        '*Stock:* Sustituir por similar',
        '📝 *Nota:* Depto 302',
      ].join('\n')
    );
  });
});
describe('executeOrderSendFlow — order truthfulness (plan 299)', () => {
  function makeErrorElement() {
    return document.getElementById('order-confirm-error');
  }

  function makeStorageEngine() {
    const read = (key, fallback) => {
      const raw = localStorage.getItem(key);
      if (raw === null) return fallback;
      try {
        return JSON.parse(raw);
      } catch {
        return fallback;
      }
    };
    const save = (key, value) => localStorage.setItem(key, JSON.stringify(value));
    return createPersonalizationEngine({
      loadLastOrder: () => read('astro-poc-last-order', null),
      saveLastOrder: (value) => save('astro-poc-last-order', value),
      loadRecentOrders: () => read('astro-poc-recent-orders', []),
      saveRecentOrders: (value) => save('astro-poc-recent-orders', value),
      loadProductSignals: () => read('astro-poc-product-signals', {}),
      saveProductSignals: (value) => save('astro-poc-product-signals', value),
      parseNumber: (value, fallback) => {
        const n = Number(value);
        return Number.isFinite(n) ? n : fallback;
      },
      getVisibleProductIds: () => ['p1'],
      resolveProductById: () => ({ id: 'p1', name: 'Aceite', category: 'x', price: 1000 }),
      maxPersonalizedItems: 4,
    });
  }

  const PENDING = {
    message: 'Pedido de prueba',
    cart: [{ id: 'p1', name: 'Aceite', category: 'x', price: 1000, discount: 0, quantity: 2 }],
    selectedPayment: 'Efectivo',
    profile: { deliveryNote: '' },
    substitutionPreference: 'similar',
  };

  it('blocked popup: no recordOrder/persistencia/cierre/toast, error inline visible', () => {
    const engine = makeStorageEngine();
    localStorage.setItem(
      'astro-poc-product-signals',
      JSON.stringify({ p1: { addedCount: 2, orderedCount: 0 } })
    );
    const recordOrder = vi.fn((...args) => engine.recordOrder(...args));
    const afterOrderRecorded = vi.fn();
    const trackAnalytics = vi.fn();
    const closeDialog = vi.fn();
    const showToast = vi.fn();
    vi.stubGlobal(
      'open',
      vi.fn(() => null)
    );

    const result = executeOrderSendFlow(PENDING, {
      whatsappNumber: '56900000000',
      recordOrder,
      afterOrderRecorded,
      trackAnalytics,
      closeDialog,
      showToast,
    });

    expect(result).toBe(false);
    expect(recordOrder).not.toHaveBeenCalled();
    expect(afterOrderRecorded).not.toHaveBeenCalled();
    expect(trackAnalytics).not.toHaveBeenCalled();
    expect(closeDialog).not.toHaveBeenCalled();
    expect(showToast).not.toHaveBeenCalled();
    expect(localStorage.getItem('astro-poc-last-order')).toBeNull();
    const signals = JSON.parse(localStorage.getItem('astro-poc-product-signals'));
    expect(signals.p1.orderedCount).toBe(0);
    const errorEl = makeErrorElement();
    expect(errorEl.textContent).toMatch(/No se pudo abrir WhatsApp/);
    expect(errorEl.getAttribute('role')).toBe('alert');
  });

  it('open success: records order, closes dialog, shows toast and severs opener', () => {
    const engine = makeStorageEngine();
    const recordOrder = vi.fn((...args) => engine.recordOrder(...args));
    const afterOrderRecorded = vi.fn();
    const trackAnalytics = vi.fn();
    const closeDialog = vi.fn();
    const showToast = vi.fn();
    const handle = { opener: {} };
    const openSpy = vi.fn(() => handle);
    vi.stubGlobal('open', openSpy);

    const result = executeOrderSendFlow(
      { ...PENDING, message: 'Total $2.000' },
      {
        whatsappNumber: '56900000000',
        recordOrder,
        afterOrderRecorded,
        trackAnalytics,
        closeDialog,
        showToast,
      }
    );

    expect(result).toBe(true);
    expect(openSpy).toHaveBeenCalledTimes(1);
    expect(openSpy.mock.calls[0][0]).toContain('https://wa.me/56900000000?text=');
    expect(handle.opener).toBeNull();
    expect(recordOrder).toHaveBeenCalledWith(PENDING.cart, PENDING.profile, 'Efectivo', 'similar');
    expect(afterOrderRecorded).toHaveBeenCalledTimes(1);
    expect(trackAnalytics).toHaveBeenCalledWith(PENDING.cart, 'Efectivo');
    expect(closeDialog).toHaveBeenCalledTimes(1);
    expect(showToast).toHaveBeenCalledTimes(1);
    expect(makeErrorElement().textContent).toBe('');
    const lastOrder = JSON.parse(localStorage.getItem('astro-poc-last-order'));
    expect(lastOrder.items[0].id).toBe('p1');
    const signals = JSON.parse(localStorage.getItem('astro-poc-product-signals'));
    expect(signals.p1.orderedCount).toBe(1);
  });

  it('null pending is a no-op and never opens WhatsApp', () => {
    const openSpy = vi.fn();
    vi.stubGlobal('open', openSpy);
    const result = executeOrderSendFlow(null, { whatsappNumber: '569' });
    expect(result).toBe(false);
    expect(openSpy).not.toHaveBeenCalled();
  });

  it('creates the inline error element before the actions when absent', () => {
    document.getElementById('order-confirm-error')?.remove();
    vi.stubGlobal(
      'open',
      vi.fn(() => null)
    );
    const result = executeOrderSendFlow(PENDING, { whatsappNumber: '569' });
    expect(result).toBe(false);
    const errorEl = document.getElementById('order-confirm-error');
    expect(errorEl).not.toBeNull();
    expect(errorEl.className).toBe('text-danger small mt-2');
    expect(errorEl.getAttribute('role')).toBe('alert');
    expect(errorEl.getAttribute('aria-live')).toBe('assertive');
    expect(errorEl.textContent).toMatch(/No se pudo abrir WhatsApp/);
    const surface = document.querySelector('#order-confirm-dialog .order-confirm__surface');
    const actions = surface.querySelector('.order-confirm__actions');
    expect(errorEl.parentElement).toBe(surface);
    expect(errorEl.nextElementSibling).toBe(actions);
  });

  it('does not throw when there is no error slot or dialog surface', () => {
    document.body.innerHTML = '<div id="payment-error"></div>';
    vi.stubGlobal(
      'open',
      vi.fn(() => null)
    );
    expect(() => executeOrderSendFlow(PENDING, { whatsappNumber: '569' })).not.toThrow();
    expect(executeOrderSendFlow(PENDING, { whatsappNumber: '569' })).toBe(false);
  });

  it('appends the inline error to the surface when actions are nested below it', () => {
    document.getElementById('order-confirm-error')?.remove();
    const surface = document.querySelector('#order-confirm-dialog .order-confirm__surface');
    const actions = surface.querySelector('.order-confirm__actions');
    const wrapper = document.createElement('div');
    surface.appendChild(wrapper);
    wrapper.appendChild(actions);
    vi.stubGlobal(
      'open',
      vi.fn(() => null)
    );

    expect(() => executeOrderSendFlow(PENDING, { whatsappNumber: '569' })).not.toThrow();
    const errorEl = document.getElementById('order-confirm-error');
    expect(errorEl.parentElement).toBe(surface);
    expect(surface.lastElementChild).toBe(errorEl);
    expect(actions.parentElement).toBe(wrapper);
  });

  it('open success works without optional callbacks, clears stale error and uses _blank', () => {
    const handle = { opener: {} };
    const openSpy = vi.fn(() => handle);
    vi.stubGlobal('open', openSpy);
    const errorEl = document.getElementById('order-confirm-error');
    errorEl.textContent = 'stale handoff error';
    const afterOrderRecorded = vi.fn();
    const minimalPending = { ...PENDING, message: 'Total $2.000' };

    const result = executeOrderSendFlow(minimalPending, {
      whatsappNumber: '56900000000',
      afterOrderRecorded,
    });

    expect(result).toBe(true);
    expect(errorEl.textContent).toBe('');
    expect(openSpy).toHaveBeenCalledWith(
      `https://wa.me/56900000000?text=${encodeURIComponent('Total $2.000')}`,
      '_blank'
    );
    expect(handle.opener).toBeNull();
    expect(afterOrderRecorded).toHaveBeenCalledWith({
      cart: minimalPending.cart,
      profile: minimalPending.profile,
      selectedPayment: minimalPending.selectedPayment,
      substitutionPreference: minimalPending.substitutionPreference,
      message: minimalPending.message,
    });

    const noCallbacks = executeOrderSendFlow(minimalPending, { whatsappNumber: '56900000000' });
    expect(noCallbacks).toBe(true);
  });
});

describe('order-submit pending order restore (plan 299)', () => {
  it('restorePendingOrder makes a blocked send retryable', () => {
    const controller = makeController();
    const cart = [{ id: 'p1', name: 'Pan', price: 1000, quantity: 1 }];
    controller.submitCartOrder(cart);
    const pending = controller.takePendingOrder();
    expect(pending).not.toBeNull();
    expect(controller.takePendingOrder()).toBeNull();
    controller.restorePendingOrder(pending);
    expect(controller.takePendingOrder()).toEqual(pending);
  });

  it('ignores falsy pending values on restore', () => {
    const controller = makeController();
    controller.restorePendingOrder(undefined);
    expect(controller.takePendingOrder()).toBeNull();
    controller.restorePendingOrder(null);
    expect(controller.takePendingOrder()).toBeNull();
  });
});
