import { useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';

/**
 * Tooltip flotante dentro de un contenedor relativo.
 * x/y son porcentajes del contenedor. Mide su propio tamaño para no recortarse
 * arriba ni a los costados, y se voltea debajo del punto si está en el tercio superior.
 */
export function ChartTooltip({ x, y, children }: { x: number; y: number; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<CSSProperties>({
    left: Math.min(94, Math.max(6, x)) + '%',
    top: 8,
    transform: 'translate(-50%, 0)',
  });

  useLayoutEffect(() => {
    const element = ref.current;
    const parent = element?.parentElement;
    if (!element || !parent) return;

    const parentWidth = parent.clientWidth;
    const parentHeight = parent.clientHeight;
    const tooltipWidth = element.offsetWidth;
    const tooltipHeight = element.offsetHeight;
    const targetX = (Math.min(100, Math.max(0, x)) / 100) * parentWidth;
    const targetY = (Math.min(100, Math.max(0, y)) / 100) * parentHeight;
    const left = Math.min(
      Math.max(8, targetX - tooltipWidth / 2),
      Math.max(8, parentWidth - tooltipWidth - 8),
    );
    const below = targetY < parentHeight / 3;
    const top = below
      ? Math.min(Math.max(8, targetY + 8), Math.max(8, parentHeight - tooltipHeight - 8))
      : Math.max(8, targetY - tooltipHeight - 8);

    setPosition({ left, top, transform: below ? 'none' : 'translateY(-100%)' });
  }, [x, y]);

  return (
    <div
      ref={ref}
      className="tooltip-in pointer-events-none absolute z-20 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)]/95 px-2.5 py-1.5 text-xs text-[var(--ink-primary)] shadow-xl shadow-black/40 backdrop-blur whitespace-nowrap tabular-nums"
      style={position}
    >
      {children}
    </div>
  );
}
