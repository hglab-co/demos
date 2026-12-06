# Poda — contrato entre módulos

`public/engine.js` (ES module, sin dependencias, corre en navegador y en Node 22) exporta:

```js
parseStatement(text) -> Transaction[]
// Acepta texto pegado o CSV de estados de cuenta (separador , ; o tab; fechas DD/MM/YYYY, YYYY-MM-DD, DD-MM-YYYY, "05 ene 2026";
// montos "Q1,234.50", "1.234,50", "-45.00", "USD 20.00", "$20"; columnas débito/crédito). Ignora encabezados y abonos/créditos.
// Transaction = { date: 'YYYY-MM-DD', description: string, amount: number (>0, cargo), currency: 'GTQ'|'USD'|'MXN'|'EUR'|'COP'|... }

detectRecurring(transactions) -> Subscription[]   // ordenado por annualCost desc (normalizado)
// Subscription = {
//   id, name, merchantKey, category ('IA'|'Streaming'|'Música'|'Software'|'Nube'|'Gimnasio'|'Telefonía'|'Noticias'|'Juegos'|'Otro'),
//   amount (último monto), currency, frequency ('semanal'|'mensual'|'trimestral'|'anual'),
//   lastDate, nextDate ('YYYY-MM-DD'), monthlyCost, annualCost,
//   confidence ('alta'|'media'|'baja'), occurrences: Transaction[],
//   alerts: [{ type: 'aumento'|'duplicado'|'prueba'|'anual-proximo', message: string }],
//   cancel: { url, steps: string[], difficulty: 'fácil'|'media'|'difícil' } | null
// }

summarize(subscriptions, decisions?) -> { count, monthlyByCurrency: {GTQ: n,...}, annualByCurrency, savingsAnnualByCurrency }
// decisions: { [id]: 'conservar'|'dudar'|'podar' } — savings = suma annualCost de las marcadas 'podar'

buildIcs(subscriptions) -> string           // VCALENDAR con un VEVENT por próxima renovación (alarma 3 días antes)
cancelLetter(subscription, { name, country, email }) -> string  // carta de cancelación/reclamo en español (tuteo no aplica: es formal "usted")
MERCHANTS                                    // diccionario (~80) { key, name, patterns: RegExp|string[], category, cancel? }
SAMPLE_STATEMENT                             // string: 3 meses ficticios (sep-nov 2026), ~60 líneas mezcla GTQ/USD,
                                             // 9 recurrentes incl. duplicado de streaming, aumento de precio, prueba gratis convertida, anualidad
```

UI: `public/index.html`, `public/app.js` (importa `./engine.js`), `public/styles.css`. Rutas relativas y sin `<base>` (el router lo agrega en /poda/; en el visor de artifacts rompería las rutas).
Todo corre en el navegador; nada se sube. Español con tuteo en la interfaz.

---

# Contrato v2 (gastos hormiga, dividir cuenta, lectura de fotos)

## `public/engine.js` (agrega, sin romper lo anterior)

```js
detectAntSpending(transactions, { subscriptions } = {}) -> AntReport
// Gastos hormiga: compras pequeñas y frecuentes (café, comida rápida, delivery, tienda/snacks, transporte por app, antojos).
// Pequeña = <= Q75 / USD 10 / MXN 200 / COP 40.000 / EUR 10 (tabla por moneda). Excluye lo que ya es suscripción.
// AntReport = {
//   items: [{ key, name, category ('Café'|'Comida rápida'|'Delivery'|'Tienda y snacks'|'Transporte por app'|'Antojos'|'Otros pequeños'),
//             emoji?: no (la UI pone iconos), count, total, currency, avgTicket, perWeek, monthlyProjection, annualProjection,
//             examples: Transaction[] }],          // ordenado por monthlyProjection desc
//   byCategory: [{ category, count, total, currency, monthlyProjection, annualProjection }],
//   monthlyByCurrency, annualByCurrency, periodDays
// }

buildChallengeIcs(item, { weeks = 4, weekday = 1, hour = 8, goalPerWeek }) -> string
// Recordatorio semanal (RRULE) tipo: "Reto Poda: esta semana máximo 2 cafés (ahorras Q120)".

insights({ subscriptions, ant, transactions }) -> [{ level: 'ojo'|'bien'|'dato', title, text, action? }]
// 3 a 6 frases en lenguaje muy simple, tuteo, para la pantalla principal. Ej.:
// { level:'ojo', title:'Café: Q640 al mes', text:'Fueron 32 cafés en 3 meses. Al año serían Q7,680.', action:'reto-cafe' }
```

## `public/split.js` (nuevo, ES module, sin dependencias)

```js
parseReceiptText(text) -> Receipt
// Texto de una factura/ticket (pegado o leído de una foto). Receipt = { merchant, date, currency,
//   items: [{ id, name, qty, unitPrice, price }], subtotal, tax, tip, total }
splitBill(receipt, { people: string[], mode: 'igual'|'por-cosa', assign?: { [itemId]: string[] }, tipPct?: number })
  -> { total, people: [{ name, amount, items: [{ name, share }] }], rounding }
// Redondeo a centavos; la diferencia de centavos la absorbe quien pagó (people[0]).
collectMessage(split, { payer, note? }) -> { [name]: string }   // mensaje listo para WhatsApp por persona (tuteo, amable)
whatsappLink(text) -> 'https://wa.me/?text=...'
SAMPLE_RECEIPT   // texto de ticket ficticio de supermercado para un almuerzo en casa (~12 cosas, GTQ, con IVA)
```

## Worker `POST api/leer-imagen`
Body JSON `{ kind: 'ticket'|'estado', image: 'data:image/jpeg;base64,...' }` (máx. ~4 MB, la UI reduce la foto a 1600 px).
Respuesta `{ ok: true, text }` con el texto plano leído (la UI luego usa parseReceiptText o parseStatement),
o `{ ok: false, error, fallback: true }` (sin llave configurada, límite diario o fallo). La UI SIEMPRE ofrece escribir o pegar a mano.
La foto no se guarda. Hay tope por IP por día.
