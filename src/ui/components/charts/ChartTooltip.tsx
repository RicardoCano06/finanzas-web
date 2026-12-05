import type { ReactNode } from 'react';

/** Tooltip flotante dentro de un contenedor relativo. Se ancla en porcentaje y no intercepta el puntero. */
export function ChartTooltip({ x, y, children }: { x: number; y: number; children: ReactNode }) {
  const left = Math.min(94, Math.max(6, x));
  return (
    <div
      className="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg)]/95 px-2.5 py-1.5 text-xs text-[var(--ink)] shadow-xl shadow-black/40 backdrop-blur"
      style={{ left: left + '%', top: y }}
    >
      {children}
    </div>
  );
}
