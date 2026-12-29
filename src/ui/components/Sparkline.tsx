/** Mini-tendencia decorativa (aria-hidden): el dato vive en los gráficos grandes. */
export function Sparkline({ values, className }: { values: number[]; className?: string }) {
  if (values.length < 2) return null;
  const W = 72;
  const H = 20;
  const max = Math.max(...values, 1);
  const step = W / (values.length - 1);
  const y = (v: number) => H - 2 - (Math.max(0, v) / max) * (H - 4);
  const points = values.map((v, i) => (i * step).toFixed(1) + ',' + y(v).toFixed(1)).join(' ');
  const lastX = W - 0.5;
  const lastY = y(values[values.length - 1] ?? 0);
  return (
    <svg viewBox={'0 0 ' + W + ' ' + H} className={className} preserveAspectRatio="none" aria-hidden="true">
      <polyline points={points} fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      <circle cx={lastX} cy={lastY} r={1.75} fill="currentColor" />
    </svg>
  );
}
