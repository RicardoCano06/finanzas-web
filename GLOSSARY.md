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
- **Meta principal:** la meta activa que recibe los aportes rápidos del inicio. Hay exactamente una por usuario mientras tenga metas activas; se cambia con **Hacer principal**.
- **Archivar meta:** quitar una meta de la lista activa sin borrar sus aportes. El saldo acumulado permanece en la billetera de ahorro y los movimientos históricos se conservan.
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

## Analítica de períodos

- **Período analítico:** rango de meses sobre el que se calcula el análisis. Valores canónicos: **Este mes**, **Mes anterior**, **Últimos 3 meses**, **Últimos 6 meses**.
- **Curva de gasto acumulado:** gasto real del mes sumado día a día, comparado contra el **ritmo ideal** (presupuesto de gastos repartido linealmente entre los días del mes).
- **Proyección de cierre:** gasto estimado al último día del mes. En un mes en curso usa el ritmo promedio diario; en un mes pasado usa el cierre real; en un mes futuro es 0.
- **Presupuesto de gastos del mes:** ingresos + sobrante acumulado − ahorro del mes. Es la base del ritmo ideal, distinta del **presupuesto disponible** (que ya descuenta los gastos).
- **Tendencia multi-mes:** serie cronológica de ingresos, gastos, ahorro y sobrante neto por mes.
- **Desglose por categoría:** gasto agrupado por categoría con porcentaje del total y **delta** frente al período anterior (vacío si no había gasto previo).
- **Distribución semanal:** gasto agrupado de **Lun** a **Dom** con total, cantidad, promedio y porcentaje.
- **Distribución por billetera:** gasto realizado desde cada billetera operativa (**Banco / QR**, **Efectivo**). La Alcancía no es billetera operativa de gasto.
- **Ranking de #tags:** suma y cantidad de gastos por etiqueta, de mayor a menor.
- **Nota repetida:** nota normalizada (sin mayúsculas, acentos ni espacios extra) que aparece más de una vez entre los **gastos hormiga**, con cantidad y subtotal.
- **Estructura fijo / variable:** gasto fijo = vinculado a un **gasto fijo mensual** o a una categoría de servicios/fijos; el resto es variable.
- **Ticket promedio:** gasto total del período dividido por la cantidad de gastos.
- **Día más costoso:** fecha con mayor gasto sumado del período.
- **Alias o apodo:** nombre visible opcional del usuario. Si falta o viene vacío, el perfil usa exactamente **Usuario**; nunca se deriva del correo electrónico.
- **Invitación:** código de un solo uso con nota y fechas. El cliente conoce el código, `used_at` y un estado derivado `is_used`; nunca recibe `used_by`, `created_by` ni identificadores de otras cuentas.
- **Enlace de recuperación:** enlace de un solo uso enviado por correo para restablecer la contraseña. Si venció o ya se usó, el mensaje es siempre el mismo y no revela si la cuenta existe.
- **Sesión de recuperación:** estado temporal de Supabase (`PASSWORD_RECOVERY`) que permite cambiar la contraseña incluso si hay un PIN local; al completarlo se borra ese PIN.
- **Texto saneado:** entrada de usuario sin caracteres de control o invisibles, con espacios normalizados cuando el campo es de una línea y limitada a la longitud canónica de su campo. Se valida después de limpiar, nunca antes.
- **Inyección de fórmulas CSV:** contenido que una hoja de cálculo interpretaría como fórmula al abrir una exportación. Se neutraliza anteponiendo un apóstrofo a las celdas que empiezan con `=`, `+`, `-` o `@`.
- **Límite de frecuencia (rate limit):** cantidad máxima de operaciones de un usuario en una ventana de tiempo. Se aplica antes de escribir y no depende de la interfaz.
- **Cuota de almacenamiento:** máximo de comprobantes y de bytes acumulados por usuario. Se verifica al registrar cada comprobante, además del límite individual de tamaño.
- **Operación en vuelo (single-flight):** mutación iniciada y todavía no confirmada. Un segundo toque sobre la misma operación reutiliza su resultado en vez de duplicar la escritura.
- **Ráfaga de mutaciones:** conjunto de escrituras de un usuario dentro de una ventana de 60 segundos. El cliente frena antes de llegar a la API.
- **Verificación Turnstile:** prueba anti-bots opcional en los formularios de acceso. Solo se activa cuando el sitio configura una clave pública; en local/demo no se carga ningún script externo.
