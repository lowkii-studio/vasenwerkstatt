import { describe, expect, test } from 'vitest';
import { readFileSync } from 'node:fs';

const css = readFileSync('src/styles/tokens.css', 'utf8');
const tok = Object.fromEntries([...css.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})/gi)].map((m) => [m[1]!, m[2]!]));
const lum = (hex: string) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
};
const ratio = (a: string, b: string) => { const [x, y] = [lum(tok[a]!), lum(tok[b]!)].sort((p, q) => q - p); return (x! + 0.05) / (y! + 0.05); };

const TEXT = 4.5, GRAPHIC = 3;
const pairs: [string, string, number][] = [];
for (const bg of ['color-paper', 'color-paper-raised', 'color-paper-sunk']) {
  for (const fg of ['color-ink', 'color-ink-muted', 'color-accent', 'color-error', 'color-ok', 'color-warn']) pairs.push([fg, bg, TEXT]);
  for (const fg of ['color-line', 'color-focus']) pairs.push([fg, bg, GRAPHIC]);
}
pairs.push(['color-on-accent', 'color-accent', TEXT], ['color-on-accent', 'color-accent-hover', TEXT], ['color-accent-hover', 'color-paper', TEXT]);

describe('Kontraste (WCAG 2.2 AA)', () => {
  for (const [fg, bg, min] of pairs) {
    test(`${fg} auf ${bg} ≥ ${min}:1`, () => {
      expect(ratio(fg, bg), `${fg} auf ${bg}`).toBeGreaterThanOrEqual(min);
    });
  }
  test('Grundschrift nie unter 1rem', () => {
    for (const m of css.matchAll(/--step-(-?\d):\s*([\d.]+)rem/g)) expect(Number(m[2])).toBeGreaterThanOrEqual(1);
  });
});
