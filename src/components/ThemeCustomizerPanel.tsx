import { Moon, Palette, RotateCcw, Sun, X } from 'lucide-react';
import {
  ACCENT_COLOR_PRESETS,
  DEFAULT_MODE_PALETTES,
  FONT_COLOR_PRESETS,
  MONO_COLOR_PRESETS,
  type ThemeMode,
  type UserThemePreferences,
} from '../utils/themePreferences.ts';

interface ThemeCustomizerPanelProps {
  prefs: UserThemePreferences;
  onChange: (next: UserThemePreferences) => void;
  onClose?: () => void;
  compact?: boolean;
}

export function ThemeCustomizerPanel({
  prefs,
  onChange,
  onClose,
  compact = false,
}: ThemeCustomizerPanelProps) {
  const mode = prefs.mode;
  const activeOverrides = prefs[mode];
  const defaults = DEFAULT_MODE_PALETTES[mode];

  const currentFont = activeOverrides.fontColor ?? defaults.fontColor;
  const currentMono = activeOverrides.monoColor ?? defaults.monoColor;
  const currentAccent = activeOverrides.accentColor ?? defaults.accentColor;

  const setMode = (nextMode: ThemeMode) => {
    onChange({ ...prefs, mode: nextMode });
  };

  const setOverride = (key: 'fontColor' | 'monoColor' | 'accentColor', hex: string) => {
    onChange({
      ...prefs,
      [mode]: {
        ...prefs[mode],
        [key]: hex,
      },
    });
  };

  const handleResetMode = () => {
    onChange({
      ...prefs,
      [mode]: { fontColor: null, monoColor: null, accentColor: null },
    });
  };

  return (
    <div className={compact ? 'space-y-5' : 'space-y-6'}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-[var(--vc-ink-primary)] flex items-center gap-2">
            <Palette className="w-4 h-4 text-[var(--vc-accent)]" />
            Display Theme & Font Colors
          </h3>
          <p className="text-xs text-[var(--vc-ink-muted)] mt-0.5">
            Personalize Dark or Light mode and choose your preferred font, hash, and button colors. Settings save automatically for each mode.
          </p>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close appearance customizer"
            className="p-1.5 text-[var(--vc-ink-muted)] hover:text-[var(--vc-ink-primary)] rounded"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Mode Selector: Dark vs Light */}
      <div className="space-y-2">
        <label className="block text-xs font-medium text-[var(--vc-ink-secondary)]">
          Theme Mode
        </label>
        <div className="grid grid-cols-2 gap-2 p-1 bg-[var(--vc-surface-muted)] rounded-md border border-[var(--vc-border)]">
          <button
            type="button"
            onClick={() => setMode('dark')}
            className={`py-2 px-3 text-xs font-medium rounded flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
              mode === 'dark'
                ? 'bg-[var(--vc-surface)] text-[var(--vc-ink-primary)] border border-[var(--vc-border-strong)]'
                : 'text-[var(--vc-ink-muted)] hover:text-[var(--vc-ink-primary)] border border-transparent'
            }`}
          >
            <Moon className="w-3.5 h-3.5" />
            Dark Mode
          </button>
          <button
            type="button"
            onClick={() => setMode('light')}
            className={`py-2 px-3 text-xs font-medium rounded flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
              mode === 'light'
                ? 'bg-[var(--vc-surface)] text-[var(--vc-ink-primary)] border border-[var(--vc-border-strong)]'
                : 'text-[var(--vc-ink-muted)] hover:text-[var(--vc-ink-primary)] border border-transparent'
            }`}
          >
            <Sun className="w-3.5 h-3.5" />
            Light Mode
          </button>
        </div>
      </div>

      {/* Primary Font Color Selector */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <label className="text-xs font-medium text-[var(--vc-ink-secondary)]">
            Primary Font Color ({mode === 'dark' ? 'Dark' : 'Light'} Mode)
          </label>
          <span className="text-[11px] font-mono text-[var(--vc-ink-muted)] uppercase">
            {currentFont}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {FONT_COLOR_PRESETS[mode].map((preset) => {
            const active = currentFont.toLowerCase() === preset.hex.toLowerCase();
            return (
              <button
                key={preset.hex}
                type="button"
                onClick={() => setOverride('fontColor', preset.hex)}
                className={`px-2.5 py-1.5 text-xs rounded-md border flex items-center gap-2 transition-colors whitespace-nowrap ${
                  active
                    ? 'border-[var(--vc-accent)] bg-[var(--vc-surface-hover)] text-[var(--vc-ink-primary)]'
                    : 'border-[var(--vc-border)] bg-[var(--vc-surface-muted)] text-[var(--vc-ink-secondary)] hover:border-[var(--vc-border-strong)]'
                }`}
              >
                <span
                  className="w-3.5 h-3.5 rounded-sm border border-black/20 shrink-0"
                  style={{ backgroundColor: preset.hex }}
                />
                {preset.name}
              </button>
            );
          })}
          <label className="px-2.5 py-1.5 text-xs rounded-md border border-[var(--vc-border)] bg-[var(--vc-surface-muted)] text-[var(--vc-ink-secondary)] hover:border-[var(--vc-border-strong)] flex items-center gap-2 cursor-pointer whitespace-nowrap">
            <input
              type="color"
              value={currentFont}
              onChange={(e) => setOverride('fontColor', e.target.value)}
              aria-label="Pick custom font color"
              className="w-4 h-4 bg-transparent border-0 p-0 cursor-pointer"
            />
            Custom
          </label>
        </div>
      </div>

      {/* Cryptographic Hash / Code Font Color */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <label className="text-xs font-medium text-[var(--vc-ink-secondary)]">
            Hash & Address Text Color
          </label>
          <span className="text-[11px] font-mono text-[var(--vc-ink-muted)] uppercase">
            {currentMono}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {MONO_COLOR_PRESETS[mode].map((preset) => {
            const active = currentMono.toLowerCase() === preset.hex.toLowerCase();
            return (
              <button
                key={preset.hex}
                type="button"
                onClick={() => setOverride('monoColor', preset.hex)}
                className={`px-2.5 py-1.5 text-xs rounded-md border flex items-center gap-2 transition-colors whitespace-nowrap ${
                  active
                    ? 'border-[var(--vc-accent)] bg-[var(--vc-surface-hover)] text-[var(--vc-ink-primary)]'
                    : 'border-[var(--vc-border)] bg-[var(--vc-surface-muted)] text-[var(--vc-ink-secondary)] hover:border-[var(--vc-border-strong)]'
                }`}
              >
                <span
                  className="w-3.5 h-3.5 rounded-sm border border-black/20 shrink-0"
                  style={{ backgroundColor: preset.hex }}
                />
                {preset.name}
              </button>
            );
          })}
          <label className="px-2.5 py-1.5 text-xs rounded-md border border-[var(--vc-border)] bg-[var(--vc-surface-muted)] text-[var(--vc-ink-secondary)] hover:border-[var(--vc-border-strong)] flex items-center gap-2 cursor-pointer whitespace-nowrap">
            <input
              type="color"
              value={currentMono}
              onChange={(e) => setOverride('monoColor', e.target.value)}
              aria-label="Pick custom hash text color"
              className="w-4 h-4 bg-transparent border-0 p-0 cursor-pointer"
            />
            Custom
          </label>
        </div>
      </div>

      {/* Accent / Primary Action Color */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <label className="text-xs font-medium text-[var(--vc-ink-secondary)]">
            Primary Accent Color
          </label>
          <span className="text-[11px] font-mono text-[var(--vc-ink-muted)] uppercase">
            {currentAccent}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {ACCENT_COLOR_PRESETS.map((preset) => {
            const active = currentAccent.toLowerCase() === preset.hex.toLowerCase();
            return (
              <button
                key={preset.hex}
                type="button"
                onClick={() => setOverride('accentColor', preset.hex)}
                className={`px-2.5 py-1.5 text-xs rounded-md border flex items-center gap-2 transition-colors whitespace-nowrap ${
                  active
                    ? 'border-[var(--vc-accent)] bg-[var(--vc-surface-hover)] text-[var(--vc-ink-primary)]'
                    : 'border-[var(--vc-border)] bg-[var(--vc-surface-muted)] text-[var(--vc-ink-secondary)] hover:border-[var(--vc-border-strong)]'
                }`}
              >
                <span
                  className="w-3.5 h-3.5 rounded-sm border border-black/20 shrink-0"
                  style={{ backgroundColor: preset.hex }}
                />
                {preset.name}
              </button>
            );
          })}
          <label className="px-2.5 py-1.5 text-xs rounded-md border border-[var(--vc-border)] bg-[var(--vc-surface-muted)] text-[var(--vc-ink-secondary)] hover:border-[var(--vc-border-strong)] flex items-center gap-2 cursor-pointer whitespace-nowrap">
            <input
              type="color"
              value={currentAccent}
              onChange={(e) => setOverride('accentColor', e.target.value)}
              aria-label="Pick custom accent color"
              className="w-4 h-4 bg-transparent border-0 p-0 cursor-pointer"
            />
            Custom
          </label>
        </div>
      </div>

      <div className="pt-3 border-t border-[var(--vc-border)] flex items-center justify-between gap-3">
        <span className="text-[11px] text-[var(--vc-ink-muted)]">
          Preview:{' '}
          <span className="font-semibold text-[var(--vc-ink-primary)]">Heading Text</span> ·{' '}
          <span className="font-mono text-[var(--vc-ink-mono)]">0x9f4a...c21e</span>
        </span>
        <button
          type="button"
          onClick={handleResetMode}
          className="px-3 py-1.5 text-xs font-medium vc-btn-secondary rounded-md inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Reset {mode === 'dark' ? 'Dark' : 'Light'} Defaults
        </button>
      </div>
    </div>
  );
}
