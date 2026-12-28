import { formatGuarani } from '../../domain/formatters.ts';
import { useCountUp } from '../useCountUp.ts';
import { cn } from '../cn.ts';

/**
 * Importe en ₲ con cifras tabulares (nunca monoespaciado).
 * Con `animated` cuenta de 0 al valor al montar (o desde el valor previo al
 * cambiar); con `masked` (privacidad) nunca cuenta: muestra el enmascarado.
 */
export function Money({ amount, masked = false, className, signed = false, animated = false }: {
  amount: number; masked?: boolean; className?: string; signed?: boolean; animated?: boolean;
}) {
  const shown = useCountUp(amount, { skip: masked || !animated });
  const text = formatGuarani(shown, { privacy: masked, signed });
  const tone = !masked && signed ? (amount > 0 ? 'text-[var(--semantic-positive)]' : amount < 0 ? 'text-[var(--semantic-negative)]' : 'text-[var(--ink-secondary)]') : undefined;
  return <span className={cn('num shrink-0 tabular whitespace-nowrap', tone, className)}>{text}</span>;
}
