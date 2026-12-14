import { describe, expect, test } from 'vitest';
import { distToPolyline, maxOverhangDeg, supportStatus, wallIssues } from '../src/domain/checks';
import {
  N_THETA_SURFACE_MAX_EXPORT, N_THETA_SURFACE_MAX_PREVIEW,
  SURFACE_DENSITY_MAX, SURFACE_DENSITY_MIN, SURFACE_DEPTH_MAX,
} from '../src/domain/constants';
import { makeCtx, outerRing } from '../src/domain/contour';
import { assertWatertightSolid, buildMesh, innerIdx, outerIdx, thetaCount } from '../src/domain/mesh';
import { floorThickness, parseParams, parseParamsJson, wallThickness, type VaseParams } from '../src/domain/params';
import {
  ACTIVE_SURFACE_KINDS, evalSurfacePattern, SURFACE_DEFAULTS, surfaceFade, surfaceOffset, type SurfaceSpec,
} from '../src/domain/surface';
import { TEMPLATES } from '../src/domain/templates';
import { decodeFile, decodeHash, encodeFile, encodeHash } from '../src/ui/share';

const cyl = (over: Partial<VaseParams> = {}): VaseParams => parseParams({
  H: 150,
  profile: [{ t: 0, r: 40 }, { t: 1, r: 40 }],
  pattern: { kind: 'kreis' },
  twistDeg: 0,
  twistEase: 'linear',
  walls: 3,
  bottomLayers: 6,
  chamfer: 0.8,
  ...over,
});

describe('G16 Oberflächenmuster: Wertebereich, Periodizität, Determinismus, Fade & Wandstärke', () => {
  const allSpecs: SurfaceSpec[] = [
    { kind: 'glatt' },
    ...ACTIVE_SURFACE_KINDS.map((kind) => ({ kind, ...SURFACE_DEFAULTS[kind] })),
  ];

  test('glatt liefert exakt das gleiche Netz wie ohne surface (bitgleich zu Revision 4)', () => {
    const a = buildMesh({ ...cyl(), surface: undefined });
    const b = buildMesh(cyl({ surface: { kind: 'glatt' } }));
    expect(a.N).toBe(b.N);
    expect(a.positions).toEqual(b.positions);
    expect(a.indices).toEqual(b.indices);
  });

  test('S ∈ [0, 1], 2π-Periodizität an mehreren (θ, z) und Determinismus für alle 12+1 Muster', () => {
    const H = 150, zFade0 = 1.2;
    const thetas = [0, 0.37, 1.23, Math.PI, 4.91];
    const zs = [5, 18.4, 52.7, 100.3, 145];
    for (const spec of allSpecs) {
      for (const z of zs) {
        for (const th of thetas) {
          const s0 = evalSurfacePattern(spec, th, z, zFade0);
          const s1 = evalSurfacePattern(spec, th + 2 * Math.PI, z, zFade0);
          const sNeg = evalSurfacePattern(spec, th - 2 * Math.PI, z, zFade0);
          expect(s0, `${spec.kind} S >= 0`).toBeGreaterThanOrEqual(0);
          expect(s0, `${spec.kind} S <= 1`).toBeLessThanOrEqual(1);
          expect(Math.abs(s0 - s1), `${spec.kind} θ+2π bei θ=${th}, z=${z}`).toBeLessThan(1e-9);
          expect(Math.abs(s0 - sNeg), `${spec.kind} θ-2π bei θ=${th}, z=${z}`).toBeLessThan(1e-9);
          // Determinismus: zweiter Aufruf bitgleich
          expect(evalSurfacePattern(spec, th, z, zFade0)).toBe(s0);
        }
      }
      // Boden, Fase, z <= b und z = H exakt 0
      expect(surfaceFade(0, H, zFade0)).toBe(0);
      expect(surfaceFade(0.8, H, zFade0)).toBe(0);
      expect(surfaceFade(zFade0, H, zFade0)).toBe(0);
      expect(surfaceFade(H, H, zFade0)).toBe(0);
      for (const th of thetas) {
        expect(surfaceOffset(spec, th, 0, H, zFade0)).toBe(0);
        expect(surfaceOffset(spec, th, 0.8, H, zFade0)).toBe(0);
        expect(surfaceOffset(spec, th, zFade0, H, zFade0)).toBe(0);
        expect(surfaceOffset(spec, th, H, H, zFade0)).toBe(0);
      }
    }
  });

  test('Auswärts-Relief ≥ 0 erhält Innenwand-Abstand ≥ w − 0,01 mm', () => {
    for (const kind of ACTIVE_SURFACE_KINDS) {
      const p = cyl({ H: 100, walls: 4, surface: { kind, ...SURFACE_DEFAULTS[kind] } });
      const m = buildMesh(p, 'preview');
      const w = wallThickness(p);
      const b = floorThickness(p);
      expect(wallIssues(p, 'preview')).toEqual([]);
      // Stichproben über mehrere Höhenringe inkl. z = b und z = H
      for (let j = m.jb; j < m.zOut.length; j += Math.max(1, Math.floor((m.zOut.length - m.jb) / 8))) {
        const dense = outerRing(makeCtx(p), m.zOut[j]!, m.N * 4);
        for (let i = 0; i < m.N; i += 8) {
          const qIdx = innerIdx(m, j - m.jb, i) * 3;
          const d = distToPolyline(m.positions[qIdx]!, m.positions[qIdx + 1]!, dense.x, dense.y);
          expect(d, `${kind} bei z=${m.zOut[j]}`).toBeGreaterThanOrEqual(w - 0.01);
        }
      }
      // Bodenring und Randring exakt glatt auf Basisradius
      expect(m.zOut[m.jb]).toBeCloseTo(b, 9);
      const topJ = m.zOut.length - 1;
      for (let i = 0; i < m.N; i += 16) {
        const idx = outerIdx(m, topJ, i) * 3;
        expect(Math.hypot(m.positions[idx]!, m.positions[idx + 1]!)).toBeCloseTo(40, 6);
      }
    }
  });

  test('M2: thetaCount übersteigt niemals N_THETA_SURFACE_MAX (auch bei teilerfremden 59 × 31)', () => {
    const p = cyl({
      pattern: { kind: 'welle', k: 59, a: 0.05 },
      surface: { kind: 'kawung', depth: 0.8, density: 31 },
    });
    expect(thetaCount(p, 'export')).toBeLessThanOrEqual(N_THETA_SURFACE_MAX_EXPORT);
    expect(thetaCount(p, 'preview')).toBeLessThanOrEqual(N_THETA_SURFACE_MAX_PREVIEW);
    expect(thetaCount(p, 'export') % 59).toBe(0);
    expect(thetaCount(p, 'preview') % 59).toBe(0);
  });
});

