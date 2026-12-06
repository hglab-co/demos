# Poda gratis: cómo se paga sola

Fecha: 2026-12-06. Modelo numérico: `modelo-gratis.xlsx` (supuestos editables en amarillo). Todo lo marcado **SUPUESTO** no tiene fuente.

## Veredicto (5 líneas)
1. La IA que lee fotos es casi gratis: **USD 0,0005 por foto** con Claude Haiku 5.5 (USD 0,52 por 1.000 fotos). Con 1,5 fotos por usuario al mes son **USD 0,0008 por usuario**.
2. Un banner discreto en web deja unos **USD 0,007 por usuario al mes** (SUPUESTO: RPM USD 0,80). Eso cubre la IA unas **9 veces**, pero no paga a nadie: a 10.000 usuarios son ~USD 72 al mes.
3. Solo con banner, el equilibrio (IA + Cloudflare USD 5 + USD 3 de fijos) llega con **~1.250 usuarios activos al mes** (RPM base) y entre 630 y 4.200 según el RPM.
4. Para que Poda deje algo más que cubrir costos, el dinero está en **afiliados transparentes** y, más adelante, **B2B**. Ninguno tiene cifra verificada: valídalos antes de contar con ellos.
5. App: **PWA ahora**, Google Play con TWA cuando haya tracción (USD 25 una vez), **iOS nativo no** hasta que haya razón (USD 99/año + riesgo de rechazo por guideline 4.2).

## 1. Publicidad

