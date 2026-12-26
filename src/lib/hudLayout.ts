/**
 * Persistent HUD button layout & control settings stored in localStorage.
 * Coordinates are stored as normalized center percentages (0..100) relative to
 * the logical landscape viewport so custom layouts survive resizes and rotations.
 */

export type HudControlId =
  | 'analog'
  | 'bag'
  | 'laser'
  | 'senter'
  | 'ads'
  | 'jump'
  | 'crouch'
  | 'run'
  | 'reload'
  | 'shoot';

export interface HudPosition {
  x: number; // % from left (center anchor)
  y: number; // % from top (center anchor)
}

export type HudLayout = Record<HudControlId, HudPosition>;

export type GraphicsQualitySetting = 'auto' | 'low' | 'medium' | 'high';

export interface GameSettings {
  sensitivity: number; // 0.4 .. 2.0
  graphicsQuality: GraphicsQualitySetting;
  layout: HudLayout;
}

const LEGACY_STORAGE_KEY = 'tactical-range-settings-v1';
const STORAGE_KEY = 'tactical-range-settings-v2';

export const DEFAULT_HUD_LAYOUT: HudLayout = {
  analog: { x: 14, y: 74 },
  bag: { x: 10.5, y: 21.5 },
  laser: { x: 10.5, y: 34 },
  senter: { x: 10.5, y: 46.5 },
  ads: { x: 82, y: 28 },
  reload: { x: 93, y: 36 },
  shoot: { x: 82.5, y: 60 },
  run: { x: 93, y: 65 },
  jump: { x: 82, y: 84.5 },
  crouch: { x: 93, y: 85 },
};

export const DEFAULT_SETTINGS: GameSettings = {
  sensitivity: 1.0,
  graphicsQuality: 'auto',
  layout: { ...DEFAULT_HUD_LAYOUT },
};

function sanitizeQuality(value: unknown): GraphicsQualitySetting {
  if (value === 'low' || value === 'medium' || value === 'high' || value === 'auto') {
    return value;
  }
  return 'auto';
}

function clampPct(value: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.max(5, Math.min(95, value));
}

export function cloneLayout(layout: HudLayout): HudLayout {
  return {
    analog: { ...layout.analog },
    bag: { ...layout.bag },
    laser: { ...layout.laser },
    senter: { ...layout.senter },
    ads: { ...layout.ads },
    jump: { ...layout.jump },
    reload: { ...layout.reload },
    crouch: { ...layout.crouch },
    run: { ...layout.run },
    shoot: { ...layout.shoot },
  };
}

export function loadSettings(): GameSettings {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      let sensitivity = 1.0;
      const legacyRaw = window.localStorage.getItem(LEGACY_STORAGE_KEY);
      if (legacyRaw) {
        const legacyParsed = JSON.parse(legacyRaw) as Partial<GameSettings>;
        if (typeof legacyParsed.sensitivity === 'number' && Number.isFinite(legacyParsed.sensitivity)) {
          sensitivity = Math.max(0.4, Math.min(2.0, legacyParsed.sensitivity));
        }
      }
      return { sensitivity, graphicsQuality: 'auto', layout: cloneLayout(DEFAULT_HUD_LAYOUT) };
    }
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    const layout = cloneLayout(DEFAULT_HUD_LAYOUT);

    if (parsed.layout) {
      (Object.keys(DEFAULT_HUD_LAYOUT) as HudControlId[]).forEach((id) => {
        const pos = parsed.layout?.[id];
        if (pos) {
          layout[id] = {
            x: clampPct(pos.x, DEFAULT_HUD_LAYOUT[id].x),
            y: clampPct(pos.y, DEFAULT_HUD_LAYOUT[id].y),
          };
        }
      });
    }

    const sensitivity =
      typeof parsed.sensitivity === 'number' && Number.isFinite(parsed.sensitivity)
        ? Math.max(0.4, Math.min(2.0, parsed.sensitivity))
        : 1.0;

    return {
      sensitivity,
      graphicsQuality: sanitizeQuality(parsed.graphicsQuality),
      layout,
    };
  } catch {
    return { sensitivity: 1.0, graphicsQuality: 'auto', layout: cloneLayout(DEFAULT_HUD_LAYOUT) };
  }
}

export function saveSettings(settings: GameSettings): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage quota errors
  }
}
