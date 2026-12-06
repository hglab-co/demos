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

UI: `public/index.html`, `public/app.js` (importa `./engine.js`), `public/styles.css`. Rutas relativas, `<base href="/">`.
Todo corre en el navegador; nada se sube. Español con tuteo en la interfaz.