describe('G17 Stützenfreiheit (≤ 45°) & Wasserdichtes Netz', () => {
  test('Alle 12 Muster auf Zylinder (H 150, R 40) im Startwert: ≤ 45° und wasserdicht', () => {
    for (const kind of ACTIVE_SURFACE_KINDS) {
      const p = cyl({ surface: { kind, ...SURFACE_DEFAULTS[kind] } });
      const m = buildMesh(p, 'preview');
      assertWatertightSolid(m);
      const beta = maxOverhangDeg(m, p.chamfer);
      expect(beta, `${kind} beta=${beta.toFixed(2)}°`).toBeLessThanOrEqual(45);
      expect(supportStatus(beta), `${kind}`).toBe('ohne-stuetzen');
    }
  });

  test('Alle 12 Muster auf Zylinder bei Extremwerten (d = 1,4, k_min/k_max, H = 20): ≤ 45° und wasserdicht', () => {
    for (const kind of ACTIVE_SURFACE_KINDS) {
      for (const [H, density] of [[150, SURFACE_DENSITY_MIN], [150, SURFACE_DENSITY_MAX], [20, SURFACE_DENSITY_MAX]] as const) {
        const p = cyl({ H, surface: { kind, depth: SURFACE_DEPTH_MAX, density } });
        const m = buildMesh(p, 'preview');
        assertWatertightSolid(m);
        const beta = maxOverhangDeg(m, p.chamfer);
        expect(beta, `${kind} H=${H} k=${density} beta=${beta.toFixed(2)}°`).toBeLessThanOrEqual(45);
        expect(supportStatus(beta)).toBe('ohne-stuetzen');
      }
    }
  });

  test('Geeignete Vorlagen (Zylinder, Bauchig, Tulpe, Sanduhr, Schulterform) bleiben ohne-stuetzen; Vorlage 6 wasserdicht', () => {
    const suitable = TEMPLATES.filter((t) => t.id !== 'flasche-schlanker-hals');
    const bottle = TEMPLATES.find((t) => t.id === 'flasche-schlanker-hals')!;
    const bottleSmoothBeta = maxOverhangDeg(buildMesh(parseParams(bottle.params), 'preview'), bottle.params.chamfer);

    for (const kind of ACTIVE_SURFACE_KINDS) {
      const surf: SurfaceSpec = { kind, ...SURFACE_DEFAULTS[kind] };
      for (const t of suitable) {
        const p = parseParams({ ...t.params, surface: surf });
        const m = buildMesh(p, 'preview');
        assertWatertightSolid(m);
        const beta = maxOverhangDeg(m, p.chamfer);
        expect(beta, `${t.id} + ${kind} beta=${beta.toFixed(2)}°`).toBeLessThanOrEqual(45);
        expect(supportStatus(beta)).toBe('ohne-stuetzen');
      }
      // Vorlage 6 („Flasche mit schlankem Hals“) hat glatt bereits > 45° an der Schulter
      const pb = parseParams({ ...bottle.params, surface: surf });
      const mb = buildMesh(pb, 'preview');
      assertWatertightSolid(mb);
      const bb = maxOverhangDeg(mb, pb.chamfer);
      expect(supportStatus(bb), `flasche + ${kind}`).not.toBe('mit-stuetzen');
      expect(bb, `flasche + ${kind}`).toBeLessThanOrEqual(bottleSmoothBeta + 8);
    }
  });
});