| Dato | Cifra | Fuente | Estado |
|---|---|---|---|
| RPM YouTube AdSense, Guatemala / México / Colombia | USD 1,21 / 0,44 (otra página 0,82) / 0,93 por 1.000 vistas | [Dynamoi GT](https://dynamoi.com/data/youtube-adsense-rpm/gt), [Dynamoi MX](https://dynamoi.com/data/youtube-adsense-rpm/mx) | Es RPM de YouTube, no de banners web. Solo da el orden de magnitud |
| Banner AdMob LatAm | Juegos USD 0,10-0,50; no juegos USD 0,05-0,25 de eCPM | [ExpertBeacon](https://expertbeacon.com/maximizing-your-google-admob-revenue-in-2024-an-experts-guide/); Android LatAm USD 0,12 en 2022: [Adpumb](https://adpumb.com/?p=8266) | Blogs, no hay dato por país |
| RPM banner web usado en el modelo | Bajo 0,30 / base 0,80 / alto 1,50 | Rango de arriba | **SUPUESTO**. No hallé un RPM web de banner 2025-2026 para GT/MX/CO. Mídelo con tus propios datos |
| Requisitos AdSense | 18+ años, contenido original, acceso al HTML, cumplir políticas. Aprobación de sitio: días, a veces 2-4 semanas | [Requisitos](https://support.google.com/adsense/answer/9724), [Aprobación](https://developers.google.com/adsense/platforms/direct/approvals) | Google no publica mínimo de tráfico ni de páginas. "15-20 artículos" y "60-90 días" son consejos de blogs, no reglas |
| Google Play y finanzas | Todas las apps deben llenar la declaración de funciones financieras. La política cubre préstamos, asesoría y gestión de dinero | [Declaración](https://support.google.com/googleplay/android-developer/answer/13849271), [Política](https://support.google.com/googleplay/android-developer/answer/9876821) | Poda no presta dinero: se declara con exactitud y sin funciones de préstamo. Confirma las categorías en Play Console |

Dos avisos:
- Un sitio de finanzas personales entra en el tema sensible de dinero. Cuida que el contenido sea original y que no haya promesas de ganancias.
- No confirmé si AdSense permite anuncios dentro de una app TWA en Google Play (para apps Google usa AdMob). **Verifícalo antes de planear banners en la app.**

## 2. Otras formas de ganar, ordenadas

Orden: ingreso esperado (de mayor a menor), con esfuerzo y riesgo reputacional.

| # | Fuente | Ingreso esperado a 10.000 usuarios/mes | Esfuerzo | Riesgo reputacional | Nota |
|---|---|---|---|---|---|
| 1 | **B2B / marca blanca** (cooperativas, bancos, bienestar financiero de empleados, educación) | Podría superar al resto, pero sin cifra: **SUPUESTO** | Alto (ventas largas, seguridad, soporte) | Bajo | Es el único con potencial real de ingreso. No lo pongo en el modelo. Exige tener usuarios y una política de privacidad sólida |
| 2 | **Afiliados** (cuentas sin comisión, tarjetas, bancos digitales, ahorro, telefonía) | ~USD 150 al mes (SUPUESTO: 0,3% de usuarios, USD 5 por referido) | Medio | **Medio-alto**: una app que "poda" gastos recomendando tarjetas se ve contradictoria | Solo productos que de verdad le convengan al usuario, siempre rotulados "referido, Poda gana una comisión". Montos reales no verificados: Remitly paga USD 5-20 pero no admite socios de LatAm; Plata (MX) paga MXN 400-700 solo a sus clientes ([términos](https://prime.platacard.mx/file-service/static/terms_and_conditions_baf_trae_a_un_amigo_03.pdf)); Global66 tiene afiliados para creadores en MX/CO sin monto público ([blog](https://www.global66.com/blog/)) |
| 3 | **Banner AdSense** | ~USD 72 al mes (base) | Bajo | Bajo | Ya incluido arriba. Un solo banner, sin intersticiales |
| 4 | **Poda Plus** (pago único, sin suscripción) | ~USD 81 al mes (SUPUESTO: 15% usuarios nuevos al mes, 0,5% compra, USD 12) | Medio | Bajo si lo gratis no se recorta | Funciones extra (exportar, temas), nunca capar lo básico. Evita contradecir el mensaje "gratis para todos" |
| 5 | **Patrocinio "presentado por"** (banco, fintech, cooperativa local) | Sin cifra: **SUPUESTO** | Alto (venta directa) | Medio | Tiene sentido con tráfico demostrable. Rotular claramente |
| 6 | **Donaciones** ("invítanos un café") | ~USD 54 al mes (SUPUESTO: 0,2% dona USD 3 al mes) | Mínimo | Bajo | Comisión de Buy Me a Coffee: 5% + Stripe 2,9% + USD 0,30 + 0,5% de retiro, +1% para no-US ([ayuda](https://help.buymeacoffee.com/en/articles/8105744)). Ko-fi cobra 5% en su plan gratis según el caso; las fuentes se contradicen ([Ko-fi](https://help.ko-fi.com/hc/en-us/articles/360002506494-Does-Ko-fi-take-a-fee)) |
| 7 | **Datos agregados** | No | - | **Muy alto** | **No lo hagas.** Procesas estados de cuenta en el navegador y esa es tu promesa. Vender datos la rompe |

## 3. App: PWA, TWA o nativa

| Opción | Costo | Esfuerzo | Riesgo | Veredicto |
|---|---|---|---|---|
| **PWA** (ya existe como sitio) | USD 0 | Mínimo | Bajo. En iPhone se instala desde Safari ("Añadir a pantalla de inicio") | **Empieza aquí** |
| **TWA en Google Play** (con Bubblewrap) | USD 25 una vez ([Play](https://support.google.com/googleplay/android-developer/answer/14151465)) | Bajo-medio: manifiesto, Digital Asset Links, firma, ficha ([guía](https://developers.google.com/codelabs/pwa-in-play)) | Medio: cuentas personales nuevas deben hacer prueba cerrada con **12 testers por 14 días** antes de producción. Declaración financiera obligatoria | **Segundo paso**, cuando haya tracción (SUPUESTO: unos 1.000 usuarios/mes) |
| **Capacitor en iOS** | USD 99/año ([Apple](https://developer.apple.com/programs/enroll/)) | Medio-alto | **Alto**: guideline 4.2 rechaza apps que son "una página web empaquetada". No hay umbral oficial de cuánto nativo basta ([foro Apple](https://developer.apple.com/forums/thread/812889)). Habría que añadir cámara nativa, notificaciones locales, etc. | **Pospón.** Solo si hay demanda real de iPhone y funciones nativas que lo justifiquen |
| **Nativa pura** | Dos bases de código | Alto | Medio | No. No se justifica para este producto |

Los recordatorios y retos funcionan mejor con notificaciones. Si eso pesa, es el argumento para Capacitor, no la publicidad.

## 4. Costo de la IA para leer fotos

Haiku 5.5: **USD 0,10 por millón de entrada / USD 0,50 de salida** (prompts de hasta 100.000 tokens) ([precios](https://platform.claude.com/docs/en/about-claude/pricing)).
Tokens de imagen: **⌈ancho/28⌉ × ⌈alto/28⌉**, con tope de 4.784 tokens y 2.576 px de lado largo para Claude 4.7 y posteriores, y de 1.568 para el nivel estándar ([visión](https://platform.claude.com/docs/en/build-with-claude/vision)). La fórmula ancho×alto/750 es la antigua: da 2.560 contra 2.494 reales para una foto de 1.200×1.600. Asumo que Haiku 5.5 usa el nivel de alta resolución (SUPUESTO).

Foto de 1.200×1.600 = 2.494 tokens, + 250 de instrucciones, + 500 de salida (SUPUESTO):

| Opción | Costo por foto | Por 1.000 fotos |
|---|---|---|
| **Haiku 5.5, foto directa** | **USD 0,00052** | USD 0,52 |
| OCR en el dispositivo (Tesseract.js, ML Kit, Live Text) + Haiku 5.5 con el texto | USD 0,00035 | USD 0,35 |
| Haiku 4.5, foto directa | USD 0,0043 | USD 4,32 |
| Google Vision + Haiku 5.5 con el texto | USD 0,0018 | USD 1,85 ([Vision](https://cloud.google.com/vision/pricing): USD 1,50 por 1.000, primeras 1.000 gratis) |
| Azure Read + Haiku 5.5 | USD 0,0018 | USD 1,85 (precio **SUPUESTO**, no lo vi en la página oficial) |
| Sonnet 5.5, foto directa | USD 0,0105 | USD 10,49 |

Lectura:
- Haiku 5.5 directo cuesta 3 veces menos que Google Vision. No hay razón de costo para usar un OCR de pago.
- El OCR local solo ahorra USD 0,00017 por foto, pero Tesseract en tickets arrugados suele fallar (no medido: **pruébalo**). Haiku directo es más simple y más fiable.
- Haiku 5.5 trae el pensamiento activado por defecto. Para extraer datos, apágalo o baja el esfuerzo; si no, la salida puede crecer y el costo con ella.
- Costo por usuario al mes: 1 foto = USD 0,0005; 5 fotos = USD 0,0026; 20 fotos = USD 0,0105.

## 5. ¿La publicidad paga la IA?

Sí, con mucho margen. Datos del modelo (RPM base USD 0,80, 4 sesiones × 3 páginas = 12 páginas vistas por usuario, 25% de bloqueadores, 1,5 fotos por usuario; todo **SUPUESTO**):

| Por mes | 1.000 MAU | 10.000 MAU | 100.000 MAU |
|---|---|---|---|
| Ingreso banner | USD 7,20 | USD 72 | USD 720 |
| Costo IA | USD 0,79 | USD 7,87 | USD 78,66 |
| Cloudflare Workers + otros fijos | USD 8 | USD 8 | USD 8 |
| **Banner menos costos** | **-USD 1,59** | **+USD 56** | **+USD 633** |
| Con afiliados, Plus y donaciones (SUPUESTO) | +USD 27 | +USD 341 | +USD 3.483 |

- Cloudflare Workers Paid: mínimo USD 5 al mes, 10 millones de solicitudes incluidas ([docs](https://developers.cloudflare.com/workers/platform/pricing/)). A 100.000 usuarios con 40 solicitudes cada uno son 4 millones: no se pasa.
- **Equilibrio solo con banner:** ~4.180 MAU con RPM 0,30; ~1.250 con 0,80; ~630 con 1,50.
- El banner deja de cubrir la IA solo si cada usuario lee más de **5 fotos al mes** (RPM bajo), **14** (base) o **26** (alto).
- Proyección a 24 meses con 20% de crecimiento mensual (SUPUESTO agresivo): 13.250 MAU en el mes 24, solo el banner cubre todos los costos desde el mes 12, y el resultado acumulado de las cuatro fuentes es ~USD 2.500. A 5% mensual todo se corre varios meses; edita `Supuestos`.

Conclusión honesta: la publicidad cubre costos de operación, no un sueldo. Con 10.000 usuarios son decenas de dólares.

## Mezcla recomendada y orden de ejecución

1. **Ya:** PWA, un banner AdSense, y una página "Apoya Poda" (donaciones). Costo: USD 5 de Workers + dominio. Solicita AdSense solo cuando el sitio tenga contenido original suficiente.
2. **Con ~500 usuarios:** mide RPM, fotos por usuario y costo real de la API. Reemplaza los SUPUESTOS del modelo.
3. **Con ~1.000-2.000 usuarios:** 2 o 3 afiliados que de verdad convengan (cuenta sin comisión, ahorro), rotulados. Pide los montos por escrito a cada programa.
4. **Con tracción:** TWA en Google Play (USD 25 + 14 días de prueba cerrada) y Poda Plus de pago único si hay demanda.
5. **Con ~10.000 usuarios:** conversaciones B2B (cooperativas, bienestar financiero) y patrocinio "presentado por".
6. **iOS nativo:** solo si hay demanda y funciones nativas reales.

## Riesgos
- **Los ingresos del modelo son casi todos supuestos.** El RPM web real puede ser menor; el modelo con RPM 0,30 sigue cubriendo la IA (3,4 veces).
- **Contradicción de mensaje:** afiliados y Plus pueden verse mal en una app "gratis para todos". Rotula, no recortes lo básico.
- **Privacidad:** el estado de cuenta se procesa en el navegador, pero las fotos de tickets van a la API de IA. Dilo claro, no las guardes y no vendas datos.
- **Abuso de la API:** sin límites, un script puede quemar la cuenta. Pon límite por usuario/IP y tope de gasto mensual en la consola de Anthropic.
- **Costo de IA multiplicado:** si dejas Haiku 5.5 con pensamiento activo, la salida y el costo suben. Mide con `usage` de la respuesta.
- **Bloqueo de AdSense** por contenido repetido o sensible en finanzas. Es lo que más puede romper el ingreso por banner.
- **Google Play:** declaración financiera obligatoria, prueba cerrada de 12 testers por 14 días, y duda abierta sobre anuncios AdSense dentro de TWA.
- **Apple 4.2:** rechazo probable si solo envuelves la PWA.
- **Regulación local** de recomendar productos financieros (afiliados) en cada país: no investigada, **revisar antes de lanzar**.
