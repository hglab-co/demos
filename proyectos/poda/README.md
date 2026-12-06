# Poda — poda los cobros que ya no usas

Pegas tu estado de cuenta (o subes el CSV) y en segundos ves **qué suscripciones te cobran**, cuánto suman al mes y al año,
cuáles **subieron de precio**, cuáles están **duplicadas** y qué **prueba gratis se volvió cobro**. Para cada una te da los
pasos y una carta lista para cancelar, y un archivo de recordatorios para tu calendario.

**Todo corre en el navegador.** El estado de cuenta nunca sale de tu equipo y Poda no pide la clave del banco.

## Por qué existe

Construido a partir de quejas reales (ver `negocio/` y la investigación en el resumen): cobros de suscripciones olvidadas,
pruebas gratis que se cobran sin aviso, cancelar es difícil, y las apps conocidas (Rocket Money) conectan el banco y no
están hechas para LatAm. El miedo a dar credenciales bancarias frena a muchas pymes de la región.

## Estructura

| Ruta | Qué es |
|---|---|
| `public/engine.js` | Motor: parser de estados de cuenta (CSV, `;`, tabs, texto pegado, débito/crédito, formatos de fecha y monto LatAm), diccionario de ~87 comercios, detección de periodicidad, alertas, `.ics`, carta de cancelación. Sin dependencias. |
| `public/index.html`, `app.js`, `styles.css` | Interfaz (una pantalla, móvil primero, modo oscuro). |
| `public/_headers` | Cabeceras de seguridad (CSP estricta). |
| `src/worker.ts` | Worker de Cloudflare: sirve los assets y `/api/health`. Sin secretos ni bindings. |
| `test/` | Pruebas del motor (`node --test`). |
| `negocio/` | Modelo financiero (xlsx), precios y finanzas, plan de mercadeo con agentes autónomos. |
| `CONTRATO.md` | Contrato entre el motor y la interfaz. |

## Usar en local

```bash
cd proyectos/poda
node --test                                   # pruebas del motor
npx wrangler dev -c wrangler.demo.jsonc       # http://localhost:8787
# o sin Cloudflare:  (cd public && python3 -m http.server 8000)
```

## Desplegar en demos.hglab.co/poda

```bash
cd proyectos/poda && npx wrangler deploy -c wrangler.demo.jsonc   # crea hglab-poda-demo
cd ../.. && npm run deploy                                         # router con el binding PODA
```

Orden importante: primero la demo, después el router (el binding `PODA` ya está en `wrangler.jsonc`).

## Siguiente paso (versión de pago)

- Cuenta + historial (Worker + D1/KV), resumen mensual y alertas de renovación por correo (Cron + Resend).
- Cartas personalizadas con IA (Claude Haiku vía Worker, con tope por usuario).
- Cobro: Paddle o Stripe (ver `negocio/precios-y-finanzas.md`; Lemon Squeezy ya no acepta registros).
- Páginas SEO "cómo cancelar [servicio] en [país]" generadas desde `MERCHANTS` (ver `negocio/mercadeo.md`).
