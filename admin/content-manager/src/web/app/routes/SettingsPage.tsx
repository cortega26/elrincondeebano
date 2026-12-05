import { useState, useEffect } from 'react';
import {
  loadPreferences,
  savePreferences,
  resetPreferences,
  applyPreferences,
  type OperatorPreferences,
} from '../preferences.ts';

export function SettingsPage(): React.ReactElement {
  const [prefs, setPrefs] = useState<OperatorPreferences>(() => loadPreferences());

  useEffect(() => {
    applyPreferences(prefs);
  }, [prefs]);

  const update = (patch: Partial<OperatorPreferences>): void => {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    savePreferences(next);
  };

  const handleReset = (): void => {
    setPrefs(resetPreferences());
  };

  return (
    <main role="main" aria-label="Preferencias">
      <div className="cm-page-header">
        <div className="cm-page-header__title">
          <h1>Preferencias</h1>
          <span className="cm-page-header__subtitle">
            Guardadas localmente en este navegador (tema, densidad y accesibilidad)
          </span>
        </div>
      </div>

      <section className="cm-card" style={{ maxWidth: '520px' }}>
        <form onSubmit={(e) => e.preventDefault()} className="cm-form">
          <label className="cm-field">
            <span className="cm-field__label">Tema:</span>
            <select
              value={prefs.theme}
              onChange={(e) =>
                update({ theme: e.currentTarget.value as OperatorPreferences['theme'] })
              }
            >
              <option value="light">Claro</option>
              <option value="dark">Oscuro</option>
              <option value="system">Sistema</option>
            </select>
          </label>

          <label className="cm-field">
            <span className="cm-field__label">
              Escala de fuente ({Math.round(prefs.fontScale * 100)}%):
            </span>
            <input
              type="range"
              min="0.8"
              max="1.3"
              step="0.05"
              value={prefs.fontScale}
              onChange={(e) => update({ fontScale: Number(e.currentTarget.value) })}
            />
          </label>

          <label className="cm-field">
            <span className="cm-field__label">Densidad:</span>
            <select
              value={prefs.density}
              onChange={(e) =>
                update({ density: e.currentTarget.value as OperatorPreferences['density'] })
              }
            >
              <option value="comfortable">Cómoda</option>
              <option value="compact">Compacta</option>
            </select>
          </label>

          <label className="cm-filter-check" style={{ justifyContent: 'flex-start' }}>
            <input
              type="checkbox"
              checked={prefs.reduceMotion}
              onChange={(e) => update({ reduceMotion: e.currentTarget.checked })}
            />
            Reducir movimiento
          </label>

          <label className="cm-filter-check" style={{ justifyContent: 'flex-start' }}>
            <input
              type="checkbox"
              checked={prefs.highContrast}
              onChange={(e) => update({ highContrast: e.currentTarget.checked })}
            />
            Alto contraste
          </label>

          <div style={{ paddingTop: '0.5rem', borderTop: '1px solid var(--color-border)' }}>
            <button type="button" onClick={handleReset}>
              Restablecer preferencias
            </button>
          </div>
        </form>
      </section>
    </main>
  );
}
