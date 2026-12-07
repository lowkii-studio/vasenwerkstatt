import { expect, it } from 'vitest';
import { freeZone } from '../src/domain/overhang-zone';

const inside = (poly: readonly (readonly [number, number])[], r: number, z: number) => {
  let s = 0; // Punkt-in-Polygon (konvex): alle Kreuzprodukte gleiches Vorzeichen
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!, b = poly[(i + 1) % poly.length]!;
    const c = (b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (r - a[0]);
    if (Math.abs(c) < 1e-9) continue;
    if (s === 0) s = Math.sign(c); else if (s !== Math.sign(c)) return false;
  }
  return true;
};

it('nur Punkt darunter: Keil nach oben, 45° nach beiden Seiten', () => {
  const z = freeZone([40, 10], null, 100, 5, 125);
  expect(inside(z, 40, 50)).toBe(true);       // senkrecht darüber
  expect(inside(z, 40 + 30, 10 + 31)).toBe(true);  // knapp innerhalb 45°
  expect(inside(z, 40 + 30, 10 + 20)).toBe(false); // zu flach (Überhang > 45°)
  expect(inside(z, 40 - 30, 10 + 20)).toBe(false);
});
it('mit Punkt darüber: Raute zwischen beiden', () => {
  const z = freeZone([40, 10], [40, 50], 100, 5, 125);
  expect(inside(z, 40, 30)).toBe(true);
  expect(inside(z, 40 + 25, 30)).toBe(false);  // zu weit für den Weg nach oben
  expect(Math.max(...z.map((p) => p[1]))).toBeLessThanOrEqual(50 + 1e-9);
});
