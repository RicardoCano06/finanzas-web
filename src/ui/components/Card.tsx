import type { ReactNode } from 'react';
import { cn } from '../cn.ts';

/** Contenedor base: borde hairline de 1 px, sombra por token y sin anidamiento pesado. */
export function Card({ children, className, as: Tag = 'section', ariaLabel }: { children: ReactNode; className?: string; as?: 'section' | 'div' | 'article' | 'search'; ariaLabel?: string }) {
  return <Tag aria-label={ariaLabel} className={cn('card min-w-0 p-4', className)}>{children}</Tag>;
}
