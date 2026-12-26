// Minimaler Platzhalter für das öffentliche Vasenwerkstatt-Repository (die Vasenwerkstatt nutzt `body` nicht).
import type { PatternSpec } from './pattern';

export interface BodySpec {
  base?: PatternSpec;
  top?: PatternSpec;
  rippen?: { count: number; depth: number };
  ruesche?: { count: number; mm: number };
  achse?: { kind: 'schwung' | 'neigung'; mm: number; dirDeg: number };
}

export function grundrissCount(_s: PatternSpec): number {
  return 1;
}

export function drehrund(_body: BodySpec, _fallback: PatternSpec): boolean {
  return false;
}

export function bodyRadius(_body: BodySpec, _fallback: PatternSpec, rp: number, _th: number, _t: number): number {
  return rp;
}

export function axisAt(_body: BodySpec | undefined, _t: number, _H: number): [number, number] {
  return [0, 0];
}
