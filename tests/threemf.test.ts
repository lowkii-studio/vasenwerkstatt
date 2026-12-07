import { describe, expect, test } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { buildMesh } from '../src/domain/mesh';
import { parseParams, parseParamsJson, type VaseParams } from '../src/domain/params';
import { build3mf, exportThreeMF, fileName, slug } from '../src/domain/threemf';
import { TEMPLATES } from '../src/domain/templates';

const base = TEMPLATES[1]!.params;
const wellFormed = (xml: string) => {
  const stack: string[] = [];
  for (const m of xml.matchAll(/<(\/?)([A-Za-z][\w:.-]*)[^>]*?(\/?)>/g)) {
    if (m[3]) continue;
    if (m[1]) { if (stack.pop() !== m[2]) return false; } else stack.push(m[2]!);
  }
  return stack.length === 0;
};

describe('G7 3MF', () => {
  test('entpackt: mm, Zahlen = Netz, XML wohlgeformt', () => {
    const p = parseParams(base);
    const mesh = buildMesh(p, 'preview');
    const files = unzipSync(build3mf(mesh, 'Test & Vase'));
    expect(Object.keys(files).sort()).toEqual(['3D/3dmodel.model', '[Content_Types].xml', '_rels/.rels']);
    const xml = strFromU8(files['3D/3dmodel.model']!);
    expect(xml).toContain('unit="millimeter"');
    expect(xml).toContain('Test &amp; Vase');
    expect((xml.match(/<vertex /g) ?? []).length).toBe(mesh.positions.length / 3);
    expect((xml.match(/<triangle /g) ?? []).length).toBe(mesh.indices.length / 3);
    for (const f of Object.values(files)) expect(wellFormed(strFromU8(f))).toBe(true);
  });
  test('keine Netzecke liegt auf den Prüfebenen von Bambu Studio (0/45/90/135°)', () => {
    for (const t of TEMPLATES) {
      const xml = strFromU8(unzipSync(build3mf(buildMesh(parseParams(t.params), 'export'), t.name))['3D/3dmodel.model']!);
      let min = Infinity;
      for (const m of xml.matchAll(/<vertex x="([^"]+)" y="([^"]+)"/g)) {
        const x = Number(m[1]), y = Number(m[2]);
        if (Math.hypot(x, y) < 1) continue; // Bodenmitte
        min = Math.min(min, Math.abs(x), Math.abs(y), Math.abs(x - y) / Math.SQRT2, Math.abs(x + y) / Math.SQRT2);
      }
      expect(min, t.name).toBeGreaterThan(0.002);
    }
  });
  test('Dateiname ASCII', () => {
    expect(slug('Flasche mit schlankem Hals')).toBe('flasche-mit-schlankem-hals');
    expect(slug('Größe Über Ähren ß')).toBe('groesse-ueber-aehren-ss');
    const n = fileName(parseParams(base), 'Schulterform Süß');
    expect(n).toBe('vase-schulterform-suess-150x90.3mf');
    expect(/^[\x20-\x7e]+$/.test(n)).toBe(true);
  });
  test('Export einer Vorlage klappt, Datei ist ein ZIP', () => {
    const r = exportThreeMF(parseParams(base), 'Bauchig');
    expect(r.filename).toBe('vase-bauchig-150x90.3mf');
    expect(r.bytes[0]).toBe(0x50); expect(r.bytes[1]).toBe(0x4b);
  });
  test('Export-Tor sperrt: kippelig, Wandfehler, zu groß', () => {
    const wackelig: VaseParams = { ...parseParams(base), H: 240, profile: [{ t: 0, r: 15 }, { t: 1, r: 15 }] };
    expect(() => exportThreeMF(wackelig)).toThrow(/kippt/);
    const fein: VaseParams = { ...parseParams(base), walls: 6, pattern: { kind: 'zahnrad', z: 40, a: 0.4, gamma: 4 } };
    expect(() => exportThreeMF(fein)).toThrow(/Zähne|Spitzen/);
  });
});

describe('G8 ungültige Eingaben', () => {
  const ok = () => JSON.parse(JSON.stringify(TEMPLATES[0]!.params));
  const bad: [string, (p: any) => void][] = [
    ['Höhe zu klein', (p) => { p.H = 5; }], ['Höhe zu groß', (p) => { p.H = 400; }],
    ['Wände 2', (p) => { p.walls = 2; }], ['Wände 7', (p) => { p.walls = 7; }], ['Wände 3,5', (p) => { p.walls = 3.5; }],
    ['Boden 4', (p) => { p.bottomLayers = 4; }], ['Boden 9', (p) => { p.bottomLayers = 9; }],
    ['Fase zu hoch', (p) => { p.bottomLayers = 5; p.chamfer = 1; }], ['Fase negativ', (p) => { p.chamfer = -1; }],
    ['Drehung 400', (p) => { p.twistDeg = 400; }], ['Verlauf unbekannt', (p) => { p.twistEase = 'wild'; }],
    ['Radius 1', (p) => { p.profile[0].r = 1; }], ['Radius 300', (p) => { p.profile[1].r = 300; }],
    ['Profil beginnt nicht bei 0', (p) => { p.profile[0].t = 0.1; }], ['Profil endet nicht bei 1', (p) => { p.profile[1].t = 0.9; }],
    ['Punkte zu dicht', (p) => { p.profile = [{ t: 0, r: 20 }, { t: 0.005, r: 20 }, { t: 1, r: 20 }]; }], ['nur 1 Punkt', (p) => { p.profile = [{ t: 0, r: 20 }]; }],
    ['Muster unbekannt', (p) => { p.pattern = { kind: 'dreieck' }; }], ['Zahnrad zu viele Zähne', (p) => { p.pattern = { kind: 'zahnrad', z: 99, a: 0.1, gamma: 4 }; }],
    ['Feld fehlt', (p) => { delete p.walls; }], ['Zahl als Text', (p) => { p.H = '150'; }],
  ];
  for (const [name, mut] of bad) {
    test(name, () => {
      const p = ok(); mut(p);
      let msg = '';
      try { parseParams(p); } catch (e) { msg = (e as Error).message; }
      expect(msg).not.toBe('');
      expect(msg).not.toMatch(/expected|Too big|Too small|Invalid/);
    });
  }
  test('kein JSON → verständliche Meldung', () => {
    expect(() => parseParamsJson('{kaputt')).toThrow('keine lesbare Datei');
    expect(() => parseParamsJson('null')).toThrow();
  });
  test('gültiger Entwurf round-trip', () => {
    const p = parseParams(ok());
    expect(parseParamsJson(JSON.stringify(p))).toEqual(p);
  });
});
