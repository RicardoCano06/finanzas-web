import { useSyncExternalStore } from 'react';
import { Moon, Sun, Flower2 } from 'lucide-react';
import { applyTheme, cycleTheme, readTheme, subscribeTheme, type Theme } from '../theme.ts';

function useTheme(): Theme {
  return useSyncExternalStore(subscribeTheme, readTheme, () => 'dark');
}

function ThemeIcon({ theme }: { theme: Theme }) {
  if (theme === 'rosa') return <Flower2 size={16} aria-hidden="true" />;
  return theme === 'dark' ? <Moon size={16} aria-hidden="true" /> : <Sun size={16} aria-hidden="true" />;
}

/** Selector de tema. 'icon' para el shell (alterna los habilitados); 'segmented' para Ajustes. */
export function ThemeToggle({ variant = 'icon', allowPink = false }: { variant?: 'icon' | 'segmented'; allowPink?: boolean }) {
  const theme = useTheme();
  const isDark = theme === 'dark';
  const nextLabel = theme === 'dark' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro';

  if (variant === 'segmented') {
    return (
      <div role="group" aria-label="Cambiar tema visual" className="inline-flex rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1">
        {(['dark', 'light', ...(allowPink ? (['rosa'] as const) : [])] as Theme[]).map((option) => {
          const active = theme === option;
          return (
            <button key={option} type="button" onClick={() => { if (!active) applyTheme(option); }} aria-pressed={active}
              className={'touch inline-flex min-h-[40px] items-center gap-1.5 rounded-md px-3 text-sm transition-colors ' + (active ? 'bg-[var(--bg-surface)] font-medium text-[var(--ink-primary)] shadow-sm' : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]')}>
              <ThemeIcon theme={option} />
              {option === 'dark' ? 'Oscuro' : option === 'light' ? 'Claro' : 'Rosita'}
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <button type="button" onClick={() => cycleTheme(allowPink)} aria-label="Cambiar tema visual" title={nextLabel} aria-pressed={!isDark}
      className="touch grid size-11 place-items-center rounded-md text-[var(--ink-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--ink-primary)]">
      <ThemeIcon theme={theme} />
    </button>
  );
}
