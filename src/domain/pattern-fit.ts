// Muster-Regler passend halten: Statt Warnungen werden Werte so angepasst, dass die Wand dick genug bleibt (Plan 3.3).
import { wallIssues } from './checks';
import { R_MAX } from './constants';
import { parseParams, type VaseParams } from './params';

/** Tiefe darf auf diesen Anteil sinken; darunter bleibt lieber der bewegte Regler stehen. */
const MIN_KEEP = 0.5;
type Pat = Record<string, number>;
const withPat = (p: VaseParams, patch: Pat): VaseParams => parseParams({ ...p, pattern: { ...p.pattern, ...patch } });
const ok = (p: VaseParams) => wallIssues(p, 'preview').length === 0 && wallIssues(p, 'export').length === 0;

/** Größter gültiger Wert zwischen `good` (gültig) und `bad` (ungültig), auf `step` gerastet. */
function bisect(p: VaseParams, key: string, good: number, bad: number, step: number): number {
  let g = good, b = bad;
  for (let i = 0; i < 14 && Math.abs(b - g) > step * 1.001; i++) {
    const m = Math.round((g + b) / 2 / step) * step;
    if (m === g || m === b) break;
    if (ok(withPat(p, { [key]: m }))) g = m; else b = m;
  }
  return g;
}

export interface Fit { params: VaseParams; note: string }

/**
 * `next` ist `prev` mit geändertem Mustermaß `key`. Ist `next` zu fein für die Wand, wird zuerst die Tiefe verringert
 * (so bleibt z. B. die gewünschte Zähnezahl), aber höchstens auf die Hälfte; sonst bleibt der bewegte Regler beim letzten gültigen Wert.
 * Gibt null zurück, wenn nichts zu tun ist (oder schon `prev` ungültig war).
 */
export function fitPattern(prev: VaseParams, next: VaseParams, key: string, step: number): Fit | null {
  if (ok(next) || !ok(prev)) return null;
  const pat = next.pattern as unknown as Pat;
  if (key !== 'a' && typeof pat.a === 'number') {
    const flat = withPatSafe(next, { a: 0 });
    const a = flat && ok(flat) ? bisect(next, 'a', 0, pat.a, 0.01) : 0;
    if (a >= pat.a * MIN_KEEP) { // nur wenn das Muster dabei sichtbar bleibt
      const r = withPat(next, { a });
      return { params: r, note: `Die Tiefe wurde auf ${a.toFixed(2).replace('.', ',')} gesenkt, damit die Wand dick genug bleibt.` };
    }
  }
  const was = (prev.pattern as unknown as Pat)[key]!, want = pat[key]!;
  const v = bisect(prev, key, was, want, step);
  return { params: withPat(prev, { [key]: v }), note: `Mehr geht bei dieser Wandstärke nicht: Der Regler bleibt bei ${String(v).replace('.', ',')}, sonst wird die Wand zu dünn.` };
}

function withPatSafe(p: VaseParams, patch: Pat): VaseParams | null { try { return withPat(p, patch); } catch { return null; } }

/** Zeichnung/Profil hat die Wand verletzt: Mustertiefe senken, solange das Muster sichtbar bleibt (mind. die Hälfte). */
export function relaxPattern(p: VaseParams): Fit | null {
  const pat = p.pattern as unknown as Pat;
  if (typeof pat.a !== 'number' || ok(p)) return null;
  const flat = withPatSafe(p, { a: 0 });
  if (!flat || !ok(flat)) return null;
  const a = bisect(p, 'a', 0, pat.a, 0.01);
  if (a < pat.a * MIN_KEEP) return null;
  return { params: withPat(p, { a }), note: `Die Tiefe des Musters wurde auf ${a.toFixed(2).replace('.', ',')} gesenkt, damit die Wand dick genug bleibt.` };
}

/** Hals innen unter 2 mm: schmale Profilpunkte auf den kleinsten gültigen Radius anheben. */
export function widenNeck(p: VaseParams): Fit | null {
  const hals = (q: VaseParams) => wallIssues(q, 'preview').some((i) => i.code === 'hals');
  if (!hals(p)) return null;
  const raise = (r: number): VaseParams => parseParams({ ...p, profile: p.profile.map((q) => (q.r < r ? { t: q.t, r } : q)) });
  const rMin = Math.min(...p.profile.map((q) => q.r));
  let bad = rMin, good = Math.min(R_MAX, Math.max(...p.profile.map((q) => q.r)));
  try { if (hals(raise(good))) return null; } catch { return null; }
  for (let i = 0; i < 12 && good - bad > 0.1; i++) {
    const m = (good + bad) / 2;
    try { if (hals(raise(m))) bad = m; else good = m; } catch { bad = m; }
  }
  const r = Math.ceil(good * 10) / 10;
  return { params: raise(r), note: `Der Hals war innen zu eng und wurde auf ${(r * 2).toFixed(0)} mm Breite geweitet.` };
}
