// Standsicherheit (Plan 3.8): Schwerpunkt leer/gefüllt, Stützfläche, Kippwinkel, Fuß verbreitern.
import {
  ALPHA_TARGET_DEG, DENSITY_PLA, DENSITY_WATER, H_MIN, R_MAX, WATER_FILL,
} from './constants';
import { axisAt } from './body';
import { innerPoints, makeCtx, outerRing } from './contour';
import { buildMesh, innerIdx, outerIdx, type Mesh, type Quality } from './mesh';
import { wallThickness, type VaseParams } from './params';

class Acc {
  V = 0; sx = 0; sy = 0; sz = 0;
  tri(a: number[], b: number[], c: number[]) {
    const v = (a[0]! * (b[1]! * c[2]! - b[2]! * c[1]!) - a[1]! * (b[0]! * c[2]! - b[2]! * c[0]!) + a[2]! * (b[0]! * c[1]! - b[1]! * c[0]!)) / 6;
    this.V += v;
    this.sx += (v * (a[0]! + b[0]! + c[0]!)) / 4; this.sy += (v * (a[1]! + b[1]! + c[1]!)) / 4; this.sz += (v * (a[2]! + b[2]! + c[2]!)) / 4;
  }
}

const pt = (P: Float64Array, i: number) => [P[3 * i]!, P[3 * i + 1]!, P[3 * i + 2]!];

/** Andrew's Monotone Chain, CCW. */
export function convexHull(pts: [number, number][]): [number, number][] {
  const s = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o: number[], a: number[], b: number[]) => (a[0]! - o[0]!) * (b[1]! - o[1]!) - (a[1]! - o[1]!) * (b[0]! - o[0]!);
  const lo: [number, number][] = [], up: [number, number][] = [];
  for (const p of s) { while (lo.length >= 2 && cr(lo[lo.length - 2]!, lo[lo.length - 1]!, p) <= 0) lo.pop(); lo.push(p); }
  for (const p of [...s].reverse()) { while (up.length >= 2 && cr(up[up.length - 2]!, up[up.length - 1]!, p) <= 0) up.pop(); up.push(p); }
  return [...lo.slice(0, -1), ...up.slice(0, -1)];
}

export interface Stability {
  alphaEmpty: number; alphaFilled: number; alpha: number;
  critical: 'leer' | 'gefüllt';
  zsEmpty: number; zsFilled: number;
}

function tiltDeg(hull: [number, number][], cx: number, cy: number, zs: number): number {
  let d = Infinity;
  for (let k = 0; k < hull.length; k++) {
    const a = hull[k]!, b = hull[(k + 1) % hull.length]!;
    const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy);
    d = Math.min(d, ((cx - a[0]) * -dy + (cy - a[1]) * dx) / L);
  }
  return (Math.atan2(d, zs) * 180) / Math.PI;
}

/** Wasserkörper bis z_w als geschlossenes Hilfsnetz, per Tetraeder integriert. Modell „statisches Wasser“. */
function waterAcc(p: VaseParams, m: Mesh): Acc {
  const N = m.N, P = m.positions, b = m.b;
  const zw = b + WATER_FILL * (p.H - b);
  const rings: number[][][] = [];
  for (let j = m.jb; j < m.zOut.length; j++) {
    if (m.zOut[j]! >= zw - 1e-9) break;
    rings.push(Array.from({ length: N }, (_, i) => pt(P, innerIdx(m, j - m.jb, i))));
  }
  const ringW = outerRing(makeCtx(p), zw, N);
  const top = innerPoints(ringW, wallThickness(p));
  rings.push(Array.from({ length: N }, (_, i) => [top.qx[i]!, top.qy[i]!, zw]));
  const acc = new Acc();
  const cIn = [...axisAt(p.body, b / p.H, p.H), b], cW = [ringW.cx, ringW.cy, zw];
  for (let i = 0; i < N; i++) {
    const i1 = (i + 1) % N;
    acc.tri(cIn, rings[0]![i1]!, rings[0]![i]!);
    for (let j = 0; j < rings.length - 1; j++) {
      const A = rings[j]!, B = rings[j + 1]!;
      acc.tri(A[i]!, A[i1]!, B[i1]!); acc.tri(A[i]!, B[i1]!, B[i]!);
    }
    const T = rings[rings.length - 1]!;
    acc.tri(cW, T[i]!, T[i1]!);
  }
  return acc;
}

function solid({ positions: P, indices: T }: Mesh): Acc {
  const s = new Acc();
  for (let t = 0; t < T.length / 3; t++) s.tri(pt(P, T[3 * t]!), pt(P, T[3 * t + 1]!), pt(P, T[3 * t + 2]!));
  return s;
}

