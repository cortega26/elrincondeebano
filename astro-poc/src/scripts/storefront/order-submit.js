// Plan 116 (chunk 2): order submission extracted from the storefront.js
// monolith — the WhatsApp message builder, the confirmation summary and the
// submit flow, with the pending-order state kept inside the controller.
// Factory with injected dependencies (createCatalogViewController pattern);
// storefront.js remains the composition root.
import { effectivePrice } from '../../lib/formatting.js';

export function createOrderSubmitController({
  createElement,
  formatCurrency,
  getCartState,
  getSelectedPaymentValue,
  readProfileForm,
  getSelectedSubstitutionPreference,
  saveProfile,
  savePreferredPayment,
  saveSubstitutionPreference,
  buildWhatsAppPreview,
  showOrderConfirmationDialog,
} = {}) {
  let pendingOrderData = null;

  // Plan 282: lines whose catalog entry is out of stock (or missing) are
  // reported by applyCartPriceIndex. Accept a Set or an array; omit the
  // argument to keep the pre-plan-282 output unchanged.
  function toUnavailableSet(unavailableIds) {
    if (unavailableIds instanceof Set) {
      return unavailableIds;
    }
    return new Set(Array.isArray(unavailableIds) ? unavailableIds : []);
  }

  function buildWhatsAppMessageText(
    cart,
    totalAmount,
    selectedPayment,
    substitutionPreference,
    deliveryNote,
    unavailableIds
  ) {
    const unavailable = toUnavailableSet(unavailableIds);
    const lines = [];
    lines.push('🛒 *Nuevo Pedido - El Rincón de Ébano*');
    lines.push('');

    cart.forEach((item) => {
      const unitPrice = effectivePrice(item.price, item.discount);
      const subtotal = unitPrice * item.quantity;
      lines.push(`*${item.name}*`);
      lines.push(
        `   ${item.quantity} × $${unitPrice.toLocaleString('es-CL')} = $${subtotal.toLocaleString('es-CL')}`
      );
      if (unavailable.has(item.id)) {
        lines.push('   ⚠️ Sin stock en el catálogo');
      }
      lines.push('');
    });

    lines.push('_ _ _ _ _ _ _ _ _ _ _ _ _ _ _');
    lines.push('');
    lines.push(`*Total:* $${totalAmount.toLocaleString('es-CL')}`);
    lines.push(`*Pago:* ${selectedPayment}`);
    lines.push(`*Stock:* ${substitutionPreference}`);
    if (deliveryNote) {
      lines.push(`📝 *Nota:* ${deliveryNote}`);
    }

    return lines.join('\n');
  }

  function buildOrderConfirmSummary(
    cart,
    totalAmount,
    selectedPayment,
    substitutionPreference,
    deliveryNote,
    unavailableIds
  ) {
    const container = document.getElementById('order-confirm-summary');
    if (!container) {
      return;
    }

    const unavailable = toUnavailableSet(unavailableIds);
    container.replaceChildren();

    cart.forEach((item) => {
      const unitPrice = effectivePrice(item.price, item.discount);
      const subtotal = unitPrice * item.quantity;
      const row = createElement('div', { className: 'order-confirm__summary-row' });
      const info = createElement('div', { className: 'order-confirm__summary-item' });
      info.appendChild(
        createElement('div', { className: 'order-confirm__summary-item-name', text: item.name })
      );
      info.appendChild(
        createElement('div', {
          className: 'order-confirm__summary-item-meta',
          text: `${item.quantity} × ${formatCurrency(unitPrice)}${unavailable.has(item.id) ? ' · Sin stock' : ''}`,
        })
      );
      const total = createElement('span', {
        className: 'order-confirm__summary-item-total',
        text: formatCurrency(subtotal),
      });
      row.appendChild(info);
      row.appendChild(total);
      container.appendChild(row);
    });

    const totalRow = createElement('div', { className: 'order-confirm__summary-total-row' });
    totalRow.appendChild(createElement('span', { text: 'Total' }));
    totalRow.appendChild(
      createElement('span', {
        className: 'order-confirm__summary-total-amount',
        text: formatCurrency(totalAmount),
      })
    );
    container.appendChild(totalRow);

    const metaDiv = createElement('div', { className: 'order-confirm__summary-meta' });
    const addMetaLine = (label, value) => {
      const line = document.createElement('div');
      const strong = document.createElement('strong');
      strong.textContent = label;
      line.appendChild(strong);
      line.appendChild(document.createTextNode(value));
      metaDiv.appendChild(line);
    };
    addMetaLine('Pago: ', selectedPayment);
    if (deliveryNote) {
      addMetaLine('Nota: ', `“${deliveryNote}”`);
    }
    addMetaLine('Stock: ', substitutionPreference);
    container.appendChild(metaDiv);
  }

  function submitCartOrder(cart, { unavailableIds = [] } = {}) {
    if (!Array.isArray(cart) || cart.length === 0) {
      return;
    }
    const unavailable = toUnavailableSet(unavailableIds);

    const paymentError = document.getElementById('payment-error');
    if (paymentError) {
      paymentError.textContent = '';
    }
    const selectedPayment = getSelectedPaymentValue();
    if (!selectedPayment) {
      if (paymentError) {
        paymentError.textContent = 'Selecciona un método de pago antes de enviar el pedido.';
      }
      const firstPayment = document.querySelector('input[name="paymentMethod"]');
      firstPayment?.focus();
      return;
    }

    const { totalAmount } = getCartState(cart);
    const profile = readProfileForm();
    const substitutionPreference = getSelectedSubstitutionPreference();

    saveProfile(profile);
    savePreferredPayment(selectedPayment);
    saveSubstitutionPreference(substitutionPreference);

    const message = buildWhatsAppMessageText(
      cart,
      totalAmount,
      selectedPayment,
      substitutionPreference,
      profile.deliveryNote,
      unavailable
    );

    pendingOrderData = {
      message,
      cart,
      totalAmount,
      selectedPayment,
      profile,
      substitutionPreference,
    };

    buildOrderConfirmSummary(
      cart,
      totalAmount,
      selectedPayment,
      substitutionPreference,
      profile.deliveryNote,
      unavailable
    );
    buildWhatsAppPreview(
      cart,
      totalAmount,
      selectedPayment,
      substitutionPreference,
      profile.deliveryNote,
      unavailable
    );
    showOrderConfirmationDialog();
  }

  function takePendingOrder() {
    const pending = pendingOrderData;
    pendingOrderData = null;
    return pending;
  }

  function restorePendingOrder(pending) {
    if (pending) {
      pendingOrderData = pending;
    }
  }

  return {
    submitCartOrder,
    buildOrderConfirmSummary,
    buildWhatsAppMessageText,
    takePendingOrder,
    restorePendingOrder,
  };
}

