import { createContext, useCallback, useEffect, useState, type ReactNode } from 'react';
import { useAuth } from '@/hooks/useAuth';

export type AppTheme = 'light' | 'dark';

interface ThemeContextValue {
  theme: AppTheme;
  setTheme: (theme: AppTheme) => void;
}

export const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

const keyFor = (userId: string) => `financas:theme:v1:${userId}`;

export function ThemeProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [theme, setThemeState] = useState<AppTheme>('light');

  useEffect(() => {
    if (!user?.id) {
      setThemeState('light');
      return;
    }
    try {
      setThemeState(window.localStorage.getItem(keyFor(user.id)) === 'dark' ? 'dark' : 'light');
    } catch {
      setThemeState('light');
    }
  }, [user?.id]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    document.documentElement.style.colorScheme = theme;
  }, [theme]);

  const setTheme = useCallback((nextTheme: AppTheme) => {
    setThemeState(nextTheme);
    if (!user?.id) throw new Error('Entre na sua conta para salvar a preferência de tema.');
    try {
      window.localStorage.setItem(keyFor(user.id), nextTheme);
    } catch {
      throw new Error('O tema foi aplicado, mas não pôde ser salvo neste navegador.');
    }
  }, [user?.id]);

  return <ThemeContext.Provider value={{ theme, setTheme }}>{children}</ThemeContext.Provider>;
}
