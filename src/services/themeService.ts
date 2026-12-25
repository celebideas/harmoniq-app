/**
 * Lisphere Theme, Dynamic Music Tone & Haptic Engine
 * Permanently locked to Warm Espresso Obsidian (#121210) Dark Mode with Material 3 Expressive dynamic tone preference.
 */

export type ThemeMode = 'dark';

const THEME_STORAGE_KEY = 'lisphere_theme_mode';
export const DYNAMIC_TONE_STORAGE_KEY = 'lisphere_dynamic_tone';

export function getSavedTheme(): ThemeMode {
  return 'dark';
}

export function resolveEffectiveTheme(_mode?: ThemeMode | string): 'dark' {
  return 'dark';
}

export function getDynamicToneEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const saved = localStorage.getItem(DYNAMIC_TONE_STORAGE_KEY);
    if (saved === 'false' || saved === '0') return false;
    return true;
  } catch {
    return true;
  }
}

export function setDynamicToneEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(DYNAMIC_TONE_STORAGE_KEY, enabled ? 'true' : 'false');
  } catch {
    // ignore storage errors
  }
}

export function applyThemeToDocument(_mode?: ThemeMode): 'dark' {
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.classList.remove('light');
    root.classList.add('dark');
    root.setAttribute('data-theme', 'dark');
    root.style.colorScheme = 'dark';
    root.style.backgroundColor = '#121210';

    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', '#121210');
    }
  }
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, 'dark');
    } catch {
      // ignore storage errors
    }
  }
  return 'dark';
}

export const applyTheme = applyThemeToDocument;

/**
 * Tactile Haptic Engine (safe fallback on desktop/unsupported browsers)
 */
export function triggerHaptic(pattern: number | number[] = 15): void {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(pattern);
    } catch {
      // ignore unsupported vibration errors
    }
  }
}
