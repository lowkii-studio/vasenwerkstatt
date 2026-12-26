// Druckprüfungen. Hier zuerst die Wandprüfungen 1–4 (Plan 3.3); Überhang, Standsicherheit folgen in Aufgabe 4.
import { INNER_RADIUS_MIN, KAPPA_SAFETY, WALL_DIST_TOL } from './constants';
import { innerPoints, makeCtx, outerRing, type Ring } from './contour';
import { thetaCount, zLevels, type Quality } from './mesh';
import { wallThickness, type VaseParams } from './params';

export type WallCode = 'kruemmung' | 'hals' | 'selbstschnitt' | 'abstand';
export interface WallIssue { code: WallCode; z: number; message: string }

const MSG: Record<WallCode, string> = {
  kruemmung: 'Die Spitzen sind zu fein für diese Wandstärke. Weniger Zähne, flachere Zähne oder weichere Ecken wählen.',
  hals: 'Die Öffnung wird innen zu eng (unter 2 mm). Den Hals etwas weiter machen.',
  selbstschnitt: 'Die Innenwand würde sich selbst durchdringen. Muster flacher oder gröber wählen.',
  abstand: 'Die Zähne sind schmaler als zwei Wände. Weniger Zähne oder flachere Zähne wählen.',
};

function segDist2(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  let t = l2 === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / l2;
  t = Math.max(0, Math.min(1, t));
  const ex = ax + t * dx - px, ey = ay + t * dy - py;
  return ex * ex + ey * ey;
}