/** `core` (Wildwuchs): Alles außerhalb des glatten Körpers `base` ist nur zum Anteil `fill` gefüllt. */
export function stability(p: VaseParams, m: Mesh, core?: { base: Mesh; fill: number }): Stability {
  const P = m.positions;
  const s = solid(m);
  if (core) {
    const b = solid(core.base);
    for (const k of ['V', 'sx', 'sy', 'sz'] as const) s[k] = b[k] + core.fill * (s[k] - b[k]);
  }
  const hull = convexHull(Array.from({ length: m.N }, (_, i) => [P[3 * outerIdx(m, 0, i)]!, P[3 * outerIdx(m, 0, i) + 1]!] as [number, number]));
  const ms = s.V * DENSITY_PLA, cxs = s.sx / s.V, cys = s.sy / s.V, czs = s.sz / s.V;
  const w = waterAcc(p, m);
  const mw = w.V * DENSITY_WATER, M = ms + mw;
  const cx = (ms * cxs + mw * (w.sx / w.V)) / M, cy = (ms * cys + mw * (w.sy / w.V)) / M, cz = (ms * czs + mw * (w.sz / w.V)) / M;
  const alphaEmpty = tiltDeg(hull, cxs, cys, czs), alphaFilled = tiltDeg(hull, cx, cy, cz);
  return {
    alphaEmpty, alphaFilled, alpha: Math.min(alphaEmpty, alphaFilled),
    critical: alphaFilled < alphaEmpty ? 'gefüllt' : 'leer', zsEmpty: czs, zsFilled: cz,
  };
}

export const alphaOf = (p: VaseParams, q: Quality = 'preview') => stability(p, buildMesh(p, q)).alpha;

export type WidenResult =
  | { reachable: true; params: VaseParams; r0Old: number; r0New: number }
  | { reachable: false; widthMm?: number; heightMm?: number; axisMm?: number };

/** Kleinster Parameterwert in [lo, hi] mit f(x) ≥ target (f steigend); null, wenn selbst hi nicht reicht. */
function bisectUp(f: (x: number) => number, lo: number, hi: number, target: number): number | null {
  if (f(hi) < target) return null;
  if (f(lo) >= target) return lo;
  for (let i = 0; i < 30; i++) { const mid = (lo + hi) / 2; if (f(mid) >= target) hi = mid; else lo = mid; }
  return hi;
}

/** „Fuß verbreitern“: nur untere Punkte, nie breiter als die breiteste Stelle (Plan 3.8). */
export function widenFootToTarget(p: VaseParams, target = ALPHA_TARGET_DEG): WidenResult {
  const pts = p.profile;
  const r0Old = pts[0]!.r, r0Max = Math.max(...pts.slice(1).map((q) => q.r));
  const withR0 = (r0: number, u = 0): VaseParams => {
    const profile = pts.map((q) => ({ ...q }));
    profile[0] = { t: 0, r: r0 };
    if (u > 0 && profile.length > 2) profile[1] = { t: profile[1]!.t, r: profile[1]!.r + u * (r0Max - profile[1]!.r) };
    return { ...p, profile };
  };
  const margin = target + 0.05;
  let result: VaseParams | null = null;
  if (r0Old < r0Max) {
    const u = bisectUp((x) => alphaOf(withR0(x)), r0Old, r0Max, margin);
    if (u !== null) result = withR0(u);
    else if (pts.length > 2) {
      const v = bisectUp((x) => alphaOf(withR0(r0Max, x)), 0, 1, margin);
      if (v !== null) result = withR0(r0Max, v);
    }
  }
  if (result) return { reachable: true, params: result, r0Old, r0New: result.profile[0]!.r };

  // Nicht erreichbar: Vorschläge berechnen.
  const maxR = Math.max(...pts.map((q) => q.r));
  const scaleW = (s: number): VaseParams => ({ ...p, profile: pts.map((q) => ({ t: q.t, r: q.r * s })) });
  const sMax = R_MAX / maxR;
  const sW = bisectUp((s) => alphaOf(scaleW(s)), 1, sMax, margin);
  const lowerH = (() => { // größte Höhe mit α ≥ Ziel (α fällt mit H)
    if (alphaOf({ ...p, H: H_MIN }) < margin) return null;
    let lo = H_MIN, hi = p.H;
    for (let i = 0; i < 30; i++) { const mid = (lo + hi) / 2; if (alphaOf({ ...p, H: mid }) >= margin) lo = mid; else hi = mid; }
    return lo;
  })();
  const achse = p.body?.achse;
  const axis = achse && (() => { // größte Auslenkung, die noch steht
    const at = (mm: number) => alphaOf({ ...p, body: { ...p.body, achse: { ...achse, mm } } });
    if (at(0) < margin) return undefined;
    let lo = 0, hi = achse.mm;
    for (let i = 0; i < 30; i++) { const mid = (lo + hi) / 2; if (at(mid) >= margin) lo = mid; else hi = mid; }
    return Math.floor(Math.abs(lo));
  })();
  return {
    reachable: false,
    axisMm: axis,
    widthMm: sW === null ? undefined : Math.ceil(2 * maxR * sW),
    heightMm: lowerH === null ? undefined : Math.floor(lowerH),
  };
}
