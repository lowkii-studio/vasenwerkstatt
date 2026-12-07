import { describe, expect, test } from 'vitest';
import { buildMesh } from '../src/domain/mesh';
import { maxOverhangDeg, supportStatus, wallIssues } from '../src/domain/checks';
import { parseParams, type VaseParams } from '../src/domain/params';
import { stability, widenFootToTarget, alphaOf } from '../src/domain/stability';
import { makeSupportFree, maxBeta, stretchHeight } from '../src/domain/support-assist';
import { TEMPLATES } from '../src/domain/templates';

const mk = (o: Record<string, unknown>): VaseParams => parseParams({
  H: 100, profile: [{ t: 0, r: 40 }, { t: 1, r: 40 }], pattern: { kind: 'kreis' },
  twistDeg: 0, twistEase: 'linear', walls: 3, bottomLayers: 6, chamfer: 0, ...o,
});
const beta = (p: VaseParams) => maxOverhangDeg(buildMesh(p), p.chamfer);
const cone = (r0: number, r1: number, H = 60) => mk({ H, chamfer: 0.8, profile: [{ t: 0, r: r0 }, { t: 1, r: r1 }] });

describe('G5 Überhang', () => {
  test('Fall A: Kegel 50° → Hinweis, Fase ignoriert', () => {
    const b = beta(cone(25, 25 + 60 * Math.tan((50 * Math.PI) / 180)));
    expect(Math.abs(b - 50)).toBeLessThan(0.2);
    expect(supportStatus(b)).toBe('grenzbereich');
  });
  test('Fall B: umgekehrter Kegel (Schulter nach innen) → Innenmantel liefert 50°', () => {
    const b = beta(cone(25 + 60 * Math.tan((50 * Math.PI) / 180), 25));
    expect(Math.abs(b - 50)).toBeLessThan(0.2);
  });
  test('Fall C: verdrehtes Zahnrad > 0°, ohne Drehung 0°', () => {
    const g = (twistDeg: number) => mk({ H: 80, chamfer: 0.8, profile: [{ t: 0, r: 60 }, { t: 1, r: 60 }], pattern: { kind: 'zahnrad', z: 16, a: 0.3, gamma: 4 }, twistDeg });
    expect(beta(g(240))).toBeGreaterThan(0);
    expect(beta(g(0))).toBeLessThan(1e-6);
  });
  test('Fall D: Zylinder mit Fase gibt keinen Hinweis; 30° kein Hinweis, 60° Mit Stützen', () => {
    expect(supportStatus(beta(mk({ chamfer: 0.8 })))).toBe('ohne-stuetzen');
    expect(supportStatus(beta(cone(25, 25 + 60 * Math.tan(Math.PI / 6))))).toBe('ohne-stuetzen');
    expect(supportStatus(beta(cone(25, 25 + 40 * Math.tan(Math.PI / 3), 40)))).toBe('mit-stuetzen');
  });
});

