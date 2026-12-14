// Außenkontur je Höhenring, Normalen, Krümmung, exakter Innenversatz (Plan 3.2, 3.3).
import { evalPattern } from './pattern';
import { makeProfile, type Profile } from './profile';
import { surfaceOffset } from './surface';
import { floorThickness, type VaseParams } from './params';

export interface Ctx { p: VaseParams; prof: Profile }
export interface Ring {
  z: number; N: number;
  x: Float64Array; y: Float64Array;       // Außenpunkte P
  R: Float64Array; Rt: Float64Array; Rtt: Float64Array;
  nx: Float64Array; ny: Float64Array;     // horizontale Außennormale (Einheit)
  kappa: Float64Array;                    // >0 konvex
}

export const makeCtx = (p: VaseParams): Ctx => ({ p, prof: makeProfile(p.profile) });

/** Drehwinkel (rad) bei relativer Höhe t. */
export function twistAt(p: VaseParams, t: number): number {
  const f = p.twistEase === 'smooth' ? t * t * (3 - 2 * t) : t;
  return ((p.twistDeg * Math.PI) / 180) * f;
}

export function outerRing(ctx: Ctx, z: number, N: number): Ring {
  const { p, prof } = ctx;
  const t = z / p.H;
  const rp = prof.eval(t).r;
  const phi = twistAt(p, t);
  const fase = Math.max(0, p.chamfer - z);
  const a = (n: number) => new Float64Array(n);
  const ring: Ring = { z, N, x: a(N), y: a(N), R: a(N), Rt: a(N), Rtt: a(N), nx: a(N), ny: a(N), kappa: a(N) };
  for (let i = 0; i < N; i++) {
    const th = (2 * Math.PI * i) / N;
    const pv = evalPattern(p.pattern, th - phi);
    const R = rp * pv.rho - fase, Rt = rp * pv.d1, Rtt = rp * pv.d2;
    const c = Math.cos(th), s = Math.sin(th);
    const L = Math.hypot(R, Rt);
    ring.R[i] = R; ring.Rt[i] = Rt; ring.Rtt[i] = Rtt;
    ring.x[i] = R * c; ring.y[i] = R * s;
    ring.nx[i] = (R * c + Rt * s) / L; ring.ny[i] = (R * s - Rt * c) / L;
    ring.kappa[i] = (R * R + 2 * Rt * Rt - R * Rtt) / (L * L * L);
  }
  return ring;
}

/** Innenkontur Q = P − w·n (gleiche Punktzahl, abgeleitet von R_base). */
export function innerPoints(ring: Ring, w: number): { qx: Float64Array; qy: Float64Array } {
  const qx = new Float64Array(ring.N), qy = new Float64Array(ring.N);
  for (let i = 0; i < ring.N; i++) { qx[i] = ring.x[i]! - w * ring.nx[i]!; qy[i] = ring.y[i]! - w * ring.ny[i]!; }
  return { qx, qy };
}

/** Außenkontur mit Auswärts-Relief δ(θ − φ, z) ≥ 0 auf R_base (für das Außen-Mesh). */
export function surfaceOuterPoints(ctx: Ctx, ring: Ring): { x: Float64Array; y: Float64Array } {
  const { p } = ctx;
  const spec = p.surface;
  if (!spec || spec.kind === 'glatt') return { x: ring.x, y: ring.y };
  const N = ring.N;
  const phi = twistAt(p, ring.z / p.H);
  const zFade0 = Math.max(p.chamfer, floorThickness(p));
  const x = new Float64Array(N), y = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    const th = (2 * Math.PI * i) / N;
    const d = surfaceOffset(spec, th - phi, ring.z, p.H, zFade0);
    const rOut = ring.R[i]! + d;
    x[i] = rOut * Math.cos(th);
    y[i] = rOut * Math.sin(th);
  }
  return { x, y };
}
