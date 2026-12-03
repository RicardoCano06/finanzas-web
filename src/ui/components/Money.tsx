import { formatPyg } from '../../domain/currency.ts';
import { cn } from '../cn.ts';

/** Importe en ₲ con cifras tabulares (nunca monoespaciado). */
export function Money({ amount, masked = false, className, signed = false }: { amount: number; masked?: boolean; className?: string; signed?: boolean }) {
  const text = formatPyg(amount, masked);
  const tone = !masked && signed ? (amount > 0 ? 'text-[var(--emerald)]' : amount < 0 ? 'text-[var(--coral)]' : 'text-[var(--ink-muted)]') : undefined;
  return <span className={cn('num tabular whitespace-nowrap', tone, className)}>{!masked && signed && amount > 0 ? '+' : ''}{text}</span>;
}
