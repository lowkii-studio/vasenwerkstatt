// Vorlagen (Plan 5): Startwerte fehlerfrei und standsicher (Standsicherheit in Aufgabe 4 geprüft).
import type { VaseParams } from './params';

const base = { twistDeg: 0, twistEase: 'linear', walls: 3, bottomLayers: 6, chamfer: 0.8, pattern: { kind: 'kreis' } } as const;
const mk = (H: number, pts: [number, number][]): VaseParams => ({
  ...base, H, profile: pts.map(([t, r]) => ({ t, r })),
});

export const TEMPLATES: { id: string; name: string; note: string; params: VaseParams }[] = [
  { id: 'zylinder', name: 'Zylinder', note: 'Gerade Wand, ruhige Grundform.', params: mk(150, [[0, 40], [1, 40]]) },
  { id: 'bauchig', name: 'Bauchig', note: 'Rund und weich, am Fuß und Rand schmaler.', params: mk(150, [[0, 30], [0.4, 45], [0.85, 32], [1, 26]]) },
  { id: 'tulpe', name: 'Tulpe', note: 'Schmaler Fuß, Bauch weit oben, Rand wieder enger.', params: mk(150, [[0, 24], [0.45, 40], [0.75, 44], [1, 32]]) },
  { id: 'sanduhr', name: 'Sanduhr', note: 'In der Mitte schlank, oben und unten breit.', params: mk(150, [[0, 40], [0.5, 22], [1, 38]]) },
  { id: 'schulterform', name: 'Schulterform', note: 'Angelehnt an chinesische Meiping-Vasen: breite Schulter, enger Hals.', params: mk(150, [[0, 28], [0.3, 42], [0.55, 45], [0.85, 30], [1, 26]]) },
  { id: 'flasche-schlanker-hals', name: 'Flasche mit schlankem Hals', note: 'Angelehnt an japanische Tokkuri: runder Körper, langer Hals.', params: mk(150, [[0, 32], [0.15, 44], [0.35, 38], [0.62, 14], [1, 15]]) },
];
