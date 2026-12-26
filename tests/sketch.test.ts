import { describe, expect, test } from 'vitest';
import { strokeToProfile, type StrokeSample } from '../src/domain/sketch';
import { makeProfile, type ProfilePoint } from '../src/domain/profile';

function mulberry32(a: number) {
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const H = 150;
const rTrue = (z: number) => 28 + 18 * Math.sin((Math.PI * z) / 150);

function noisyStroke(z0: number, z1: number, hook = false): StrokeSample[] {
  const rnd = mulberry32(42);
  const out: StrokeSample[] = [];
  for (let i = 0; i < 200; i++) {
    let z = z0 + ((z1 - z0) * i) / 199;
    if (hook && Math.abs(z - 75) < 4) z -= 8; // Rückwärtshaken
    out.push({ z, r: rTrue(z) + (rnd() * 4 - 2) });
  }
  return out;
}
const five: ProfilePoint[] = [
  { t: 0, r: 30 }, { t: 0.25, r: 40 }, { t: 0.5, r: 45 }, { t: 0.75, r: 40 }, { t: 1, r: 30 },
];

describe('Freihand (G12)', () => {
  test('Vollstrich mit Rauschen und Haken: 2–8 Punkte, nah an der Wahrheit', () => {
    const pts = strokeToProfile(noisyStroke(0, 150, true), H, five)!;
    expect(pts.length).toBeGreaterThanOrEqual(2);
    expect(pts.length).toBeLessThanOrEqual(8);
    expect(pts[0]!.t).toBe(0);
    expect(pts[pts.length - 1]!.t).toBe(1);
    for (let i = 1; i < pts.length; i++) expect(pts[i]!.t - pts[i - 1]!.t).toBeGreaterThanOrEqual(0.015 - 1e-12);
    expect(pts.every((p) => p.m === undefined)).toBe(true);
    const prof = makeProfile(pts);
    for (let z = 5; z <= 145; z += 0.5) expect(Math.abs(prof.eval(z / H).r - rTrue(z))).toBeLessThanOrEqual(1.5);
  });

  test('Teilstrich: t=0 und t=1 bleiben, Abstände ok, höchstens 12 Punkte', () => {
    const pts = strokeToProfile(noisyStroke(45, 105), H, five)!;
    expect(pts[0]).toEqual({ t: 0, r: 30 });
    expect(pts[pts.length - 1]).toEqual({ t: 1, r: 30 });
    expect(pts.length).toBeLessThanOrEqual(12);
    for (let i = 1; i < pts.length; i++) expect(pts[i]!.t - pts[i - 1]!.t).toBeGreaterThanOrEqual(0.015 - 1e-12);
    // alte Punkte im Fenster [0,3−0,015 ; 0,7+0,015] sind weg (t=0,5), außerhalb bleiben sie (t=0,25)
    expect(pts.some((p) => p.t === 0.5 && p.r === 45)).toBe(false);
    expect(pts.some((p) => p.t === 0.25 && p.r === 40)).toBe(true); // liegt außerhalb des Fensters, bleibt
  });

  test('zu kurzer Strich ändert nichts', () => {
    const tiny: StrokeSample[] = Array.from({ length: 20 }, (_, i) => ({ z: 70 + i * 0.1, r: 40 }));
    expect(strokeToProfile(tiny, H, five)).toBeNull();
    const span = 0.05 * H - 0.1; // knapp unter max(5, 0,05·H)=7,5
    const short: StrokeSample[] = Array.from({ length: 20 }, (_, i) => ({ z: 70 + (i * span) / 19, r: 40 }));
    expect(strokeToProfile(short, H, five)).toBeNull();
  });

  test('r wird auf [r_min, r_max] begrenzt', () => {
    const s: StrokeSample[] = Array.from({ length: 100 }, (_, i) => ({ z: (i / 99) * 150, r: 500 }));
    const pts = strokeToProfile(s, H, five)!;
    expect(Math.max(...pts.map((p) => p.r))).toBeLessThanOrEqual(125);
  });
});

test('forceFull: ein Strich nur über die Mitte ersetzt die ganze Form (Boden bis Rand)', () => {
  const samples = Array.from({ length: 30 }, (_, i) => ({ z: 40 + (i * 80) / 29, r: 30 + i * 0.3 }));
  const r = strokeToProfile(samples, 150, [], 2, true)!;
  expect(r[0]!.t).toBe(0); expect(r[r.length - 1]!.t).toBe(1);
});

test('größeres Punktbudget bildet Rundungen genauer ab als das Standardbudget', () => {
  const wave = (z: number) => 40 + 14 * Math.sin((2 * Math.PI * z) / 75); // zwei Wellen: braucht mehr als 8 Punkte
  const stroke = Array.from({ length: 300 }, (_, i) => { const z = (i * 150) / 299; return { z, r: wave(z) }; });
  const err = (pts: ProfilePoint[]) => { const p = makeProfile(pts); let e = 0; for (let t = 0.02; t < 0.98; t += 0.01) e = Math.max(e, Math.abs(p.eval(t).r - wave(t * 150))); return e; };
  const a = strokeToProfile(stroke, 150, [], 2, true)!, b = strokeToProfile(stroke, 150, [], 2, true, 12)!;
  expect(a.length).toBeLessThanOrEqual(8);
  expect(b.length).toBeGreaterThan(a.length); expect(b.length).toBeLessThanOrEqual(12);
  expect(err(b)).toBeLessThan(err(a));
});