/** Kürzester Abstand eines Punkts zur geschlossenen Polylinie (x, y). `skip`: Segmentindizes, die übersprungen werden. */
export function distToPolyline(px: number, py: number, x: ArrayLike<number>, y: ArrayLike<number>, skip?: (s: number) => boolean): number {
  const N = x.length;
  let best = Infinity;
  for (let s = 0; s < N; s++) {
    if (skip?.(s)) continue;
    const t = (s + 1) % N;
    const d = segDist2(px, py, x[s]!, y[s]!, x[t]!, y[t]!);
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}

/** Läuft der Umriss einmal rundum, ohne je zurückzugehen (vom Punkt cx, cy aus gesehen)? Dann kann er sich nicht schneiden. */
function laeuftRund(x: Float64Array, y: Float64Array, cx: number, cy: number): boolean {
  let runden = 0;
  for (let s = 0; s < x.length; s++) {
    const t = s + 1 < x.length ? s + 1 : 0, ax = x[s]! - cx, ay = y[s]! - cy, bx = x[t]! - cx, by = y[t]! - cy;
    if (ax * by - ay * bx <= 0) return false;
    if (ay < 0 && by >= 0) runden++;
  }
  return runden === 1;
}

function selfIntersects(x: Float64Array, y: Float64Array, cx: number, cy: number): boolean {
  if (laeuftRund(x, y, cx, cy)) return false;
  const N = x.length;
  const minx = new Float64Array(N), maxx = new Float64Array(N), miny = new Float64Array(N), maxy = new Float64Array(N);
  for (let s = 0; s < N; s++) {
    const t = (s + 1) % N;
    minx[s] = Math.min(x[s]!, x[t]!); maxx[s] = Math.max(x[s]!, x[t]!);
    miny[s] = Math.min(y[s]!, y[t]!); maxy[s] = Math.max(y[s]!, y[t]!);
  }
  const cross = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number) => (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  for (let s = 0; s < N; s++) for (let u = s + 2; u < N; u++) {
    if (s === 0 && u === N - 1) continue; // benachbart
    if (maxx[s]! < minx[u]! || maxx[u]! < minx[s]! || maxy[s]! < miny[u]! || maxy[u]! < miny[s]!) continue;
    const s2 = (s + 1) % N, u2 = (u + 1) % N;
    const d1 = cross(x[s]!, y[s]!, x[s2]!, y[s2]!, x[u]!, y[u]!), d2 = cross(x[s]!, y[s]!, x[s2]!, y[s2]!, x[u2]!, y[u2]!);
    const d3 = cross(x[u]!, y[u]!, x[u2]!, y[u2]!, x[s]!, y[s]!), d4 = cross(x[u]!, y[u]!, x[u2]!, y[u2]!, x[s2]!, y[s2]!);
    if (d1 * d2 < 0 && d3 * d4 < 0) return true;
  }
  return false;
}

/** Prüfungen 1–4 für einen Ring; liefert die verletzten Codes. */
export function checkRing(ring: Ring, w: number): WallCode[] {
  const out: WallCode[] = [];
  const kmax = 1 / (KAPPA_SAFETY * w);
  if (ring.kappa.some((k) => k >= kmax)) out.push('kruemmung');
  const { qx, qy } = innerPoints(ring, w);
  const N = ring.N;
  let rmin = Infinity;
  for (let i = 0; i < N; i++) rmin = Math.min(rmin, Math.hypot(qx[i]! - ring.cx, qy[i]! - ring.cy));
  if (rmin < INNER_RADIUS_MIN) out.push('hals');
  if (selfIntersects(qx, qy, ring.cx, ring.cy)) out.push('selbstschnitt');
  // Abstand jedes Innenpunkts zur Außenkontur. Ist ein Punkt der Kontur weit weg, sind es die nächsten auch: so viele Strecken überspringen.
  const { x, y } = ring, nah = w - WALL_DIST_TOL;
  let lang = 0;
  for (let s = 0; s < N; s++) { const t = s + 1 < N ? s + 1 : 0; lang = Math.max(lang, Math.sqrt((x[t]! - x[s]!) ** 2 + (y[t]! - y[s]!) ** 2)); }
  suche: for (let i = 0; i < N; i++) for (let k = 2; k < N - 2;) {
    const s = (i + k) % N, t = s + 1 < N ? s + 1 : 0, px = qx[i]!, py = qy[i]!, weit = Math.sqrt((x[s]! - px) ** 2 + (y[s]! - py) ** 2) - nah;
    if (weit > lang) { k += Math.floor(weit / lang); continue; }
    if (Math.sqrt(segDist2(px, py, x[s]!, y[s]!, x[t]!, y[t]!)) < nah) { out.push('abstand'); break suche; }
    k++;
  }
  return out;
}

/** Alle Ringe ab dem Innenboden prüfen; je Code der erste Fund (mit Höhe). */
export function wallIssues(p: VaseParams, q: Quality = 'export'): WallIssue[] {
  const ctx = makeCtx(p), N = thetaCount(p, q), w = wallThickness(p);
  const { z, jb } = zLevels(p, q);
  const found = new Map<WallCode, number>();
  for (let j = jb; j < z.length && found.size < 4; j++) {
    for (const c of checkRing(outerRing(ctx, z[j]!, N), w)) if (!found.has(c)) found.set(c, z[j]!);
  }
  return [...found].map(([code, zz]) => ({ code, z: zz, message: MSG[code] }));
}

// ---- Überhang (Plan 3.5) ----
import type { Mesh } from './mesh';
import { OVERHANG_HINT_DEG, OVERHANG_SUPPORT_DEG } from './constants';

export type SupportStatus = 'ohne-stuetzen' | 'grenzbereich' | 'mit-stuetzen';

/** Größter Überhangwinkel (Grad) am Außenmantel (ohne Fase) und am gesamten Innenmantel. */
export function maxOverhangDeg(m: Mesh, chamfer: number): number {
  const { positions: P, indices: T, ranges } = m;
  let best = 0; // Sinus des größten Winkels
  const scan = (from: number, to: number, skipFase: boolean) => {
    for (let t = from; t < to; t++) {
      const a = T[3 * t]! * 3, b = T[3 * t + 1]! * 3, c = T[3 * t + 2]! * 3;
      if (skipFase && Math.max(P[a + 2]!, P[b + 2]!, P[c + 2]!) <= chamfer + 1e-4) continue;
      const e1x = P[b]! - P[a]!, e1y = P[b + 1]! - P[a + 1]!, e1z = P[b + 2]! - P[a + 2]!;
      const e2x = P[c]! - P[a]!, e2y = P[c + 1]! - P[a + 1]!, e2z = P[c + 2]! - P[a + 2]!;
      const nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
      if (nz >= 0) continue;
      const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
      if (len >= 1e-12 && -nz / len > best) best = -nz / len;
    }
  };
  scan(ranges.outer[0], ranges.outer[1], true);
  scan(ranges.inner[0], ranges.inner[1], false);
  return Math.asin(Math.min(1, best)) * (180 / Math.PI);
}

export function supportStatus(maxBeta: number): SupportStatus {
  return maxBeta > OVERHANG_SUPPORT_DEG ? 'mit-stuetzen' : maxBeta > OVERHANG_HINT_DEG ? 'grenzbereich' : 'ohne-stuetzen';
}
