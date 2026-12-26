import { describe, expect, it } from 'vitest';
import {
  WHATSAPP_NUMBER,
  effectivePrice,
  formatCurrency,
} from '../astro-poc/src/lib/formatting.js';

describe('formatting', () => {
  describe('formatCurrency', () => {
    it('formats CLP values without decimals', () => {
      expect(formatCurrency(1000)).toMatch(/\$\s*1\.000/);
      expect(formatCurrency(1000)).not.toMatch(/,\d{2}$/);
    });

    it('formats zero', () => {
      expect(formatCurrency(0)).toMatch(/\$\s*0/);
    });

    it('falls back to zero for invalid numeric input', () => {
      expect(formatCurrency(undefined)).toMatch(/\$\s*0/);
      expect(formatCurrency('not-a-number')).toMatch(/\$\s*0/);
    });
  });

  describe('effectivePrice', () => {
    it('subtracts the discount from the price', () => {
      expect(effectivePrice(5000, 1000)).toBe(4000);
    });

    it('absorbs a missing or null discount', () => {
      expect(effectivePrice(5000)).toBe(5000);
      expect(effectivePrice(5000, null)).toBe(5000);
      expect(effectivePrice(5000, undefined)).toBe(5000);
    });

    it('clamps the result at zero when discount exceeds price', () => {
      expect(effectivePrice(1000, 1500)).toBe(0);
      expect(effectivePrice(1000, 1000)).toBe(0);
    });
  });

  describe('WHATSAPP_NUMBER', () => {
    it('keeps the storefront contact number centralized', () => {
      expect(WHATSAPP_NUMBER).toBe('56951118901');
    });
  });
});
