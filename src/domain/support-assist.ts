// Ein-Klick-Hilfen „Ohne Stützen druckbar“ (Plan 3.5a). Reine Funktionen, die Eingabe bleibt unverändert (Undo = alter Wert).
import { ALPHA_MIN_DEG, H_MAX, OVERHANG_TARGET_DEG, R_MIN } from './constants';
import { maxOverhangDeg, wallIssues } from './checks';
import { buildMesh, type Quality } from './mesh';
import { makeProfile, type ProfilePoint } from './profile';
import { rdp } from './sketch';
import { stability } from './stability';
import type { VaseParams } from './params';

const K = 64;
const TAN_TARGET = Math.tan((OVERHANG_TARGET_DEG * Math.PI) / 180);

export const maxBeta = (p: VaseParams, q: Quality = 'preview') => maxOverhangDeg(buildMesh(p, q), p.chamfer);

function isGood(p: VaseParams, q: Quality): boolean {
  const m = buildMesh(p, q);
  return maxOverhangDeg(m, p.chamfer) <= OVERHANG_TARGET_DEG && stability(p, m).alpha >= ALPHA_MIN_DEG && wallIssues(p, q).length === 0;
}

/** Profil auf Steigung ≤ tan(grenz°) projizieren: Vorwärts-/Rückwärts-Klammern, r ∈ [r_min, max r_alt], r0 ≥ r0_alt. */
export function flattenProfile(p: VaseParams, slope: number): ProfilePoint[] {
  const prof = makeProfile(p.profile);
  const dz = p.H / (K - 1);
  const r = Array.from({ length: K }, (_, j) => prof.eval(j / (K - 1)).r);
  const rMax = prof.maxR, r0 = r[0]!, step = slope * dz;
  for (let it = 0; it < 500; it++) {
    let moved = 0;
    const set = (j: number, v: number) => { v = Math.min(rMax, Math.max(R_MIN, v)); if (j === 0) v = Math.max(v, r0); moved = Math.max(moved, Math.abs(v - r[j]!)); r[j] = v; };
    set(0, r[0]!);
    for (let j = 1; j < K; j++) set(j, Math.min(r[j - 1]! + step, Math.max(r[j - 1]! - step, r[j]!)));
    for (let j = K - 2; j >= 0; j--) set(j, Math.min(r[j + 1]! + step, Math.max(r[j + 1]! - step, r[j]!)));
    if (moved < 1e-9) break;
  }
  const curve = r.map((v, j) => ({ z: j * dz, r: v }));
  let eps = 0.1, simp = rdp(curve, eps);
  while (simp.length > 12) { eps *= 1.3; simp = rdp(curve, eps); }
  return simp.map((q, i) => ({ t: i === 0 ? 0 : i === simp.length - 1 ? 1 : q.z / p.H, r: q.r }));
}

export interface AssistResult { params: VaseParams; messages: string[] }

/** Lösung 1: Profil abflachen und, falls nötig, die Drehung begrenzen. `null`, wenn es nicht gelingt. */
export function makeSupportFree(p: VaseParams): AssistResult | null {
  const messages: string[] = [];
  let cur = p;
  if (maxBeta(cur) <= OVERHANG_TARGET_DEG) return { params: p, messages: ['Die Form ist schon ohne Stützen druckbar.'] };

  let slope = TAN_TARGET;
  for (let n = 0; n < 5; n++, slope *= 0.9) {
    const profile = flattenProfile(p, slope);
    cur = { ...p, profile };
    if (isGood(cur, 'preview')) break;
    // Drehung begrenzen, falls sie der Grund ist
    if (p.twistDeg !== 0) {
      let lo = 0, hi = Math.abs(p.twistDeg);
      const at = (d: number): VaseParams => ({ ...cur, twistDeg: Math.sign(p.twistDeg) * d });
      if (maxBeta(at(0)) <= OVERHANG_TARGET_DEG) {
        for (let i = 0; i < 20; i++) { const mid = (lo + hi) / 2; if (maxBeta(at(mid)) <= OVERHANG_TARGET_DEG) lo = mid; else hi = mid; }
        cur = at(Math.floor(lo));
        if (isGood(cur, 'preview')) { messages.push(`Drehung auf ${Math.abs(cur.twistDeg)}° begrenzt.`); break; }
      }
    }
    if (n === 4) return null;
  }
  if (!isGood(cur, 'export')) return null;
  const a = makeProfile(p.profile), b = makeProfile(cur.profile);
  let dmax = 0;
  for (let i = 0; i <= 200; i++) dmax = Math.max(dmax, Math.abs(a.eval(i / 200).r - b.eval(i / 200).r));
  if (dmax > 0.05) messages.unshift(`Die Form wird um höchstens ${Math.ceil(dmax)} mm angepasst.`);
  return { params: cur, messages };
}

/** Lösung 2: Höhe strecken, Form (relative Silhouette) bleibt. `null`, wenn über dem Bauraum oder ohne Wirkung. */
export function stretchHeight(p: VaseParams): AssistResult | null {
  const beta = maxBeta(p);
  if (beta <= OVERHANG_TARGET_DEG) return null;
  let H = Math.ceil((p.H * Math.tan((beta * Math.PI) / 180)) / TAN_TARGET);
  while (H <= H_MAX) {
    const cur = { ...p, H };
    if (isGood(cur, 'preview') && isGood(cur, 'export')) return { params: cur, messages: [`Höhe von ${p.H} auf ${H} mm strecken, Form bleibt.`] };
    H = Math.ceil(H * 1.05);
  }
  return null;
}
