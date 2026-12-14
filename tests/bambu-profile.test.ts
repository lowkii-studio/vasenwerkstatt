import fs from 'node:fs';
import { describe, expect, test } from 'vitest';
import { buildFilamentProfile, buildProcessProfile } from '../src/domain/bambu-profile';
import { parseParams } from '../src/domain/params';
import { TEMPLATES } from '../src/domain/templates';

const std = parseParams(TEMPLATES[1]!.params); // walls=3, bottomLayers=6

describe('G19 Bambu-Studio-Profile', () => {
  test('Prozessprofile 0,20 mm und 0,16 mm: vollständige Kopie, exakte Typen, kein Doppel-Fluss, Scarf-Seam & Support-Winkel', () => {
    for (const variant of ['020', '016'] as const) {
      const res = buildProcessProfile(std, { variant, support: 'ohne-stuetzen', smallBase: false });
      const parsed = JSON.parse(res.json) as Record<string, unknown>;

      expect(Object.keys(parsed).length).toBeGreaterThanOrEqual(280);
      expect(parsed.type).toBe('process');
      expect(parsed.from).toBe('User');
      expect(parsed.inherits).toBe('');
      expect(parsed.version).toBe('2.9.2.62');
      expect(parsed.compatible_printers).toEqual(['Bambu Lab A1 0.4 nozzle']);

      expect(parsed.layer_height).toBe(variant === '020' ? '0.2' : '0.16');
      expect(parsed.initial_layer_print_height).toBe('0.2');
      expect(parsed.wall_generator).toBe('arachne');
      expect(parsed.bottom_surface_pattern).toBe('concentric');
      expect(parsed.top_shell_layers).toBe('4');
      expect(parsed.print_flow_ratio).toBe('1');
      expect(parsed.seam_position).toBe('aligned');
      expect(parsed.seam_slope_type).toBe('contour');
      expect(parsed.apply_scarf_seam_on_circles).toBe('1');
      expect(parsed.support_threshold_angle).toBe('35');

      // Geschwindigkeiten sind String-Arrays
      expect(parsed.outer_wall_speed).toEqual([variant === '020' ? '65' : '48']);
      expect(parsed.inner_wall_speed).toEqual(['110']);
      expect(parsed.sparse_infill_speed).toEqual(['120']);
      expect(parsed.gap_infill_speed).toEqual(['100']);
      expect(parsed.reduce_crossing_wall).toBe('1');

      // Dynamische Felder
      expect(parsed.wall_loops).toBe(variant === '020' ? '3' : '6');
      expect(parsed.bottom_shell_layers).toBe(variant === '020' ? '6' : '8');
      expect(parsed.enable_support).toBe('0');
      expect(parsed.brim_type).toBe('no_brim');
      expect(parsed.brim_width).toBe('0');
    }
  });

  test('Dynamische Anpassung: Wände, Bodenschichten, Baumstützen und Brim bei kleiner Standfläche', () => {
    const p = parseParams({ ...std, walls: 5, bottomLayers: 7 });
    const p020 = buildProcessProfile(p, { variant: '020', support: 'mit-stuetzen', smallBase: true }).data;
    expect(p020.wall_loops).toBe('5');
    expect(p020.bottom_shell_layers).toBe('7');
    expect(p020.enable_support).toBe('1');
    expect(p020.support_type).toBe('tree(auto)');
    expect(p020.support_style).toBe('tree_hybrid');
    expect(p020.support_threshold_angle).toBe('35');
    expect(p020.brim_type).toBe('outer_only');
    expect(p020.brim_width).toBe('5');

    const p016 = buildProcessProfile(p, { variant: '016', support: 'grenzbereich', smallBase: false }).data;
    expect(p016.bottom_shell_layers).toBe('9'); // ceil(1.4 / 0.16) = 9
    expect(p016.enable_support).toBe('0');
    expect(p016.brim_type).toBe('no_brim');
  });

  test('Filamentprofile: vollständige Kopien (inherits leer) für PLA, ELEGOO PLA Matte und PETG, null für abs/asa', () => {
    const pla = buildFilamentProfile('pla')!;
    const plaMatt = buildFilamentProfile('pla-matt')!;
    const petg = buildFilamentProfile('petg')!;
    expect(plaMatt.label).toBe('ELEGOO PLA Matte');
    expect(plaMatt.data.nozzle_temperature).toEqual(['205']);
    expect(plaMatt.data.filament_flow_ratio).toEqual(['0.98']);
    for (const f of [pla, plaMatt, petg]) {
      expect(Object.keys(f.data).length, f.filename).toBeGreaterThanOrEqual(150);
      expect(f.data.type).toBe('filament');
      expect(f.data.from).toBe('User');
      expect(f.data.inherits, f.filename).toBe('');
      expect(f.data.version).toBe('2.9.2.62');
      expect(f.data.compatible_printers).toEqual(['Bambu Lab A1 0.4 nozzle']);
      expect(f.data.filament_settings_id).toEqual([f.data.name]);
    }
    expect(new Set([pla, plaMatt, petg].map((f) => f.data.filament_id)).size).toBe(3);
    expect(pla.data.nozzle_temperature).toEqual(['220']);
    expect(pla.data.textured_plate_temp).toEqual(['65']);
    expect(pla.data.filament_flow_ratio).toEqual(['1.01']);
    expect(pla.data.overhang_fan_speed).toEqual(['100']);
    expect(petg.data.filament_type).toEqual(['PETG']);
    expect(petg.data.nozzle_temperature).toEqual(['250']);
    expect(petg.data.textured_plate_temp).toEqual(['75']);
    expect(petg.data.filament_flow_ratio).toEqual(['0.98']);
    expect(petg.data.filament_max_volumetric_speed).toEqual(['12']);

    expect(buildFilamentProfile('abs')).toBeNull();
    expect(buildFilamentProfile('asa')).toBeNull();
  });

  test('Referenzdateien in print/ stimmen exakt mit den Buildern überein', () => {
    const files = [
      buildProcessProfile(std, { variant: '020', support: 'ohne-stuetzen', smallBase: false }),
      buildProcessProfile(std, { variant: '016', support: 'ohne-stuetzen', smallBase: false }),
      buildFilamentProfile('pla')!,
      buildFilamentProfile('pla-matt')!,
      buildFilamentProfile('petg')!,
    ];
    for (const f of files) {
      const disk = JSON.parse(fs.readFileSync(`print/${f.filename}`, 'utf8'));
      expect(disk, f.filename).toEqual(f.data);
    }
  });
});
