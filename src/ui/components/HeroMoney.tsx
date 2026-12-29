import { useCountUp } from '../useCountUp.ts';
import { formatGuarani } from '../../domain/formatters.ts';

/**
 * Numeral héroe: el ₲ en escala menor al costado y el importe dominando.
 * Misma disciplina que Money (count-up, privacidad, cifras tabulares).
 */
export function HeroMoney({ amount, masked = false, className }: { amount: number; masked?: boolean; className?: string }) {
  const shown = useCountUp(amount, { skip: masked });
  const [symbol, number] = formatGuarani(shown, { privacy: masked }).split(' ');
  return (
    <span className={'inline-flex items-baseline gap-1.5 whitespace-nowrap ' + (className ?? '')}>
      <span className="font-semibold text-[var(--ink-secondary)]" style={{ fontSize: '0.48em' }} aria-hidden="true">{symbol}</span>
      <span className="num">{number}</span>
      <span className="sr-only">{formatGuarani(shown, { privacy: masked })}</span>
    </span>
  );
}
