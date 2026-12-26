// Freihandstrich → Profilpunkte (Plan 3.9): Fächer → Median → Gauß → RDP → Einsetzen.
import { PROFILE_DT_MIN, PROFILE_POINTS_MAX, R_MAX, R_MIN } from './constants';
import type { ProfilePoint } from './profile';

export interface StrokeSample { z: number; r: number } // mm

const BINS = 64;
const FULL_STROKE = 0.9;
const SNAP = 0.03;
const FULL_BUDGET = 8;

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

function median(a: number[]): number {
  const s = [...a].sort((x, y) => x - y);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

/** Linear füllen, Ränder konstant. */
function fillGaps(v: (number | undefined)[]): number[] {
  const idx = v.flatMap((x, i) => (x === undefined ? [] : [i]));
  return v.map((x, i) => {
    if (x !== undefined) return x;
    const lo = [...idx].reverse().find((j) => j < i), hi = idx.find((j) => j > i);
    if (lo === undefined) return v[hi!]!;
    if (hi === undefined) return v[lo]!;
    return v[lo]! + ((v[hi]! - v[lo]!) * (i - lo)) / (hi - lo);
  });
}

/** Gauß-Filter, an den Enden auf vorhandene Fächer beschnitten und neu normiert. */
function gauss(v: number[], sigma: number): number[] {
  if (sigma <= 0) return v;
  const R = Math.ceil(3 * sigma);
  return v.map((_, i) => {
    let sw = 0, s = 0;
    for (let d = -R; d <= R; d++) {
      const j = i + d;
      if (j < 0 || j >= v.length) continue;
      const w = Math.exp(-(d * d) / (2 * sigma * sigma));
      sw += w; s += w * v[j]!;
    }
    return s / sw;
  });
}

export function rdp(p: { z: number; r: number }[], eps: number): { z: number; r: number }[] {
  if (p.length < 3) return p;
  const a = p[0]!, b = p[p.length - 1]!;
  const dz = b.z - a.z, dr = b.r - a.r, len = Math.hypot(dz, dr) || 1;
  let worst = -1, wi = 0;
  for (let i = 1; i < p.length - 1; i++) {
    const dist = Math.abs(dz * (p[i]!.r - a.r) - dr * (p[i]!.z - a.z)) / len;
    if (dist > worst) { worst = dist; wi = i; }
  }
  if (worst <= eps) return [a, b];
  return [...rdp(p.slice(0, wi + 1), eps).slice(0, -1), ...rdp(p.slice(wi), eps)];
}

/** Punkte mit Abstand < Δt zum Vorgänger entfernen (Endpunkte bleiben). */
function enforceSpacing(p: { t: number; r: number }[]): { t: number; r: number }[] {
  const out = [p[0]!];
  for (let i = 1; i < p.length - 1; i++) {
    if (p[i]!.t - out[out.length - 1]!.t >= PROFILE_DT_MIN && p[p.length - 1]!.t - p[i]!.t >= PROFILE_DT_MIN) out.push(p[i]!);
  }
  out.push(p[p.length - 1]!);
  return out;
}

/**
 * Wandelt einen Strich in neue Profilpunkte um. `null`, wenn der Strich zu kurz ist (nichts ändern).
 * `smooth`: Gauß-σ in Fächern (Regler „ruhig ↔ genau“). `forceFull`: Strich reicht vom Boden bis zum Rand, egal wie weit er gezeichnet wurde.
 */
export function strokeToProfile(
  samples: readonly StrokeSample[], H: number, existing: readonly ProfilePoint[], smooth = 2, forceFull = false, fullBudget = FULL_BUDGET,
): ProfilePoint[] | null {
  if (samples.length < 2) return null;
  const s = samples.map((q) => ({ z: clamp(q.z, 0, H), r: clamp(q.r, R_MIN, R_MAX) }));
  const zmin = Math.min(...s.map((q) => q.z)), zmax = Math.max(...s.map((q) => q.z));
  const span = zmax - zmin;
  if (span < Math.max(5, 0.05 * H)) return null;

  // Fächer: Mittelpunkte von zmin bis zmax, je Fach Median von r.
  const bins: number[][] = Array.from({ length: BINS }, () => []);
  for (const q of s) bins[Math.round(((q.z - zmin) / span) * (BINS - 1))]!.push(q.r);
  const filled = fillGaps(bins.map((b) => (b.length ? median(b) : undefined)));
  const sm = gauss(filled, smooth);
  const curve = sm.map((r, j) => ({ z: zmin + (span * j) / (BINS - 1), r }));

  const full = forceFull || span / H >= FULL_STROKE; // forceFull: leere Zeichenfläche, der Strich ersetzt die ganze Form
  const tS = zmin / H < SNAP ? 0 : zmin / H;
  const tE = zmax / H > 1 - SNAP ? 1 : zmax / H;
  const kept = full ? [] : existing.filter((p) => p.t === 0 || p.t === 1 ? !(p.t >= tS - PROFILE_DT_MIN && p.t <= tE + PROFILE_DT_MIN) : p.t < tS - PROFILE_DT_MIN || p.t > tE + PROFILE_DT_MIN);
  const budget = full ? fullBudget : Math.max(2, PROFILE_POINTS_MAX - kept.length);

  let eps = clamp(0.008 * H, 0.3, 1.2);
  let simp = rdp(curve, eps);
  while (simp.length > budget) { eps *= 1.25; simp = rdp(curve, eps); }

  let stroke = simp.map((q, i) => ({ t: i === 0 ? (full ? 0 : tS) : i === simp.length - 1 ? (full ? 1 : tE) : q.z / H, r: q.r }));
  stroke = enforceSpacing(stroke);
  const merged = [...kept.map((p) => ({ t: p.t, r: p.r })), ...stroke].sort((a, b) => a.t - b.t);
  if (merged.length < 2) return null;
  return merged;
}