describe('G11 Standsicherheit', () => {
  test('Fall A: Zylinder D80/H100 leer: α = atan2(40, z_s) ±0,5°', () => {
    const R = 40, r = 40 - 1.26, H = 100, b = 1.2;
    const V1 = Math.PI * (R * R - r * r) * (H - b), V2 = Math.PI * R * R * b;
    const zs = (V1 * ((b + H) / 2) + V2 * (b / 2)) / (V1 + V2);
    const s = stability(mk({}), buildMesh(mk({})));
    expect(Math.abs(s.alphaEmpty - (Math.atan2(40, zs) * 180) / Math.PI)).toBeLessThan(0.5);
    expect(Math.abs(s.zsEmpty - zs)).toBeLessThan(0.1);
  });
  const B = mk({ H: 160, chamfer: 0.8, profile: [{ t: 0, r: 20 }, { t: 0.75, r: 55 }, { t: 1, r: 35 }] });
  test('Fall B: gefüllt ≠ leer; Fuß verbreitern erreicht 16°, nur untere Punkte', () => {
    const s = stability(B, buildMesh(B));
    expect(s.alphaFilled).not.toBeCloseTo(s.alphaEmpty, 1);
    expect(s.alpha).toBeLessThan(15);
    const w = widenFootToTarget(B);
    expect(w.reachable).toBe(true);
    if (!w.reachable) return;
    const a = stability(w.params, buildMesh(w.params, 'export')).alpha;
    expect(a).toBeGreaterThanOrEqual(15.9);
    expect(a).toBeLessThan(17);
    expect(w.params.profile.slice(1)).toEqual(B.profile.slice(1));
    expect(w.params.profile[0]!.r).toBeLessThanOrEqual(55);
    expect(B.profile[0]!.r).toBe(20); // Eingabe unverändert
  });
  test('Fall C: H 240, Breite 30 → nicht erreichbar, Vorschläge für Breite und Höhe', () => {
    const C = mk({ H: 240, profile: [{ t: 0, r: 15 }, { t: 1, r: 15 }] });
    const w = widenFootToTarget(C);
    expect(w.reachable).toBe(false);
    if (w.reachable) return;
    expect(w.widthMm).toBeGreaterThan(30);
    expect(w.heightMm).toBeLessThan(240);
    const s = w.widthMm! / 30;
    expect(alphaOf(mk({ H: 240, profile: [{ t: 0, r: 15 * s }, { t: 1, r: 15 * s }] }), 'export')).toBeGreaterThanOrEqual(15.9);
    expect(alphaOf(mk({ H: w.heightMm!, profile: [{ t: 0, r: 15 }, { t: 1, r: 15 }] }), 'export')).toBeGreaterThanOrEqual(15.9);
  });
  test('alle Vorlagen: α ≥ 16°, Überhang ≤ 45°, keine Wandfehler', () => {
    for (const t of TEMPLATES) {
      const p = parseParams(t.params), m = buildMesh(p);
      expect(stability(p, m).alpha, t.id).toBeGreaterThanOrEqual(16);
      expect(maxOverhangDeg(m, p.chamfer), t.id).toBeLessThanOrEqual(45);
      expect(wallIssues(p), t.id).toEqual([]);
    }
  });
});

describe('G14 Support-Hilfe', () => {
  const shoulder = mk({ chamfer: 0.8, profile: [{ t: 0, r: 30 }, { t: 0.5, r: 45 }, { t: 0.62, r: 15 }, { t: 1, r: 20 }] });
  const gear = mk({ chamfer: 0.8, twistDeg: 360, profile: [{ t: 0, r: 45 }, { t: 1, r: 45 }], pattern: { kind: 'zahnrad', z: 12, a: 0.1, gamma: 3 } });

  for (const [name, p] of [['Schulter', shoulder], ['verdrehtes Zahnrad', gear]] as const) {
    test(`${name}: > 55° vorher, danach ≤ 45°, gültig, standsicher, Eingabe unverändert`, () => {
      const before = JSON.stringify(p);
      expect(maxBeta(p, 'export')).toBeGreaterThan(55);
      const r = makeSupportFree(p);
      expect(r).not.toBeNull();
      const q = parseParams(r!.params);
      const m = buildMesh(q);
      expect(maxOverhangDeg(m, q.chamfer)).toBeLessThanOrEqual(45);
      expect(wallIssues(q)).toEqual([]);
      expect(stability(q, m).alpha).toBeGreaterThanOrEqual(15);
      expect(JSON.stringify(p)).toBe(before);
    });
  }
  test('Höhe strecken: ≤ 44°, Silhouette (Profil in t) unverändert; zu steile Schulter → null', () => {
    expect(stretchHeight(shoulder)).toBeNull(); // bräuchte mehr als 250 mm
    const mild = mk({ chamfer: 0.8, profile: [{ t: 0, r: 30 }, { t: 0.5, r: 45 }, { t: 0.62, r: 28 }, { t: 1, r: 30 }] });
    expect(maxBeta(mild, 'export')).toBeGreaterThan(55);
    const r = stretchHeight(mild);
    expect(r).not.toBeNull();
    if (r === null) return;
    expect(r.params.profile).toEqual(mild.profile);
    expect(r.params.H).toBeGreaterThan(mild.H);
    expect(maxBeta(r.params, 'export')).toBeLessThanOrEqual(44);
  });
});
