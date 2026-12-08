import { useEffect, useRef, useState } from 'react';

/**
 * Mide el ancho real del contenedor y devuelve un viewBox 1:1 con la altura
 * fija indicada. Así textos, trazos y círculos SVG no se estiran: el viewBox
 * cambia con el contenedor en lugar de usar preserveAspectRatio="none".
 */
export function useChartSize(defaultWidth = 640, fixedHeight = 210) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(defaultWidth);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const update = () => {
      const next = Math.floor(el.getBoundingClientRect().width);
      if (next > 0) setWidth(next);
    };

    update();

    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return { containerRef, width, height: fixedHeight };
}
