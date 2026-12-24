import { describe, it, expect } from 'vitest';
import { isValidWgs84 } from '../geoUtils';

describe('isValidWgs84', () => {
  it('accepts valid coordinates including boundaries', () => {
    expect(isValidWgs84(48.665318, 20.817056)).toBe(true);
    expect(isValidWgs84(0, 0)).toBe(true);
    expect(isValidWgs84(90, 180)).toBe(true);
    expect(isValidWgs84(-90, -180)).toBe(true);
    expect(isValidWgs84(90, -180)).toBe(true);
    expect(isValidWgs84(-90, 180)).toBe(true);
  });

  it('rejects NaN and infinite values in lat or lon', () => {
    for (const bad of [NaN, Infinity, -Infinity]) {
      expect(isValidWgs84(bad, 0)).toBe(false);
      expect(isValidWgs84(0, bad)).toBe(false);
    }
    expect(isValidWgs84(NaN, NaN)).toBe(false);
  });

  it('rejects out-of-range latitude', () => {
    expect(isValidWgs84(90.0001, 0)).toBe(false);
    expect(isValidWgs84(-90.0001, 0)).toBe(false);
    expect(isValidWgs84(1000, 0)).toBe(false);
  });

  it('rejects out-of-range longitude', () => {
    expect(isValidWgs84(0, 180.0001)).toBe(false);
    expect(isValidWgs84(0, -180.0001)).toBe(false);
    expect(isValidWgs84(0, 1000)).toBe(false);
  });

  it('is pure and never throws', () => {
    expect(() => isValidWgs84(NaN, Infinity)).not.toThrow();
  });
});
