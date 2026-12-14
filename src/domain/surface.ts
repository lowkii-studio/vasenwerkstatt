// Stützenfreie Oberflächenmuster S(θ, z) und Auswärts-Relief δ(θ, z) ≥ 0 (Plan 3.2a, Revision 5).
import {
  SURFACE_DENSITY_MAX, SURFACE_DENSITY_MIN, SURFACE_DEPTH_MAX, SURFACE_DEPTH_MIN,
  SURFACE_FADE_BOT_MAX_MM, SURFACE_FADE_TOP_MM,
} from './constants';

export const ACTIVE_SURFACE_KINDS = [
  'kanneluren',
  'diamant',
  'korbgeflecht',
  'voronoi',
  'lamellen',
  'schuppen',
  'flechtzopf',
  'baumrinde',
  'koralle',
  'kawung',
  'ukir',
  'lotus-kerbschnitt',
] as const;

export type ActiveSurfaceKind = (typeof ACTIVE_SURFACE_KINDS)[number];
export type SurfaceKind = 'glatt' | ActiveSurfaceKind;

export type SurfaceSpec =
  | { kind: 'glatt' }
  | { kind: ActiveSurfaceKind; depth: number; density: number };

export const SURFACE_DEFAULTS: Record<ActiveSurfaceKind, { depth: number; density: number }> = {
  kanneluren: { depth: 0.8, density: 20 },
  diamant: { depth: 0.8, density: 16 },
  korbgeflecht: { depth: 0.7, density: 12 },
  voronoi: { depth: 0.8, density: 14 },
  lamellen: { depth: 0.7, density: 12 },
  schuppen: { depth: 0.8, density: 16 },
  flechtzopf: { depth: 0.8, density: 12 },
  baumrinde: { depth: 0.9, density: 18 },
  koralle: { depth: 0.8, density: 14 },
  kawung: { depth: 0.8, density: 12 },
  ukir: { depth: 0.8, density: 10 },
  'lotus-kerbschnitt': { depth: 0.8, density: 14 },
};

const TAU = 2 * Math.PI;
const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const mod1 = (x: number) => {
  const r = x - Math.floor(x);
  return r >= 1 ? 0 : r;
};
const modN = (i: number, n: number) => ((i % n) + n) % n;
const smoothstep01 = (t: number) => {
  const x = clamp01(t);
  return x * x * (3 - 2 * x);
};
const smoothstep = (e0: number, e1: number, x: number) => smoothstep01((x - e0) / (e1 - e0));
const quintic = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

