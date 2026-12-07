import { describe, expect, test } from 'vitest';
import { assertWatertightSolid, buildMesh, innerIdx, type Mesh } from '../src/domain/mesh';
import { bbox, capacity, meshVolume } from '../src/domain/measure';
import { parseParams, type VaseParams } from '../src/domain/params';
import { distToPolyline, wallIssues } from '../src/domain/checks';
import { makeCtx, outerRing } from '../src/domain/contour';
import { TEMPLATES } from '../src/domain/templates';
import type { PatternSpec } from '../src/domain/pattern';

const cyl = (over: Partial<VaseParams> = {}): VaseParams => ({
  H: 100, profile: [{ t: 0, r: 40 }, { t: 1, r: 40 }], pattern: { kind: 'kreis' },
  twistDeg: 0, twistEase: 'linear', walls: 3, bottomLayers: 6, chamfer: 0, ...over,
});
function mulberry32(a: number) {
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

describe('G2 Volumen und Hüllquader', () => {
  test('Zylinder D80/H100, c=0: 36 826 mm³ ±0,5 %, Hülle ±0,05', () => {
    const m = buildMesh(cyl());
    assertWatertightSolid(m);
    expect(meshVolume(m)).toBeGreaterThan(36826 * 0.995);
    expect(meshVolume(m)).toBeLessThan(36826 * 1.005);
    const bb = bbox(m);
    expect(Math.abs(bb.size[0]! - 80)).toBeLessThan(0.05);
    expect(Math.abs(bb.size[1]! - 80)).toBeLessThan(0.05);
    expect(Math.abs(bb.size[2]! - 100)).toBeLessThan(0.05);
  });
  test('Fase 0,8: Differenz ≈ −79,9 mm³ ±5 %', () => {
    const d = meshVolume(buildMesh(cyl({ chamfer: 0.8 }))) - meshVolume(buildMesh(cyl()));
    expect(d).toBeGreaterThan(-79.9 * 1.05);
    expect(d).toBeLessThan(-79.9 * 0.95);
  });
});

describe('G4 Boden und Ringe', () => {
  test('Bodendicke und Ringhöhen', () => {
    for (const layers of [5, 6, 8]) {
      const m = buildMesh(cyl({ bottomLayers: layers, chamfer: 0.8 }));
      expect(Math.abs(m.b - layers * 0.2)).toBeLessThan(0.01);
      expect(Math.abs(m.positions[innerIdx(m, 0, 0) * 3 + 2]! - layers * 0.2)).toBeLessThan(0.01);
      for (const z of [0, 0.8, layers * 0.2, 100]) expect(m.zOut.some((v) => Math.abs(v - z) < 1e-9)).toBe(true);
    }
  });
  test('Fase > Boden − 0,2 wird vom Schema abgelehnt', () => {
    expect(() => parseParams(cyl({ bottomLayers: 5, chamfer: 0.9 }))).toThrow();
    expect(() => parseParams(cyl({ bottomLayers: 5, chamfer: 0.8 }))).not.toThrow();
  });
});

describe('G6 Fassungsvermögen', () => {
  test('Zylinder ±1 %', () => {
    const soll = Math.PI * (40 - 1.26) ** 2 * (100 - 1.2);
    const c = capacity(buildMesh(cyl()));
    expect(Math.abs(c / soll - 1)).toBeLessThan(0.01);
  });
});

describe('G10 Export-Tor und Schema', () => {
  test('beschädigte Netze werden abgelehnt', () => {
    const m = buildMesh(cyl(), 'preview');
    assertWatertightSolid(m);
    const missing = { positions: m.positions, indices: m.indices.slice(3) };
    expect(() => assertWatertightSolid(missing)).toThrow();
    const flipped = { positions: m.positions, indices: m.indices.slice() };
    [flipped.indices[1], flipped.indices[2]] = [flipped.indices[2]!, flipped.indices[1]!];
    expect(() => assertWatertightSolid(flipped)).toThrow();
  });
  test('Wände < 3 und Boden < 5 Schichten werden abgelehnt', () => {
    expect(() => parseParams(cyl({ walls: 2 }))).toThrow();
    expect(() => parseParams(cyl({ bottomLayers: 4 }))).toThrow();
  });
});

describe('G3 Wandstärke', () => {
  // Unabhängige Messung: Abstand des Innenpunkts aus dem Netz zur 16-fach verfeinerten analytischen Außenkontur.
  // (Gegen die 256er-Polylinie selbst wäre die Sehnenabweichung ≈ 0,045 mm bei 24 Wellen, kein Fehler der Wand.)
  const dist = (p: VaseParams, m: Mesh, j: number, i: number) => {
    const dense = outerRing(makeCtx(p), m.zOut[j]!, m.N * 16);
    const q = innerIdx(m, j - m.jb, i) * 3;
    return distToPolyline(m.positions[q]!, m.positions[q + 1]!, dense.x, dense.y);
  };
  const fall = (pattern: PatternSpec, r = 45) => cyl({ H: 100, walls: 4, profile: [{ t: 0, r }, { t: 1, r }], pattern });

  test('Fall A: Welle k=24 a=0,0667: alle Prüfungen ok, Abstand 1,68 ±0,02', () => {
    const p = fall({ kind: 'welle', k: 24, a: 0.0667 });
    expect(wallIssues(p)).toEqual([]);
    const m = buildMesh(p);
    const j = m.zOut.findIndex((z) => Math.abs(z - 50) < 0.3);
    for (let i = 0; i < m.N; i++) expect(Math.abs(dist(p, m, j, i) - 1.68)).toBeLessThan(0.02);
  });
  for (const [name, pattern] of [['Kreis', { kind: 'kreis' }], ['Welle', { kind: 'welle', k: 24, a: 0.0667 }], ['sanftes Zahnrad z=12 a=0,05', { kind: 'zahnrad', z: 12, a: 0.05, gamma: 3 }]] as [string, PatternSpec][]) {
    test(`200 Zufallsstellen ${name}`, () => {
      const p = fall(pattern);
      expect(wallIssues(p)).toEqual([]);
      const m = buildMesh(p);
      const rnd = mulberry32(7);
      for (let n = 0; n < 200; n++) {
        const j = m.jb + Math.floor(rnd() * (m.zOut.length - m.jb)), i = Math.floor(rnd() * m.N);
        expect(Math.abs(dist(p, m, j, i) - 1.68)).toBeLessThan(0.02);
      }
    });
  }
  test('Zahnrad z=24 a=0,2 D90 mit 4 Wänden: Zahnspitzen zu fein, Fehler gemeldet', () => {
    expect(wallIssues(fall({ kind: 'zahnrad', z: 24, a: 0.2, gamma: 4 })).map((i) => i.code)).toContain('kruemmung');
  });
  test('Fall B: Zahnrad z=40 a=0,4 D60, 6 Wände meldet Fehler', () => {
    const p = cyl({ H: 100, walls: 6, profile: [{ t: 0, r: 30 }, { t: 1, r: 30 }], pattern: { kind: 'zahnrad', z: 40, a: 0.4, gamma: 4 } });
    expect(wallIssues(p).length).toBeGreaterThan(0);
  });
});

describe('G1 Netz-Matrix', () => {
  const patterns: PatternSpec[] = [
    { kind: 'kreis' }, { kind: 'polygon', n: 5, lambda: 0.4 }, { kind: 'welle', k: 12, a: 0.2 },
    { kind: 'stern', k: 6, a: 0.3, mu: 0.9 }, { kind: 'bluete', k: 5, a: 0.3, delta: 0.1 }, { kind: 'zahnrad', z: 16, a: 0.2, gamma: 4 },
  ];
  test('Vorlagen × Muster × Wände × Drehung: kein Absturz, gültige Netze wasserdicht', () => {
    let gueltig = 0;
    for (const t of TEMPLATES) for (const pattern of patterns) for (const walls of [3, 6]) for (const twistDeg of [0, 180, -360]) {
      const p = parseParams({ ...t.params, pattern, walls, twistDeg });
      const issues = wallIssues(p, 'preview');
      if (issues.length === 0) { assertWatertightSolid(buildMesh(p, 'preview')); gueltig++; }
    }
    expect(gueltig).toBeGreaterThan(100);
  });
  test('alle Vorlagen in Startwerten: keine Wandfehler, Netz wasserdicht (Export)', () => {
    for (const t of TEMPLATES) { expect(wallIssues(parseParams(t.params))).toEqual([]); assertWatertightSolid(buildMesh(parseParams(t.params))); }
  });
  test('200 Zufallsparameter (Seed 1)', () => {
    const rnd = mulberry32(1);
    const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)]!;
    for (let n = 0; n < 200; n++) {
      const p = parseParams({
        H: 40 + rnd() * 200, twistDeg: (rnd() * 2 - 1) * 360, twistEase: pick(['linear', 'smooth']),
        walls: 3 + Math.floor(rnd() * 4), bottomLayers: 5 + Math.floor(rnd() * 4), chamfer: rnd() * 0.8,
        pattern: pick(patterns),
        profile: [{ t: 0, r: 15 + rnd() * 40 }, { t: 0.5, r: 15 + rnd() * 40 }, { t: 1, r: 15 + rnd() * 40 }],
      });
      if (wallIssues(p, 'preview').length === 0) assertWatertightSolid(buildMesh(p, 'preview'));
    }
  });
});
