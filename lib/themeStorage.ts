export const THEME_KEY = 'wyr_theme_dark';

// Minimal async key-value interface satisfied by AsyncStorage and test mocks.
export interface KVStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}

export async function readTheme(storage: KVStorage): Promise<boolean> {
  try {
    const val = await storage.getItem(THEME_KEY);
    return val === 'true';
  } catch {
    return false;
  }
}

export async function writeTheme(isDark: boolean, storage: KVStorage): Promise<void> {
  try {
    await storage.setItem(THEME_KEY, isDark ? 'true' : 'false');
  } catch {}
}
