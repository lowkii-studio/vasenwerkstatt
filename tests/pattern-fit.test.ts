import { describe, expect, it } from 'vitest';
import { wallIssues } from '../src/domain/checks';
import { fitPattern } from '../src/domain/pattern-fit';
import { parseParams } from '../src/domain/params';
import { TEMPLATES } from '../src/domain/templates';

const base = parseParams({ ...TEMPLATES[1]!.params, pattern: { kind: 'zahnrad', z: 8, a: 0.2, gamma: 3 } });
const more = (z: number) => parseParams({ ...base, pattern: { ...base.pattern, z } });

describe('fitPattern', () => {
  it('zu viele Zähne: Regler bleibt am Grenzwert, Ergebnis ist gültig', () => {
    expect(wallIssues(base, 'export')).toEqual([]);
    expect(wallIssues(more(24), 'preview').length).toBeGreaterThan(0);
    const r = fitPattern(base, more(24), 'z', 1)!;
    expect(r).not.toBeNull();
    expect(wallIssues(r.params, 'export')).toEqual([]);
    const pat = r.params.pattern as unknown as { z: number; a: number };
    // Tiefe würde unter die Hälfte fallen: Regler bleibt am Grenzwert, Tiefe unverändert
    expect(pat.z).toBeLessThan(24); expect(pat.z).toBeGreaterThanOrEqual(8); expect(pat.a).toBe(0.2);
  });
  it('gültige Eingabe bleibt unberührt', () => {
    expect(fitPattern(base, more(10), 'z', 1)).toBeNull();
  });
});

import { relaxPattern, widenNeck } from '../src/domain/pattern-fit';
describe('widenNeck / relaxPattern', () => {
  it('enger Hals wird geweitet', () => {
    const t = TEMPLATES.find((x) => x.id === 'flasche-schlanker-hals')!.params;
    const p = parseParams({ ...t, pattern: { kind: 'stern', k: 5, a: 0.65, mu: 0.9 }, profile: t.profile.map((q, i, a) => (i === a.length - 1 ? { t: q.t, r: 5 } : q)) });
    expect(wallIssues(p, 'preview').some((i) => i.code === 'hals')).toBe(true);
    const r = widenNeck(p)!;
    expect(r).not.toBeNull();
    expect(wallIssues(r.params, 'export').some((i) => i.code === 'hals')).toBe(false);
  });
  it('gültig: nichts zu tun', () => { expect(widenNeck(base)).toBeNull(); expect(relaxPattern(base)).toBeNull(); });
});
