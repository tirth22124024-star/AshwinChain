export type ThemeMode = 'dark' | 'light';

export interface ModePaletteOverrides {
  fontColor: string | null;
  monoColor: string | null;
  accentColor: string | null;
}

export interface UserThemePreferences {
  mode: ThemeMode;
  dark: ModePaletteOverrides;
  light: ModePaletteOverrides;
}

export const DEFAULT_MODE_PALETTES: Record<
  ThemeMode,
  { fontColor: string; monoColor: string; accentColor: string }
> = {
  dark: {
    fontColor: '#ECF2F8',
    monoColor: '#67C6D4',
    accentColor: '#2563EB',
  },
  light: {
    fontColor: '#102A43',
    monoColor: '#0F766E',
    accentColor: '#1D4ED8',
  },
};

export const FONT_COLOR_PRESETS: Record<ThemeMode, Array<{ name: string; hex: string }>> = {
  dark: [
    { name: 'Ice White', hex: '#ECF2F8' },
    { name: 'Cool Silver', hex: '#D4DFED' },
    { name: 'Sky Tint', hex: '#CFE6FF' },
    { name: 'Mint Frost', hex: '#CCF2E6' },
    { name: 'Warm Ivory', hex: '#F3EEE4' },
  ],
  light: [
    { name: 'Deep Navy', hex: '#102A43' },
    { name: 'Charcoal', hex: '#1F2937' },
    { name: 'Slate Indigo', hex: '#1E2959' },
    { name: 'Forest Ink', hex: '#133A2E' },
    { name: 'Warm Graphite', hex: '#2B2623' },
  ],
};

export const MONO_COLOR_PRESETS: Record<ThemeMode, Array<{ name: string; hex: string }>> = {
  dark: [
    { name: 'Glacial Teal', hex: '#67C6D4' },
    { name: 'Azure', hex: '#7DD3FC' },
    { name: 'Emerald', hex: '#6EE7B7' },
    { name: 'Soft Violet', hex: '#C4B5FD' },
    { name: 'Neutral Silver', hex: '#CBD5E1' },
  ],
  light: [
    { name: 'Deep Teal', hex: '#0F766E' },
    { name: 'Royal Blue', hex: '#1D4ED8' },
    { name: 'Emerald', hex: '#047857' },
    { name: 'Indigo', hex: '#4338CA' },
    { name: 'Slate', hex: '#334155' },
  ],
};

export const ACCENT_COLOR_PRESETS: Array<{ name: string; hex: string }> = [
  { name: 'Enterprise Blue', hex: '#2563EB' },
  { name: 'Ocean Teal', hex: '#0D9488' },
  { name: 'Emerald', hex: '#059669' },
  { name: 'Deep Indigo', hex: '#4F46E5' },
  { name: 'Steel Slate', hex: '#475569' },
];

const STORAGE_KEY = 'vaultchain_ui_theme_v1';

export function getDefaultPreferences(): UserThemePreferences {
  return {
    mode: 'dark',
    dark: { fontColor: null, monoColor: null, accentColor: null },
    light: { fontColor: null, monoColor: null, accentColor: null },
  };
}

export function loadThemePreferences(): UserThemePreferences {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return getDefaultPreferences();
    const parsed = JSON.parse(raw) as Partial<UserThemePreferences>;
    return {
      mode: parsed.mode === 'light' ? 'light' : 'dark',
      dark: {
        fontColor: typeof parsed.dark?.fontColor === 'string' ? parsed.dark.fontColor : null,
        monoColor: typeof parsed.dark?.monoColor === 'string' ? parsed.dark.monoColor : null,
        accentColor: typeof parsed.dark?.accentColor === 'string' ? parsed.dark.accentColor : null,
      },
      light: {
        fontColor: typeof parsed.light?.fontColor === 'string' ? parsed.light.fontColor : null,
        monoColor: typeof parsed.light?.monoColor === 'string' ? parsed.light.monoColor : null,
        accentColor: typeof parsed.light?.accentColor === 'string' ? parsed.light.accentColor : null,
      },
    };
  } catch {
    return getDefaultPreferences();
  }
}

export function saveThemePreferences(prefs: UserThemePreferences): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota / privacy mode restrictions
  }
}

function isHexColor(val: string | null): val is string {
  return typeof val === 'string' && /^#[0-9a-fA-F]{6}$/.test(val);
}

function adjustHexBrightness(hex: string, amount: number): string {
  const num = parseInt(hex.slice(1), 16);
  const r = Math.min(255, Math.max(0, ((num >> 16) & 255) + amount));
  const g = Math.min(255, Math.max(0, ((num >> 8) & 255) + amount));
  const b = Math.min(255, Math.max(0, (num & 255) + amount));
  return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
}

export function applyThemePreferencesToDocument(prefs: UserThemePreferences): void {
  const root = document.documentElement;
  root.classList.toggle('dark', prefs.mode === 'dark');

  const activeOverrides = prefs[prefs.mode];

  if (isHexColor(activeOverrides.fontColor)) {
    root.style.setProperty('--vc-ink-primary', activeOverrides.fontColor);
  } else {
    root.style.removeProperty('--vc-ink-primary');
  }

  if (isHexColor(activeOverrides.monoColor)) {
    root.style.setProperty('--vc-ink-mono', activeOverrides.monoColor);
  } else {
    root.style.removeProperty('--vc-ink-mono');
  }

  if (isHexColor(activeOverrides.accentColor)) {
    root.style.setProperty('--vc-accent', activeOverrides.accentColor);
    root.style.setProperty(
      '--vc-accent-hover',
      adjustHexBrightness(activeOverrides.accentColor, prefs.mode === 'dark' ? 18 : -18)
    );
  } else {
    root.style.removeProperty('--vc-accent');
    root.style.removeProperty('--vc-accent-hover');
  }
}
