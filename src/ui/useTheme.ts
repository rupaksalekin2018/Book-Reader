import { useEffect } from 'react';
import { useSettings } from '../store';

export function useApplyTheme() {
  const theme = useSettings((s) => s.theme);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
}

export const FONT_FAMILY: Record<string, string> = {
  lexend: 'var(--font-lexend)',
  atkinson: 'var(--font-atkinson)',
  literata: 'var(--font-literata)',
  system: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
};
