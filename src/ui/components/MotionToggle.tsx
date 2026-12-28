import { useSyncExternalStore } from 'react';
import { Sparkles, Gauge, CircleOff } from 'lucide-react';
import { applyMotionPreference, readMotionPreference, subscribeMotion, type MotionPreference } from '../motion.ts';

const OPTIONS: Array<{ value: MotionPreference; label: string; icon: typeof Sparkles; hint: string }> = [
  { value: 'system', label: 'Sistema', icon: Gauge, hint: 'Sigue la preferencia del sistema operativo.' },
  { value: 'full', label: 'Completas', icon: Sparkles, hint: 'Animaciones completas siempre, aunque el sistema las pida reducidas.' },
  { value: 'reduced', label: 'Reducidas', icon: CircleOff, hint: 'Sin animaciones: todo aparece directo.' },
];

function useMotionPreference(): MotionPreference {
  return useSyncExternalStore(subscribeMotion, readMotionPreference, () => 'system' as MotionPreference);
}

/** Selector de animaciones: sistema, completas o reducidas. Se aplica al cambiar de pantalla. */
export function MotionToggle() {
  const preference = useMotionPreference();
  return (
    <div className="flex flex-col gap-2">
      <div role="group" aria-label="Preferencia de animaciones" className="inline-flex flex-wrap gap-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1 sm:inline-flex">
        {OPTIONS.map(({ value, label, icon: Icon }) => {
          const active = preference === value;
          return (
            <button key={value} type="button" onClick={() => { if (!active) applyMotionPreference(value); }} aria-pressed={active}
              className={'touch inline-flex min-h-[40px] items-center gap-1.5 rounded-md px-3 text-sm transition-colors ' + (active ? 'bg-[var(--bg-surface)] font-medium text-[var(--ink-primary)] shadow-sm' : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]')}>
              <Icon size={16} aria-hidden="true" />
              {label}
            </button>
          );
        })}
      </div>
      <p className="text-xs text-[var(--ink-muted)]">{OPTIONS.find((option) => option.value === preference)?.hint} Se aplica al cambiar de pantalla.</p>
    </div>
  );
}
