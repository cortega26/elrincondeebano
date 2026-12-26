/** @vitest-environment jsdom */
// Plan 309: pin the cart-view DOM/state contract so Stryker survivors in the
// render paths represent real behavior instead of untested markup.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createCartViewController } from '../astro-poc/src/scripts/storefront/cart-view.js';

function createTestElement(tagName, { className = '', text = '', attrs = {} } = {}) {
  const element = document.createElement(tagName);
  if (className) element.className = className;
  if (text) element.textContent = text;
  Object.entries(attrs).forEach(([key, value]) => {
    if (value !== null && value !== undefined) element.setAttribute(key, String(value));
  });
  return element;
}

function formatCurrency(value) {
  const parsed = Number(value);
  const amount = Number.isFinite(parsed) ? parsed : 0;
  return new Intl.NumberFormat('es-CL', {
    style: 'currency',
    currency: 'CLP',
    minimumFractionDigits: 0,
  }).format(amount);
}

function getCartState(cart) {
  const normalized = Array.isArray(cart) ? cart : [];
  let totalItems = 0;
  let totalAmount = 0;
  for (const item of normalized) {
    const qty = Number.isFinite(Number(item.quantity)) ? Number(item.quantity) : 0;
    if (qty <= 0) continue;
    totalItems += qty;
    const price = Number.isFinite(Number(item.price)) ? Number(item.price) : 0;
    const discount = Number.isFinite(Number(item.discount)) ? Number(item.discount) : 0;
    const effective = Math.max(0, price - discount);
    totalAmount += effective * qty;
  }
  return { totalItems, totalAmount };
}

function mountCart(overrides = {}) {
  const container = document.createElement('div');
  container.id = 'cart-items';
  document.body.appendChild(container);
  const totalElement = document.createElement('div');
  totalElement.id = 'cart-total';
  document.body.appendChild(totalElement);
  const triggerTransientClass = vi.fn();
  const syncCheckoutState = vi.fn();
  const syncMobileCartShortcut = vi.fn();
  const controller = createCartViewController({
    container,
    totalElement,
    createElement: createTestElement,
    formatCurrency,
    getCartState,
    triggerTransientClass,
    syncCheckoutState,
    syncMobileCartShortcut,
    shareCart: vi.fn().mockResolvedValue(true),
    isOrderJustSent: () => false,
    ...overrides,
  });
  return {
    container,
    totalElement,
    controller,
    triggerTransientClass,
    syncCheckoutState,
    syncMobileCartShortcut,
  };
}

beforeEach(() => {
  document.body.innerHTML = '';
});

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

