import { cn } from '../cn.ts';

/**
 * Bloque de carga: réplica de layout con brillo del sistema de motion.
 * El override global apaga el shimmer con prefers-reduced-motion.
 */
export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('skeleton rounded-lg', className)} aria-hidden="true" />;
}

/** Esqueleto del dashboard: misma silueta de héroe + KPIs + gráfico. */
export function DashboardSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-label="Cargando tus datos">
      <div className="flex flex-col gap-3 pb-2">
        <Skeleton className="h-3 w-52" />
        <Skeleton className="h-12 w-72 max-w-full" />
        <Skeleton className="h-3 w-64 max-w-full" />
      </div>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="card flex flex-col gap-3 p-4">
            <Skeleton className="h-2.5 w-24" />
            <Skeleton className="h-8 w-32 max-w-full" />
            <Skeleton className="h-2.5 w-20" />
          </div>
        ))}
      </div>
      <div className="card flex flex-col gap-4 p-4">
        <Skeleton className="h-4 w-36" />
        <Skeleton className="h-44 w-full" />
        <div className="grid grid-cols-3 gap-3">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      </div>
    </div>
  );
}
