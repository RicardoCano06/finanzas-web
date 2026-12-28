# Animaciones Premium — Plan de Implementación

> **For agentic workers:** Ejecución nativa en sesión (sin subagentes; AGENTS.md no instala executing-plans). Steps con checkbox.

**Goal:** Sistema de motion "premium empresarial" en toda la app, con todos los gráficos animados, KPIs con count-up, entradas escalonadas y transición de vistas — sin dependencias nuevas.

**Architecture:** Tokens y keyframes CSS en `main.css` + clases utilitarias; hook `useCountUp` (rAF) para números; animación SVG nativa (transform/dashoffset/dasharray) en los 5 gráficos a mano; remount por `key` para re-animar al cambiar de mes; todo respeta `prefers-reduced-motion`.

**Tech Stack:** React 19 + CSS/SVG nativo. Cero dependencias nuevas.

**Spec:** Aprobado en conversación (2026-12-28): motion unificado, 5 gráficos animados, count-up en KPIs, entrada escalonada, modales con entrada CSS pura (sin tocar la lógica de altura medida), reduced-motion AA.

## Global Constraints

- Cero dependencias npm nuevas.
- Solo se animan `transform`, `opacity`, `stroke-dasharray/offset` (nunca layout).
- Todo debe respetar `prefers-reduced-motion: reduce` (el override global de `main.css` ya lo hace para CSS; el hook lo consulta).
- Privacidad: con `masked`, los importes nunca cuentan — aparecen enmascarados al instante.
- Español (es-PY) en comentarios/copies; ₲ enteros; `tabular-nums` intacto.
- No tocar la lógica de altura medida de modales (`useModalFit`): animación solo en `::backdrop` y contenido via opacity/transform.

## Review Focus

1. Reduced motion → todo instantáneo; pin: test de `useCountUp` con `skip` (Task 2).
2. Privacidad `masked` → sin count-up visible; pin: test de `Money animated + masked` (Task 2).
3. Cambio de mes → gráficos y KPIs re-animan sin rAF huérfano; pin: test de cancelación en unmount (Task 2).
4. Montos 0/negativos con `signed` → formato correcto al terminar la cuenta (test de valor final, Task 2).
5. Tests jsdom existentes (viewBox/a11y) → siguen verdes tras agregar clases de animación (Task 3).

---

### Task 1: Tokens y keyframes de motion en `main.css`

**Files:**
- Modify: `src/main.css`

**Interfaces (contrato CSS que consumen Tasks 3-4):**
- Tokens: `--ease-out-expo: cubic-bezier(0.22, 1, 0.36, 1)`, `--dur-fast: 160ms`, `--dur-base: 280ms`, `--dur-slow: 500ms`, `--dur-chart: 700ms`, `--dur-draw: 1100ms`.
- Clases: `.reveal` (rise + `animation-delay: var(--stagger, 0ms)`), `.chart-bar` (barGrow desde la base, `transform-box: fill-box`, delay `calc(var(--i, 0) * 45ms)`), `.chart-grid` (fadeIn), `.peak-label` (fadeIn con delay), `.donut-seg` (donutSweep, delay `calc(var(--i, 0) * 70ms)`), `.draw-line` (drawLine con `stroke-dashoffset: 1 → 0`), `.fade-in-delayed` (fadeIn con delay 700ms), `.grow-x` (growX scaleX, origin left, delay `calc(var(--i, 0) * 60ms)`), `.tooltip-in` (fadeIn 140ms), `dialog[open] > .modal-panel-in` o equivalente para contenido de dialog.
- `rise` actualizado a 500ms con `--ease-out-expo` (afecta a `.enter*` existentes).

- [ ] Agregar tokens en `:root` y keyframes/clases según el contrato anterior.
- [ ] `npm run build` pasa (CSS válido).

### Task 2: Hook `useCountUp` + `Money animated` (TDD)

**Files:**
- Create: `src/ui/useCountUp.ts`
- Create: `src/ui/__tests__/useCountUp.test.tsx`
- Modify: `src/ui/components/Money.tsx`

**Interfaces:**
- Consumes: nada (hook puro).
- Produces: `useCountUp(target: number, options?: { duration?: number; skip?: boolean }): number` — export con nombre exacto. `Money` gana prop `animated?: boolean` (default `false`); con `masked` o `skip` muestra el valor final al instante.

