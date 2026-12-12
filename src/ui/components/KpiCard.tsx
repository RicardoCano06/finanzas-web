import type { ReactNode } from 'react';
import { cn } from '../cn.ts';

/** Tarjeta KPI ejecutiva: etiqueta compacta, acción opcional y cuerpo compuesto. */
export function KpiCard({ label, icon, action, children, className }: {
  label: string; icon?: ReactNode; action?: ReactNode; children: ReactNode; className?: string;
}) {
  return (
    <section aria-label={label} className={cn('card card-hover flex min-w-0 flex-col gap-2.5 p-4', className)}>
      <header className="flex items-center gap-2">
        <span className="stat-label flex min-w-0 items-center gap-1.5">
          {icon ? <span className="text-[var(--ink-secondary)]" aria-hidden="true">{icon}</span> : null}
          <span className="truncate">{label}</span>
        </span>
        {action ? <div className="ml-auto shrink-0">{action}</div> : null}
      </header>
      {children}
    </section>
  );
}
