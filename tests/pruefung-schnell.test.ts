// Die Wandprüfung überspringt ferne Strecken und einfache Umrisse. Sie muss genau dasselbe finden wie das vollständige Absuchen.
import { expect, it } from 'vitest';
import { checkRing, distToPolyline } from '../src/domain/checks';
import { WALL_DIST_TOL } from '../src/domain/constants';
import { innerPoints, makeCtx, outerRing } from '../src/domain/contour';
import { parseParams } from '../src/domain/params';
import { TEMPLATES } from '../src/domain/templates';

const schneidet = (x: Float64Array, y: Float64Array) => {
  const N = x.length, k = (a: number, b: number, c: number) => (x[b]! - x[a]!) * (y[c]! - y[a]!) - (y[b]! - y[a]!) * (x[c]! - x[a]!);
  for (let s = 0; s < N; s++) for (let u = s + 2; u < N; u++) {
    const s2 = (s + 1) % N, u2 = (u + 1) % N;
    if (u2 !== s && k(s, s2, u) * k(s, s2, u2) < 0 && k(u, u2, s) * k(u, u2, s2) < 0) return true;
  }
  return false;
};

it('Wandprüfung findet dasselbe wie vollständiges Absuchen', () => {
  const p0 = parseParams(TEMPLATES[0]!.params), zahl = { abstand: 0, selbstschnitt: 0, ohne: 0 };
  for (const z of [6, 12, 24, 40]) for (const a of [0.05, 0.12, 0.2, 0.3]) for (const w of [0.84, 2.1, 4]) {
    const ring = outerRing(makeCtx({ ...p0, pattern: { kind: 'zahnrad', z, a, gamma: 3 } }), p0.H / 2, 10 * z), { qx, qy } = innerPoints(ring, w), N = ring.N;
    let nah = Infinity;
    for (let i = 0; i < N; i++) nah = Math.min(nah, distToPolyline(qx[i]!, qy[i]!, ring.x, ring.y, (s) => { const k = (s - i + N) % N; return k <= 1 || k >= N - 2; }));
    const soll = { abstand: nah < w - WALL_DIST_TOL, selbstschnitt: schneidet(qx, qy) }, ist = checkRing(ring, w);
    expect({ abstand: ist.includes('abstand'), selbstschnitt: ist.includes('selbstschnitt') }, `z ${z}, a ${a}, w ${w}`).toEqual(soll);
    if (soll.abstand) zahl.abstand++;
    if (soll.selbstschnitt) zahl.selbstschnitt++;
    if (!soll.abstand && !soll.selbstschnitt) zahl.ohne++;
  }
  expect(Math.min(...Object.values(zahl)), JSON.stringify(zahl)).toBeGreaterThan(0); // jeder Fall kommt wirklich vor
});
