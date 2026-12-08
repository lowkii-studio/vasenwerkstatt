// Profil r(t) in mm: kubische Hermite-Interpolation, Fritsch–Carlson mit Brodlie-Gewichtung (Plan 3.2).
import { H_MAX, H_MIN, PROFILE_DT_MIN, R_MAX, R_MIN } from './constants';

export interface ProfilePoint {
  t: number; // z / H, streng steigend, erster 0, letzter 1
  r: number; // mm
  m?: number; // eingefrorene Tangente dr/dt (mm je t)
}

export interface Profile {
  points: readonly ProfilePoint[];
  tangents: readonly number[];
  maxR: number;
  minR: number;
  eval(t: number): { r: number; dr: number };
}

/** Wirksame Tangenten: eingefrorene `m` gelten, sonst Brodlie/Fritsch–Carlson mit Begrenzer. */
function computeTangents(pts: readonly ProfilePoint[]): number[] {
  const n = pts.length;
  const h: number[] = [], d: number[] = [];
  for (let k = 0; k < n - 1; k++) {
    h.push(pts[k + 1]!.t - pts[k]!.t);
    d.push((pts[k + 1]!.r - pts[k]!.r) / h[k]!);
  }
  const m = new Array<number>(n).fill(0);
  if (n === 2) {
    m[0] = d[0]!; m[1] = d[0]!;
  } else {
    for (let k = 1; k < n - 1; k++) {
      const d0 = d[k - 1]!, d1 = d[k]!;
      if (d0 * d1 <= 0) { m[k] = 0; continue; }
      const w1 = 2 * h[k]! + h[k - 1]!, w2 = h[k]! + 2 * h[k - 1]!;
      m[k] = (w1 + w2) / (w1 / d0 + w2 / d1);
    }
    const end = (h0: number, h1: number, d0: number, d1: number) => {
      let v = ((2 * h0 + h1) * d0 - h0 * d1) / (h0 + h1);
      if (Math.sign(v) !== Math.sign(d0)) v = 0;
      else if (Math.abs(v) > 3 * Math.abs(d0)) v = 3 * d0;
      return v;
    };
    m[0] = end(h[0]!, h[1]!, d[0]!, d[1]!);
    m[n - 1] = end(h[n - 2]!, h[n - 3]!, d[n - 2]!, d[n - 3]!);
  }
  const frozen = pts.map((p) => p.m !== undefined);
  pts.forEach((p, k) => { if (p.m !== undefined) m[k] = p.m; });

  // Zweiter Durchlauf: Monotonie je Intervall (nur freie Enden werden verkleinert).
  for (let k = 0; k < n - 1; k++) {
    const dk = d[k]!;
    if (dk === 0) continue;
    const fa = frozen[k]!, fb = frozen[k + 1]!;
    if (fa && fb) continue;
    const a = m[k]! / dk, b = m[k + 1]! / dk;
    if (a * a + b * b <= 9) continue;
    if (!fa && !fb) {
      const tau = 3 / Math.sqrt(a * a + b * b);
      m[k] = tau * m[k]!; m[k + 1] = tau * m[k + 1]!;
    } else if (fa) {
      m[k + 1] = Math.sign(b) * Math.sqrt(Math.max(0, 9 - a * a)) * Math.abs(dk) * Math.sign(dk);
    } else {
      m[k] = Math.sign(a) * Math.sqrt(Math.max(0, 9 - b * b)) * Math.abs(dk) * Math.sign(dk);
    }
  }
  return m;
}

export function makeProfile(points: readonly ProfilePoint[]): Profile {
  if (points.length < 2) throw new Error('Profil braucht mindestens 2 Punkte');
  const tangents = computeTangents(points);
  const n = points.length;
  const rs = points.map((p) => p.r);
  return {
    points, tangents,
    maxR: Math.max(...rs), minR: Math.min(...rs),
    eval(t: number) {
      const tt = Math.min(1, Math.max(0, t));
      let k = 0;
      while (k < n - 2 && tt > points[k + 1]!.t) k++;
      const p0 = points[k]!, p1 = points[k + 1]!;
      const h = p1.t - p0.t, s = (tt - p0.t) / h;
      const s2 = s * s, s3 = s2 * s;
      const m0 = tangents[k]!, m1 = tangents[k + 1]!;
      const h00 = 2 * s3 - 3 * s2 + 1, h10 = s3 - 2 * s2 + s, h01 = -2 * s3 + 3 * s2, h11 = s3 - s2;
      const r = h00 * p0.r + h10 * h * m0 + h01 * p1.r + h11 * h * m1;
      const dh00 = 6 * s2 - 6 * s, dh10 = 3 * s2 - 4 * s + 1, dh01 = -dh00, dh11 = 3 * s2 - 2 * s;
      const dr = ((dh00 * p0.r + dh01 * p1.r) / h) + dh10 * m0 + dh11 * m1;
      return { r, dr };
    },
  };
}

/** Fügt auf der Kurve einen Punkt ein, ohne die Form zu ändern (Tangenten von k, neu, k+1 werden eingefroren). */
export function insertPointOnCurve(points: readonly ProfilePoint[], tStar: number): ProfilePoint[] {
  const prof = makeProfile(points);
  let k = 0;
  while (k < points.length - 2 && tStar > points[k + 1]!.t) k++;
  const a = points[k]!, b = points[k + 1]!;
  if (tStar - a.t < PROFILE_DT_MIN || b.t - tStar < PROFILE_DT_MIN) throw new Error('Zu nah an einem vorhandenen Punkt');
  const { r, dr } = prof.eval(tStar);
  const out = points.map((p) => ({ ...p }));
  out[k] = { ...a, m: prof.tangents[k]! };
  out[k + 1] = { ...b, m: prof.tangents[k + 1]! };
  // Endpunkt-Tangenten lesen die Sekanten der ersten/letzten zwei Intervalle; die geteilte Sekante verändert sie, also mit einfrieren.
  const n = points.length;
  if (k <= 1) out[0] = { ...out[0]!, m: prof.tangents[0]! };
  if (k >= n - 3) out[n - 1] = { ...out[n - 1]!, m: prof.tangents[n - 1]! };
  out.splice(k + 1, 0, { t: tStar, r, m: dr });
  return out;
}

/** Breite ändern: alle r und m proportional (Form bleibt erhalten). */
export function scaleWidth(points: readonly ProfilePoint[], factor: number): ProfilePoint[] {
  return points.map((p) => (p.m === undefined ? { t: p.t, r: p.r * factor } : { t: p.t, r: p.r * factor, m: p.m * factor }));
}

/** Höhe und Breite im selben Verhältnis ändern. Der Faktor wird begrenzt, damit alle Maße im erlaubten Bereich bleiben. */
export function scaleBoth(H: number, points: readonly ProfilePoint[], factor: number): { H: number; profile: ProfilePoint[]; limited: boolean } {
  const rs = points.map((p) => p.r);
  const f = Math.min(Math.max(factor, H_MIN / H, R_MIN / Math.min(...rs)), H_MAX / H, R_MAX / Math.max(...rs));
  const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x)); // gegen Rundungsreste an den Grenzen
  return { H: clamp(H * f, H_MIN, H_MAX), profile: scaleWidth(points, f).map((p) => ({ ...p, r: clamp(p.r, R_MIN, R_MAX) })), limited: Math.abs(f - factor) > 1e-9 };
}
