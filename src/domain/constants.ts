// Tuningknöpfe: alle Grenzwerte und Auflösungen an einer Stelle (Plan 3.1–3.8).
export const NOZZLE_LINE_MM = 0.42; // Regel 4: Wände = n · 0,42 mm
export const LAYER_MM = 0.2;
export const H_MIN = 20;
export const H_MAX = 250;
export const R_MIN = 5;
export const R_MAX = 125;
export const PROFILE_POINTS_MIN = 2;
export const PROFILE_POINTS_MAX = 12;
export const PROFILE_DT_MIN = 0.015;
export const RHO_MIN = 0.35;

// Netzauflösung (Plan 3.4)
export const N_THETA_EXPORT = 256;
export const N_THETA_PREVIEW = 128;
export const DZ_EXPORT = 0.5;
export const NZ_MAX_EXPORT = 500;
export const DZ_PREVIEW = 1.5;
export const NZ_MAX_PREVIEW = 160;

// Netzauflösung bei aktivem Oberflächenmuster (Plan 3.4, Revision 5)
export const N_THETA_SURFACE_EXPORT = 384;
export const N_THETA_SURFACE_PREVIEW = 192;
export const N_THETA_SURFACE_MAX_EXPORT = 512;
export const N_THETA_SURFACE_MAX_PREVIEW = 256;
export const DZ_SURFACE_PREVIEW = 1.0;
export const NZ_SURFACE_MAX_PREVIEW = 200;

// Oberflächenmuster (Plan 3.2a, Revision 5)
export const SURFACE_DEPTH_MIN = 0.2;
export const SURFACE_DEPTH_MAX = 1.4;
export const SURFACE_DENSITY_MIN = 6;
export const SURFACE_DENSITY_MAX = 36;
export const SURFACE_FADE_BOT_MAX_MM = 6;
export const SURFACE_FADE_TOP_MM = 2;

// Wandprüfungen (Plan 3.3)
export const KAPPA_SAFETY = 1.05;
export const INNER_RADIUS_MIN = 2.0;
export const WALL_DIST_TOL = 0.01;

// Wände, Boden, Fase (Plan 3.1)
export const WALLS_MIN = 3;
export const WALLS_MAX = 6;
export const BOTTOM_LAYERS_MIN = 5;
export const BOTTOM_LAYERS_MAX = 8;
export const CHAMFER_DEFAULT = 0.8;

// Überhang (Plan 3.5/3.5a), Standsicherheit (3.8)
export const OVERHANG_HINT_DEG = 45;
export const OVERHANG_SUPPORT_DEG = 55;
export const OVERHANG_TARGET_DEG = 44;
export const ALPHA_MIN_DEG = 15;
export const ALPHA_TARGET_DEG = 16;
export const DENSITY_PLA = 1.24; // g/cm³
export const DENSITY_WATER = 1.0;
export const WATER_FILL = 0.8;

// Innentopf (Plan 3.10, Stufe 2): Kegeltopf
export const POT_BOTTOM_RATIO = 0.7;   // Bodendurchmesser / Randdurchmesser
export const POT_HEIGHT_RATIO = 0.8;   // Topfhöhe / Randdurchmesser (Standard-Übertopf)
export const POT_CLEARANCE_MM = 2;     // Luft zur Innenwand
export const POT_MM_MIN = 60;
export const POT_MM_MAX = 250;
export const ORCHID_BOTTOM_GAP_MM = 20; // Platz unter dem Orchideentopf (Wurzeln & Abtropfwasser)
export const ORCHID_HEIGHT_RATIO = 1.0; // Orchideentöpfe sind meist so hoch wie ihr Randdurchmesser
