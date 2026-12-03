import type { ReactNode } from 'react';
import { cn } from '../cn.ts';

export function Card({ children, className, as: Tag = 'section', ariaLabel }: { children: ReactNode; className?: string; as?: 'section' | 'div' | 'article' | 'search'; ariaLabel?: string }) {
  return <Tag aria-label={ariaLabel} className={cn('rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4', className)}>{children}</Tag>;
}
