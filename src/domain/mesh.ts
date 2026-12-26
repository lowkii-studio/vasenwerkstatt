// Netzaufbau (Plan 3.4): ein geschlossener Hohlkörper mit Boden. Positionen in Float64 (für Three.js beim Laden wandeln).
import {
  DZ_EXPORT, DZ_PREVIEW, DZ_SURFACE_PREVIEW, N_THETA_EXPORT, N_THETA_PREVIEW,
  N_THETA_SURFACE_EXPORT, N_THETA_SURFACE_MAX_EXPORT, N_THETA_SURFACE_MAX_PREVIEW,
  N_THETA_SURFACE_PREVIEW, NZ_MAX_EXPORT, NZ_MAX_PREVIEW, NZ_SURFACE_MAX_PREVIEW,
} from './constants';
import { axisAt, grundrissCount } from './body';
import { innerPoints, makeCtx, outerRing, surfaceOuterPoints } from './contour';
import { floorThickness, patternCount, wallThickness, type VaseParams } from './params';

export type Quality = 'preview' | 'export';
export type Range = readonly [number, number]; // Dreiecksindex [von, bis)

export interface Mesh {
  positions: Float64Array;
  indices: Uint32Array;
  N: number;
  zOut: number[];      // Höhen aller Außenringe
  jb: number;          // Index des Rings z = b in zOut (erster Innenring)
  w: number; b: number;
  ranges: { outer: Range; inner: Range; bottom: Range; innerFloor: Range; rim: Range };
}

const hasSurface = (p: VaseParams) => !!p.surface && p.surface.kind !== 'glatt';
const gcd = (a: number, b: number): number => { while (b !== 0) { const t = a % b; a = b; b = t; } return a; };

/** Höhenringe: 0, c (falls > 0), b, danach gleichmäßig bis genau H. */
export function zLevels(p: VaseParams, q: Quality): { z: number[]; jb: number } {
  const b = floorThickness(p);
  const surf = hasSurface(p) || !!p.body; // Wildwuchs-Reliefs brauchen auch in der Vorschau feinere Ringe
  const dz = q === 'export' ? DZ_EXPORT : surf ? DZ_SURFACE_PREVIEW : DZ_PREVIEW;
  const nzMax = q === 'export' ? NZ_MAX_EXPORT : surf ? NZ_SURFACE_MAX_PREVIEW : NZ_MAX_PREVIEW;
  const z = [0];
  if (p.chamfer > 0) z.push(p.chamfer);
  const jb = z.length;
  z.push(b);
  const m = Math.max(1, Math.min(Math.ceil((p.H - b) / dz), nzMax - z.length));
  for (let k = 1; k <= m; k++) z.push(k === m ? p.H : b + ((p.H - b) * k) / m);
  return { z, jb };
}

/** Perioden, die das Netz treffen muss: bei Körperformen kgV aus unten, oben und Rippen (höchstens 512). */
export function periods(p: VaseParams): number {
  if (!p.body) return patternCount(p.pattern);
  const base = p.body.base ?? p.pattern;
  return [p.body.top ? grundrissCount(p.body.top) : 1, p.body.rippen?.count ?? 1, 2 * (p.body.ruesche?.count ?? 0.5)].reduce((k, n) => {
    const l = (k * n) / gcd(k, n);
    return l <= N_THETA_SURFACE_MAX_EXPORT ? l : k;
  }, grundrissCount(base));
}

export function thetaCount(p: VaseParams, q: Quality): number {
  const patK = periods(p);
  if (!hasSurface(p)) {
    const base = q === 'export' ? N_THETA_EXPORT : N_THETA_PREVIEW;
    return Math.ceil(base / patK) * patK;
  }
  const base = q === 'export' ? N_THETA_SURFACE_EXPORT : N_THETA_SURFACE_PREVIEW;
  const nMax = q === 'export' ? N_THETA_SURFACE_MAX_EXPORT : N_THETA_SURFACE_MAX_PREVIEW;
  const surfK = p.surface!.kind === 'glatt' ? 1 : p.surface!.density;
  const lcm = (patK * surfK) / gcd(patK, surfK);
  const step = lcm <= nMax ? lcm : patK;
  const n = Math.ceil(base / step) * step;
  return n <= nMax ? n : Math.floor(nMax / step) * step;
}

