// Überhang-Begrenzer (docs/organic/plan.md, „Geometrie“). Verkleinert nur, vergrößert nie.
import { OVERHANG_TARGET_DEG } from './constants';

const T = Math.tan((OVERHANG_TARGET_DEG * Math.PI) / 180);

/**
 * rows[j][i] = Radius in Höhe z[j] im Winkel i. Ab Ring `from`: R[j] ≤ R[j−1] + t·dz (auswärts).
 * `both` (Grundform): zusätzlich rückwärts R[j−1] ≤ R[j] + t·dz, damit verengende Flanken innen halten.
 * `floor` (glatter Körper unter dem Relief): darunter wird nie gekappt.
 * `side` (geschwungene Achse): seitliche Lage je Punkt. Sie verbraucht einen Teil der erlaubten Steigung, weil
 * schräg stehende Flanken auch die Querbewegung als Überhang sehen.
 */
export function limitRadii(
  rows: Float64Array[], z: readonly number[], { from = 0, both = false, floor, side }: { from?: number; both?: boolean; floor?: Float64Array[]; side?: Float64Array[] } = {},
): Float64Array[] {
  const out = rows.map((r) => r.slice());
  const cap = (j: number, k: number) => {
    const max = T * Math.abs(z[j]! - z[k]!);
    const row = out[j]!, ref = out[k]!;
    const boden = floor?.[j], hier = side?.[j], dort = side?.[k];
    for (let i = 0; i < row.length; i++) {
      const q = hier ? hier[i]! - dort![i]! : 0, m = q ? Math.sqrt(Math.max(0, max * max - q * q)) : max, r = ref[i]! + m;
      if (row[i]! > r) row[i] = r;
      if (boden && row[i]! < boden[i]!) row[i] = boden[i]!;
    }
  };
  for (let j = from + 1; j < out.length; j++) cap(j, j - 1);
  if (both) for (let j = out.length - 2; j >= from; j--) cap(j, j + 1);
  return out;
}
