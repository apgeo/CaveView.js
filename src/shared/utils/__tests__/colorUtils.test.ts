import { describe, expect, it } from 'vitest';
import { elevColor, writeElevColor } from '../colorUtils';

describe('writeElevColor', () => {
  it('matches elevColor across the full [0, 1] range including clamping', () => {
    const out = new Float32Array(6);
    const samples = [-0.5, 0, 0.09, 0.18, 0.25, 0.35, 0.5, 0.65, 0.8, 0.9, 1, 1.5];

    for (const t of samples) {
      const expected = elevColor(t);
      writeElevColor(t, out, 3);
      expect(out[3]).toBeCloseTo(expected.r, 6);
      expect(out[4]).toBeCloseTo(expected.g, 6);
      expect(out[5]).toBeCloseTo(expected.b, 6);
    }

    // Ensures earlier entries in the buffer are untouched
    expect(out[0]).toBe(0);
    expect(out[1]).toBe(0);
    expect(out[2]).toBe(0);
  });
});