- [ ] **Step 1: Test que falla** — en `useCountUp.test.tsx` con `renderHook` de `@testing-library/react`:
  - `retorna el valor final al instante cuando skip es true`.
  - `cuenta de 0 al valor final y termina exacto en el target` (avanza rAF manualmente o fake timers).
  - `se re-anima desde el valor mostrado cuando cambia el target`.
  - `cancela el rAF al desmontar` (spy sobre `cancelAnimationFrame`, sin errores).
  - `respeta prefers-reduced-motion` (stub de `matchMedia` → instantáneo).
- [ ] **Step 2: correr test** — `npx vitest run src/ui/__tests__/useCountUp.test.tsx` → FAIL (módulo no existe).
- [ ] **Step 3: implementar** `useCountUp` (rAF + easeOutExpo; `matchMedia('(prefers-reduced-motion: reduce)')`; default duration 900ms) y `Money` con prop `animated`.
- [ ] **Step 4: test verde** + `npx vitest run` completo verde.
- [ ] **Step 5: commit** `feat: hook de count-up y Money animado`.

### Task 3: Los 5 gráficos animados

**Files:**
- Modify: `src/ui/components/charts/MonthlyTrendBarChart.tsx`
- Modify: `src/ui/components/charts/WeekdayBarChart.tsx`
- Modify: `src/ui/components/charts/CategoryDonutChart.tsx`
- Modify: `src/ui/components/charts/CumulativePacingChart.tsx`
- Modify: `src/ui/components/charts/WalletAndFixedBreakdown.tsx`
- Modify: `src/ui/components/charts/ChartTooltip.tsx`
- Modify: `src/ui/__tests__/charts.test.tsx`

**Interfaces:**
- Consumes: clases del Task 1; `useCountUp` del Task 2 (total del donut).
- Produces: nada nuevo (mismas props públicas).

- [ ] Barras (Trend + Weekday): `.chart-bar` + `--i` incremental en cada `rect` visible; `<g>` de barras con `key` derivado de los datos para re-animar al cambiar el mes; grid con `.chart-grid`; etiqueta del pico con `.peak-label`.
- [ ] Donut: `.donut-seg` + `--i` por segmento, `--donut-circ` en el `<g>` contenedor, `key` de segmentos derivado de items; barras de la leyenda con `.grow-x`; total central con `useCountUp` + `formatGuarani` (skip si `privacy`).
- [ ] Ritmo (Pacing): `pathLength={1}` + `.draw-line` en la curva real; área y línea ideal con `.fade-in-delayed`; punto final con pop (scale-in); `key` por `series.month`.
- [ ] Breakdown billeteras: barras de progreso con `.grow-x` + `--i`; barra fijos/variables con `.grow-x`.
- [ ] Tooltip: `.tooltip-in` (solo opacity, para no chocar con el `transform` inline de posición).
- [ ] Extend charts.test.tsx: assertions de presencia de clases nuevas (`chart-bar`, `donut-seg`, `draw-line`, `grow-x`) en cada render existente; viewBox tests intactos.
- [ ] `npx vitest run` verde → commit `feat: gráficos SVG con animación de entrada`.

### Task 4: Vistas, KPIs y modales premium

**Files:**
- Modify: `src/ui/App.tsx`
- Modify: `src/ui/AnalyticsView.tsx`
- Modify: `src/ui/DashboardView.tsx`
- Modify: `src/ui/DocumentsView.tsx`

**Interfaces:**
- Consumes: `.reveal` (Task 1), `Money animated` (Task 2).

- [ ] App.tsx: envolver el bloque de vistas (líneas ~381-385) en `<div key={view} className="reveal">` — replay natural al navegar (las vistas ya desmontan).
- [ ] AnalyticsView: `animated` en los 4 `<Money>` de KPIs.
- [ ] DashboardView: `animated` en el héroe (presupuesto disponible) y en los `<dd>` de la lista resumen.
- [ ] DocumentsView: `animated` en los totales de KPIs.
- [ ] `npx vitest run` + `npx tsc --noEmit` + `npm run build` verdes → commit `feat: transición de vistas y KPIs con count-up`.

### Task 5: Verificación visual y cierre

- [ ] Chrome/browser: login demo → capturas desktop (1440x900) y móvil (390x844) de Inicio y Análisis; sin errores de consola.
- [ ] Revisar contraste/legibilidad en ambas animaciones y en reduced motion (emulado).
- [ ] Reporte final al usuario con qué animar dónde.
