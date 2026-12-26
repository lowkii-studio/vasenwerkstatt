// 3MF-Export (Plan 3.7): reines 3MF Core, mm, ZIP über fflate. Export-Tor sperrt ungültige Formen.
import { zipSync, strToU8 } from 'fflate';
import { ALPHA_MIN_DEG, H_MAX } from './constants';
import { wallIssues } from './checks';
import { bbox } from './measure';
import { assertWatertightSolid, buildMesh, type Mesh } from './mesh';
import type { VaseParams } from './params';
import { makeProfile } from './profile';
import { stability } from './stability';

const NS = 'http://schemas.microsoft.com/3dmanufacturing/core/2015/02';
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** Farbe je Dreieck (3MF Materials Extension): `klassen[t]` indiziert `hex`. Nicht benutzte Klassen entfallen. */
export interface Farbdaten { hex: string[]; klassen: Uint8Array }
const MNS = 'http://schemas.microsoft.com/3dmanufacturing/material/2015/02';

export function modelXml(m: Mesh, title: string, f?: Farbdaten): string {
  const P = m.positions, T = m.indices;
  const v: string[] = [];
  // Bruchteil eines Netzschritts verdrehen: Bambu Studio prüft mit Strahlen bei 0/45/90°, die sonst genau durch
  // Netzkanten laufen und fälschlich „umgekehrte Flächen“ melden (bambulab/BambuStudio#13526).
  const a = (0.31 * 2 * Math.PI) / m.N, c = Math.cos(a), s = Math.sin(a);
  for (let i = 0; i < P.length; i += 3) {
    const x = P[i]!, y = P[i + 1]!;
    v.push(`<vertex x="${(c * x - s * y).toFixed(3)}" y="${(s * x + c * y).toFixed(3)}" z="${P[i + 2]!.toFixed(3)}"/>`);
  }
  const t: string[] = [];
  let colors = '', objPid = '';
  if (f) {
    if (f.klassen.length !== T.length / 3) throw new Error('Farbklassen passen nicht zum Netz.');
    const used = [...new Set(f.klassen)].sort((x, y) => x - y), idx = new Map(used.map((c, i) => [c, i]));
    for (const c of used) if (!/^#[0-9a-f]{6}$/i.test(f.hex[c] ?? '')) throw new Error('Ungültige Farbe für die mehrfarbige Datei.');
    colors = `<m:colorgroup id="2">${used.map((c) => `<m:color color="${f.hex[c]!.toUpperCase()}FF"/>`).join('')}</m:colorgroup>`;
    objPid = ' pid="2" pindex="0"';
    for (let i = 0; i < T.length; i += 3) t.push(`<triangle v1="${T[i]}" v2="${T[i + 1]}" v3="${T[i + 2]}" pid="2" p1="${idx.get(f.klassen[i / 3]!)}"/>`);
  } else for (let i = 0; i < T.length; i += 3) t.push(`<triangle v1="${T[i]}" v2="${T[i + 1]}" v3="${T[i + 2]}"/>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="de-DE" xmlns="${NS}"${f ? ` xmlns:m="${MNS}"` : ''}>` +
    `<metadata name="Title">${esc(title)}</metadata><metadata name="Application">Vasenwerkstatt · lowkii studio</metadata>` +
    `<resources>${colors}<object id="1" type="model"${objPid}><mesh><vertices>${v.join('')}</vertices><triangles>${t.join('')}</triangles></mesh></object></resources>` +
    `<build><item objectid="1"/></build></model>`;
}

const CONTENT_TYPES = '<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
  '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
  '<Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>';
const RELS = '<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
  '<Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>';

export function build3mf(m: Mesh, title: string, f?: Farbdaten): Uint8Array {
  return zipSync({
    '[Content_Types].xml': strToU8(CONTENT_TYPES),
    '_rels/.rels': strToU8(RELS),
    '3D/3dmodel.model': strToU8(modelXml(m, title, f)),
  });
}

/** ASCII-Slug: Umlaute → ae/oe/ue, ß → ss, Leerzeichen → „-“. */
export function slug(name: string): string {
  return name.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'vase';
}

export function fileName(p: VaseParams, templateName: string, measuredWidth?: number): string {
  const width = Math.round(measuredWidth ?? 2 * makeProfile(p.profile).maxR);
  return `vase-${slug(templateName)}-${Math.round(p.H)}x${width}.3mf`;
}

export interface ExportResult { bytes: Uint8Array; filename: string }

/** Export-Tor: alle Fehler-Prüfungen müssen bestehen, sonst wirft die Funktion mit einer Klartext-Meldung. */
export function exportThreeMF(p: VaseParams, templateName = 'eigene Form'): ExportResult {
  const problems: string[] = [];
  const issues = wallIssues(p, 'export');
  for (const i of issues) problems.push(i.message);
  const mesh = buildMesh(p, 'export');
  const size = bbox(mesh).size;
  if (size.some((s) => s > H_MAX + 1e-6)) {
    const hasRelief = !!p.surface && p.surface.kind !== 'glatt';
    problems.push(`Die Vase passt nicht auf das Druckbett (höchstens 250 mm in jede Richtung)${hasRelief ? ' – Breite, Höhe oder Mustertiefe verringern' : ''}.`);
  }
  const st = stability(p, mesh);
  if (st.alpha < ALPHA_MIN_DEG) problems.push(`Die Vase kippt zu leicht (${st.alpha.toFixed(0)}°, ${st.critical}). Den Fuß verbreitern oder die Vase niedriger machen.`);
  if (problems.length) throw new Error(problems.join(' '));
  try { assertWatertightSolid(mesh); } catch (e) {
    throw new Error(`Das hätte nicht passieren dürfen: ${(e as Error).message}. Bitte den Entwurf sichern und melden.`);
  }
  return { bytes: build3mf(mesh, `Vase ${templateName}`), filename: fileName(p, templateName, p.body ? Math.max(size[0]!, size[1]!) : undefined) };
}
