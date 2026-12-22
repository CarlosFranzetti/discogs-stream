import { useState, useEffect } from 'react';

type Theme = 'dark' | 'theme-midnight' | 'theme-neon-orange' | 'theme-cyberpunk' | 'theme-neon-yellow';

// Every theme class the app may apply to <html>. Cleared before reapplying so
// swapping themes never leaves a stuck class (the previous bug — selecting any
// theme not in this list left it active even after switching away).
const ALL_THEME_CLASSES = [
  'theme-midnight',
  'theme-neon-orange',
  'theme-neon-yellow',
  'theme-cyberpunk',
  'theme-vintage',
];

function readTheme(): Theme {
  try {
    const stored = localStorage.getItem('app_theme');
    if (stored === 'theme-vintage') return 'theme-neon-orange';
    if (stored === 'theme-neon-yellow') return 'theme-cyberpunk';
    if (
      stored === 'dark' ||
      stored === 'theme-midnight' ||
      stored === 'theme-neon-orange' ||
      stored === 'theme-cyberpunk'
    ) {
      return stored;
    }
  } catch {
    // Storage can be disabled in private or embedded browsers.
  }
  return 'dark';
}

function applyTheme(theme: Theme) {
  const root = document.documentElement;
  root.classList.remove(...ALL_THEME_CLASSES);
  if (theme !== 'dark') root.classList.add(theme);
}

export function restoreTheme() {
  applyTheme(readTheme());
}

export function useTheme() {
  const [theme, setTheme] = useState<Theme>(readTheme);

  useEffect(() => {
    applyTheme(theme);
    try {
      localStorage.setItem('app_theme', theme);
    } catch {
      // Keep the active theme for this session if persistence is unavailable.
    }
  }, [theme]);

  return { theme, setTheme };
}
