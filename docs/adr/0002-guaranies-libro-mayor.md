# ADR-0002: Guaraníes enteros + libro mayor append-only con saldos derivados

- Estado: Aceptado
- Contexto: PYG no tiene centavos; los saldos deben ser consistentes entre billeteras, presupuesto y metas.
- Decisión: importes **enteros** en guaraníes; única fuente de verdad es la tabla `transactions`; el saldo por billetera y las métricas se **calculan**, no se almacenan. Operaciones compuestas (gasto compartido, liquidación de reembolso) son **atómicas** en PostgreSQL. Consistencia reforzada por `CHECK`, índices únicos y RLS.
- Consecuencias: sin drift de saldos; auditable; recálculo barato; respaldos JSON/CSV completos.
