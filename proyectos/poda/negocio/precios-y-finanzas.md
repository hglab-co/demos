# Poda: precios y finanzas

Fecha de la investigación: 2026-12-06. Modelo: `modelo-financiero.xlsx` (misma carpeta). Todas las cifras de abajo salen de ese archivo con pasarela Paddle y escenario "Base" salvo que diga otra cosa.

**Regla de lectura:** lo que viene de una tarifa pública lleva su link. Todo lo demás (visitas, conversiones, churn, CAC, mezcla de planes) es **SUPUESTO mío**, no un dato. No hay todavía ni una visita real medida en Poda, así que las proyecciones valen como mapa de sensibilidad, no como predicción.

---

## 1. Lo que encontré (con fuentes)

### Competencia

| Producto | Precio | Conecta banco | Fuente |
|---|---|---|---|
| Rocket Money (ex Truebill) | Premium USD 7-14/mes a elección (el centro de ayuda dice USD 6-12); Premium+ USD 15/mes | Sí | [rocketmoney.com](https://www.rocketmoney.com/learn/personal-finance/how-much-does-rocket-money-cost), [ayuda](https://help.rocketmoney.com/en/articles/2217739-how-much-does-rocket-money-cost) |
| Monarch Money | Core USD 14.99/mes o USD 99.99/año; Plus USD 199/año | Sí | [Penny Hoarder](https://www.thepennyhoarder.com/budgeting/monarch-money-review/), [Finny](https://getfinny.app/blog/monarch-money-pricing-2026) (terceros; no leí la página oficial) |
| Emma | Pro USD 9.99/mes o USD 83.99/año; Plus USD 4.99; Ultimate USD 14.99 | Sí | [emma-app.com](https://emma-app.com/en-us/compare/emma-vs-monarch) |
| Bobby | Gratis + compra única de USD 0.99 a 2.99 en la app | No | [App Store](https://apps.apple.com/us/app/-/id1059152023) |
| ReSubs | Gratis hasta 5 suscripciones; Premium USD 10/mes (según ellos mismos, hay datos contradictorios) | No | [resubs.app](https://resubs.app/resources/resubs-vs-subby) |
| Subby | Pro USD 29.99/año; USD 2.99/semana; lifetime USD 49.99 | No | [App Store](https://apps.apple.com/app/id6739703718) |
| Fintonic (España) | Gratis; gana comisiones por productos financieros | Sí | [Finantres](https://finantres.com/?p=526970) (tercero) |
| Fintoc (Chile/México) | No es app de consumo; es API de conexión bancaria | n/a | [Shopify app](https://apps.shopify.com/fintoc) |

Lectura: los que conectan el banco cobran entre USD 6 y 15 al mes. Los rastreadores manuales van de gratis a ~USD 30 al año o pago único. Poda (pegas el estado de cuenta, sin conectar banco) está en la segunda familia, así que **USD 24 al año queda dentro de lo que el mercado ya cobra por algo manual**, y muy por debajo de lo que cobra algo con banco conectado.

### Costos y comisiones

| Pieza | Tarifa | Fuente |
|---|---|---|
| Paddle (MoR) | 5% + USD 0.50 por transacción | [paddle.com/pricing](https://www.paddle.com/pricing) |
| Stripe directo | 2.9% + USD 0.30, +1.5% tarjeta internacional, +0.7% Billing (tú declaras impuestos) | [stripe.com/pricing](https://stripe.com/pricing) |
| Stripe Managed Payments (MoR) | 3.5% adicional a las tarifas de procesamiento | [Stripe soporte](https://support.stripe.com/questions/managed-payments-pricing) |
| **Lemon Squeezy** | **Su página dice que ya no acepta registros y cierra el 31-mar-2027. Descartada.** | [lemonsqueezy.com/pricing](https://www.lemonsqueezy.com/pricing) |
| Cloudflare Workers Paid | USD 5/mes (10M requests, 30M ms de CPU incluidos); Cron incluido | [Cloudflare Workers](https://developers.cloudflare.com/workers/platform/pricing/) |
| Cloudflare KV | 10M lecturas y 1M escrituras/mes incluidas en el plan pagado | [Cloudflare KV](https://developers.cloudflare.com/kv/platform/pricing/) |
| Resend | Gratis 3.000 emails/mes (con tope de 100/día según guías de terceros); Pro USD 20/mes por 50.000 | [resend.com/pricing](https://resend.com/pricing) |
| Claude Haiku 5.5 | USD 0.10 entrada / USD 0.50 salida por millón de tokens (prompts hasta 100k) | [Anthropic pricing](https://platform.claude.com/docs/en/about-claude/pricing) |

**Costo de una carta con IA:** con 1.500 tokens de entrada y 600 de salida (supuestos míos), Haiku 5.5 cuesta unos **USD 0.00045 por carta** (menos de medio centavo de dólar). Con Sonnet 5.5 (USD 2 / USD 10 por millón) serían USD 0.009. El costo de la IA es irrelevante; el costo que importa es la comisión del cobro.

**Dato que cambia el negocio:** la parte fija de la pasarela. Con Paddle, un cobro mensual de USD 3 paga USD 0.65 de comisión: **21.7%**. El mismo cliente en plan anual (un cobro de USD 24 al año) paga **7.1%**. Por eso el plan anual es el centro del modelo y no un extra.

### Lo que NO pude verificar (hay que mirarlo antes de construir el cobro)
- Si Paddle te acepta como vendedor en Guatemala y cómo te paga (el payout puede traer costos de banco o conversión; el modelo usa 1% de supuesto).
- Si Stripe abre cuenta en Guatemala (sus docs listan Guatemala como país receptor de pagos de Stripe, no necesariamente como país de cuenta) y si Managed Payments acepta tu ubicación.
- Impuestos y facturación en Guatemala (SAT): hablar con tu contador. Con un MoR (Paddle) el IVA al cliente lo maneja el MoR; tu ingreso igual hay que declararlo.
- Tarifas de Paddle para productos bajo USD 10: la página dice que se puede pedir precio personalizado. Vale la pena pedirlo.

---

## 2. Recomendación de precios

| Plan | Precio | Qué hace | Por qué |
|---|---|---|---|
| **Gratis** | USD 0 | Análisis en el navegador, total mensual/anual, alertas en pantalla | Es el imán de tráfico y la prueba de valor. No tiene costo para ti (corre en el navegador). |
| **Personal** | **USD 24/año** (principal, se muestra primero) y USD 3/mes | Alertas por correo, historial, cartas con IA, recordatorios | Anual = USD 2/mes, 33% menos que el mensual. Dentro de lo que cobran Subby (USD 29.99/año) y otros manuales, muy por debajo de Emma, Monarch o Rocket Money. |
| **Equipo/pyme** | **USD 12/mes** (opcional: USD 120/año, "2 meses gratis"; no está en el modelo) | Varias tarjetas, reporte PDF mensual | Es el plan que más aporta por cliente: contribución de ~USD 10.7 al mes contra ~USD 1.8-2.3 de Personal. Una pyme que ahorra un solo cobro duplicado ya lo recupera. |

**Precio ancla local.** Muestra el precio en USD y debajo el equivalente en quetzales (aproximado, con un tipo de cambio que debes verificar el día que publiques; yo no lo verifiqué). Para el cliente guatemalteco o de la comunidad de Hugo, "menos de lo que cuesta un café al mes" comunica mejor que "USD 24". No hay precio local distinto en el modelo: no verifiqué poder adquisitivo por país, así que **el nivel de precio para LatAm es un supuesto a validar con la preventa**. Si la conversión en México/Colombia/Argentina resulta mucho menor que en Guatemala, se puede probar un precio regional más bajo (revisa si la pasarela lo permite).

**Precio mensual de USD 3:** es el más débil del menú por la comisión fija (21.7%). Dejarlo ayuda a que el anual parezca barato. Si en la práctica casi nadie lo elige, no pasa nada; si lo eligen muchos, prueba USD 3.99 (cambias una celda en Supuestos).

**Lifetime de lanzamiento (recomendado, con límite).** Oferta única de **USD 39 a 49 por 100 cupos, durante 30 días**, solo para la comunidad Laboratorio y audiencia de Hugo. Razones: (1) es la mejor prueba de disposición a pagar, porque es dinero real; (2) da caja inicial para el USD 300 de arranque; (3) el costo variable por usuario es de centavos al mes. Referencia: Subby cobra USD 49.99 por su lifetime. Riesgo: USD 39-49 de una sola vez queda en el rango del LTV que supone el modelo para un cliente Personal (~USD 61 el anual y ~USD 29 el mensual en el Base, ambos supuestos), así que no ganas más que un cliente normal y el cliente lifetime no paga nunca más. **No lo ofrezcas sin tope ni más allá del lanzamiento**. No está en el modelo: son ingresos extra a favor.

---

## 3. Los tres escenarios (del modelo)

Pasarela Paddle. Cifras en USD, mensuales (el flujo acumulado es acumulado). Costos incluyen Cloudflare, Resend, dominio, contabilidad, IA, infra y anuncios. **No incluyen tu tiempo.**

| | | Conservador | Base | Optimista |
|---|---|---|---|---|
| **Visitas mes 1 / crecimiento mensual** | | 1.500 / 2% | 4.000 / 4% | 12.000 / 6% |
| **Conversión visita→análisis / análisis→pago** | | 12% / 1% | 20% / 2% | 30% / 3.5% |
| **Mes 6** | Suscriptores | 9 | 93 | 814 |
| | MRR | $33 | $327 | $3,170 |
| | Costos | $28 | $89 | $751 |
| | Margen operativo | -$1 | $183 | $1,952 |
| **Mes 12** | Suscriptores | 16 | 185 | 1.821 |
| | MRR | $57 | $650 | $7,085 |
| | Costos | $28 | $108 | $1,069 |
| | Margen operativo | $18 | $437 | $4,982 |
| **Mes 24** | Suscriptores | 25 | 396 | 4.904 |
| | MRR | $94 | $1,391 | $19,021 |
| | Costos | $29 | $159 | $2,148 |
| | Margen operativo | $49 | $1,013 | $14,136 |
| Flujo de caja acumulado, mes 24 | | $117 | $10,990 | $141,059 |
| Mes en que se recupera la inversión inicial (USD 300) | | 22 | 6 | 3 |

Notas honestas:
- El **Optimista** necesita 12.000 visitas al mes de entrada y que 3.5% de quienes analizan paguen. Es un techo, no un plan.
- El **Conservador** es un negocio que apenas cubre sus propios costos (USD 49 de margen al mes 24).
- Cambiar de pasarela mueve poco: con Stripe directo el margen del Base sube ~4-5% (mes 12: ~USD 458 contra USD 437), pero asumes impuestos y la cuenta en Guatemala no está verificada. Las hojas del modelo te dejan alternar (Supuestos, celda C5).

---

## 4. Unit economics (por suscriptor nuevo)

| | Conservador | Base | Optimista |
|---|---|---|---|
| ARPU bruto (mezcla de altas) | $3.60 | $3.50 | $3.90 |
| Contribución por suscriptor/mes (tras comisión, reembolsos, retiro y costos variables) | $2.95 | $2.94 | $3.35 |
| Churn mensual ponderado (supuesto) | 9% | 6% | 3% |
| Vida media | 12.7 meses | 22.1 meses | 35.5 meses |
| **LTV** (en contribución) | **$40** | **$65** | **$113** |
| CAC en dinero | $0 (sin anuncios) | $3 | $4 |
| CAC "cargado" (suma tu tiempo a USD 15/hora) | $101 | $15 | $6 |
| **LTV / CAC cargado** | **0.4** | **4.3** | **19.3** |
| Payback cargado | 34 meses | 5.2 meses | 1.8 meses |

Lectura:
- El LTV es chico (USD 40 a 113) y depende casi todo del churn, que es mi supuesto más incierto. Los rastreadores de suscripciones tienen un problema natural: el usuario "poda", se siente listo y se va. Por eso las **alertas continuas y el reporte mensual** son lo que sostiene la retención, no el análisis inicial.
- En dinero, el CAC es casi cero porque la adquisición es tu contenido y la comunidad. **El costo real de adquirir es tu tiempo**: en el Conservador cada alta "cuesta" USD 101 de tu tiempo valorado y el LTV/CAC es 0.4 (pierdes). Con anuncios pagados el negocio no cierra a USD 3: si el CAC en anuncios fuera USD 30 (supuesto), recuperarlo toma ~10 meses de contribución.
- Los planes anuales y Equipo cargan el margen: Personal mensual aporta ~USD 2.26 al mes, anual ~USD 1.80, Equipo ~USD 10.55 (Conservador; Base y Optimista casi iguales).

---

## 5. Punto de equilibrio

| | Conservador | Base | Optimista |
|---|---|---|---|
| Costos fijos mensuales (con Resend Pro) | $48 | $48 | $48 |
| **Suscriptores para cubrir costos fijos** | **~16** | **~16** | **~14** |
| Suscriptores para llegar a USD 500/mes de margen ("ingreso extra") | ~186 | ~186 | ~163 |
| Visitas al mes necesarias (en régimen) para sostener los ~186 | ~14.400 | ~2.600 | ~520 |
| Primer mes con margen operativo positivo | 7 | 2 | 2 |

- **Cubrir costos es fácil**: unos 16 suscriptores pagan la infraestructura. Poda no pierde dinero por infraestructura.
- **El problema es llegar a un ingreso que valga tu tiempo**: USD 500/mes de margen requieren ~186 suscriptores activos. En el Base eso pasa en el **mes 14** (margen operativo de USD 437 en el mes 12 y USD 1,013 en el 24). En el Conservador **no se alcanza en 24 meses**.

---

## 6. Veredicto honesto

**¿Es un negocio de ingreso extra autónomo?** Puede serlo, pero **solo si el tráfico existe**. La parte financiera es sana: infraestructura de ~USD 30-50 al mes, margen bruto de 60-75% cuando hay volumen, la IA cuesta centavos, y con ~16 suscriptores ya no pierdes dinero. Lo que decide todo es si hay visitas suficientes. En el escenario Base (4.000 visitas/mes y 2% de conversión a pago) Poda deja unos USD 400-500 al mes entre el año 1 y el 2: es un buen ingreso extra, pero **no es "autónomo" por completo**: el soporte, las cancelaciones de tarjeta rechazadas y los cambios en formatos de estado de cuenta de los bancos piden atención continua (en el modelo, 20 horas al mes de Hugo en el Base).

**¿Puede escalar?** No como producto de masas a USD 3/mes. Para llegar a USD 14k/mes de margen (Optimista) necesitas ~4.900 suscriptores y 12.000+ visitas mensuales de arranque con crecimiento sostenido. Eso exige un canal de adquisición que hoy no existe. Los caminos más realistas para crecer: (1) el **plan Equipo/pyme**, que aporta ~6 veces más por cliente; (2) vender a la comunidad del Laboratorio como producto de pago de alto valor percibido; (3) un lifetime de lanzamiento para financiar la validación.

**Riesgos principales:**
1. **Churn alto** (la gente poda y se va). Es mi supuesto más incierto y mueve el LTV de USD 40 a 113.
2. **La comisión fija** castiga USD 3 al mes (21.7%). Empuja el anual.
3. **Pasarela y cuenta en Guatemala sin verificar.** Lemon Squeezy cierra; las opciones son Paddle o Stripe. Confírmalo antes de construir el cobro.
4. **Sin banco conectado**: la competencia grande detecta cobros sola. Poda depende de que la persona pegue su estado de cuenta; eso baja la conversión de "análisis hecho" a "uso recurrente".

### Qué validar primero: 3 métricas y umbrales a 30 días

Estos umbrales son **criterio mío**, no un estándar de la industria. Necesitas al menos ~1.000 visitas para que tengan sentido (mide con tu propio tráfico: Instagram, YouTube, newsletter y comunidad).

| # | Métrica | SEGUIR si... | MATAR si... | Entre medio |
|---|---|---|---|---|
| 1 | **Activación**: de las visitas, % que completa un análisis | **>= 15%** (el Conservador asume 12% y el Base 20%) | **< 8%** | Mejora el mensaje de entrada y la facilidad de pegar el estado de cuenta antes de decidir |
| 2 | **Valor percibido**: de quienes analizan, % que hace una acción (descarga carta o recordatorio .ics, o abre los pasos de cancelación) | **>= 20%** | **< 8%** | Si encuentran cobros pero no actúan, el problema es la fricción, no el precio |
| 3 | **Disposición a pagar con dinero real**: pagos reales (preventa Personal anual o lifetime) en 30 días | **>= 15 pagos** (o conversión análisis→pago >= 1.5%) | **< 5 pagos** (o < 0.5%) | Prueba otro precio o mensaje por 2 semanas más; no construyas todavía el cobro recurrente completo |

**Decisión a los 30 días:** seguir solo si **las tres** están en "seguir" o si dos están en "seguir" y la tercera en "entre medio". Matar si **cualquiera** cae en "matar". La métrica 3 es la que más pesa: lo que la gente dice que pagaría no cuenta; lo que paga, sí. Si la 3 sale bien, el siguiente número a vigilar es la **retención a 60 días** de los pagos (¿siguen activos o cancelaron?), porque ahí se confirma o se rompe el supuesto de churn.

---

## 7. Cómo usar el modelo

- Cambia las celdas **amarillas** en la hoja `Supuestos`. Todas las hojas se recalculan.
- `Supuestos!C4` cambia el escenario de la hoja `Proyección 24m` (1, 2 o 3). `Supuestos!C5` cambia la pasarela.
- Hojas `Esc_Conservador`, `Esc_Base` y `Esc_Optimista` son las tres proyecciones fijas que alimentan `Escenarios` y `Unit economics`.
- Limitaciones: el ingreso se reconoce mensual (el plan anual no adelanta caja, lo que es conservador); no hay IVA ni impuesto sobre la renta; tu tiempo no es costo salvo en el "CAC cargado"; el churn del plan anual es una tasa mensual equivalente, no una renovación anual real.