describe('G18 Abwärtskompatibilität, Roundtrip & deutsche Zod-Meldungen', () => {
  test('v1-JSON und v1-Hash ohne Feld surface laden als glatt', () => {
    const v1Params = {
      H: 150,
      profile: [{ t: 0, r: 30 }, { t: 0.4, r: 45 }, { t: 1, r: 26 }],
      pattern: { kind: 'kreis' },
      twistDeg: 0,
      twistEase: 'linear',
      walls: 3,
      bottomLayers: 6,
      chamfer: 0.8,
    };
    const parsed = parseParams(v1Params);
    expect(parsed.surface).toEqual({ kind: 'glatt' });

    const v1Draft = JSON.stringify({
      app: 'vasenwerkstatt',
      v: 1,
      params: v1Params,
      templateId: 'bauchig',
      material: 'pla',
      purpose: 'unbekannt',
      potMm: 120,
      color: 'ton',
      name: '',
    });
    expect(decodeFile(v1Draft).params.surface).toEqual({ kind: 'glatt' });
  });

  test('Roundtrip encodeHash/decodeHash und encodeFile/decodeFile mit aktivem Oberflächenmuster', () => {
    const p = parseParams({ ...TEMPLATES[1]!.params, surface: { kind: 'kawung', depth: 0.9, density: 14 } });
    const d = {
      params: p,
      templateId: TEMPLATES[1]!.id,
      material: 'pla',
      purpose: 'unbekannt',
      potMm: 120,
      color: 'ton',
      name: '',
    };
    expect(decodeHash(encodeHash(d))).toEqual(d);
    expect(decodeFile(encodeFile(d))).toEqual(d);
  });

  test('Ungültige Surface-Werte erzeugen deutsche Klartextmeldungen ohne Zod-Englisch', () => {
    const base = TEMPLATES[0]!.params;
    expect(() => parseParams({ ...base, surface: { kind: 'kawung', depth: 5, density: 12 } })).toThrow(/Oberfläche.*Tiefe/);
    expect(() => parseParams({ ...base, surface: { kind: 'kawung', depth: 0.8, density: 99 } })).toThrow(/Oberfläche.*Dichte/);
    expect(() => parseParams({ ...base, surface: { kind: 'unbekannt', depth: 0.8, density: 12 } })).toThrow(/Oberfläche.*Muster/);
    expect(() => parseParamsJson(JSON.stringify({ ...base, surface: { kind: 'voronoi', depth: 0.1, density: 12 } }))).toThrow(/Oberfläche.*Tiefe/);
  });
});
