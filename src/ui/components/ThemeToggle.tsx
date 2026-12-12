import { useSyncExternalStore } from 'react';
import { Moon, Sun } from 'lucide-react';
import { readTheme, subscribeTheme, toggleTheme, type Theme } from '../theme.ts';

function useTheme(): Theme {
  return useSyncExternalStore(subscribeTheme, readTheme, () => 'dark');
}

/** Selector de tema. 'icon' para el shell; 'segmented' para Ajustes. */
export function ThemeToggle({ variant = 'icon' }: { variant?: 'icon' | 'segmented' }) {
  const theme = useTheme();
  const isDark = theme === 'dark';
  const nextLabel = isDark ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro';

  if (variant === 'segmented') {
    return (
      <div role="group" aria-label="Cambiar tema visual" className="inline-flex rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1">
        {(['dark', 'light'] as const).map((option) => {
          const active = theme === option;
          return (
            <button key={option} type="button" onClick={() => { if (!active) toggleTheme(); }} aria-pressed={active}
              className={'touch inline-flex min-h-[40px] items-center gap-1.5 rounded-md px-3 text-sm transition-colors ' + (active ? 'bg-[var(--bg-surface)] font-medium text-[var(--ink-primary)] shadow-sm' : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]')}>
              {option === 'dark' ? <Moon size={16} aria-hidden="true" /> : <Sun size={16} aria-hidden="true" />}
              {option === 'dark' ? 'Oscuro' : 'Claro'}
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <button type="button" onClick={toggleTheme} aria-label="Cambiar tema visual" title={nextLabel} aria-pressed={!isDark}
      className="touch grid size-11 place-items-center rounded-md text-[var(--ink-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--ink-primary)]">
      {isDark ? <Sun size={19} aria-hidden="true" /> : <Moon size={19} aria-hidden="true" />}
    </button>
  );
}
