import { useEffect, useMemo, useState } from 'react';
import type {
  PricingAuditResponse,
  PricingDocumentResponse,
  PricingProductEntry,
  PricingProductInput,
} from '../../api/pricing.ts';
import { Feedback } from '../components/Feedback.tsx';
import { Icon } from '../ui/Icon.tsx';
import { PRICING_STATE_LABELS, PRICING_STATE_TONES, formatClp } from './pricingView.ts';

type CompetitorSource = NonNullable<PricingProductInput['competitor_source']>;
type CostSource = NonNullable<PricingProductInput['cost_source']>;

interface MappingForm {
  productId: string;
  competitorSource: CompetitorSource;
  competitorName: string;
  regularPrice: string;
  promoPrice: string;
  promoEndsAt: string;
  costSource: CostSource;
  manualCost: string;
  landedCost: string;
  packQuantity: string;
  unit: string;
  notes: string;
}

const EMPTY_FORM: MappingForm = {
  productId: '',
  competitorSource: 'manual',
  competitorName: '',
  regularPrice: '',
  promoPrice: '',
  promoEndsAt: '',
  costSource: 'manual',
  manualCost: '',
  landedCost: '',
  packQuantity: '1',
  unit: 'unidad',
  notes: '',
};

export interface MappingPanelProps {
  doc: PricingDocumentResponse;
  audit: PricingAuditResponse | null;
  busy: boolean;
  onSave: (input: PricingProductInput) => Promise<boolean>;
  onUnmap: (productId: string) => Promise<boolean>;
  onImport: (csv: string, replace: boolean) => Promise<boolean>;
  onExport: () => Promise<void>;
}

function parseNullableInt(raw: string): number | null | 'invalid' {
  const trimmed = raw.trim();
  if (trimmed === '') return null;
  const value = Number(trimmed);
  return Number.isInteger(value) && value >= 0 ? value : 'invalid';
}

function formFromEntry(entry: PricingProductEntry): MappingForm {
  return {
    productId: entry.product_id,
    competitorSource: entry.competitor_source,
    competitorName: entry.competitor_name ?? '',
    regularPrice: entry.competitor_regular_price?.toString() ?? '',
    promoPrice: entry.competitor_promo_price?.toString() ?? '',
    promoEndsAt: entry.promo_ends_at ?? '',
    costSource: entry.cost_source,
    manualCost: entry.manual_cost?.toString() ?? '',
    landedCost: entry.landed_cost?.toString() ?? '',
    packQuantity: String(entry.pack_quantity),
    unit: entry.unit,
    notes: entry.notes ?? '',
  };
}

function buildInput(form: MappingForm): PricingProductInput | null {
  const regularPrice = parseNullableInt(form.regularPrice);
  const promoPrice = parseNullableInt(form.promoPrice);
  const manualCost = parseNullableInt(form.manualCost);
  const landedCost = parseNullableInt(form.landedCost);
  const packRaw = form.packQuantity.trim();
  const packQuantity = packRaw === '' ? 1 : Number(packRaw);
  const values = [regularPrice, promoPrice, manualCost, landedCost];
  if (values.includes('invalid') || !Number.isInteger(packQuantity) || packQuantity < 1) {
    return null;
  }
  return {
    product_id: form.productId,
    competitor_source: form.competitorSource,
    competitor_name: form.competitorName.trim() || null,
    competitor_regular_price: regularPrice as number | null,
    competitor_promo_price: promoPrice as number | null,
    promo_ends_at: form.promoEndsAt.trim() || null,
    cost_source: form.costSource,
    manual_cost: manualCost as number | null,
    landed_cost: landedCost as number | null,
    tax_included: true,
    pack_quantity: packQuantity,
    unit: form.unit.trim() || 'unidad',
    notes: form.notes.trim() || null,
  };
}

