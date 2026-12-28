import { useEffect, useRef, useState } from 'react';

/** Curva exp-out: arranque acelerado, asentamiento suave. */
function easeOutExpo(t: number): number {
  return t >= 1 ? 1 : 1 - Math.pow(2, -10 * t);
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Cuenta visual del valor mostrado hasta `target` con requestAnimationFrame.
 * Si `skip` (o reduced-motion) va directo al final: cero rAF, cero parpadeo.
 * Al cambiar el target re-anima desde el valor ya mostrado, sin saltos.
 */
export function useCountUp(target: number, options: { duration?: number; skip?: boolean } = {}): number {
  const { duration = 900, skip = false } = options;
  const [displayed, setDisplayed] = useState(0);
  const previousRef = useRef(0);
  useEffect(() => { previousRef.current = displayed; });

  const instant = skip || prefersReducedMotion();

  useEffect(() => {
    if (instant) return;
    let frame = 0;
    let start: number | null = null;
    const from = previousRef.current;
    const tick = (now: number) => {
      if (start === null) start = now;
      const t = duration > 0 ? Math.min(1, Math.max(0, (now - start) / duration)) : 1;
      const value = Math.round(from + (target - from) * easeOutExpo(t));
      setDisplayed(value);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, skip, duration, instant]);

  return instant ? target : displayed;
}
