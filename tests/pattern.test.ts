import { describe, expect, test } from 'vitest';
import { evalPattern, polygonCornerRadius, type PatternSpec } from '../src/domain/pattern';
import { RHO_MIN } from '../src/domain/constants';

const specs: Record<string, PatternSpec> = {
  kreis: { kind: 'kreis' },
  polygon4: { kind: 'polygon', n: 4, lambda: 0.25 },
  polygon3: { kind: 'polygon', n: 3, lambda: 0.1 },
  polygon12: { kind: 'polygon', n: 12, lambda: 0.6 },
  welle: { kind: 'welle', k: 24, a: 0.3 },
  stern: { kind: 'stern', k: 5, a: 0.5, mu: 0.9 },
  bluete: { kind: 'bluete', k: 6, a: 0.4, delta: 0.1 },
  zahnrad: { kind: 'zahnrad', z: 24, a: 0.2, gamma: 4 },
};

describe('Grundmuster (G15)', () => {
  for (const [name, spec] of Object.entries(specs)) {
    test(`${name}: ρ in [ρ_min, 1], Maximum genau 1`, () => {
      let max = 0;
      for (let i = 0; i < 20000; i++) {
        const { rho } = evalPattern(spec, (i / 20000) * 2 * Math.PI);
        expect(rho).toBeGreaterThanOrEqual(RHO_MIN);
        expect(rho).toBeLessThanOrEqual(1 + 1e-9);
        max = Math.max(max, rho);
      }
      expect(Math.abs(evalPattern(spec, 0).rho - 1)).toBeLessThan(1e-9);
      expect(Math.abs(max - 1)).toBeLessThan(1e-6);
    });

    test(`${name}: analytische Ableitungen = finite Differenzen`, () => {
      const h = 1e-5;
      for (let i = 0; i < 400; i++) {
        const th = 0.0123 + (i / 400) * 2 * Math.PI;
        const p = evalPattern(spec, th);
        const a = evalPattern(spec, th - h);
        const b = evalPattern(spec, th + h);
        expect(Math.abs(p.d1 - (b.rho - a.rho) / (2 * h))).toBeLessThan(1e-4);
        expect(Math.abs(p.d2 - (b.rho - 2 * p.rho + a.rho) / (h * h))).toBeLessThan(2e-2 * Math.max(1, Math.abs(p.d2)));
      }
    });
  }

  test('Polygon n=4 λ=0,25: C¹ am Übergang, Eckenradius 7,63 mm', () => {
    const n = 4, lambda = 0.25;
    const A = Math.cos(Math.PI / n), Rc = lambda * A, d = 1 - lambda, M = d + Rc;
    const bt = Math.atan2(Rc * Math.sin(Math.PI / n), d + Rc * Math.cos(Math.PI / n));
    const e = 1e-9;
    const l = evalPattern({ kind: 'polygon', n, lambda }, bt - e);
    const r = evalPattern({ kind: 'polygon', n, lambda }, bt + e);
    expect(Math.abs(l.rho - r.rho)).toBeLessThan(1e-6);
    expect(Math.abs(l.d1 - r.d1)).toBeLessThan(1e-6);
    expect(polygonCornerRadius(n, lambda, 40)).toBeCloseTo((40 * Rc) / M, 6);
    expect(polygonCornerRadius(n, lambda, 40)).toBeCloseTo(7.63, 2);
    expect(polygonCornerRadius(4, 0.02, 40)).toBeCloseTo(0.57, 2);
  });
});
