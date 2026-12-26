// Außenkontur je Höhenring, Normalen, Krümmung, exakter Innenversatz (Plan 3.2, 3.3).
import { limitRadii } from './limit';
import { axisAt, bodyRadius, drehrund } from './body';
import { DZ_EXPORT } from './constants';
import { evalPattern } from './pattern';
import { makeProfile, type Profile } from './profile';
import { surfaceOffset } from './surface';
import { floorThickness, type VaseParams } from './params';

export interface Ctx { p: VaseParams; prof: Profile; tables: Map<number, BodyTable> }
interface BodyTable { z: number[]; rows: Float64Array[]; clipped: number }
export interface Ring {
  z: number; N: number;
  cx: number; cy: number;                 // Achszentrum (0, 0 bei gerader Achse)
  x: Float64Array; y: Float64Array;       // Außenpunkte P
  R: Float64Array; Rt: Float64Array; Rtt: Float64Array;
  nx: Float64Array; ny: Float64Array;     // horizontale Außennormale (Einheit)
  kappa: Float64Array;                    // >0 konvex
}

// Körperformen (Wildwuchs) teilen sich ihre Tabellen: Netz, Schirm, Sockel und Prüfung fragen für denselben Entwurf dasselbe.
// ponytail: setzt voraus, dass Parameter mit `body` nach dem ersten Rechnen nicht verändert, sondern neu gebaut werden (toParams, buildDesign).
const bekannt = new WeakMap<VaseParams, Ctx>();
export function makeCtx(p: VaseParams): Ctx {
  const hit = p.body && bekannt.get(p);
  if (hit) return hit;
  const ctx: Ctx = { p, prof: makeProfile(p.profile), tables: new Map() };
  if (p.body) bekannt.set(p, ctx);
  return ctx;
}

const kreise = new Map<number, { c: Float64Array; s: Float64Array }>();
/** Kosinus und Sinus der N gleichmäßig verteilten Winkel, je Netzgröße einmal gerechnet. */
export function kreis(N: number): { c: Float64Array; s: Float64Array } {
  let k = kreise.get(N);
  if (!k) {
    k = { c: new Float64Array(N), s: new Float64Array(N) };
    for (let i = 0; i < N; i++) { const th = (2 * Math.PI * i) / N; k.c[i] = Math.cos(th); k.s[i] = Math.sin(th); }
    if (kreise.size >= 16) kreise.clear();
    kreise.set(N, k);
  }
  return k;
}

/** Drehwinkel (rad) bei relativer Höhe t. */
export function twistAt(p: VaseParams, t: number): number {
  const f = p.twistEase === 'smooth' ? t * t * (3 - 2 * t) : t;
  return ((p.twistDeg * Math.PI) / 180) * f;
}

/** Körperradien auf feinem Höhenraster, beidseitig begrenzt. Lineares Zwischenwerten bleibt begrenzt. */
export function bodyTable(ctx: Ctx, N: number): BodyTable {
  const hit = ctx.tables.get(N);
  if (hit) return hit;
  const { p, prof } = ctx;
  const m = Math.ceil(p.H / DZ_EXPORT);
  const z = Array.from({ length: m + 1 }, (_, j) => (p.H * j) / m);
  const shift: Float64Array[] = [], side: Float64Array[] = [], raw: Float64Array[] = [], { c, s: sn } = kreis(N), rund = drehrund(p.body!, p.pattern), krumm = !!p.body!.achse;
  for (const zz of z) {
    const t = zz / p.H, rp = prof.eval(t).r, phi = twistAt(p, t), [cx, cy] = axisAt(p.body, t, p.H);
    const s = new Float64Array(N), e = new Float64Array(N), r = new Float64Array(N);
    if (krumm) for (let i = 0; i < N; i++) { s[i] = cx * c[i]! + cy * sn[i]!; e[i] = cy * c[i]! - cx * sn[i]!; } // die Achse zählt je Winkel mit
    const fest = rund ? bodyRadius(p.body!, p.pattern, rp, 0, t) : 0;
    for (let i = 0; i < N; i++) r[i] = (rund ? fest : bodyRadius(p.body!, p.pattern, rp, (2 * Math.PI * i) / N - phi, t)) + s[i]!;
    shift.push(s); side.push(e); raw.push(r);
  }
  const rows = limitRadii(raw, z, { both: true, side: krumm ? side : undefined });
  let cut = 0;
  for (let j = 0; j < rows.length; j++) {
    const row = rows[j]!, vor = raw[j]!, s = shift[j]!;
    for (let i = 0; i < N; i++) { if (vor[i]! - row[i]! > 0.3) cut++; row[i] = row[i]! - s[i]!; }
  }
  const table = { z, rows, clipped: cut / (z.length * N) };
  ctx.tables.set(N, table);
  return table;
}

export function outerRing(ctx: Ctx, z: number, N: number): Ring {
  const { p, prof } = ctx;
  const t = z / p.H;
  const rp = prof.eval(t).r;
  const phi = twistAt(p, t);
  const fase = Math.max(0, p.chamfer - z);
  const a = (n: number) => new Float64Array(n);
  const [cx, cy] = axisAt(p.body, t, p.H);
  const ring: Ring = { z, N, cx, cy, x: a(N), y: a(N), R: a(N), Rt: a(N), Rtt: a(N), nx: a(N), ny: a(N), kappa: a(N) };
  let row: Float64Array | null = null;
  if (p.body) {
    const tab = bodyTable(ctx, N), f = t * (tab.z.length - 1);
    const j = Math.max(0, Math.min(tab.z.length - 2, Math.floor(f))), u = f - j;
    const A = tab.rows[j]!, B = tab.rows[j + 1]!;
    row = new Float64Array(N);
    for (let i = 0; i < N; i++) row[i] = A[i]! + u * (B[i]! - A[i]!);
  }
  const h = (2 * Math.PI) / N, trig = kreis(N);
  for (let i = 0; i < N; i++) {
    let R: number, Rt: number, Rtt: number;
    if (row) {
      const prev = row[i ? i - 1 : N - 1]!, next = row[i + 1 < N ? i + 1 : 0]!;
      R = row[i]! - fase; Rt = (next - prev) / (2 * h); Rtt = (next - 2 * row[i]! + prev) / (h * h);
    } else {
      const pv = evalPattern(p.pattern, (2 * Math.PI * i) / N - phi);
      R = rp * pv.rho - fase; Rt = rp * pv.d1; Rtt = rp * pv.d2;
    }
    const c = trig.c[i]!, s = trig.s[i]!, L = Math.sqrt(R * R + Rt * Rt);
    ring.R[i] = R; ring.Rt[i] = Rt; ring.Rtt[i] = Rtt;
    ring.x[i] = cx + R * c; ring.y[i] = cy + R * s;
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
    x[i] = ring.cx + rOut * Math.cos(th);
    y[i] = ring.cy + rOut * Math.sin(th);
  }
  return { x, y };
}
