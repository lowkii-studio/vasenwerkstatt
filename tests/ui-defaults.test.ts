import { expect, test } from 'vitest';
import { wallIssues } from '../src/domain/checks';
import { parseParams } from '../src/domain/params';
import { TEMPLATES } from '../src/domain/templates';
import { PATTERNS } from '../src/ui/pattern-config';

test('jedes Muster im Startwert ist auf jeder Vorlage ohne Wandfehler (erste Wahl gelingt)', () => {
  for (const t of TEMPLATES) for (const pt of PATTERNS) {
    const p = parseParams({ ...t.params, pattern: pt.start });
    expect(wallIssues(p, 'preview'), `${t.id} + ${pt.kind}`).toEqual([]);
  }
});
test('Regler-Bereiche liegen im Schema', () => {
  for (const pt of PATTERNS) for (const c of pt.controls) {
    for (const v of [c.min, c.max]) {
      const spec = { ...pt.start, [c.key]: v };
      expect(() => parseParams({ ...TEMPLATES[0]!.params, pattern: spec }), `${pt.kind}.${c.key}=${v}`).not.toThrow();
    }
  }
});
