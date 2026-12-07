import { formatGuarani } from '../../domain/formatters.ts';
import { cn } from '../cn.ts';

/** Importe en ₲ con cifras tabulares (nunca monoespaciado). */
export function Money({ amount, masked = false, className, signed = false }: { amount: number; masked?: boolean; className?: string; signed?: boolean }) {
  const text = formatGuarani(amount, { privacy: masked, signed });
  const tone = !masked && signed ? (amount > 0 ? 'text-[var(--semantic-positive)]' : amount < 0 ? 'text-[var(--semantic-negative)]' : 'text-[var(--ink-secondary)]') : undefined;
  return <span className={cn('num shrink-0 tabular whitespace-nowrap', tone, className)}>{text}</span>;
}
