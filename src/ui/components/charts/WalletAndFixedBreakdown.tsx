import type { FixedVsVariable, WalletSpendStat } from '../../../domain/analytics.ts';
import type { CSSProperties } from 'react';
import { cn } from '../../cn.ts';
import { formatGuarani, formatPercent } from '../../../domain/formatters.ts';

function walletColor(kind: WalletSpendStat['kind'], index: number): string {
  if (kind === 'cash') return 'var(--chart-4)';
  if (kind === 'bank_qr') return index % 2 === 0 ? 'var(--ink-primary)' : 'var(--chart-5)';
  return 'var(--chart-6)';
}

function pctWidth(value: number): string {
  return Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0)).toFixed(1) + '%';
}

/**
 * Gasto por billetera y estructura fijos/variables en HTML/CSS.
 * Sin coordenadas SVG: la tarjeta crece con 1..N billeteras y nunca recorta texto.
 */
export function WalletAndFixedBreakdown({ wallets, fixedVsVariable, privacy, className }: {
  wallets: WalletSpendStat[];
  fixedVsVariable: FixedVsVariable;
  privacy: boolean;
  className?: string;
}) {
  return (
    <section aria-label="Billeteras y estructura del gasto" className={cn('flex h-auto w-full min-w-0 flex-col justify-between gap-5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5', className)}>
      <div className="flex flex-col gap-3">
        <h2 className="text-xs font-medium uppercase tracking-wider text-[var(--ink-muted)]">Gasto por billetera</h2>
        {wallets.length === 0 ? (
          <p className="text-sm text-[var(--ink-secondary)]">Sin billeteras operativas en este período.</p>
        ) : (
          <ul className="flex w-full min-w-0 flex-col gap-4">
            {wallets.map((wallet, index) => (
              <li key={wallet.accountId} className="flex min-w-0 flex-col gap-1.5">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 truncate text-sm font-medium text-[var(--ink-primary)]" title={wallet.name}>{wallet.name}</span>
                  <span className="num shrink-0 whitespace-nowrap text-sm font-semibold tabular-nums text-[var(--ink-primary)]">{formatGuarani(wallet.amount, { privacy })}</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                  <div className="grow-x h-full rounded-full transition-[width]" style={{ width: pctWidth(wallet.percentage), backgroundColor: walletColor(wallet.kind, index), '--i': index } as CSSProperties} />
                </div>
                <p className="num text-xs tabular-nums text-[var(--ink-secondary)]">
                  {wallet.count} {wallet.count === 1 ? 'operación' : 'operaciones'} · {formatPercent(wallet.percentage)}
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="flex flex-col gap-3 border-t border-[var(--border-hairline)] pt-4">
        <h2 className="text-xs font-medium uppercase tracking-wider text-[var(--ink-muted)]">Estructura del gasto</h2>
        <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
          {fixedVsVariable.fixedPercentage > 0 ? (
            <span className="grow-x h-full bg-[var(--ink-primary)]" style={{ width: pctWidth(fixedVsVariable.fixedPercentage), '--i': 0 } as CSSProperties} aria-hidden="true" />
          ) : null}
          {fixedVsVariable.variablePercentage > 0 ? (
            <span className="grow-x h-full bg-[var(--chart-4)]" style={{ width: pctWidth(fixedVsVariable.variablePercentage), '--i': 1 } as CSSProperties} aria-hidden="true" />
          ) : null}
        </div>
        <div className="grid grid-cols-1 gap-2 pt-1 sm:grid-cols-2">
          <p className="flex min-w-0 items-center gap-2 text-xs text-[var(--ink-secondary)] sm:text-sm">
            <span className="size-2.5 shrink-0 rounded-full bg-[var(--ink-primary)]" aria-hidden="true" />
            <span className="min-w-0 truncate">Fijos <span className="text-[var(--ink-primary)]">{formatPercent(fixedVsVariable.fixedPercentage, { decimals: 0 })}</span> ·</span>
            <span className="num shrink-0 tabular-nums text-[var(--ink-primary)]">{formatGuarani(fixedVsVariable.fixedAmount, { privacy })}</span>
          </p>
          <p className="flex min-w-0 items-center gap-2 text-xs text-[var(--ink-secondary)] sm:text-sm">
            <span className="size-2.5 shrink-0 rounded-full bg-[var(--chart-4)]" aria-hidden="true" />
            <span className="min-w-0 truncate">Variables <span className="text-[var(--ink-primary)]">{formatPercent(fixedVsVariable.variablePercentage, { decimals: 0 })}</span> ·</span>
            <span className="num shrink-0 tabular-nums text-[var(--ink-primary)]">{formatGuarani(fixedVsVariable.variableAmount, { privacy })}</span>
          </p>
        </div>
      </div>
    </section>
  );
}
