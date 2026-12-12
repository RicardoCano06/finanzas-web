import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react';
import { cn } from '../cn.ts';

export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost';
export type ButtonSize = 'sm' | 'md' | 'lg';

const variants: Record<ButtonVariant, string> = {
  primary: 'bg-[var(--accent-primary)] text-[var(--accent-on-primary)] hover:bg-[var(--accent-hover)] font-medium shadow-sm active:brightness-95',
  secondary: 'bg-[var(--bg-surface)] text-[var(--ink-primary)] border border-[var(--border-hairline)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)] active:bg-[var(--bg-subtle)]',
  danger: 'bg-transparent text-[var(--semantic-negative)] border border-[var(--border-hairline)] hover:border-[var(--semantic-negative)] hover:bg-[var(--tone-negative-soft)] font-medium',
  ghost: 'bg-transparent text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-elevated)] active:bg-[var(--bg-subtle)]',
};

const sizes: Record<ButtonSize, string> = { sm: 'min-h-[44px] px-3 text-sm', md: 'min-h-[44px] px-4 text-sm', lg: 'min-h-[48px] px-5 text-base' };

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  ref?: Ref<HTMLButtonElement>; // React 19: no forwardRef
  children: ReactNode;
}

export function Button({ variant = 'secondary', size = 'md', className, type = 'button', children, ref, ...rest }: ButtonProps) {
  return (
    <button ref={ref} type={type} className={cn('touch inline-flex select-none items-center justify-center gap-2 rounded-lg transition-[background-color,border-color,transform] duration-150 ease-out active:scale-[0.985] disabled:pointer-events-none disabled:opacity-50', variants[variant], sizes[size], className)} {...rest}>
      {children}
    </button>
  );
}
