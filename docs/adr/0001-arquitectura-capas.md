# ADR-0001: Arquitectura por capas domain/data/ui

- Estado: Aceptado
- Contexto: PWA de finanzas con datos sensibles y reglas de cálculo que deben ser verificables.
- Decisión: separar estrictamente `domain/` (lógica pura, sin React ni Supabase), `data/` (adaptadores/repositorios Supabase, validación Zod en bordes, seguridad local) y `ui/`. `ui/` nunca importa `data/`; recibe adaptadores vía props/inyección.
- Consecuencias: dominio 100% testeable con Vitest; contratos estables; se puede cambiar Supabase por otro backend sin tocar UI.
