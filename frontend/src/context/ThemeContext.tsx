import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { THEMES, type ThemeMode, type ThemeOption } from '../lib/themes';

const byId = (id: string | null) => THEMES.find((t) => t.id === id);

interface ThemeValue {
  /** Light or dark base of the current theme. */
  theme: ThemeMode;
  themeId: string;
  current: ThemeOption;
  setThemeId: (id: string) => void;
  /** Kept for older callers: picks the default theme of that mode. */
  setTheme: (mode: ThemeMode) => void;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeValue | null>(null);

function initialTheme(): string {
  const saved = localStorage.getItem('themeId');
  if (byId(saved)) return saved!;
  return localStorage.getItem('theme') === 'light' ? 'light' : 'classic';
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [themeId, setThemeId] = useState(initialTheme);
  const current = byId(themeId) ?? THEMES[0];

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = current.mode;
    root.dataset.skin = current.id;
    if (current.glass) root.dataset.glass = 'true';
    else delete root.dataset.glass;
    localStorage.setItem('themeId', current.id);
    localStorage.setItem('theme', current.mode);
    // Remember the last theme of each mode for the quick sun/moon toggle.
    localStorage.setItem(`lastTheme:${current.mode}`, current.id);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', current.swatch[0]);
  }, [current]);

  const value = useMemo<ThemeValue>(() => {
    const pickMode = (mode: ThemeMode) => {
      const last = byId(localStorage.getItem(`lastTheme:${mode}`));
      setThemeId(last && last.mode === mode ? last.id : mode === 'light' ? 'light' : 'classic');
    };
    return {
      theme: current.mode,
      themeId: current.id,
      current,
      setThemeId: (id) => { if (byId(id)) setThemeId(id); },
      setTheme: pickMode,
      toggleTheme: () => pickMode(current.mode === 'dark' ? 'light' : 'dark'),
    };
  }, [current]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const value = useContext(ThemeContext);
  if (!value) throw new Error('useTheme must be used within ThemeProvider');
  return value;
}
