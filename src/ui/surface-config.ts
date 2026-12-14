// Oberflächenmuster in der UI: Kategorien, verständliche Namen/Texte (kein Jargon), Tusche-Kacheln (Plan 3.2a, 5).
import { evalSurfacePattern, SURFACE_DEFAULTS, type ActiveSurfaceKind, type SurfaceKind, type SurfaceSpec } from '../domain/surface';

export type SurfaceCategoryId = 'traditionell' | 'druck' | 'organisch' | 'indonesisch';

export interface SurfaceOption {
  kind: ActiveSurfaceKind;
  category: SurfaceCategoryId;
  name: string;
  note: string;
  start: Extract<SurfaceSpec, { depth: number }>;
}

export const SURFACE_CATEGORIES: { id: SurfaceCategoryId; title: string }[] = [
  { id: 'traditionell', title: 'Traditionell' },
  { id: 'druck', title: 'Für den 3D-Druck entworfen' },
  { id: 'organisch', title: 'Organisch & Verflechtung' },
  { id: 'indonesisch', title: 'Indonesische Holzschnitzerei' },
];

export const SURFACE_SMOOTH = {
  kind: 'glatt' as const,
  name: 'Glatt',
  note: 'Ohne Relief – zeigt die reine Grundform und spart Druckzeit.',
};

const mk = (kind: ActiveSurfaceKind, category: SurfaceCategoryId, name: string, note: string): SurfaceOption => ({
  kind, category, name, note, start: { kind, ...SURFACE_DEFAULTS[kind] },
});

export const SURFACE_OPTIONS: SurfaceOption[] = [
  mk('kanneluren', 'traditionell', 'Kanneluren', 'Senkrechte, weich gerundete Rillen wie bei klassischen Säulen.'),
  mk('diamant', 'traditionell', 'Diamant-Facetten', 'Regelmäßige Rauten-Pyramiden mit klaren Lichtkanten.'),
  mk('korbgeflecht', 'traditionell', 'Korbgeflecht', 'Gekreuzte Streifen mit abwechselndem Über- und Untergang.'),
  mk('voronoi', 'druck', 'Zellnetz (Voronoi)', 'Nahtlos umlaufende Polsterzellen mit feinen Tälern.'),
  mk('lamellen', 'druck', 'Schicht-Lamellen', 'Sanft schwingende waagerechte Rippen über die ganze Höhe.'),
  mk('schuppen', 'druck', 'Schuppen-Panzer', 'Nach oben gelegte Bogenschuppen ohne überhängende Kanten.'),
  mk('flechtzopf', 'organisch', 'Flechtzopf', 'Zwei gegenläufige Bänder, die sich regelmäßig kreuzen.'),
  mk('baumrinde', 'organisch', 'Baumrinde', 'Gestreckte Längsfurchen mit ruhiger, natürlicher Struktur.'),
  mk('koralle', 'organisch', 'Korallen-Wellen', 'Mäandernde organische Bänder rund um die Vase.'),
  mk('kawung', 'indonesisch', 'Kawung-Blüte', 'Javanisches Vierblatt-Gitter mit kleiner Mitte und runden Blättern.'),
  mk('ukir', 'indonesisch', 'Ukir-Ranken', 'Balinesische gegenläufige S-Wellen mit sanftem Kamm.'),
  mk('lotus-kerbschnitt', 'indonesisch', 'Lotus-Kerbschnitt', 'Spitz zulaufende Blütenblätter mit eingetiefter Mittelrippe.'),
];

export const surfaceOption = (kind: SurfaceKind) => SURFACE_OPTIONS.find((x) => x.kind === kind);
export const surfaceName = (kind: SurfaceKind) => (kind === 'glatt' ? SURFACE_SMOOTH.name : surfaceOption(kind)?.name ?? SURFACE_SMOOTH.name);

/** Dekorative Tusche-Kachel des Oberflächenmusters (aria-hidden="true"). */
export function surfaceThumb(kind: SurfaceKind): string {
  if (kind === 'glatt') {
    return `<svg class="surf-thumb" viewBox="0 0 56 56" aria-hidden="true" focusable="false"><rect x="6" y="6" width="44" height="44" rx="4"/><line x1="12" y1="20" x2="44" y2="20"/><line x1="12" y1="28" x2="44" y2="28"/><line x1="12" y1="36" x2="44" y2="36"/></svg>`;
  }
  const spec: SurfaceSpec = { kind, depth: 0.9, density: 12 };
  const lines: string[] = [];
  const rows = 7, cols = 28;
  for (let r = 0; r < rows; r++) {
    const y0 = 10 + (r / (rows - 1)) * 36;
    const z = 8 + (r / (rows - 1)) * 42;
    const pts: string[] = [];
    for (let c = 0; c <= cols; c++) {
      const x = 6 + (c / cols) * 44;
      const alpha = (c / cols) * Math.PI;
      const s = evalSurfacePattern(spec, alpha, z, 0);
      pts.push(`${x.toFixed(1)},${(y0 - s * 3.8).toFixed(1)}`);
    }
    lines.push(`<polyline points="${pts.join(' ')}"/>`);
  }
  return `<svg class="surf-thumb" viewBox="0 0 56 56" aria-hidden="true" focusable="false"><rect x="6" y="6" width="44" height="44" rx="4"/>${lines.join('')}</svg>`;
}