/** `N` nur für src/organic (feinere Motive); sonst immer thetaCount. */
export function buildMesh(p: VaseParams, q: Quality = 'export', N: number = thetaCount(p, q)): Mesh {
  const ctx = makeCtx(p);
  const w = wallThickness(p), b = floorThickness(p);
  const { z: zOut, jb } = zLevels(p, q);
  const nO = zOut.length, nI = nO - jb;
  const nv = (nO + nI) * N + 2;
  const pos = new Float64Array(nv * 3);
  const O = (j: number, i: number) => j * N + (i % N);
  const I = (j: number, i: number) => (nO + j) * N + (i % N);
  const cBot = (nO + nI) * N, cIn = cBot + 1;

  for (let j = 0; j < nO; j++) {
    const ring = outerRing(ctx, zOut[j]!, N);
    const out = surfaceOuterPoints(ctx, ring);
    for (let i = 0, v = O(j, 0) * 3; i < N; i++, v += 3) { pos[v] = out.x[i]!; pos[v + 1] = out.y[i]!; pos[v + 2] = zOut[j]!; }
    if (j >= jb) {
      const { qx, qy } = innerPoints(ring, w);
      for (let i = 0, v = I(j - jb, 0) * 3; i < N; i++, v += 3) { pos[v] = qx[i]!; pos[v + 1] = qy[i]!; pos[v + 2] = zOut[j]!; }
    }
  }
  pos.set([...axisAt(p.body, 0, p.H), 0], cBot * 3);
  pos.set([...axisAt(p.body, b / p.H, p.H), b], cIn * 3);

  const tris = new Uint32Array(6 * N * (nO + nI)); // Mäntel 6N(nO−1) + 6N(nI−1), Böden je 3N, Rand 6N
  let voll = 0;
  const tri = (a: number, b: number, c: number) => { tris[voll++] = a; tris[voll++] = b; tris[voll++] = c; };
  const mark = () => voll / 3;
  const s0 = mark();
  for (let j = 0; j < nO - 1; j++) for (let i = 0; i < N; i++) {
    const a = j * N + i, b = j * N + (i + 1 < N ? i + 1 : 0);
    tri(a, b, b + N); tri(a, b + N, a + N);
  }
  const s1 = mark();
  for (let j = 0; j < nI - 1; j++) for (let i = 0; i < N; i++) {
    const a = (nO + j) * N + i, b = (nO + j) * N + (i + 1 < N ? i + 1 : 0);
    tri(a, b + N, b); tri(a, a + N, b + N);
  }
  const s2 = mark();
  for (let i = 0; i < N; i++) tri(cBot, O(0, i + 1), O(0, i));
  const s3 = mark();
  for (let i = 0; i < N; i++) tri(cIn, I(0, i), I(0, i + 1));
  const s4 = mark();
  for (let i = 0; i < N; i++) { tri(O(nO - 1, i), O(nO - 1, i + 1), I(nI - 1, i + 1)); tri(O(nO - 1, i), I(nI - 1, i + 1), I(nI - 1, i)); }
  const s5 = mark();

  return {
    positions: pos, indices: tris, N, zOut, jb, w, b,
    ranges: { outer: [s0, s1], inner: [s1, s2], bottom: [s2, s3], innerFloor: [s3, s4], rim: [s4, s5] },
  };
}

/** Index-Helfer für Messungen: Außenring j / Innenring j (j bezogen auf jb). */
export const outerIdx = (m: Mesh, j: number, i: number) => j * m.N + (i % m.N);
export const innerIdx = (m: Mesh, j: number, i: number) => (m.zOut.length + j) * m.N + (i % m.N);

export function signedVolume(positions: Float64Array, indices: Uint32Array, from = 0, to = indices.length / 3): number {
  let v = 0;
  for (let t = from; t < to; t++) {
    const a = indices[3 * t]! * 3, b = indices[3 * t + 1]! * 3, c = indices[3 * t + 2]! * 3;
    const ax = positions[a]!, ay = positions[a + 1]!, az = positions[a + 2]!;
    const bx = positions[b]!, by = positions[b + 1]!, bz = positions[b + 2]!;
    const cx = positions[c]!, cy = positions[c + 1]!, cz = positions[c + 2]!;
    v += ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx);
  }
  return v / 6;
}

/** Export-Tor (Plan 3.4): wirft bei jedem Fehler, kein Export. */
// `euler`: 2 für geschlossene Körper (Vase), 0 für einen beidseitig offenen Schirm, null für Teile mit Durchbrüchen (Sockel).
export function assertWatertightSolid(m: Pick<Mesh, 'positions' | 'indices'>, euler: number | null = 2): void {
  const { positions: P, indices: T } = m;
  const nv = P.length / 3, F = T.length / 3;
  const directed = new Map<number, number>();
  const used = new Uint8Array(nv);
  for (let t = 0; t < F; t++) {
    const a = T[3 * t]!, b = T[3 * t + 1]!, c = T[3 * t + 2]!;
    if (a === b || b === c || a === c) throw new Error('Netz ungültig: Dreieck mit doppeltem Punkt');
    const A = a * 3, B = b * 3, C = c * 3;
    const e1x = P[B]! - P[A]!, e1y = P[B + 1]! - P[A + 1]!, e1z = P[B + 2]! - P[A + 2]!;
    const e2x = P[C]! - P[A]!, e2y = P[C + 1]! - P[A + 1]!, e2z = P[C + 2]! - P[A + 2]!;
    const cr = Math.hypot(e1y * e2z - e1z * e2y, e1z * e2x - e1x * e2z, e1x * e2y - e1y * e2x);
    if (!(cr > 1e-9)) throw new Error('Netz ungültig: entartetes Dreieck');
    used[a] = used[b] = used[c] = 1;
    for (const [u, v] of [[a, b], [b, c], [c, a]] as const) {
      const k = u * nv + v;
      directed.set(k, (directed.get(k) ?? 0) + 1);
    }
  }
  for (const [k, n] of directed) {
    if (n !== 1) throw new Error('Netz ungültig: Kante mehrfach verwendet');
    const u = Math.floor(k / nv), v = k - u * nv;
    if (directed.get(v * nv + u) !== 1) throw new Error('Netz ungültig: Kante ohne Gegenkante (Loch)');
  }
  let V = 0; for (const u of used) V += u;
  if (euler !== null && V - directed.size / 2 + F !== euler) throw new Error(`Netz ungültig: Euler-Zahl ≠ ${euler}`);
  if (!(signedVolume(P, T) > 0)) throw new Error('Netz ungültig: Volumen nicht positiv');
}
