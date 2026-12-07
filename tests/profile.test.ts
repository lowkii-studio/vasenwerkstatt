import { describe, expect, test } from 'vitest';
import { makeProfile, insertPointOnCurve, scaleWidth, type ProfilePoint } from '../src/domain/profile';

const G9: ProfilePoint[] = [
  { t: 0, r: 24.75 }, { t: 0.45, r: 45 }, { t: 0.85, r: 18 }, { t: 1, r: 22.5 },
];

describe('Profil (G9)', () => {
  test('1000 Stellen innerhalb [18, 45], Knoten werden getroffen', () => {
    const p = makeProfile(G9);
    for (let i = 0; i <= 1000; i++) {
      const { r } = p.eval(i / 1000);
      expect(r).toBeGreaterThanOrEqual(18 - 1e-9);
      expect(r).toBeLessThanOrEqual(45 + 1e-9);
    }
    for (const q of G9) expect(p.eval(q.t).r).toBeCloseTo(q.r, 9);
    expect(p.maxR).toBe(45);
  });

  test('nach Verschieben eines Punkts weiter C¹ und ohne Überschwingen', () => {
    const moved = G9.map((q) => ({ ...q }));
    moved[1] = { t: 0.5, r: 38 };
    const p = makeProfile(moved);
    const lo = Math.min(...moved.map((q) => q.r)), hi = Math.max(...moved.map((q) => q.r));
    for (let i = 0; i <= 1000; i++) {
      const { r } = p.eval(i / 1000);
      expect(r).toBeGreaterThanOrEqual(lo - 1e-9);
      expect(r).toBeLessThanOrEqual(hi + 1e-9);
    }
    for (const q of moved.slice(1, -1)) {
      const e = 1e-9;
      expect(Math.abs(p.eval(q.t - e).dr - p.eval(q.t + e).dr)).toBeLessThan(1e-5);
    }
  });

  test('monoton steigendes Stück bleibt monoton (kein Überschwingen)', () => {
    const p = makeProfile([{ t: 0, r: 10 }, { t: 0.1, r: 11 }, { t: 0.2, r: 40 }, { t: 1, r: 41 }]);
    let prev = -Infinity;
    for (let i = 0; i <= 1000; i++) { const { r } = p.eval(i / 1000); expect(r).toBeGreaterThanOrEqual(prev - 1e-9); prev = r; }
  });
});

describe('Punkt einfügen (G13)', () => {
  for (const ts of [0.1, 0.25, 0.65, 0.92]) {
    test(`t* = ${ts}: Form bleibt identisch`, () => {
      const before = makeProfile(G9);
      const after = makeProfile(insertPointOnCurve(G9, ts));
      let maxDiff = 0;
      for (let i = 0; i <= 2000; i++) maxDiff = Math.max(maxDiff, Math.abs(before.eval(i / 2000).r - after.eval(i / 2000).r));
      expect(maxDiff).toBeLessThan(0.01);
      expect(maxDiff).toBeLessThan(1e-6);
    });
  }
  test('Punktabstand < 0,015 wird abgelehnt', () => {
    expect(() => insertPointOnCurve(G9, 0.005)).toThrow();
  });
});

describe('Breite skalieren', () => {
  test('skaliert r und m proportional, Form bleibt', () => {
    const pts = insertPointOnCurve(G9, 0.65);
    const a = makeProfile(pts), b = makeProfile(scaleWidth(pts, 2));
    for (let i = 0; i <= 200; i++) expect(b.eval(i / 200).r).toBeCloseTo(2 * a.eval(i / 200).r, 9);
    expect(b.maxR).toBeCloseTo(90, 9);
  });
});
