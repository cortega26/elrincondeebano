import { useCallback, useEffect, useState } from 'react';
import { ContentManagerClient } from '../../api/client.ts';
import type {
  PricingAuditResponse,
  PricingCoverageResponse,
  PricingDocumentResponse,
  PricingOffersResponse,
  PricingProductInput,
  PricingSettingsUpdateInput,
} from '../../api/pricing.ts';
import { ApiRequestError } from '../../api/requestCore.ts';
import type { FeedbackKind } from '../components/Feedback.tsx';

const client = new ContentManagerClient();

export interface PricingFeedback {
  kind: FeedbackKind;
  text: string;
}

export function pricingErrorMessage(err: unknown): string {
  if (err instanceof ApiRequestError) {
    if (err.status === 405) {
      return 'El admin está en modo solo lectura: no se pueden guardar cambios.';
    }
    if (err.status === 409) {
      return 'Los datos de precios cambiaron en otra pestaña; se recargó la revisión. Repite la acción.';
    }
    if (err.status === 401) return 'Falta la credencial de operador para guardar.';
    if (err.status === 403)
      return 'Operación bloqueada por el servidor (revisa el modo del admin).';
  }
  return err instanceof Error ? err.message : String(err);
}

function downloadText(content: BlobPart, filename: string, type: string): void {
  if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return;
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export interface PricingWorkspace {
  doc: PricingDocumentResponse | null;
  audit: PricingAuditResponse | null;
  coverage: PricingCoverageResponse | null;
  offers: PricingOffersResponse | null;
  loading: boolean;
  busy: boolean;
  loadError: string | null;
  feedback: PricingFeedback | null;
  setFeedback: (feedback: PricingFeedback | null) => void;
  reload: () => Promise<void>;
  saveSettings: (input: PricingSettingsUpdateInput) => Promise<boolean>;
  saveMapping: (input: PricingProductInput) => Promise<boolean>;
  unmap: (productId: string) => Promise<boolean>;
  importCsv: (csv: string, replace: boolean) => Promise<boolean>;
  exportCsv: () => Promise<void>;
  revertOffer: (offerId: string) => Promise<boolean>;
  reconcileOffers: () => Promise<boolean>;
}

export function usePricingWorkspace(): PricingWorkspace {
  const [doc, setDoc] = useState<PricingDocumentResponse | null>(null);
  const [audit, setAudit] = useState<PricingAuditResponse | null>(null);
  const [coverage, setCoverage] = useState<PricingCoverageResponse | null>(null);
  const [offers, setOffers] = useState<PricingOffersResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<PricingFeedback | null>(null);

  const reload = useCallback(async (): Promise<void> => {
    setLoading(true);
    setLoadError(null);
    try {
      const [nextDoc, nextAudit, nextCoverage, nextOffers] = await Promise.all([
        client.getPricing(),
        client.getPricingAudit(),
        client.getPricingCoverage(),
        client.getPricingOffers(),
      ]);
      setDoc(nextDoc);
      setAudit(nextAudit);
      setCoverage(nextCoverage);
      setOffers(nextOffers);
    } catch (err) {
      setLoadError(pricingErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const runMutation = useCallback(
    async (operation: () => Promise<unknown>, successText: string): Promise<boolean> => {
      setBusy(true);
      setFeedback(null);
      try {
        await operation();
        await reload();
        setFeedback({ kind: 'success', text: successText });
        return true;
      } catch (err) {
        const text = pricingErrorMessage(err);
        if (err instanceof ApiRequestError && err.status === 409) await reload();
        setFeedback({ kind: 'error', text });
        return false;
      } finally {
        setBusy(false);
      }
    },
    [reload]
  );

  const currentRev = useCallback((): number => doc?.rev ?? 0, [doc]);

  const saveSettings = useCallback(
    (input: PricingSettingsUpdateInput) =>
      runMutation(
        () => client.updatePricingSettings(currentRev(), input),
        'Ajustes de precios guardados.'
      ),
    [client, currentRev, runMutation]
  );

  const saveMapping = useCallback(
    (input: PricingProductInput) =>
      runMutation(() => client.mapPricingProduct(currentRev(), input), 'Mapeo guardado.'),
    [currentRev, runMutation]
  );

  const unmap = useCallback(
    (productId: string) =>
      runMutation(
        () => client.unmapPricingProduct(currentRev(), productId),
        'Mapeo de competencia eliminado; el costo manual se conserva.'
      ),
    [currentRev, runMutation]
  );

  const importCsv = useCallback(
    (csv: string, replace: boolean) =>
      runMutation(
        () => client.importPricingCsv(currentRev(), csv, replace),
        'CSV de precios importado.'
      ),
    [currentRev, runMutation]
  );

  const exportCsv = useCallback(async (): Promise<void> => {
    setBusy(true);
    setFeedback(null);
    try {
      const response = await client.exportPricingCsv();
      if (!response.ok) throw new ApiRequestError(`HTTP ${response.status}`, response.status);
      downloadText(await response.text(), 'pricing-export.csv', 'text/csv;charset=utf-8');
      setFeedback({ kind: 'success', text: 'CSV de precios exportado.' });
    } catch (err) {
      setFeedback({ kind: 'error', text: pricingErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  }, []);

  const revertOffer = useCallback(
    (offerId: string) =>
      runMutation(
        () => client.revertPricingOffer(currentRev(), offerId),
        'Oferta revertida en el catálogo.'
      ),
    [currentRev, runMutation]
  );

  const reconcileOffers = useCallback(
    () => runMutation(() => client.reconcilePricingOffers(currentRev()), 'Ofertas reconciliadas.'),
    [currentRev, runMutation]
  );

  return {
    doc,
    audit,
    coverage,
    offers,
    loading,
    busy,
    loadError,
    feedback,
    setFeedback,
    reload,
    saveSettings,
    saveMapping,
    unmap,
    importCsv,
    exportCsv,
    revertOffer,
    reconcileOffers,
  };
}