describe('cart-view DOM and state contract (plan 309)', () => {
  it('renders the full cart line, quantity controls, remove icon and share row', () => {
    const {
      container,
      totalElement,
      controller,
      triggerTransientClass,
      syncCheckoutState,
      syncMobileCartShortcut,
    } = mountCart();
    const cart = [
      {
        id: 'p1',
        name: 'Café',
        price: 2000,
        discount: 500,
        image: 'assets/images/cafe.webp',
        quantity: 2,
      },
      { id: 'p2', name: 'Pan', price: 1000, discount: 0, image: '', quantity: 1 },
    ];

    controller.renderCart(cart);

    const items = container.querySelectorAll('.cart-item');
    expect(items).toHaveLength(2);
    const line = items[0];
    expect(line.getAttribute('data-id')).toBe('p1');
    expect(container.children[0]).toBe(line);
    expect(container.children[1]).toBe(items[1]);
    expect(container.children[2]).toBe(container.querySelector('.cart-share-row'));

    const thumbWrapper = line.querySelector('.cart-item-thumb.flex-shrink-0');
    expect(thumbWrapper).not.toBeNull();
    const thumb = thumbWrapper.querySelector('img.cart-item-thumb-img');
    expect(thumb).not.toBeNull();
    expect(thumb.getAttribute('src')).toBe('assets/images/cafe.webp');
    expect(thumb.getAttribute('alt')).toBe('Café');
    expect(thumb.getAttribute('loading')).toBe('lazy');
    expect(thumb.getAttribute('decoding')).toBe('async');

    const content = line.querySelector('.cart-item-content.flex-grow-1');
    expect(content).not.toBeNull();
    const title = content.querySelector('.fw-bold.cart-item__title');
    expect(title.textContent).toBe('Café');
    const meta = content.querySelector('.cart-item__meta');
    expect(meta.querySelector('.cart-item__price-line').textContent).toBe(
      `Unitario: ${formatCurrency(1500)}`
    );
    expect(meta.querySelector('.cart-item__subtotal').textContent).toBe(
      `Subtotal: ${formatCurrency(3000)}`
    );

    const actions = content.querySelector('.cart-item__actions');
    expect(actions).not.toBeNull();
    expect(Array.from(content.children)).toEqual([title, meta, actions]);
    expect(Array.from(line.children)).toEqual([thumbWrapper, content]);

    const qtyRow = actions.querySelector('.cart-qty-row');
    expect(qtyRow).not.toBeNull();
    expect(qtyRow.getAttribute('role')).toBe('group');
    expect(qtyRow.getAttribute('aria-label')).toBe('Selección de cantidad');
    const qtyButtons = qtyRow.querySelectorAll('button.quantity-btn.cart-item-qty-btn');
    expect(qtyButtons).toHaveLength(2);
    expect(qtyButtons[0].textContent).toBe('-');
    expect(qtyButtons[1].textContent).toBe('+');
    expect(qtyButtons[0].getAttribute('data-action')).toBe('decrease');
    expect(qtyButtons[1].getAttribute('data-action')).toBe('increase');
    expect(qtyButtons[0].getAttribute('aria-label')).toBe('Disminuir cantidad');
    expect(qtyButtons[1].getAttribute('aria-label')).toBe('Aumentar cantidad');
    for (const button of qtyButtons) {
      expect(button.getAttribute('type')).toBe('button');
      expect(button.getAttribute('data-id')).toBe('p1');
    }
    const quantity = qtyRow.querySelector('.quantity-value.item-quantity');
    expect(quantity.textContent).toBe('2');
    expect(quantity.getAttribute('aria-label')).toBe('Cantidad');
    expect(quantity.getAttribute('aria-live')).toBe('polite');
    expect(quantity.getAttribute('aria-atomic')).toBe('true');
    expect(Array.from(qtyRow.children)).toEqual([qtyButtons[0], quantity, qtyButtons[1]]);

    const removeBtn = actions.querySelector('button.remove-item.cart-item__remove');
    expect(removeBtn).not.toBeNull();
    expect(removeBtn.getAttribute('type')).toBe('button');
    expect(removeBtn.getAttribute('data-id')).toBe('p1');
    expect(removeBtn.getAttribute('aria-label')).toBe('Eliminar Café del carrito');
    expect(removeBtn.innerHTML).toContain('<svg');
    expect(removeBtn.innerHTML).toContain('viewBox="0 0 24 24"');
    expect(removeBtn.innerHTML).toContain('<span aria-hidden="true">Quitar</span>');
    expect(Array.from(actions.children)).toEqual([qtyRow, removeBtn]);

    const shareRow = container.querySelector('.cart-share-row.mt-2');
    expect(shareRow).not.toBeNull();
    const shareBtn = shareRow.querySelector('button.btn.btn-outline-secondary.btn-sm.w-100');
    expect(shareBtn).not.toBeNull();
    expect(shareBtn.textContent).toBe('Compartir carrito');
    expect(shareBtn.getAttribute('type')).toBe('button');
    expect(shareBtn.getAttribute('aria-label')).toBe('Copiar enlace del carrito para compartir');

    expect(totalElement.textContent).toBe(`Total: ${formatCurrency(4000)}`);
    expect(triggerTransientClass).not.toHaveBeenCalled();
    expect(syncCheckoutState).toHaveBeenCalledWith(cart, 4000);
    expect(syncMobileCartShortcut).toHaveBeenCalledWith(cart, 4000);

    triggerTransientClass.mockClear();
    controller.renderCart(cart, { animateTotal: true });
    expect(triggerTransientClass).toHaveBeenCalledWith(totalElement, 'cart-total-bump');
  });

  it('falls back to #cart-items and #cart-total when elements are not injected', () => {
    const container = document.createElement('div');
    container.id = 'cart-items';
    document.body.appendChild(container);
    const totalElement = document.createElement('div');
    totalElement.id = 'cart-total';
    document.body.appendChild(totalElement);
    const controller = createCartViewController({
      createElement: createTestElement,
      formatCurrency,
      getCartState,
      triggerTransientClass: vi.fn(),
      syncCheckoutState: vi.fn(),
      syncMobileCartShortcut: vi.fn(),
      shareCart: vi.fn(),
      isOrderJustSent: () => false,
    });

    controller.renderCart([
      { id: 'p1', name: 'Pan', price: 1000, discount: 0, image: '', quantity: 1 },
    ]);

    expect(container.querySelector('.cart-item[data-id="p1"]')).not.toBeNull();
    expect(totalElement.textContent).toBe(`Total: ${formatCurrency(1000)}`);
  });

  it('clears stale markup and renders the exact empty-state contract', () => {
    const {
      container,
      totalElement,
      controller,
      triggerTransientClass,
      syncCheckoutState,
      syncMobileCartShortcut,
    } = mountCart();
    container.innerHTML = '<div class="stale-entry"></div>';

    controller.renderCart([]);

    expect(container.querySelector('.stale-entry')).toBeNull();
    const empty = container.querySelector('.alert.alert-info.mb-0.cart-empty-message');
    expect(empty).not.toBeNull();
    expect(empty.textContent).toBe(
      'Tu carrito está vacío. Agrega productos antes de realizar el pedido.'
    );
    expect(empty.getAttribute('role')).toBe('status');
    expect(empty.getAttribute('tabindex')).toBe('-1');
    expect(container.querySelector('.cart-share-row')).toBeNull();
    expect(totalElement.textContent).toBe(`Total: ${formatCurrency(0)}`);
    expect(triggerTransientClass).not.toHaveBeenCalled();
    expect(syncCheckoutState).toHaveBeenCalledWith([], 0);
    expect(syncMobileCartShortcut).toHaveBeenCalledWith([], 0);
  });

  it('renders the post-send state with icon, title and body copy', () => {
    const { container, controller } = mountCart({ isOrderJustSent: () => true });

    controller.renderCart([]);

    const wrapper = container.querySelector('.cart-post-send');
    expect(wrapper).not.toBeNull();
    expect(container.children[0]).toBe(wrapper);
    const icon = wrapper.querySelector('.cart-post-send__icon');
    expect(icon.innerHTML).toContain('<svg');
    expect(icon.innerHTML).toContain('viewBox="0 0 24 24"');
    const title = wrapper.querySelector('.cart-post-send__title');
    expect(title.tagName).toBe('H3');
    expect(title.textContent).toBe('¡Pedido enviado!');
    const body = wrapper.querySelector('.cart-post-send__body');
    expect(Array.from(body.querySelectorAll('p')).map((p) => p.textContent)).toEqual([
      'Recibirás una respuesta por WhatsApp para confirmar el horario de entrega dentro del edificio.',
      'Si no recibes respuesta en 30 minutos, escríbenos directamente al mismo chat.',
    ]);
    expect(container.querySelector('.cart-empty-message')).toBeNull();
  });

  it('targeted quantity update keeps DOM nodes, honors totalAmount/animateTotal and syncs state', () => {
    const {
      container,
      totalElement,
      controller,
      triggerTransientClass,
      syncCheckoutState,
      syncMobileCartShortcut,
    } = mountCart();
    const initialCart = [
      { id: 'p1', name: 'Leche', price: 1000, discount: 200, image: '', quantity: 1 },
      { id: 'p2', name: 'Pan', price: 2000, discount: 0, image: '', quantity: 1 },
    ];
    controller.renderCart(initialCart);
    const firstLine = container.querySelector('.cart-item[data-id="p1"]');
    const secondLine = container.querySelector('.cart-item[data-id="p2"]');
    triggerTransientClass.mockClear();
    syncCheckoutState.mockClear();
    syncMobileCartShortcut.mockClear();

    const updatedCart = [{ ...initialCart[0], quantity: 3 }, initialCart[1]];
    controller.renderCart(updatedCart, {
      changedItemId: 'p1',
      animateTotal: true,
      totalAmount: 12345,
    });

    expect(container.querySelector('.cart-item[data-id="p1"]')).toBe(firstLine);
    expect(container.querySelector('.cart-item[data-id="p2"]')).toBe(secondLine);
    expect(firstLine.querySelector('.item-quantity').textContent).toBe('3');
    expect(firstLine.querySelector('.cart-item__subtotal').textContent).toBe(
      `Subtotal: ${formatCurrency(800 * 3)}`
    );
    expect(totalElement.textContent).toBe(`Total: ${formatCurrency(12345)}`);
    expect(triggerTransientClass).toHaveBeenCalledWith(totalElement, 'cart-total-bump');
    expect(syncCheckoutState).toHaveBeenCalledWith(updatedCart, 12345);
    expect(syncMobileCartShortcut).toHaveBeenCalledWith(updatedCart, 12345);
  });

  it('targeted update tolerates missing quantity and subtotal spans', () => {
    const { container, totalElement, controller, triggerTransientClass, syncCheckoutState } =
      mountCart();
    container.innerHTML = '<div class="cart-item" data-id="p1"></div>';
    const cart = [{ id: 'p1', name: 'Leche', price: 1000, discount: 0, image: '', quantity: 2 }];

    expect(() =>
      controller.renderCart(cart, { changedItemId: 'p1', totalAmount: 2000 })
    ).not.toThrow();
    expect(totalElement.textContent).toBe(`Total: ${formatCurrency(2000)}`);
    expect(syncCheckoutState).toHaveBeenCalledWith(cart, 2000);
    expect(triggerTransientClass).not.toHaveBeenCalled();
  });

  it('falls back to a full render when changedItemId has no matching DOM row', () => {
    const { container, controller } = mountCart();
    const p1 = { id: 'p1', name: 'Leche', price: 1000, discount: 0, image: '', quantity: 1 };
    const p3 = { id: 'p3', name: 'Café', price: 2000, discount: 0, image: '', quantity: 1 };
    controller.renderCart([p1]);

    expect(() => controller.renderCart([p1, p3], { changedItemId: 'p3' })).not.toThrow();
    expect(container.querySelector('.cart-item[data-id="p3"]')).not.toBeNull();
  });

  it('falls back to a full render when changedItemId is absent from both cart and DOM', () => {
    const { container, controller } = mountCart();
    const p1 = { id: 'p1', name: 'Leche', price: 1000, discount: 0, image: '', quantity: 1 };
    controller.renderCart([p1]);

    expect(() => controller.renderCart([p1], { changedItemId: 'ghost' })).not.toThrow();
    expect(container.querySelector('.cart-item[data-id="p1"]')).not.toBeNull();
    expect(container.querySelector('.cart-share-row')).not.toBeNull();
  });

  it('targeted removal keeps remaining rows and syncs the recomputed total', () => {
    const {
      container,
      totalElement,
      controller,
      triggerTransientClass,
      syncCheckoutState,
      syncMobileCartShortcut,
    } = mountCart();
    const previousCart = [
      { id: 'p1', name: 'Leche', price: 1000, discount: 0, image: '', quantity: 1 },
      { id: 'p2', name: 'Pan', price: 2000, discount: 0, image: '', quantity: 1 },
    ];
    controller.renderCart(previousCart);
    const remainingLine = container.querySelector('.cart-item[data-id="p2"]');
    const shareRow = container.querySelector('.cart-share-row');
    syncCheckoutState.mockClear();
    syncMobileCartShortcut.mockClear();
    triggerTransientClass.mockClear();

    const nextCart = [previousCart[1]];
    controller.renderCart(nextCart, { changedItemId: 'p1' });

    expect(container.querySelector('.cart-item[data-id="p1"]')).toBeNull();
    expect(container.querySelector('.cart-item[data-id="p2"]')).toBe(remainingLine);
    expect(container.querySelector('.cart-share-row')).toBe(shareRow);
    expect(totalElement.textContent).toBe(`Total: ${formatCurrency(2000)}`);
    expect(syncCheckoutState).toHaveBeenCalledWith(nextCart, 2000);
    expect(syncMobileCartShortcut).toHaveBeenCalledWith(nextCart, 2000);
    expect(triggerTransientClass).not.toHaveBeenCalled();
  });

  it('targeted removal can animate the updated total', () => {
    const { container, totalElement, controller, triggerTransientClass } = mountCart();
    const p1 = { id: 'p1', name: 'Leche', price: 1000, discount: 0, image: '', quantity: 1 };
    const p2 = { id: 'p2', name: 'Pan', price: 2000, discount: 0, image: '', quantity: 1 };
    controller.renderCart([p1, p2]);
    triggerTransientClass.mockClear();

    controller.renderCart([p2], { changedItemId: 'p1', animateTotal: true });

    expect(triggerTransientClass).toHaveBeenCalledWith(totalElement, 'cart-total-bump');
    expect(container.querySelector('.cart-item[data-id="p2"]')).not.toBeNull();
  });

  it('returns without rendering when the total element is not an HTMLElement', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const controller = createCartViewController({
      container,
      totalElement: null,
      createElement: createTestElement,
      formatCurrency,
      getCartState,
      triggerTransientClass: vi.fn(),
      syncCheckoutState: vi.fn(),
      syncMobileCartShortcut: vi.fn(),
      shareCart: vi.fn(),
      isOrderJustSent: () => false,
    });
    const cart = [{ id: 'p1', name: 'Pan', price: 1000, discount: 0, image: '', quantity: 1 }];

    expect(() => controller.renderCart(cart)).not.toThrow();
    expect(container.children).toHaveLength(0);
  });
});
