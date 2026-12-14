import { expect, it } from 'vitest';
import { parseParams } from '../src/domain/params';
import { fitToPurpose, innerOpeningMm, potFit, purposeIssues } from '../src/domain/purposes';
import { TEMPLATES } from '../src/domain/templates';

const t = (id: string) => parseParams(TEMPLATES.find((x) => x.id === id)!.params);

it('Innenöffnung eines Zylinders = 2·(r − Wand)', () => {
  const p = t('zylinder'), r = Math.min(...p.profile.map((q) => q.r));
  expect(innerOpeningMm(p)).toBeGreaterThan(2 * (r - 1.3));
  expect(innerOpeningMm(p)).toBeLessThanOrEqual(2 * r);
});
it('Flasche mit engem Hals nimmt keinen 12-cm-Orchideentopf, nach der Korrektur schon (mit 20 mm Luft darunter und Verjüngung)', () => {
  const p = t('flasche-schlanker-hals');
  expect(purposeIssues('orchidee', p, 120).map((i) => i.code)).toContain('topf');
  const fix = fitToPurpose('orchidee', p, 120)!;
  expect(fix).not.toBeNull();
  expect(purposeIssues('orchidee', fix.params, 120)).toEqual([]);
  expect(potFit(fix.params, 120, 'orchidee').clearance).toBeGreaterThanOrEqual(2);
  expect(potFit(fix.params, 120, 'orchidee').neededH).toBeGreaterThanOrEqual(140);
});
it('Orchidee auf Zylinder und Bauchig (110 mm) bleibt kompakt (≤ 135 mm Gesamtdurchmesser)', () => {
  for (const id of ['zylinder', 'bauchig', 'flasche-schlanker-hals']) {
    const fix = fitToPurpose('orchidee', t(id), 110)!;
    expect(fix).not.toBeNull();
    expect(purposeIssues('orchidee', fix.params, 110)).toEqual([]);
    const maxD = 2 * Math.max(...fix.params.profile.map((q) => q.r));
    expect(maxD, id).toBeLessThanOrEqual(135);
    expect(fix.params.profile[0]!.r, id).toBeLessThan((110 * 0.7) / 2 + 1.5);
  }
});
it('Topf weitet die Vorlage, ohne ihre Form platt zu machen', () => {
  const p = t('tulpe'), fix = fitToPurpose('topf', p, 120)!;
  const d = fix.params.profile.map((pt, i) => pt.r - p.profile[i]!.r);
  expect(Math.max(...d) - Math.min(...d)).toBeLessThan(0.01);
  expect(purposeIssues('topf', fix.params, 120)).toEqual([]);
});
it('kleinerer Topf braucht weniger Vase', () => {
  const p = t('zylinder');
  expect(potFit(p, 80).clearance).toBeGreaterThan(potFit(p, 120).clearance);
});
it('zu niedrig: Höhe wird angehoben', () => {
  const p = parseParams({ ...t('zylinder'), H: 80 });
  const fix = fitToPurpose('trocken', p)!;
  expect(fix.params.H).toBe(150);
});
it('ohne Zweck nichts zu tun', () => {
  expect(purposeIssues('unbekannt', t('flasche-schlanker-hals'))).toEqual([]);
  expect(fitToPurpose('unbekannt', t('flasche-schlanker-hals'))).toBeNull();
});
it('Topf-Anpassung für Innentopf 9/11/14 cm bei Drehung 35°/60° (Orchidee & Topf)', () => {
  for (const potMm of [90, 110, 140]) {
    for (const twistDeg of [35, 60]) {
      for (const purposeId of ['orchidee', 'topf'] as const) {
        const base = parseParams({
          ...t('bauchig'),
          pattern: { kind: 'welle', k: 12, a: 0.06 },
          twistDeg,
        });
        const fix = fitToPurpose(purposeId, base, potMm);
        const result = fix ? fix.params : base;
        expect(result.twistDeg, `${purposeId}/${potMm}/${twistDeg}`).toBe(twistDeg);
        expect(purposeIssues(purposeId, result, potMm), `${purposeId}/${potMm}/${twistDeg}`).toEqual([]);
        expect(potFit(result, potMm, purposeId).clearance, `${purposeId}/${potMm}/${twistDeg}`).toBeGreaterThanOrEqual(2);
        if (purposeId === 'topf') {
          result.profile.forEach((pt, i) => {
            expect(pt.r, `${purposeId}/${potMm}/${twistDeg}#${i}`).toBeGreaterThanOrEqual(base.profile[i]!.r);
          });
        }
      }
    }
  }
});
