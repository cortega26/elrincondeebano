import type { Page } from '@playwright/test';

/**
 * Resuelve un token de color CSS a su valor computado `rgb()/rgba()`.
 *
 * Los specs no deben hardcodear hex/rgb del diseño: el revamp (afec2786)
 * cambió los valores de los tokens y dos specs quedaron rojos hasta hoy
 * (2026-12-13) por comparar contra literales de la paleta anterior.
 * Consultar el token en runtime mantiene la aserción semántica ("la
 * superficie usa el token X") sin acoplarse a su valor concreto.
 */
export async function resolveCssColorToken(page: Page, token: string): Promise<string> {
  return page.evaluate((tokenName) => {
    const probe = document.createElement('span');
    probe.style.color = `var(${tokenName})`;
    document.body.appendChild(probe);
    const computed = getComputedStyle(probe).color;
    probe.remove();
    return computed;
  }, token);
}

/** Un token de color útil debe resolver a algo sólido (no transparente). */
export function isSolidColor(computedColor: string): boolean {
  return computedColor !== 'rgba(0, 0, 0, 0)' && computedColor !== 'transparent';
}
