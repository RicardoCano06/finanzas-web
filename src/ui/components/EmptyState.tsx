import type { ReactNode } from 'react';
import { cn } from '../cn.ts';

/**
 * Estado vacío con voz: ilustración de línea (₲ en un asiento del libro mayor),
 * una frase con autor y acción opcional. Nada de emojis ni inbox genérico.
 */
export function EmptyState({ title, description, action, className }: {
  title: string;
  description: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-col items-center gap-3 rounded-xl border border-dashed border-[var(--border-hairline)] bg-[var(--bg-surface)] px-6 py-10 text-center', className)}>
      <svg viewBox="0 0 96 72" width={96} height={72} className="text-[var(--ink-muted)]" aria-hidden="true">
        <rect x="14" y="10" width="68" height="52" rx="8" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray="3 4" />
        <line x1="24" y1="28" x2="58" y2="28" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        <line x1="24" y1="38" x2="48" y2="38" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        <line x1="24" y1="48" x2="54" y2="48" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" opacity="0.5" />
        <text x="66" y="56" textAnchor="middle" fontSize="26" fontWeight="600" fill="currentColor" stroke="none">₲</text>
      </svg>
      <p className="text-base font-semibold text-[var(--ink-primary)]">{title}</p>
      <p className="max-w-sm text-sm text-[var(--ink-secondary)]">{description}</p>
      {action ? <div className="mt-1">{action}</div> : null}
    </div>
  );
}
