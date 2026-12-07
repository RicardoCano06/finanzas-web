import type { ReactNode } from 'react';
import { cn } from '../cn.ts';

/** Contenedor plano: borde de 1 px, sin sombras ni anidamiento pesado. */
export function Card({ children, className, as: Tag = 'section', ariaLabel }: { children: ReactNode; className?: string; as?: 'section' | 'div' | 'article' | 'search'; ariaLabel?: string }) {
  return <Tag aria-label={ariaLabel} className={cn('rounded-lg border border-[var(--border-hairline)] min-w-0 bg-[var(--bg-surface)] p-4', className)}>{children}</Tag>;
}
