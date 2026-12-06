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
