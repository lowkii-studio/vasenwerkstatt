import { expect, it } from 'vitest';
import { filamentMeters } from '../src/ui/materials';
it('Filamentlänge: 1 kg PLA 1,75 mm ≈ 330 m', () => { expect(filamentMeters(1000, 1.24)).toBeGreaterThan(320); expect(filamentMeters(1000, 1.24)).toBeLessThan(340); });
