# Poda: resumen de la noche (6 dic 2026)

**Qué es:** pegas tu estado de cuenta (o subes el CSV) y Poda te muestra qué suscripciones te cobran, cuánto suman al mes
y al año, cuáles subieron de precio, cuáles están duplicadas y qué prueba gratis se volvió cobro. Para cada una da los pasos y
una carta para cancelar, y recordatorios para el calendario. Corre en el navegador: no pide la clave del banco.

**Por qué esta idea:** la investigación (agente Fable) encontró quejas públicas por cobros de suscripciones sin aviso, pruebas
gratis olvidadas y cancelaciones difíciles; Rocket Money no está hecho para México/LatAm; y el 52% de pymes de la región frenó
su adopción digital por miedo a ciberataques (diario.elmundo.sv), lo que favorece algo que no pide credenciales. Fuentes en
`negocio/precios-y-finanzas.md` y en el informe de la sesión.

## Cómo se construyó (enjambre)
| Rol | Modelo | Entregable |
|---|---|---|
| Investigación e idea | Fable | 5 ideas puntuadas, ganadora "Poda", spec del MVP |
| Motor de detección | Sonnet | `public/engine.js` (87 comercios, 41 con pasos para cancelar) |
| Interfaz | Opus | `public/index.html`, `app.js`, `styles.css`, probado con Playwright |
| Finanzas | Sonnet | `negocio/modelo-financiero.xlsx` (0 errores en ~3.000 fórmulas), `negocio/precios-y-finanzas.md` |
| Mercadeo | Haiku | `negocio/mercadeo.md` (lanzamiento 30 días, 5 agentes autónomos, 20 páginas SEO, textos listos) |
| QA adversarial | Sonnet | 6 formatos de bancos LatAm ficticios: recall y precisión 100% tras los arreglos; XSS probado |
| Integración | Opus | Worker, CSP, router `demos.hglab.co/poda`, artifact |

Pruebas: 76/76 del motor, 13/13 del router; recorrido completo en navegador a través del router sin errores.

## Números (supuestos, no datos medidos)
- Precio recomendado: Gratis / Personal USD 24 al año (o USD 3/mes) / Equipo USD 12/mes; lifetime de lanzamiento USD 39-49 con 100 cupos.
- Escenario base (4.000 visitas/mes, 2% paga): MRR ~USD 650 en el mes 12 y ~USD 1.391 en el mes 24; ~16 suscriptores cubren la infraestructura.
- Veredicto honesto: buen ingreso extra con costo casi cero, pero depende de un canal de tráfico (SEO "cómo cancelar X" + tu contenido). Valídalo 30 días:
  seguir si activación ≥ 15%, uso de cartas o recordatorios ≥ 20% y ≥ 15 pagos reales; matar si activación < 8% o < 5 pagos.

## Lo que falta para cobrar (si decides seguir)
1. Desplegar la demo (`npx wrangler deploy -c wrangler.demo.jsonc`, luego el router).
2. Cuenta, historial y alertas por correo (Worker + D1/KV + Cron + Resend).
3. Cobro con Paddle o Stripe (verificar que acepten vendedor en Guatemala; Lemon Squeezy ya no acepta registros).
4. Páginas SEO generadas desde el diccionario de comercios, blog (por qué) + guía gratis del Laboratorio (cómo).
5. Revisar con tu contador IVA/facturación SAT.

---

# v2 (6 dic 2026, después de las observaciones de Hugo)

**Cambio de modelo:** Poda es **gratis para siempre**. Cobrar una suscripción por una app que quita suscripciones era contradictorio.
Se paga con un banner discreto (sin videos ni pantallas completas), y más adelante con afiliados transparentes, un "Plus" de pago
único opcional y B2B (cooperativas, bancos, bienestar financiero de empleados). Detalle y fuentes: `negocio/monetizacion-gratis.md`
y `negocio/modelo-gratis.xlsx`.

**Lo nuevo en la app**
- Inicio con 2 botones gigantes: "Revisar mis gastos" y "Dividir una cuenta". Letra grande (botón A+), lenguaje simple, "Volver" siempre visible.
- Gastos hormiga: café, comida rápida, delivery, tienda, transporte por app. La app los resume en tarjetas ("Café: Q326 al mes")
  y ofrece un **reto semanal** con recordatorio en el calendario y aviso en el teléfono.
- Dividir una cuenta: foto o texto del ticket, cosas editables, partes iguales o cada quien lo suyo, propina opcional y botón
  "Cobrar por WhatsApp" por persona.
- Fotos: se leen con Claude Haiku 5.5 en el Worker (`/api/leer-imagen`), con topes por persona y por día. Sin llave, la app pide escribir o pegar.
- Instalable como app (PWA) en Android e iPhone sin tiendas, y funciona sin internet.

**Costo de la IA:** unos USD 0.0005 por foto (USD 0.52 por 1.000 fotos). El banner la cubre unas 9 veces (supuesto de RPM USD 0.80).
Solo con banner, los costos se cubren desde unos 1.250 usuarios activos al mes; para ganar más hacen falta afiliados o B2B.

**Pruebas:** 133/133 del motor y la división + 4 del Worker; recorrido completo en el navegador (móvil y escritorio, claro y oscuro, sin internet).
