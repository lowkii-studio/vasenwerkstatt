import { expect, it } from 'vitest';
import { parseParams } from '../src/domain/params';
import { TEMPLATES } from '../src/domain/templates';
import { decodeFile, decodeHash, encodeFile, encodeHash } from '../src/ui/share';

const d = { params: parseParams(TEMPLATES[2]!.params), templateId: TEMPLATES[2]!.id, material: 'petg', purpose: 'orchidee', potMm: 140, color: 'terrakotta', name: 'Meine Orchideenvase' };

it('Hash: Hin und zurück, kurz genug für einen Link', () => {
  const h = encodeHash(d);
  expect(h.length).toBeLessThan(1200);
  expect(decodeHash(h)).toEqual(d);
});
it('Datei: Hin und zurück, eigene Form und unbekanntes Material werden abgefangen', () => {
  expect(decodeFile(encodeFile(d))).toEqual(d);
  const x = JSON.parse(encodeFile(d)); x.templateId = 'gibts-nicht'; x.material = 'holz'; x.purpose = 'nix'; x.color = 'lila'; x.name = '<b>'+'x'.repeat(60);
  const r = decodeFile(JSON.stringify(x));
  expect(r.templateId).toBeNull(); expect(r.material).toBe('pla'); expect(r.purpose).toBe('unbekannt'); expect(r.color).toBe('ton'); expect(r.name).toHaveLength(40); expect(r.name).not.toContain('<');
});
it('Müll, fremde Dateien und ungültige Maße werden abgelehnt', () => {
  expect(decodeHash('#d=%%%')).toBeNull();
  expect(decodeHash('#d=AAAA')).toBeNull();
  expect(() => decodeFile('{"a":1}')).toThrow(/kein Entwurf/);
  expect(() => decodeFile('nope')).toThrow(/lesbar/);
  const x = JSON.parse(encodeFile(d)); x.params.H = 9999;
  expect(() => decodeFile(JSON.stringify(x))).toThrow();
});
