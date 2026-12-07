// Muster in der Oberfläche: Namen, Regler, Startwerte (so gewählt, dass die Vorlagen fehlerfrei bleiben).
import type { PatternSpec } from '../domain/pattern';

export interface Control { key: string; label: string; min: number; max: number; step: number; unit?: string }
export const PATTERNS: { kind: PatternSpec['kind']; name: string; start: PatternSpec; controls: Control[] }[] = [
  { kind: 'kreis', name: 'Kreis', start: { kind: 'kreis' }, controls: [] },
  { kind: 'polygon', name: 'Vieleck, verrundet', start: { kind: 'polygon', n: 5, lambda: 0.5 }, controls: [
    { key: 'n', label: 'Ecken', min: 3, max: 12, step: 1 }, { key: 'lambda', label: 'Verrundung', min: 0.05, max: 1, step: 0.05 }] },
  { kind: 'welle', name: 'Welle', start: { kind: 'welle', k: 12, a: 0.12 }, controls: [
    { key: 'k', label: 'Wellen', min: 6, max: 64, step: 1 }, { key: 'a', label: 'Tiefe', min: 0, max: 0.65, step: 0.01 }] },
  { kind: 'stern', name: 'Stern', start: { kind: 'stern', k: 5, a: 0.3, mu: 0.9 }, controls: [
    { key: 'k', label: 'Zacken', min: 3, max: 16, step: 1 }, { key: 'a', label: 'Tiefe', min: 0, max: 0.65, step: 0.01 },
    { key: 'mu', label: 'Spitzenrundung', min: 0.85, max: 0.98, step: 0.01 }] },
  { kind: 'bluete', name: 'Blüte', start: { kind: 'bluete', k: 6, a: 0.2, delta: 0.15 }, controls: [
    { key: 'k', label: 'Blätter', min: 3, max: 16, step: 1 }, { key: 'a', label: 'Tiefe', min: 0, max: 0.65, step: 0.01 },
    { key: 'delta', label: 'Taltiefe', min: 0.05, max: 0.25, step: 0.01 }] },
  { kind: 'zahnrad', name: 'Zahnrad', start: { kind: 'zahnrad', z: 8, a: 0.05, gamma: 3 }, controls: [
    { key: 'z', label: 'Zähne', min: 6, max: 48, step: 1 }, { key: 'a', label: 'Tiefe', min: 0, max: 0.55, step: 0.01 },
    { key: 'gamma', label: 'Flankensteilheit', min: 2, max: 8, step: 0.5 }] },
];