export function MappingPanel({
  doc,
  audit,
  busy,
  onSave,
  onUnmap,
  onImport,
  onExport,
}: MappingPanelProps): React.ReactElement {
  const products = audit?.items ?? [];
  const [form, setForm] = useState<MappingForm>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [csvText, setCsvText] = useState('');
  const [replace, setReplace] = useState(false);

  useEffect(() => {
    if (!form.productId && products[0]) {
      setForm((current) => ({ ...current, productId: products[0].product_id }));
    }
  }, [form.productId, products]);

  const evaluationById = useMemo(
    () => new Map(products.map((item) => [item.product_id, item])),
    [products]
  );

  const update = <K extends keyof MappingForm>(key: K, value: MappingForm[K]): void => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const handleSave = async (): Promise<void> => {
    setFormError(null);
    if (!form.productId) {
      setFormError('Elige un producto para mapear.');
      return;
    }
    const input = buildInput(form);
    if (!input) {
      setFormError('Revisa montos y pack: deben ser enteros CLP no negativos (pack ≥ 1).');
      return;
    }
    await onSave(input);
  };

  const handleImport = async (): Promise<void> => {
    if (!csvText.trim()) {
      setFormError('Pega o carga un CSV antes de importar.');
      return;
    }
    const ok = await onImport(csvText, replace);
    if (ok) {
      setCsvText('');
      setReplace(false);
    }
  };

  const handleFile = (file: File | undefined): void => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (): void => setCsvText(String(reader.result ?? ''));
    reader.readAsText(file, 'utf-8');
  };

  return (
    <div className="pricing-mapping-layout">
      <section className="cm-card" aria-label="Mapeos de competencia y costos">
        <div className="cm-card__header">
          <h2>Mapeos guardados</h2>
          <span className="pricing-hint">{doc.products.length} entrada(s) privadas</span>
        </div>
        {doc.products.length === 0 ? (
          <p className="pricing-hint">
            Aún no hay costos ni mapeos. Usa el formulario o importa un CSV.
          </p>
        ) : (
          <div className="cm-table-wrap">
            <table className="cm-table">
              <thead>
                <tr>
                  <th>Producto</th>
                  <th>Competencia</th>
                  <th className="is-num">Costo</th>
                  <th className="is-num">Regular / Promo</th>
                  <th>Estado</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {doc.products.map((entry) => {
                  const evaluation = evaluationById.get(entry.product_id);
                  return (
                    <tr key={entry.product_id}>
                      <td>
                        <div className="pricing-product-name">
                          {evaluation?.name ?? entry.product_id}
                        </div>
                        <div className="pricing-product-meta">{entry.product_id}</div>
                      </td>
                      <td>
                        {entry.competitor_source}{' '}
                        {entry.competitor_name ? `· ${entry.competitor_name}` : ''}
                      </td>
                      <td className="is-num">
                        {formatClp(entry.landed_cost ?? entry.manual_cost)}
                      </td>
                      <td className="is-num">
                        {formatClp(entry.competitor_regular_price)} /{' '}
                        {formatClp(entry.competitor_promo_price)}
                      </td>
                      <td>
                        {evaluation ? (
                          <span
                            className={`cm-badge cm-badge--${PRICING_STATE_TONES[evaluation.state]}`}
                          >
                            {PRICING_STATE_LABELS[evaluation.state]}
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="pricing-row-actions">
                        <button
                          type="button"
                          className="btn--sm"
                          disabled={busy}
                          onClick={() => {
                            setForm(formFromEntry(entry));
                            setFormError(null);
                          }}
                        >
                          <Icon name="edit" size={13} />
                          Editar
                        </button>
                        <button
                          type="button"
                          className="btn--sm"
                          disabled={busy}
                          onClick={() => void onUnmap(entry.product_id)}
                        >
                          Quitar mapeo
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="cm-card" aria-label="Registrar costo o mapeo">
        <div className="cm-card__header">
          <h2>Registrar costo o mapeo manual</h2>
        </div>
        {formError && <Feedback kind="error">{formError}</Feedback>}
        <form
          className="cm-form pricing-form-grid"
          onSubmit={(event) => {
            event.preventDefault();
            void handleSave();
          }}
        >
          <label className="cm-field">
            <span className="cm-field__label">Producto</span>
            <select
              aria-label="Producto"
              value={form.productId}
              onChange={(event) => update('productId', event.currentTarget.value)}
            >
              <option value="">Selecciona…</option>
              {products.map((product) => (
                <option key={product.product_id} value={product.product_id}>
                  {product.name} ({product.product_id})
                </option>
              ))}
            </select>
          </label>
          <label className="cm-field">
            <span className="cm-field__label">Fuente competencia</span>
            <select
              aria-label="Fuente competencia"
              value={form.competitorSource}
              onChange={(event) =>
                update('competitorSource', event.currentTarget.value as CompetitorSource)
              }
            >
              <option value="none">Sin competidor</option>
              <option value="manual">Manual</option>
              <option value="lider">Líder</option>
            </select>
          </label>
          <label className="cm-field">
            <span className="cm-field__label">Nombre competencia</span>
            <input
              aria-label="Nombre competencia"
              value={form.competitorName}
              onChange={(event) => update('competitorName', event.currentTarget.value)}
            />
          </label>
          <label className="cm-field">
            <span className="cm-field__label">Precio regular competencia (CLP)</span>
            <input
              aria-label="Precio regular competencia"
              type="number"
              min={0}
              value={form.regularPrice}
              onChange={(event) => update('regularPrice', event.currentTarget.value)}
            />
          </label>
          <label className="cm-field">
            <span className="cm-field__label">Precio promo competencia (CLP)</span>
            <input
              aria-label="Precio promo competencia"
              type="number"
              min={0}
              value={form.promoPrice}
              onChange={(event) => update('promoPrice', event.currentTarget.value)}
            />
          </label>
          <label className="cm-field">
            <span className="cm-field__label">Fin promo (ISO)</span>
            <input
              aria-label="Fin promo"
              placeholder="2027-01-10T23:59:59.000Z"
              value={form.promoEndsAt}
              onChange={(event) => update('promoEndsAt', event.currentTarget.value)}
            />
          </label>
          <label className="cm-field">
            <span className="cm-field__label">Fuente costo</span>
            <select
              aria-label="Fuente costo"
              value={form.costSource}
              onChange={(event) => update('costSource', event.currentTarget.value as CostSource)}
            >
              <option value="manual">Manual</option>
              <option value="lider">Líder</option>
            </select>
          </label>
          <label className="cm-field">
            <span className="cm-field__label">Costo manual (CLP)</span>
            <input
              aria-label="Costo manual"
              type="number"
              min={0}
              value={form.manualCost}
              onChange={(event) => update('manualCost', event.currentTarget.value)}
            />
          </label>
          <label className="cm-field">
            <span className="cm-field__label">Costo puesto en tienda (CLP)</span>
            <input
              aria-label="Costo puesto en tienda"
              type="number"
              min={0}
              value={form.landedCost}
              onChange={(event) => update('landedCost', event.currentTarget.value)}
            />
          </label>
          <label className="cm-field">
            <span className="cm-field__label">Cantidad por pack</span>
            <input
              aria-label="Cantidad por pack"
              type="number"
              min={1}
              value={form.packQuantity}
              onChange={(event) => update('packQuantity', event.currentTarget.value)}
            />
          </label>
          <label className="cm-field">
            <span className="cm-field__label">Unidad</span>
            <input
              aria-label="Unidad"
              value={form.unit}
              onChange={(event) => update('unit', event.currentTarget.value)}
            />
          </label>
          <label className="cm-field">
            <span className="cm-field__label">Notas</span>
            <input
              aria-label="Notas"
              value={form.notes}
              onChange={(event) => update('notes', event.currentTarget.value)}
            />
          </label>
          <div className="pricing-form-actions">
            <button type="submit" className="btn--primary" disabled={busy || products.length === 0}>
              Guardar mapeo
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setForm({ ...EMPTY_FORM, productId: products[0]?.product_id ?? '' });
                setFormError(null);
              }}
            >
              Limpiar
            </button>
          </div>
        </form>
      </section>

      <section className="cm-card" aria-label="Importar y exportar CSV">
        <div className="cm-card__header">
          <h2>CSV de mapeo y costos</h2>
          <button type="button" className="btn--sm" disabled={busy} onClick={() => void onExport()}>
            <Icon name="download" size={13} />
            Exportar CSV
          </button>
        </div>
        <p className="pricing-hint">
          Columnas: product_id, cost_source, manual_cost, landed_cost, tax_included, pack_quantity,
          unit, competitor_source, competitor_name, competitor_regular_price,
          competitor_promo_price, promo_type, promo_limit_qty, promo_ends_at, notes.
        </p>
        <label className="cm-field">
          <span className="cm-field__label">Cargar archivo CSV</span>
          <input
            type="file"
            accept=".csv,text/csv"
            aria-label="Cargar archivo CSV"
            onChange={(event) => handleFile(event.currentTarget.files?.[0])}
          />
        </label>
        <label className="cm-field">
          <span className="cm-field__label">CSV de mapeo y costos</span>
          <textarea
            aria-label="CSV de mapeo y costos"
            rows={4}
            value={csvText}
            onChange={(event) => setCsvText(event.currentTarget.value)}
            placeholder="product_id,manual_cost,competitor_source,competitor_regular_price"
          />
        </label>
        <label className="cm-filter-check" style={{ justifyContent: 'flex-start' }}>
          <input
            type="checkbox"
            checked={replace}
            onChange={(event) => setReplace(event.currentTarget.checked)}
          />
          Reemplazar todos los mapeos existentes
        </label>
        <div className="pricing-form-actions">
          <button
            type="button"
            className="btn--primary"
            disabled={busy || !csvText.trim()}
            onClick={() => void handleImport()}
          >
            Importar CSV
          </button>
        </div>
      </section>
    </div>
  );
}
