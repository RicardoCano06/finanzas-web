import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react';
import { cn } from '../cn.ts';

export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost';
export type ButtonSize = 'sm' | 'md' | 'lg';

const variants: Record<ButtonVariant, string> = {
  primary: 'bg-[var(--emerald)] text-[#052e22] hover:bg-[var(--emerald-strong)] font-semibold',
  secondary: 'bg-[var(--surface-2)] text-[var(--ink)] border border-[var(--border)] hover:border-[var(--border-strong)]',
  danger: 'bg-[var(--coral)] text-[#3f0a12] hover:opacity-90 font-semibold',
  ghost: 'bg-transparent text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-2)]',
};

const sizes: Record<ButtonSize, string> = { sm: 'min-h-[44px] px-3 text-sm', md: 'min-h-[48px] px-4 text-sm', lg: 'min-h-[52px] px-5 text-base' };

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  ref?: Ref<HTMLButtonElement>; // React 19: no forwardRef
  children: ReactNode;
}

export function Button({ variant = 'secondary', size = 'md', className, type = 'button', children, ref, ...rest }: ButtonProps) {
  return (
    <button ref={ref} type={type} className={cn('touch inline-flex items-center justify-center gap-2 rounded-lg transition-colors disabled:opacity-50 disabled:pointer-events-none', variants[variant], sizes[size], className)} {...rest}>
      {children}
    </button>
  );
}
