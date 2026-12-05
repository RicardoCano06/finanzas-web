import type { FixedVsVariable, WalletSpendStat } from '../../../domain/analytics.ts';
import { formatPyg } from '../../../domain/currency.ts';
import { CHART, percentOf } from './chartUtils.ts';

const W = 480;
const H = 214;
const PAD = 4;
const IW = W - PAD * 2;

/** Comparativa de gasto por billetera y barra apilada Fijos vs. Variables. */
export function WalletAndFixedBreakdown({ wallets, fixedVsVariable, privacy }: {
  wallets: WalletSpendStat[];
  fixedVsVariable: FixedVsVariable;
  privacy: boolean;
}) {
  const fixedWidth = (percentOf(fixedVsVariable.fixedAmount, fixedVsVariable.fixedAmount + fixedVsVariable.variableAmount) / 100) * IW;

  return (
    <svg viewBox={'0 0 ' + W + ' ' + H} className="h-auto w-full" role="img" aria-label="Gasto por billetera y estructura fijos versus variables">
      <text x={PAD} y={12} fontSize={10} fill={CHART.axis} letterSpacing="0.08em">GASTO POR BILLETERA</text>
      {wallets.length === 0 ? <text x={PAD} y={34} fontSize={11} fill={CHART.axis}>Sin billeteras operativas.</text> : null}
      {wallets.map((wallet, index) => {
        const rowY = 26 + index * 46;
        return (
          <g key={wallet.accountId}>
            <text x={PAD} y={rowY + 10} fontSize={11} fill={CHART.muted}>{wallet.name}</text>
            <text x={W - PAD} y={rowY + 10} textAnchor="end" fontSize={11} fill={CHART.ink} className="tabular">{formatPyg(wallet.amount, privacy)}</text>
            <rect x={PAD} y={rowY + 18} width={IW} height={9} rx={4.5} fill={CHART.grid} />
            <rect x={PAD} y={rowY + 18} width={Math.max(0, (wallet.percentage / 100) * IW)} height={9} rx={4.5} fill={wallet.kind === 'cash' ? CHART.expense : CHART.accent} />
            <text x={PAD} y={rowY + 40} fontSize={9} fill={CHART.axis} className="tabular">{wallet.count} operaciones · {wallet.percentage.toFixed(1)}%</text>
          </g>
        );
      })}

      <text x={PAD} y={150} fontSize={10} fill={CHART.axis} letterSpacing="0.08em">ESTRUCTURA DEL GASTO</text>
      <rect x={PAD} y={160} width={IW} height={20} rx={5} fill={CHART.grid} />
      {fixedWidth > 0 ? <rect x={PAD} y={160} width={fixedWidth} height={20} rx={5} fill={CHART.accent} /> : null}
      {fixedWidth < IW ? <rect x={PAD + fixedWidth} y={160} width={IW - fixedWidth} height={20} rx={5} fill={CHART.expense} /> : null}
      <g>
        <circle cx={PAD + 5} cy={196} r={4} fill={CHART.accent} />
        <text x={PAD + 14} y={200} fontSize={10} fill={CHART.muted}>Fijos {fixedVsVariable.fixedPercentage.toFixed(0)}% · <tspan className="tabular">{formatPyg(fixedVsVariable.fixedAmount, privacy)}</tspan></text>
        <circle cx={PAD + 232} cy={196} r={4} fill={CHART.expense} />
        <text x={PAD + 241} y={200} fontSize={10} fill={CHART.muted}>Variables {fixedVsVariable.variablePercentage.toFixed(0)}% · <tspan className="tabular">{formatPyg(fixedVsVariable.variableAmount, privacy)}</tspan></text>
      </g>
    </svg>
  );
}
