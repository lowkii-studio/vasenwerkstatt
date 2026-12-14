// Abgestimmte Bambu-Studio-Prozess- & Filamentprofile (Plan 3.11, Revision 5).
// Basis: vollständige ~300-Key-Prozesskopie für Bambu Lab A1 (0,4 mm Düse, Version 2.9.2.62).
import baseProcess from '../../print/bambu-a1-vase-watertight-016.process.json';
import baseFilament from '../../print/vorlagen/elegoo-pla-matte-a1-04.filament.json';
import type { SupportStatus } from './checks';
import type { VaseParams } from './params';

export type ProcessVariant = '020' | '016';

export interface ProcessProfileOptions {
  variant: ProcessVariant;
  support: SupportStatus;
  smallBase?: boolean;
}

export interface ProfileFile {
  filename: string;
  json: string;
  data: Record<string, unknown>;
}

const BAMBU_VERSION = '2.9.2.62';
const BAMBU_PRINTER = ['Bambu Lab A1 0.4 nozzle'];

export function buildProcessProfile(p: VaseParams, opts: ProcessProfileOptions): ProfileFile {
  const lh = opts.variant === '020' ? 0.2 : 0.16;
  const bottomLayers = opts.variant === '020' ? p.bottomLayers : Math.ceil((p.bottomLayers * 0.2) / lh - 1e-9);
  const outerSpeed = opts.variant === '020' ? '65' : '48';
  const hasSurface = !!p.surface && p.surface.kind !== 'glatt';
  const wallLoops = opts.variant === '016' || hasSurface ? 6 : p.walls;
  const needSupport = opts.support === 'mit-stuetzen';
  const smallBase = !!opts.smallBase;

  const data: Record<string, unknown> = structuredClone(baseProcess) as Record<string, unknown>;
  Object.assign(data, {
    type: 'process',
    from: 'User',
    inherits: '',
    version: BAMBU_VERSION,
    compatible_printers: [...BAMBU_PRINTER],
    name: opts.variant === '020' ? 'Vasenwerkstatt effizient 0.20mm @A1' : 'Vasenwerkstatt feine Muster 0.16mm @A1',
    layer_height: opts.variant === '020' ? '0.2' : '0.16',
    initial_layer_print_height: '0.2',
    wall_generator: 'arachne',
    wall_loops: String(wallLoops),
    bottom_shell_layers: String(bottomLayers),
    bottom_surface_pattern: 'concentric',
    top_shell_layers: '4',
    outer_wall_speed: [outerSpeed],
    inner_wall_speed: ['110'],
    sparse_infill_speed: ['120'],
    internal_solid_infill_speed: ['120'],
    gap_infill_speed: ['100'],
    reduce_crossing_wall: '1',
    print_flow_ratio: '1',
    seam_position: 'aligned',
    seam_slope_type: 'contour',
    apply_scarf_seam_on_circles: '1',
    enable_support: needSupport ? '1' : '0',
    support_type: 'tree(auto)',
    support_style: 'tree_hybrid',
    support_threshold_angle: '35',
    brim_type: smallBase ? 'outer_only' : 'no_brim',
    brim_width: smallBase ? '5' : '0',
    elefant_foot_compensation: '0.15',
    enable_arc_fitting: '1',
    resolution: '0.012',
  });

  const filename = opts.variant === '020'
    ? 'vasenwerkstatt-effizient-020mm.process.json'
    : 'vasenwerkstatt-feine-muster-016mm.process.json';

  return { filename, data, json: JSON.stringify(data, null, 2) };
}

export interface FilamentProfileFile extends ProfileFile {
  /** Anzeigename für die Oberfläche */
  label: string;
}

/**
 * Filamentprofil passend zum gewählten Material. Bambu Studio lehnt gekürzte Profile mit `inherits` beim Import ab,
 * deshalb ist jedes Profil eine vollständige Kopie (`inherits: ""`) der ELEGOO-PLA-Matte-Vorlage für den A1.
 * Für ABS/ASA wird auf dem offenen A1 kein Profil angeboten (null).
 */
export function buildFilamentProfile(materialId: string): FilamentProfileFile | null {
  const make = (
    label: string, name: string, filename: string, filamentId: string, over: Record<string, unknown>,
  ): FilamentProfileFile => {
    const data: Record<string, unknown> = structuredClone(baseFilament) as Record<string, unknown>;
    Object.assign(data, {
      type: 'filament',
      from: 'User',
      inherits: '',
      version: BAMBU_VERSION,
      compatible_printers: [...BAMBU_PRINTER],
      name,
      filament_settings_id: [name],
      filament_id: filamentId,
    }, over);
    return { label, filename, data, json: JSON.stringify(data, null, 4) };
  };

  if (materialId === 'pla-matt') {
    // Gegen Härchen (F10-Befund): 205 °C statt 215 °C reduziert Stringing bei Matte PLA deutlich.
    return make('ELEGOO PLA Matte', 'Vasenwerkstatt ELEGOO PLA Matte @A1', 'vasenwerkstatt-elegoo-pla-matte.filament.json', 'Pvw0e1a', {
      nozzle_temperature: ['205'],
      nozzle_temperature_initial_layer: ['205'],
      textured_plate_temp: ['60'],
      textured_plate_temp_initial_layer: ['65'],
      // Feinjustage gegen leichtes Innen-Stringing (IMG_8659): etwas mehr Rückzug, Abwischen vor dem Leerfahrten.
      filament_retraction_length: ['1.0'],
      filament_retraction_minimum_travel: ['1.5'],
      filament_wipe: ['1'],
      filament_retract_before_wipe: ['70%'],
    });
  }

  if (materialId === 'pla') {
    return make('Anycubic PLA', 'Vasenwerkstatt Anycubic PLA @A1', 'vasenwerkstatt-anycubic-pla.filament.json', 'Pvw0a2b', {
      filament_vendor: ['Anycubic'],
      nozzle_temperature: ['220'],
      nozzle_temperature_initial_layer: ['220'],
      textured_plate_temp: ['65'],
      textured_plate_temp_initial_layer: ['65'],
      filament_flow_ratio: ['1.01'],
      fan_min_speed: ['70'],
      fan_max_speed: ['90'],
      overhang_fan_speed: ['100'],
    });
  }

  if (materialId === 'petg') {
    return make('PETG', 'Vasenwerkstatt PETG @A1', 'vasenwerkstatt-petg.filament.json', 'Pvw0p3c', {
      filament_type: ['PETG'],
      filament_vendor: ['Generic'],
      filament_density: ['1.27'],
      nozzle_temperature: ['250'],
      nozzle_temperature_initial_layer: ['250'],
      nozzle_temperature_range_low: ['220'],
      nozzle_temperature_range_high: ['270'],
      hot_plate_temp: ['80'],
      hot_plate_temp_initial_layer: ['80'],
      textured_plate_temp: ['75'],
      textured_plate_temp_initial_layer: ['75'],
      temperature_vitrification: ['70'],
      filament_flow_ratio: ['0.98'],
      fan_min_speed: ['20'],
      fan_max_speed: ['40'],
      overhang_fan_speed: ['80'],
      close_fan_the_first_x_layers: ['3'],
      filament_max_volumetric_speed: ['12'],
      filament_start_gcode: ['; filament start gcode\n'],
    });
  }

  return null;
}