const ORDER_HANDOFF_ERROR =
  'No se pudo abrir WhatsApp. Permite las ventanas emergentes para este sitio y vuelve a intentarlo.';

function ensureOrderConfirmErrorElement() {
  const existing = document.getElementById('order-confirm-error');
  if (existing) {
    return existing;
  }
  const surface = document.querySelector('#order-confirm-dialog .order-confirm__surface');
  if (!surface) {
    return null;
  }
  const errorElement = document.createElement('p');
  errorElement.id = 'order-confirm-error';
  errorElement.className = 'text-danger small mt-2';
  errorElement.setAttribute('role', 'alert');
  errorElement.setAttribute('aria-live', 'assertive');
  const actions = surface.querySelector('.order-confirm__actions');
  if (actions && actions.parentNode === surface) {
    surface.insertBefore(errorElement, actions);
  } else {
    surface.appendChild(errorElement);
  }
  return errorElement;
}

// Plan 299: the order is recorded, analytics fired, dialog closed and success
// toast shown ONLY after `window.open` returns a handle (handoff confirmed).
// The call stays synchronous inside the click handler so popup blockers keep
// honoring the user gesture. A blocked popup leaves the dialog open with an
// inline error so the pending order can be retried.
export function executeOrderSendFlow(
  pending,
  {
    recordOrder,
    afterOrderRecorded,
    trackAnalytics,
    closeDialog,
    showToast,
    whatsappNumber = '',
  } = {}
) {
  if (!pending) {
    return false;
  }
  const errorElement = ensureOrderConfirmErrorElement();
  if (errorElement) {
    errorElement.textContent = '';
  }

  const { message, cart, selectedPayment, profile, substitutionPreference } = pending;
  const encodedMessage = encodeURIComponent(message);
  let waWindow;
  try {
    // Do not pass the `noopener` feature here: per spec window.open() returns
    // null when it is used even on success, which would make every real
    // handoff look blocked. We sever `opener` right after opening instead.
    waWindow = globalThis.open(`https://wa.me/${whatsappNumber}?text=${encodedMessage}`, '_blank');
    if (waWindow && typeof waWindow === 'object') {
      try {
        waWindow.opener = null;
      } catch {
        // Cross-origin or stubbed handle: noopener is best-effort here.
      }
    }
  } catch {
    waWindow = null;
  }

  if (!waWindow) {
    if (errorElement) {
      errorElement.textContent = ORDER_HANDOFF_ERROR;
    }
    return false;
  }

  recordOrder?.(cart, profile, selectedPayment, substitutionPreference);
  afterOrderRecorded?.({ cart, profile, selectedPayment, substitutionPreference, message });
  trackAnalytics?.(cart, selectedPayment);
  closeDialog?.();
  showToast?.();
  return true;
}
