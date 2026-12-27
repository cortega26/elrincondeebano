import { useEffect, useMemo, useState } from 'react';
import type {
  PricingAuditResponse,
  PricingDocumentResponse,
  PricingOffersResponse,
  PricingSettingsUpdateInput,
} from '../../api/pricing.ts';
import { minimumFloor } from '../../../shared/pricing-math.ts';
import { Feedback } from '../components/Feedback.tsx';
import { formatClp } from './pricingView.ts';

export interface SettingsPanelProps {
  doc: PricingDocumentResponse;
  audit: PricingAuditResponse | null;
  offers: PricingOffersResponse | null;
  busy: boolean;
  onSaveSettings: (input: PricingSettingsUpdateInput) => Promise<boolean>;
  onRevertOffer: (offerId: string) => Promise<boolean>;
  onReconcileOffers: () => Promise<boolean>;
}

interface SettingsDraft {
  minMarkup: string;
  fixedFee: string;
  staleDays: string;
}

function draftFrom(doc: PricingDocumentResponse): SettingsDraft {
  return {
    minMarkup: String(doc.settings.min_markup_percent),
    fixedFee: String(doc.settings.fixed_fee_clp),
    staleDays: String(doc.settings.stale_after_days),
  };
}

function parseDraft(
  draft: SettingsDraft
): { ok: true; value: PricingSettingsUpdateInput } | { ok: false } {
  const minMarkup = Number(draft.minMarkup);
  const fixedFee = Number(draft.fixedFee);
  const staleDays = Number(draft.staleDays);
  if (
    draft.minMarkup.trim() === '' ||
    draft.fixedFee.trim() === '' ||
    draft.staleDays.trim() === '' ||
    !Number.isFinite(minMarkup) ||
    minMarkup < 0 ||
    minMarkup > 1000 ||
    !Number.isInteger(fixedFee) ||
    fixedFee < 0 ||
    !Number.isInteger(staleDays) ||
    staleDays < 1 ||
    staleDays > 365
  ) {
    return { ok: false };
  }
  return {
    ok: true,
    value: {
      min_markup_percent: minMarkup,
      fixed_fee_clp: fixedFee,
      stale_after_days: staleDays,
    },
  };
}

export function SettingsPanel({
  doc,
  audit,
  offers,
  busy,
  onSaveSettings,
  onRevertOffer,
  onReconcileOffers,
}: SettingsPanelProps): React.ReactElement {
  const [draft, setDraft] = useState<SettingsDraft>(() => draftFrom(doc));
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    setDraft(draftFrom(doc));
  }, [
    doc.rev,
    doc.settings.min_markup_percent,
    doc.settings.fixed_fee_clp,
    doc.settings.stale_after_days,
  ]);

  const productNames = useMemo(
    () => new Map((audit?.items ?? []).map((item) => [item.product_id, item.name])),
    [audit]
  );

  const parsed = parseDraft(draft);
  const previewFloor = parsed.ok
    ? minimumFloor(1000, {
        min_markup_percent: parsed.value.min_markup_percent ?? 20,
        fixed_fee_clp: parsed.value.fixed_fee_clp ?? 500,
      })
    : null;

  const handleSave = async (): Promise<void> => {
    setLocalError(null);
    const result = parseDraft(draft);
    if (!result.ok) {
      setLocalError(
        'Revisa los ajustes: markup 0–1000, cargo fijo entero ≥ 0 y vigencia 1–365 días.'
      );
      return;
    }
    await onSaveSettings(result.value);
  };

  const offerList = offers?.offers ?? [];

  return (
    <div className="pricing-mapping-layout">
      <section className="cm-card" aria-label="Ajustes de precios">
        <div className="cm-card__header">
          <h2>Ajustes de fórmula</h2>
          <span className="pricing-hint">Revisión actual: {doc.rev}</span>
        </div>
        {localError && <Feedback kind="error">{localError}</Feedback>}
        <form
          className="cm-form pricing-form-grid"
          onSubmit={(event) => {
            event.preventDefault();
            void handleSave();
          }}
        >
          <label className="cm-field">
            <span className="cm-field__label">Markup mínimo (%)</span>
            <input
              aria-label="Markup mínimo (%)"
              type="number"
              min={0}
              max={1000}
              step="0.1"
              value={draft.minMarkup}
              onChange={(event) => setDraft({ ...draft, minMarkup: event.currentTarget.value })}
            />
          </label>
          <label className="cm-field">
            <span className="cm-field__label">Cargo fijo (CLP)</span>
            <input
              aria-label="Cargo fijo (CLP)"
              type="number"
              min={0}
              value={draft.fixedFee}
              onChange={(event) => setDraft({ ...draft, fixedFee: event.currentTarget.value })}
            />
          </label>
          <label className="cm-field">
            <span className="cm-field__label">Vigencia de dato (días)</span>
            <input
              aria-label="Vigencia de dato (días)"
              type="number"
              min={1}
              max={365}
              value={draft.staleDays}
              onChange={(event) => setDraft({ ...draft, staleDays: event.currentTarget.value })}
            />
          </label>
          <div className="pricing-hint pricing-form-wide">
            Fórmula: piso = ceil(costo × (1 + markup / 100)) + cargo fijo. Con costo $1.000:{' '}
            <strong>{previewFloor === null ? '—' : formatClp(previewFloor)}</strong>.
          </div>
          <div className="pricing-form-actions">
            <button type="submit" className="btn--primary" disabled={busy}>
              Guardar ajustes
            </button>
          </div>
        </form>
      </section>

      <section className="cm-card" aria-label="Ofertas de catálogo">
        <div className="cm-card__header">
          <h2>Ofertas y outbox</h2>
          <button
            type="button"
            className="btn--sm"
            disabled={busy}
            onClick={() => void onReconcileOffers()}
          >
            Reconciliar ofertas
          </button>
        </div>
        <p className="pricing-hint">
          {offerList.length} oferta(s) registrada(s) · {offers?.outbox.length ?? 0} evento(s) en
          outbox.
        </p>
        {offerList.length === 0 ? (
          <p className="pricing-hint">Sin ofertas aplicadas todavía.</p>
        ) : (
          <div className="cm-table-wrap">
            <table className="cm-table">
              <thead>
                <tr>
                  <th>Oferta</th>
                  <th>Producto</th>
                  <th>Estado</th>
                  <th className="is-num">Descuento</th>
                  <th className="is-num">Anterior</th>
                  <th>Vence</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {offerList.map((offer) => (
                  <tr key={offer.offer_id}>
                    <td className="pricing-product-meta">{offer.offer_id}</td>
                    <td>{productNames.get(offer.product_id) ?? offer.product_id}</td>
                    <td>{offer.status}</td>
                    <td className="is-num">{formatClp(offer.discount)}</td>
                    <td className="is-num">{formatClp(offer.previous_discount)}</td>
                    <td>{offer.expires_at ?? '—'}</td>
                    <td>
                      {(offer.status === 'applied' || offer.status === 'expired') && (
                        <button
                          type="button"
                          className="btn--sm"
                          disabled={busy}
                          onClick={() => void onRevertOffer(offer.offer_id)}
                        >
                          Revertir
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
