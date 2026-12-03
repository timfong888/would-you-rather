import React, { createContext, useContext, useState, useCallback, useMemo, useEffect } from 'react';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LIGHT_COLORS, DARK_COLORS, type ThemeColors } from '@/constants/theme';
import { readTheme, writeTheme } from '@/lib/themeStorage';

interface ThemeContextValue {
  isDark: boolean;
  colors: ThemeColors;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  isDark: false,
  colors: LIGHT_COLORS,
  toggleTheme: () => {},
});

const WEB_STORAGE_KEY = 'wyr_theme_dark';

function loadIsDarkWeb(): boolean {
  if (typeof localStorage !== 'undefined') {
    try {
      return localStorage.getItem(WEB_STORAGE_KEY) === 'true';
    } catch {}
  }
  return false;
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  // Web: load synchronously from localStorage (no flash).
  // Native: start false, overwrite from AsyncStorage before first paint.
  const [isDark, setIsDark] = useState<boolean>(() =>
    Platform.OS === 'web' ? loadIsDarkWeb() : false
  );
  // On native, hold children until AsyncStorage has been read so there is no
  // light-then-dark flash on cold start. Web is always immediately ready.
  const [themeReady, setThemeReady] = useState<boolean>(Platform.OS === 'web');

  useEffect(() => {
    if (Platform.OS === 'web') return;
    readTheme(AsyncStorage).then((saved) => {
      setIsDark(saved);
      setThemeReady(true);
    });
  }, []);

  const toggleTheme = useCallback(() => {
    setIsDark((prev) => {
      const next = !prev;
      if (Platform.OS === 'web') {
        if (typeof localStorage !== 'undefined') {
          try {
            localStorage.setItem(WEB_STORAGE_KEY, next ? 'true' : 'false');
          } catch {}
        }
      } else {
        writeTheme(next, AsyncStorage).catch(() => {});
      }
      return next;
    });
  }, []);

  const colors = useMemo(() => (isDark ? DARK_COLORS : LIGHT_COLORS), [isDark]);

  // On native, suppress children until the saved preference is loaded. The
  // native splash screen (managed by expo-router) remains visible during this
  // window, so the user never sees a light flash before dark mode applies.
  if (!themeReady) return null;

  return (
    <ThemeContext.Provider value={{ isDark, colors, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}

export function useThemedStyles<T>(
  makeStyles: (colors: ThemeColors) => T,
  // Anything `makeStyles` closes over besides the theme (e.g. window width)
  // must be listed here, or the cached styles go stale when it changes.
  deps: readonly unknown[] = [],
): { styles: T; colors: ThemeColors } {
  const { colors } = useTheme();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const styles = useMemo(() => makeStyles(colors), [colors, ...deps]);
  return { styles, colors };
}
