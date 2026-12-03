# Glosario de dominio — Finanzas Guaraní

Lenguaje canónico del proyecto. Sin detalles de implementación.

- **Guaraní (₲, PYG):** moneda. Importes **enteros** en guaraníes, sin centavos. Prefijo explícito ₲. Punto (`.`) como separador de miles (`₲ 3.185.000`).
- **Billetera:** lugar donde vive el dinero. Tres clases canónicas: **Banco / QR**, **Efectivo**, **Alcancía**. *No* se llama "cuenta" para no confundir con la cuenta de acceso. Tiene saldo inicial; su saldo se **deriva** del libro mayor, nunca se almacena como valor mutable.
- **Saldo:** dinero disponible en una billetera = saldo inicial + ingresos - gastos + transferencias recibidas - transferencias enviadas + aportes recibidos - reembolsos pendientes + reembolsos cobrados.
- **Movimiento (transacción):** registro inmutable de un hecho económico. Tipos: **Ingreso**, **Gasto**, **Transferencia interna**, **Aporte a meta**, **Salida por gasto compartido**, **Reembolso cobrado**. Un movimiento siempre tiene importe > 0 y billetera de origen.
- **Ingreso:** dinero que entra. Puede ser **Sueldo mensual** (máximo uno por mes).
- **Gasto:** dinero que sale por consumo; siempre tiene categoría. Es **distinto** de transferencia.
- **Transferencia interna:** mover dinero entre tus propias billeteras; no cambia tu patrimonio ni el presupuesto.
- **Categoría:** clasificación de ingreso o gasto (ej. Comida, Transporte / Bolt, Gym / Salud). No es una billetera.
- **Meta de ahorro:** objetivo con importe objetivo y fecha. Se alimenta con **aportes a meta**. Por defecto: **Xiaomi POCO F8 Pro (256 GB)**, objetivo ₲ 3.200.000. Un aporte mueve dinero a una billetera de ahorro y cuenta como ahorro del mes.
- **Sobrante acumulado (carryover):** saldo neto (ingresos - gastos - ahorro) arrastrado de meses anteriores desde el mes de inicio de seguimiento. Puede ser positivo o negativo.
- **Presupuesto disponible:** ingresos del mes + sobrante acumulado - gastos del mes - ahorro del mes.
- **Cuota diaria sugerida:** presupuesto disponible tras gastos fijos pendientes, dividido por los días restantes del mes.
- **Ritmo de gasto (pacing):** semáforo que compara el gasto del mes contra el presupuesto esperado a la fecha. *En ritmo / precaución / excedido*.
- **Gasto hormiga:** gasto individual menor al **umbral de gasto hormiga** (por defecto ₲ 50.000).
- **Gasto fijo mensual:** gasto recurrente con día de vencimiento. Estado **Pendiente** / **Pagado** cada mes. Su importe pendiente reduce el presupuesto disponible.
- **Atajo rápido:** acceso de un toque que prellena un gasto (billetera, categoría, nota, #tags, importe opcional).
- **Gasto compartido:** gasto pagado por ti donde parte te la deben. Se registra como gasto de **mi parte** + **reembolso pendiente** por la **parte prestada**; la parte prestada no cuenta como gasto tuyo, sino como **Por cobrar**. Al cobrar, entra un **reembolso** que recupera la parte prestada sin tocar el presupuesto.
- **Por cobrar (reembolso pendiente):** parte prestada aún no cobrada. No es ingreso hasta que se cobra.
- **Sueldo base:** ingreso mensual por defecto (₲ 3.185.000).
- **Ahorro mensual:** importe por defecto apartado cada mes (₲ 800.000).
- **Modo privacidad:** enmascarar todos los importes.
- **Bloqueo por PIN:** candado local opcional de 4 dígitos (no sustituye la autenticación).
