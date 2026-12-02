import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';

export type Theme = 'dark' | 'light';

interface ThemeCtxValue {
  theme: Theme;
  // Pass the center X/Y of the toggle button (from getBoundingClientRect)
  toggleTheme: (x: number, y: number) => void;
}

const ThemeCtx = createContext<ThemeCtxValue>({ theme: 'dark', toggleTheme: () => {} });

export const useTheme = () => useContext(ThemeCtx);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<Theme>(() => {
    try { return ((localStorage.getItem('zapply-theme') ?? localStorage.getItem('lunova-theme')) as Theme) ?? 'light'; }
    catch { return 'light'; }
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  const toggleTheme = useCallback(
    (cx: number, cy: number) => {
      const next: Theme = theme === 'dark' ? 'light' : 'dark';
      const root = document.documentElement;

      const apply = () => {
        setTheme(next);
        root.setAttribute('data-theme', next);
        try { localStorage.setItem('zapply-theme', next); } catch { /* noop */ }
      };

      // Set the CSS custom properties used by @keyframes theme-reveal
      root.style.setProperty('--reveal-x', `${cx}px`);
      root.style.setProperty('--reveal-y', `${cy}px`);
      root.style.setProperty(
        '--reveal-r',
        `${Math.hypot(Math.max(cx, window.innerWidth - cx), Math.max(cy, window.innerHeight - cy))}px`,
      );

      if (!('startViewTransition' in document)) {
        // Graceful fallback — smooth CSS transition via .theme-fade class
        root.classList.add('theme-fade');
        apply();
        setTimeout(() => root.classList.remove('theme-fade'), 1300);
        return;
      }

      // CSS @keyframes theme-reveal handles the animation; no JS .animate() needed
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (document as any).startViewTransition(apply);
    },
    [theme],
  );

  return <ThemeCtx.Provider value={{ theme, toggleTheme }}>{children}</ThemeCtx.Provider>;
}