/** Deterministischer 32-Bit-Hash → [0, 1), kein Math.random(). */
function hash01(ix: number, iy: number, salt: number): number {
  let h = Math.imul(ix | 0, 374761393) ^ Math.imul(iy | 0, 668265263) ^ Math.imul(salt | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Periodisches 2D-Wert-Rauschen in u (Periode k) und kontinuierlich in v. */
function valueNoise2D(u: number, v: number, k: number, salt: number): number {
  const iu = Math.floor(u), iv = Math.floor(v);
  const fu = quintic(u - iu), fv = quintic(v - iv);
  const u0 = modN(iu, k), u1 = modN(iu + 1, k);
  const n00 = hash01(u0, iv, salt);
  const n10 = hash01(u1, iv, salt);
  const n01 = hash01(u0, iv + 1, salt);
  const n11 = hash01(u1, iv + 1, salt);
  const nx0 = n00 + fu * (n10 - n00);
  const nx1 = n01 + fu * (n11 - n01);
  return nx0 + fv * (nx1 - nx0);
}

/** Streng 2π-periodische, deterministische Oberflächenfunktion S(α, z) ∈ [0, 1] mit gekoppelter λ_z-Schranke. */
export function evalSurfacePattern(spec: SurfaceSpec, alpha: number, z: number, zFade0 = 0): number {
  if (spec.kind === 'glatt') return 0;
  const k = Math.max(SURFACE_DENSITY_MIN, Math.min(SURFACE_DENSITY_MAX, Math.round(spec.density)));
  const d = Math.max(SURFACE_DEPTH_MIN, Math.min(SURFACE_DEPTH_MAX, spec.depth));
  const zz = Math.max(0, z - zFade0);
  const uNorm = mod1(alpha / TAU);
  const u = k * uNorm;

  switch (spec.kind) {
    case 'kanneluren':
      return 0.5 * (1 + Math.cos(k * alpha));

    case 'diamant': {
      const lz = Math.max(250 / k, 4.5 * d);
      const p = u + zz / lz;
      const q = u - zz / lz;
      const tp = Math.abs(2 * mod1(p) - 1);
      const tq = Math.abs(2 * mod1(q) - 1);
      return clamp01(1 - Math.max(tp, tq));
    }

    case 'korbgeflecht': {
      const lz = Math.max(250 / k, 15 * d);
      const v = zz / lz;
      const sx = Math.sin(TAU * u);
      const sy = Math.sin(TAU * v);
      const cross = sx * sy;
      const strandX = sx * sx * (0.55 + 0.45 * cross);
      const strandY = sy * sy * (0.55 - 0.45 * cross);
      return clamp01(Math.max(strandX, strandY));
    }

    case 'voronoi': {
      const lz = Math.max(280 / k, 13 * d);
      const v = zz / lz;
      const iu = Math.floor(u), iv = Math.floor(v);
      let d1 = Infinity, d2 = Infinity;
      for (let dj = -1; dj <= 1; dj++) {
        const cy = iv + dj;
        for (let di = -1; di <= 1; di++) {
          const cx = iu + di;
          const wx = modN(cx, k);
          const jx = 0.2 + 0.6 * hash01(wx, cy, 11);
          const jy = 0.2 + 0.6 * hash01(wx, cy, 37);
          const dist = Math.hypot(cx + jx - u, cy + jy - v);
          if (dist < d1) { d2 = d1; d1 = dist; }
          else if (dist < d2) { d2 = dist; }
        }
      }
      return smoothstep(0, 0.65, d2 - d1);
    }

    case 'lamellen': {
      const lz = Math.max(180 / k, 8 * d);
      return 0.5 * (1 + Math.sin((TAU * zz) / lz + 0.8 * Math.sin(k * alpha)));
    }

    case 'schuppen': {
      const lz = Math.max(250 / k, 7 * d);
      const v = zz / lz;
      const iu = Math.floor(u), iv = Math.floor(v);
      let best = 0;
      for (let dj = -1; dj <= 1; dj++) {
        const cy = iv + dj;
        const shift = (cy & 1) !== 0 ? 0.5 : 0;
        for (let di = -1; di <= 1; di++) {
          const cx = iu + di;
          const dx = u - (cx + 0.5 + shift);
          const dy = v - cy;
          if (dy < -0.2 || dy > 1.05 || Math.abs(dx) > 0.62) continue;
          const rise = smoothstep01((dy + 0.15) / 0.8);
          const arch = smoothstep(1.0, 0.62, Math.hypot(dx / 0.58, Math.max(0, dy - 0.2) / 0.78));
          const side = smoothstep(0.6, 0.28, Math.abs(dx));
          best = Math.max(best, rise * arch * side);
        }
      }
      return clamp01(best);
    }

    case 'flechtzopf': {
      const lz = Math.max(260 / k, 12 * d);
      const w = (TAU * zz) / lz;
      const s1 = 0.5 + 0.5 * Math.cos(k * alpha + w);
      const s2 = 0.5 + 0.5 * Math.cos(k * alpha - w);
      const over = Math.cos(k * alpha);
      const b1 = s1 * (0.65 + 0.35 * over);
      const b2 = s2 * (0.65 - 0.35 * over);
      return clamp01(Math.max(b1, b2));
    }

    case 'baumrinde': {
      const lz = Math.max(600 / k, 11 * d);
      const v = zz / lz;
      const uw = u + 0.2 * Math.sin(Math.PI * v);
      const n1 = valueNoise2D(uw, v, k, 101);
      const n2 = valueNoise2D(uw * 2, v * 2, k * 2, 211);
      const n = (n1 + 0.35 * n2) / 1.35;
      return clamp01(1 - Math.abs(2 * n - 1));
    }

    case 'koralle': {
      const lz = Math.max(280 / k, 15 * d);
      const w = (TAU * zz) / lz;
      return 0.5 + 0.5 * Math.sin(k * alpha + 1.4 * Math.sin(w) + 0.6 * Math.cos(2 * k * alpha - w));
    }

    case 'kawung': {
      const lz = Math.max(250 / k, 12 * d);
      const fx = mod1(u);
      const fy = mod1(zz / lz);
      const ax = Math.abs(fx - 0.5);
      const ay = Math.abs(fy - 0.5);
      const along = (ax + ay) * Math.SQRT1_2;
      const perp = Math.abs(ax - ay) * Math.SQRT1_2;
      const dist = Math.hypot((along - 0.34) / 0.28, perp / 0.2);
      const petal = smoothstep(1.0, 0.0, dist);
      const center = smoothstep(0.18, 0.0, Math.hypot(ax, ay));
      return clamp01(Math.max(petal, 0.75 * center));
    }

    case 'ukir': {
      const lz = Math.max(280 / k, 12 * d);
      const w = (TAU * zz) / lz;
      const sway = 0.22 * Math.sin(w);
      const a = Math.pow(0.5 + 0.5 * Math.cos(TAU * (u - sway)), 1.3);
      const b = Math.pow(0.5 + 0.5 * Math.cos(TAU * (u + sway)), 1.3);
      const lobe = 0.5 + 0.5 * Math.cos(w);
      return clamp01(Math.max(a * (0.55 + 0.45 * lobe), b * (0.55 + 0.45 * (1 - lobe))));
    }

    case 'lotus-kerbschnitt': {
      const lz = Math.max(250 / k, 10 * d);
      const v = zz / lz;
      const iu = Math.floor(u), iv = Math.floor(v);
      let best = 0;
      for (let dj = -1; dj <= 1; dj++) {
        const cy = iv + dj;
        const shift = (cy & 1) !== 0 ? 0.5 : 0;
        for (let di = -1; di <= 1; di++) {
          const cx = iu + di;
          const dx = u - (cx + 0.5 + shift);
          const dy = v - cy;
          if (dy <= 0 || dy >= 1.05 || Math.abs(dx) > 0.55) continue;
          const halfW = 0.48 * Math.pow(Math.sin(Math.PI * Math.min(1, dy)), 0.75);
          const t = Math.abs(dx) / Math.max(0.05, halfW);
          if (t >= 1) continue;
          const rim = smoothstep(1.0, 0.45, t);
          const rib = 1 - 0.55 * smoothstep(0.32, 0.0, t);
          const vFade = smoothstep(0.0, 0.45, dy) * smoothstep(1.05, 0.65, dy);
          best = Math.max(best, rim * rib * vFade);
        }
      }
      return clamp01(best);
    }
  }
}

/** Vertikale Ein- und Ausblendung: 0 für z ≤ zFade0 (Boden/Fase) und z = H (oberer Randring). */
export function surfaceFade(z: number, H: number, zFade0: number): number {
  if (z <= zFade0 || z >= H) return 0;
  const lTop = Math.min(SURFACE_FADE_TOP_MM, Math.max(1, (H - zFade0) / 4));
  const lBot = Math.min(SURFACE_FADE_BOT_MAX_MM, Math.max(2, (H - zFade0 - lTop) / 3));
  const fBot = smoothstep01((z - zFade0) / lBot);
  const fTop = smoothstep01((H - z) / lTop);
  return fBot * fTop;
}

/** Auswärts-Relief δ(θ − φ, z) ≥ 0 in Millimetern. */
export function surfaceOffset(spec: SurfaceSpec, alpha: number, z: number, H: number, zFade0: number): number {
  if (spec.kind === 'glatt') return 0;
  const fade = surfaceFade(z, H, zFade0);
  if (fade <= 0) return 0;
  return spec.depth * fade * evalSurfacePattern(spec, alpha, z, zFade0);
}
