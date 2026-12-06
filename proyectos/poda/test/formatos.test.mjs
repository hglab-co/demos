// QA adversarial: estados de cuenta FICTICIOS en formatos de bancos de Latinoamérica y España.
// Ningún dato corresponde a una persona real: comercios conocidos (públicos) + montos inventados.
// Cada estado tiene 3 meses (sep-nov 2026), suscripciones conocidas que DEBEN salir y compras
// normales (o cobros repetitivos que NO son suscripciones) que NO deben salir.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { parseStatement, detectRecurring, normalizeMerchant } from '../public/engine.js';

/* ------------------------------------------------------------------------- */
/* Utilidades de formato                                                     */
/* ------------------------------------------------------------------------- */

const p2 = (n) => String(n).padStart(2, '0');
const MES3 = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'];
const MONTHS = [9, 10, 11]; // sep, oct, nov 2026

/** n -> "1,234.56" */
const enUS = (n) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** n -> "1.234,56" */
const esES = (n) => enUS(n).replace(/,/g, '_').replace('.', ',').replace(/_/g, '.');

/**
 * Expande plantillas: cada fila es [día, descripción, monto] y se repite en los 3 meses.
 * monto puede ser número o arreglo [sep, oct, nov]. Un día con '@' al final solo
 * aplica a los meses indicados: '05@9,11' = día 5 solo en sep y nov.
 * credit: true marca la fila como abono.
 */
function expand(rows) {
  const out = [];
  for (const r of rows) {
    const [dayRaw, desc, amt, opts = {}] = r;
    let day = dayRaw;
    let only = null;
    if (typeof day === 'string' && day.includes('@')) {
      const [d, ms] = day.split('@');
      day = +d;
      only = ms.split(',').map(Number);
    }
    MONTHS.forEach((m, i) => {
      if (only && !only.includes(m)) return;
      const a = Array.isArray(amt) ? amt[i] : amt;
      if (a == null) return;
      out.push({ y: 2026, m, d: day, desc, amt: a, credit: !!opts.credit, cur: opts.cur });
    });
  }
  return out.sort((a, b) => a.m - b.m || a.d - b.d);
}

/* ------------------------------------------------------------------------- */
/* 1. Guatemala: portal tipo Banco Industrial / BAC, texto pegado con TAB    */
/*    Columnas Fecha | Descripción | Débito | Crédito | Saldo, más reciente  */
/*    primero, celdas vacías, abonos que no dicen "abono".                   */
/* ------------------------------------------------------------------------- */

function gtPortal() {
  const rows = expand([
    [1, 'DEPOSITO NOMINA EMPRESA EJEMPLO SA', 8500, { credit: true }],
    [2, 'COMPRA POS PAIZ ZONA 10 GUATEMALA', [612.45, 538.1, 701.9]],
    [3, 'DLO*NETFLIX.COM GUATEMALA', 89],
    [3, 'CLARO POSTPAGO FACTURA GUATEMALA', 299],
    [5, 'SMART FIT GUATEMALA ZONA 14 CUOTA', 275],
    [6, 'COMPRA POS PUMA ZONA 9', [250, 280.5, 265]],
    [8, 'SPOTIFY P3F2A1B2C1 STOCKHOLM SE', [59, 59, 64]],
    [9, 'POLLO CAMPERO ZONA 10', [78, 112.5, 96]],
    [10, 'ACADEMIA DE INGLES BRITANICO MENSUALIDAD', 450],
    [12, 'TRANSF ACH ENVIADA MARIA LOPEZ', [1500, 300, 800]],
    [14, 'COMPRA POS FARMACIA CRUZ VERDE', [143.25, 88.4, 215]],
    [15, 'TRANSF ACH RECIBIDA JORGE RAMIREZ', [400, 250, 150], { credit: true }],
    [17, 'UBER TRIP HELP.UBER.COM', [38.5, 52.25, 41]],
    [20, 'COMPRA POS PUMA ZONA 9', [300, 255, 310]],
    // Cobro fijo cada ~2 semanas en el mismo lugar: hábito, no suscripción.
    ['2@9,11', 'PARQUEO CENTRO COMERCIAL OAKLAND', 25],
    ['14@9,11', 'PARQUEO CENTRO COMERCIAL OAKLAND', 25],
    ['29@9', 'PARQUEO CENTRO COMERCIAL OAKLAND', 25],
    ['11@10', 'PARQUEO CENTRO COMERCIAL OAKLAND', 25],
    ['26@10', 'PARQUEO CENTRO COMERCIAL OAKLAND', 25],
    ['26@11', 'PARQUEO CENTRO COMERCIAL OAKLAND', 25],
  ]);
  let bal = 4250.3;
  const lines = rows.map((r) => {
    bal = Math.round((bal + (r.credit ? r.amt : -r.amt)) * 100) / 100;
    const f = `${p2(r.d)}/${p2(r.m)}/${r.y}`;
    return `${f}\t${r.desc}\t${r.credit ? '' : enUS(r.amt)}\t${r.credit ? enUS(r.amt) : ''}\t${enUS(bal)}`;
  });
  return [
    'Banco Industrial (ejemplo) - Consulta de movimientos',
    'Cuenta monetaria en quetzales - Titular: CLIENTE EJEMPLO',
    'Del 01/09/2026 al 30/11/2026',
    'Fecha\tDescripción\tDébito\tCrédito\tSaldo',
    ...lines.reverse(),
    'Total movimientos\t\t\t\t',
  ].join('\n');
}

const GT = {
  name: 'Guatemala portal TAB',
  text: gtPortal(),
  expected: [
    { id: 'netflix', re: /NETFLIX/, freq: 'mensual', amount: 89, currency: 'GTQ' },
    { id: 'claro', re: /CLARO/, freq: 'mensual', amount: 299, currency: 'GTQ' },
    { id: 'smartfit', re: /SMART FIT/, freq: 'mensual', amount: 275, currency: 'GTQ' },
    { id: 'spotify', re: /SPOTIFY/, freq: 'mensual', amount: 64, currency: 'GTQ', alert: 'aumento' },
    { id: 'ingles', re: /ACADEMIA DE INGLES/, freq: 'mensual', amount: 450, currency: 'GTQ' },
  ],
  neutral: [],
};

/* ------------------------------------------------------------------------- */
/* 2. México: CSV tipo BBVA / Banorte, comas, "$1,234.56", "05/NOV/2026"     */
/* ------------------------------------------------------------------------- */

function mxCsv() {
  const rows = expand([
    [1, 'SPEI RECIBIDO NOMINA EMPRESA EJEMPLO', 18500, { credit: true }],
    [2, 'NETFLIX.COM 8005 CD MEXICO MX', 219],
    [3, 'SPOTIFY STOCKHOLM SE', 129],
    [4, 'CARGO RECURRENTE SMART FIT TLALPAN', 549],
    [5, 'AMAZON PRIME MX*2K4HT9', 99],
    [6, 'TELCEL RECARGA PLAN CONTROL', 399],
    [7, 'DISNEY PLUS MEXICO', [189, 189, 219]],
    [8, 'OXXO REFORMA 2214', [35, 52, 35]],
    [9, 'UBER EATS MEXICO CDMX', [189.9, 245.5, 132]],
    [10, 'WALMART SUPERCENTER AGUASCALIENTES', [1254.3, 987.65, 1432.1]],
    [12, 'GASOLINERA ORSAN CDMX', [600, 700, 650]],
    [15, 'SPEI ENVIADO RENTA DEPARTAMENTO', [6500, 6500, 6500]],
    [17, 'STARBUCKS COYOACAN', [89, 112, 78]],
    [18, 'PAGO TARJETA DE CREDITO BBVA', 3000],
    [22, 'HBO MAX', 149],
    [24, 'SORIANA HIPER', [843.2, 1021.4, 765.9]],
  ]);
  let bal = 25400.5;
  const q = (n) => `"$${enUS(n)}"`;
  const lines = rows.map((r) => {
    bal = Math.round((bal + (r.credit ? r.amt : -r.amt)) * 100) / 100;
    const d = `${p2(r.d)}/${MES3[r.m - 1]}/${r.y}`;
    return `${d},${r.desc},${r.credit ? '' : q(r.amt)},${r.credit ? q(r.amt) : ''},${q(bal)}`;
  });
  return [
    'BBVA MEXICO (ejemplo) - Estado de cuenta digital',
    'Cuenta: ****0000 - Moneda: Pesos mexicanos (MXN)',
    'Fecha,Concepto,Cargo,Abono,Saldo',
    ...lines,
  ].join('\n');
}

const MX = {
  name: 'México CSV $ 05/NOV/2026',
  text: mxCsv(),
  expected: [
    { id: 'netflix', re: /NETFLIX/, freq: 'mensual', amount: 219, currency: 'MXN' },
    { id: 'spotify', re: /SPOTIFY/, freq: 'mensual', amount: 129, currency: 'MXN' },
    { id: 'smartfit', re: /SMART FIT/, freq: 'mensual', amount: 549, currency: 'MXN' },
    { id: 'prime', re: /AMAZON PRIME/, freq: 'mensual', amount: 99, currency: 'MXN' },
    { id: 'telcel', re: /TELCEL/, freq: 'mensual', amount: 399, currency: 'MXN' },
    { id: 'disney', re: /DISNEY/, freq: 'mensual', amount: 219, currency: 'MXN', alert: 'aumento' },
    { id: 'hbo', re: /HBO MAX/, freq: 'mensual', amount: 149, currency: 'MXN' },
  ],
  // La renta es un pago recurrente real pero no una suscripción: se tolera que salga o no.
  neutral: [],
};

/* ------------------------------------------------------------------------- */
/* 3. Colombia: tipo Bancolombia, texto con espacios, "1.234.567,89", fechas */
/*    YYYY/MM/DD, un solo signo (cargos negativos, abonos positivos).        */
/* ------------------------------------------------------------------------- */

function coText({ withHeader = true } = {}) {
  const rows = expand([
    [1, 'ABONO NOMINA EMPRESA EJEMPLO SAS', 3250000, { credit: true }],
    [2, 'NETFLIX.COM BOGOTA', 38900],
    [3, 'COMPRA EN EXITO CHAPINERO', [187450, 96320, 154800]],
    [4, 'SPOTIFY STOCKHOLM', [16900, 16900, 18900]],
    [5, 'SMARTFIT BOGOTA USAQUEN', 99900],
    [6, 'COMPRA D1 TIENDAS BARRIO', [45600, 38200, 52100]],
    [7, 'PAGO CLARO COLOMBIA PLAN POSPAGO', 79900],
    [9, 'DLO*RAPPI PEDIDO BOGOTA', [34500, 48900, 27300]],
    [10, 'HBOMAX COLOMBIA', 24900],
    [11, 'CUOTA MANEJO TARJETA DEBITO', 18900],
    [13, 'COMPRA FARMATODO CALLE 100', [62300, 41500, 88900]],
    [16, 'DLO*RAPPI PEDIDO BOGOTA', [51200, 39800, 44500]],
    [17, 'UBER TRIP BOGOTA', [18700, 23400, 15100]],
    [19, 'RAPPIPRIME*CO BOGOTA', 9900],
    [24, 'DLO*RAPPI PEDIDO BOGOTA', [29900, 56100, 33200]],
    // Recarga fija de transporte cada ~10 días: hábito, no suscripción.
    ['3@9,10,11', 'RECARGA TARJETA TULLAVE', 20000],
    ['13@9,10,11', 'RECARGA TARJETA TULLAVE', 20000],
    ['23@9,10,11', 'RECARGA TARJETA TULLAVE', 20000],
    [28, 'TRANSFERENCIA A NEQUI JUAN', [150000, 80000, 120000]],
  ]);
  let bal = 2814350.25;
  const lines = rows.map((r) => {
    bal = Math.round((bal + (r.credit ? r.amt : -r.amt)) * 100) / 100;
    const d = `${r.y}/${p2(r.m)}/${p2(r.d)}`;
    const amt = (r.credit ? '' : '-') + esES(r.amt);
    return `${d}   ${r.desc.padEnd(40)} ${amt.padStart(16)}   ${esES(bal).padStart(16)}`;
  });
  return [
    ...(withHeader
      ? [
          'Bancolombia (ejemplo) | Extracto cuenta de ahorros | Valores en pesos colombianos (COP)',
          'FECHA        DESCRIPCION                              VALOR              SALDO',
        ]
      : []),
    ...lines,
  ].join('\n');
}

const CO = {
  name: 'Colombia texto YYYY/MM/DD COP',
  text: coText(),
  expected: [
    { id: 'netflix', re: /NETFLIX/, freq: 'mensual', amount: 38900, currency: 'COP' },
    { id: 'spotify', re: /SPOTIFY/, freq: 'mensual', amount: 18900, currency: 'COP', alert: 'aumento' },
    { id: 'smartfit', re: /SMARTFIT/, freq: 'mensual', amount: 99900, currency: 'COP' },
    { id: 'claro', re: /CLARO/, freq: 'mensual', amount: 79900, currency: 'COP' },
    { id: 'hbo', re: /HBOMAX/, freq: 'mensual', amount: 24900, currency: 'COP' },
    { id: 'rappi', re: /RAPPIPRIME/, freq: 'mensual', amount: 9900, currency: 'COP' },
  ],
  // La cuota de manejo del banco sí es un cargo recurrente real.
  neutral: [/CUOTA MANEJO/],
};

/* ------------------------------------------------------------------------- */
/* 4. España-like: CSV con ;, coma decimal, EUR, doble fecha, guiones        */
/* ------------------------------------------------------------------------- */

function esCsv() {
  const rows = expand([
    [1, 'TRANSFERENCIA RECIBIDA NOMINA EMPRESA EJEMPLO SL', 1850, { credit: true }],
    [2, 'COMPRAS Y OTROS CARGOS NETFLIX.COM', 12.99],
    [3, 'RECIBO SPOTIFY AB', [10.99, 10.99, 11.99]],
    [4, 'COMPRA MERCADONA AV DE ARAGON', [63.2, 41.85, 78.1]],
    [5, 'RECIBO MOVISTAR FUSION', 62.9],
    [6, 'PAYPAL *DISNEYPLUS', 8.99],
    [8, 'CUOTA BASIC-FIT MADRID', 24.99],
    [9, 'RETIRADA CAJERO ATM', 60],
    [10, 'BIZUM A MARIA GARCIA', [15, 40, 22.5]],
    [12, 'APPLE.COM/BILL', 2.99],
    [14, 'RECIBO IBERDROLA CLIENTES', [54.31, 61.2, 58.7]],
    [15, 'COMPRA CARREFOUR EXPRESS', [23.4, 19.9, 31.15]],
    [18, 'AMAZON PRIME*2K4HT9', 4.99],
    [20, 'COMPRA ZARA GRAN VIA', [39.95, null, 59.9]],
    [27, 'COMPRA MERCADONA AV DE ARAGON', [58.3, 49.1, 70.25]],
  ]);
  let bal = 3120.4;
  const lines = rows.map((r) => {
    bal = Math.round((bal + (r.credit ? r.amt : -r.amt)) * 100) / 100;
    const d = `${p2(r.d)}/${p2(r.m)}/${r.y}`;
    return `${d};${d};${r.desc};${r.credit ? esES(r.amt) : `-${esES(r.amt)}`};${esES(bal)}`;
  });
  return [
    'Movimientos de la cuenta corriente (ejemplo) - Divisa: EUR',
    'Fecha operación;Fecha valor;Concepto;Importe (EUR);Saldo (EUR)',
    ...lines,
  ].join('\n');
}

const ES = {
  name: 'España CSV ; EUR coma decimal',
  text: esCsv(),
  expected: [
    { id: 'netflix', re: /NETFLIX/, freq: 'mensual', amount: 12.99, currency: 'EUR' },
    { id: 'spotify', re: /SPOTIFY/, freq: 'mensual', amount: 11.99, currency: 'EUR', alert: 'aumento' },
    { id: 'movistar', re: /MOVISTAR/, freq: 'mensual', amount: 62.9, currency: 'EUR' },
    { id: 'disney', re: /DISNEY/, freq: 'mensual', amount: 8.99, currency: 'EUR' },
    { id: 'basicfit', re: /BASIC-FIT/, freq: 'mensual', amount: 24.99, currency: 'EUR' },
    { id: 'apple', re: /APPLE\.COM/, freq: 'mensual', amount: 2.99, currency: 'EUR' },
    { id: 'prime', re: /AMAZON PRIME/, freq: 'mensual', amount: 4.99, currency: 'EUR' },
  ],
  // El recibo de luz varía pero es un cargo recurrente legítimo: no cuenta como falso positivo.
  neutral: [/IBERDROLA/],
};

/* ------------------------------------------------------------------------- */
/* 5. Tarjeta de crédito en USD: pasarelas (PAYPAL *, APPLE.COM/BILL, ...)   */
/* ------------------------------------------------------------------------- */

function usdCard() {
  const rows = expand([
    [2, 'PAYPAL *SPOTIFY 4029357733 LU', 11.99],
    [3, 'AMAZON MKTP US*2H7KL SEATTLE WA', [34.5, 18.99, 72.1]],
    [4, 'APPLE.COM/BILL 866-712-7753 CA', 2.99],
    [5, 'GOOGLE *YouTube 650-253-0000 CA', 13.99],
    [6, 'UBER *EATS HELP.UBER.COM', [22.4, 31.15, 18.75]],
    [8, 'DLO*NETFLIX 442-5821 MX', 15.49],
    [9, 'SHELL SERVICENTRO ZONA 10', [45, 52.3, 48.9]],
    [10, 'PAGO RECIBIDO GRACIAS', [250, 300, 275], { credit: true }],
    [11, 'OPENAI *CHATGPT SUBSCR SAN FRANCISCO CA', 20],
    [13, 'APPLE.COM/BILL 866-712-7753 CA', 9.99],
    [15, 'WALMART SUPERCENTER ZONA 12', [87.4, 112.65, 94.2]],
    [17, 'UBER *TRIP HELP.UBER.COM', [11.2, 14.8, 9.5]],
    [21, 'GOOGLE *ADS3398 CA', [37.2, 52.9, 44.1]],
    [26, 'RESTAURANTE EL FOGON ZONA 14', [41.5, 36, 58.25]],
  ]);
  const lines = rows.map((r) => {
    const d = `${p2(r.d)}-${MES3[r.m - 1]}-${r.y}`;
    const amt = r.credit ? `$ ${enUS(r.amt)} CR` : `$ ${enUS(r.amt)}`;
    return `${d}   ${r.desc.padEnd(42)} ${amt.padStart(14)}`;
  });
  return [
    'TARJETA DE CREDITO VISA (ejemplo) - Moneda: USD Dólares',
    'FECHA          DESCRIPCION                                   MONTO',
    ...lines,
    'TOTAL COMPRAS DEL PERIODO   $ 1,234.56',
  ].join('\n');
}

const USD = {
  name: 'Tarjeta USD pasarelas 05-NOV-2026',
  text: usdCard(),
  expected: [
    { id: 'spotify', re: /SPOTIFY/, freq: 'mensual', amount: 11.99, currency: 'USD' },
    { id: 'apple-a', re: /APPLE\.COM\/BILL/, freq: 'mensual', amount: 2.99, currency: 'USD' },
    { id: 'apple-b', re: /APPLE\.COM\/BILL/, freq: 'mensual', amount: 9.99, currency: 'USD' },
    { id: 'youtube', re: /YOUTUBE/i, freq: 'mensual', amount: 13.99, currency: 'USD' },
    { id: 'netflix', re: /NETFLIX/, freq: 'mensual', amount: 15.49, currency: 'USD' },
    { id: 'chatgpt', re: /OPENAI/, freq: 'mensual', amount: 20, currency: 'USD' },
  ],
  neutral: [],
};

/* ------------------------------------------------------------------------- */
/* 6. Texto pegado desde PDF: espacios múltiples, descripciones partidas en  */
/*    varias líneas, montos solos en su línea, encabezados de página.        */
/* ------------------------------------------------------------------------- */

function pdfPaste() {
  const rows = expand([
    [3, 'SMART FIT GUATEMALA ZONA 10', 275],
    [5, 'DLO*NETFLIX.COM|GUATEMALA GT', 89],
    [7, 'SUPERMERCADO LA TORRE ZONA 11', [734.2, 612.9, 890.45]],
    [8, 'SPOTIFY P3F2A1B2C1|STOCKHOLM SE|', 59],
    [9, 'GASOLINERA SHELL CARRETERA A EL SALVADOR', [300, 280, 320]],
    [11, 'OPENAI *CHATGPT SUBSCR|SAN FRANCISCO CA|USD 20.00', 154.2],
    [12, 'TIGO INTERNET HOGAR FACTURA', 349],
    [14, 'RESTAURANTE EL FOGON ZONA 14', [187.5, 214, 198.5]],
    [16, 'PAGO RECIBIDO GRACIAS', [2000, 1800, 2200], { credit: true }],
    [19, 'CLOUDFLARE.COM|SAN FRANCISCO CA', 77.4],
    [22, 'COMPRA POS FARMACIA SAN RAFAEL', [132.75, 78.25, 156.4]],
  ]);
  const W = 110;
  const out = [];
  let page = 1;
  out.push('BANCO EJEMPLO                                                          Página 1 de 2');
  out.push('ESTADO DE CUENTA - TARJETA DE CRÉDITO VISA ****0000');
  out.push('Periodo:   01/09/2026   al   30/11/2026');
  out.push('Fecha      Fecha      Descripción                                              Monto');
  out.push('Trans.     Posteo                                                              (Q)');
  out.push('SALDO ANTERIOR                                                             2,430.15');
  rows.forEach((r, i) => {
    const d1 = `${p2(r.d)}/${p2(r.m)}/${r.y}`;
    const d2 = `${p2(Math.min(r.d + 1, 28))}/${p2(r.m)}/${r.y}`;
    const parts = r.desc.split('|');
    const amt = r.credit ? `${enUS(r.amt)} CR` : enUS(r.amt);
    if (parts.length === 1) {
      out.push(`${d1} ${d2} ${parts[0].padEnd(54)}${amt.padStart(14)}`);
    } else if (i % 2 === 0) {
      // Monto en la última línea de la descripción partida.
      out.push(`${d1} ${d2} ${parts[0]}`);
      parts.slice(1, -1).forEach((x) => out.push(x));
      out.push(`${parts[parts.length - 1]}`.padEnd(66) + amt.padStart(14));
    } else {
      // Monto solo en su propia línea, a la derecha.
      out.push(`${d1} ${d2} ${parts[0]}`);
      parts.slice(1).forEach((x) => out.push(x));
      out.push(amt.padStart(W));
    }
    if (i === Math.floor(rows.length / 2)) {
      page++;
      out.push('Subtotal página                                                          12,345.67');
      out.push(`BANCO EJEMPLO                                                          Página ${page} de 2`);
      out.push('Fecha      Fecha      Descripción                                              Monto');
    }
  });
  out.push('TOTAL COMPRAS Y CARGOS DEL PERIODO                                          9,876.54');
  return out.join('\n');
}

const PDF = {
  name: 'PDF pegado (espacios, líneas rotas)',
  text: pdfPaste(),
  expected: [
    { id: 'smartfit', re: /SMART FIT/, freq: 'mensual', amount: 275, currency: 'GTQ' },
    { id: 'netflix', re: /NETFLIX/, freq: 'mensual', amount: 89, currency: 'GTQ' },
    { id: 'spotify', re: /SPOTIFY/, freq: 'mensual', amount: 59, currency: 'GTQ' },
    { id: 'chatgpt', re: /OPENAI/, freq: 'mensual', amount: 20, currency: 'USD' },
    { id: 'tigo', re: /TIGO/, freq: 'mensual', amount: 349, currency: 'GTQ' },
    { id: 'cloudflare', re: /CLOUDFLARE/, freq: 'mensual', amount: 77.4, currency: 'GTQ' },
  ],
  neutral: [],
};

const FIXTURES = [GT, MX, CO, ES, USD, PDF];

/* ------------------------------------------------------------------------- */
/* Evaluación: recall / precisión de detectRecurring                         */
/* ------------------------------------------------------------------------- */

function evaluate(fx, textOverride) {
  const txs = parseStatement(textOverride ?? fx.text);
  const subs = detectRecurring(txs);
  const used = new Set();
  const found = [];
  const missing = [];
  const wrong = []; // detectado pero con frecuencia, monto o moneda equivocados
  for (const e of fx.expected) {
    const s = subs.find(
      (x) =>
        !used.has(x) &&
        x.occurrences.some((o) => e.re.test(o.description)) &&
        (e.amount == null || Math.abs(x.amount - e.amount) < 0.01 || x.currency !== e.currency),
    ) || subs.find((x) => !used.has(x) && x.occurrences.some((o) => e.re.test(o.description)));
    if (!s) {
      missing.push(e.id);
      continue;
    }
    used.add(s);
    found.push(e.id);
    const bad = [];
    if (e.freq && s.frequency !== e.freq) bad.push(`frecuencia ${s.frequency}`);
    if (e.amount != null && Math.abs(s.amount - e.amount) > 0.01) bad.push(`monto ${s.amount}`);
    if (e.currency && s.currency !== e.currency) bad.push(`moneda ${s.currency}`);
    if (e.alert && !s.alerts.some((a) => a.type === e.alert)) bad.push(`sin alerta ${e.alert}`);
    if (bad.length) wrong.push(`${e.id}: ${bad.join(', ')}`);
  }
  const extras = subs.filter((s) => !used.has(s));
  const falsePos = extras.filter((s) => !(fx.neutral || []).some((re) => s.occurrences.some((o) => re.test(o.description))));
  const tp = found.length;
  const recall = fx.expected.length ? tp / fx.expected.length : 1;
  const precision = tp + falsePos.length ? tp / (tp + falsePos.length) : 1;
  return { txs, subs, found, missing, wrong, falsePos, recall, precision };
}

const pct = (x) => `${Math.round(x * 100)}%`;
const report = FIXTURES.map((fx) => ({ fx, r: evaluate(fx) }));
console.log('\nFormato                                   txs  recall  precisión  faltan / sobran');
for (const { fx, r } of report) {
  console.log(
    `${fx.name.padEnd(40)} ${String(r.txs.length).padStart(4)}  ${pct(r.recall).padStart(6)}  ${pct(r.precision).padStart(9)}  ` +
      `${r.missing.join(',') || '-'} / ${r.falsePos.map((s) => s.name).join(',') || '-'}` +
      `${r.wrong.length ? `  [atributos: ${r.wrong.join('; ')}]` : ''}`,
  );
}

/* ------------------------------------------------------------------------- */
/* Pruebas                                                                   */
/* ------------------------------------------------------------------------- */

describe('formatos de estado de cuenta: recall y precisión', () => {
  for (const { fx, r } of report) {
    test(`${fx.name}: detecta todas las suscripciones conocidas`, () => {
      assert.deepEqual(r.missing, [], `faltan: ${r.missing.join(', ')}`);
    });
    test(`${fx.name}: no marca compras normales como suscripción`, () => {
      assert.deepEqual(
        r.falsePos.map((s) => `${s.name} ${s.amount} ${s.currency} ${s.frequency}`),
        [],
      );
    });
    test(`${fx.name}: frecuencia, monto, moneda y alertas correctos`, () => {
      assert.deepEqual(r.wrong, []);
    });
  }
});

describe('parseStatement por formato', () => {
  test('Guatemala: más reciente primero, celdas vacías y abonos sin la palabra abono', () => {
    const txs = parseStatement(GT.text);
    assert.equal(txs.some((t) => /NOMINA|RECIBIDA/.test(t.description)), false);
    const n = txs.filter((t) => /NETFLIX/.test(t.description));
    assert.deepEqual(n.map((t) => t.date), ['2026-09-03', '2026-10-03', '2026-11-03']);
    assert.ok(txs.every((t) => t.currency === 'GTQ'));
    // Ningún saldo se cuela como cargo.
    assert.ok(txs.every((t) => t.amount < 5000));
  });

  test('México: "$" de un estado en pesos es MXN y las fechas 05/NOV/2026 se leen', () => {
    const txs = parseStatement(MX.text);
    assert.ok(txs.length >= 40);
    assert.ok(txs.every((t) => t.currency === 'MXN'), 'todas MXN');
    const wal = txs.find((t) => /WALMART/.test(t.description));
    assert.equal(wal.date, '2026-09-10');
    assert.equal(wal.amount, 1254.3);
  });

  test('Colombia: 1.234.567,89, fechas YYYY/MM/DD y moneda COP por encabezado', () => {
    const txs = parseStatement(CO.text);
    assert.ok(txs.every((t) => t.currency === 'COP'));
    const ex = txs.find((t) => /EXITO/.test(t.description));
    assert.equal(ex.amount, 187450);
    assert.equal(ex.date, '2026-09-03');
    assert.equal(txs.some((t) => /NOMINA/.test(t.description)), false);
    // Nunca devuelve el saldo (millones) como cargo.
    assert.ok(txs.every((t) => t.amount < 1000000));
  });

  test('Colombia sin encabezado: igual detecta las suscripciones (moneda por defecto)', () => {
    const r = evaluate({ ...CO, expected: CO.expected.map((e) => ({ ...e, currency: undefined })) }, coText({ withHeader: false }));
    assert.deepEqual(r.missing, []);
    assert.deepEqual(r.falsePos.filter((s) => !CO.neutral.some((re) => s.occurrences.some((o) => re.test(o.description)))), []);
  });

  test('España: coma decimal, doble fecha y moneda EUR por encabezado', () => {
    const txs = parseStatement(ES.text);
    assert.ok(txs.every((t) => t.currency === 'EUR'));
    const net = txs.filter((t) => /NETFLIX/.test(t.description));
    assert.equal(net.length, 3);
    assert.equal(net[0].amount, 12.99);
    assert.equal(txs.some((t) => /NOMINA/.test(t.description)), false);
  });

  test('España: importes con "EUR" o "€" por fila sin encabezado de divisa', () => {
    const txt = [
      'Fecha;Concepto;Importe',
      '05/09/2026;RECIBO NETFLIX;-12,99 EUR',
      '05/10/2026;RECIBO NETFLIX;-12,99 EUR',
      '05/11/2026;RECIBO NETFLIX;-12,99 €',
      '07/11/2026;COMPRA MERCADONA;-45,20 €',
    ].join('\n');
    const txs = parseStatement(txt);
    assert.equal(txs.length, 4);
    assert.ok(txs.every((t) => t.currency === 'EUR'));
    assert.equal(detectRecurring(txs)[0].frequency, 'mensual');
  });

  test('Tarjeta USD: "$" sin otra pista es USD y el pago recibido (CR) no es cargo', () => {
    const txs = parseStatement(USD.text);
    assert.ok(txs.every((t) => t.currency === 'USD'));
    assert.equal(txs.some((t) => /PAGO RECIBIDO/.test(t.description)), false);
    // El total del periodo no se interpreta como movimiento.
    assert.equal(txs.some((t) => /TOTAL/.test(t.description)), false);
  });

  test('PDF: une descripciones partidas y montos en la línea siguiente', () => {
    const txs = parseStatement(PDF.text);
    const net = txs.filter((t) => /NETFLIX/.test(t.description));
    assert.equal(net.length, 3, 'Netflix partido en dos líneas');
    assert.equal(net[0].amount, 89);
    const sp = txs.filter((t) => /SPOTIFY/.test(t.description));
    assert.equal(sp.length, 3, 'Spotify con monto solo en su línea');
    // Los encabezados de página, subtotales, saldo anterior y el periodo no son movimientos.
    assert.equal(txs.some((t) => /SUBTOTAL|SALDO|PERIODO|TOTAL COMPRAS|BANCO EJEMPLO/i.test(t.description)), false);
    assert.equal(txs.some((t) => /PAGO RECIBIDO/.test(t.description)), false);
  });

  test('PDF: el monto en USD de OpenAI se conserva con su moneda', () => {
    const txs = parseStatement(PDF.text);
    const o = txs.filter((t) => /OPENAI/.test(t.description));
    assert.equal(o.length, 3);
    assert.ok(o.every((t) => t.currency === 'USD' && t.amount === 20));
  });
});

describe('casos límite del parseo y la detección', () => {
  test('montos sin decimales con saldo (COP, CLP): el monto es la primera columna, no el saldo', () => {
    const txt = [
      'Valores en COP',
      '2026/09/02   NETFLIX.COM BOGOTA      -38.900      1.000.000',
      '2026/09/03   COMPRA EXITO             -87.450        912.550',
      '2026/10/02   NETFLIX.COM BOGOTA      -38.900        850.000',
      '2026/10/09   COMPRA EXITO             -97.450        752.550',
      '2026/11/02   NETFLIX.COM BOGOTA      -38.900        700.000',
    ].join('\n');
    const txs = parseStatement(txt);
    assert.equal(txs.length, 5);
    assert.deepEqual(txs.map((t) => t.amount), [38900, 87450, 38900, 97450, 38900]);
    assert.ok(txs.every((t) => t.currency === 'COP'));
    // También con el estado en orden inverso (lo más reciente primero).
    const inv = parseStatement(txt.split('\n').reverse().join('\n'));
    assert.deepEqual(inv.map((t) => t.amount), [38900, 87450, 38900, 97450, 38900]);
  });

  test('"$" suelto con encabezado en pesos es peso; sin pista sigue siendo USD', () => {
    const filas = ['2026/09/02;NETFLIX;$38.900,00', '2026/10/02;NETFLIX;$38.900,00', '2026/11/02;NETFLIX;$38.900,00'];
    assert.ok(parseStatement(`Bancolombia - pesos colombianos\n${filas.join('\n')}`).every((t) => t.currency === 'COP'));
    assert.ok(parseStatement(filas.join('\n')).every((t) => t.currency === 'USD'));
    // Un encabezado con dos monedas no adivina nada.
    assert.ok(parseStatement(`Cuenta en GTQ y USD\n${filas.join('\n')}`).every((t) => t.currency === 'USD'));
  });

  test('una moneda explícita en la fila gana sobre el encabezado', () => {
    const txs = parseStatement(['Moneda: MXN', '05/09/2026 OPENAI CHATGPT USD 20.00', '05/10/2026 OPENAI CHATGPT USD 20.00', '07/10/2026 TIENDA 150.00'].join('\n'));
    assert.deepEqual(txs.map((t) => t.currency), ['USD', 'USD', 'MXN']);
  });

  test('fecha con texto pegado no se confunde con una celda de fecha (YYYY/MM/DD + descripción)', () => {
    const txs = parseStatement('2026/09/02   NETFLIX.COM    -38.900,00\n2026/10/02   NETFLIX.COM    -38.900,00');
    assert.equal(txs.length, 2);
    assert.equal(txs[0].amount, 38900);
  });

  test('líneas gigantes o basura no cuelgan el análisis', () => {
    const t0 = Date.now();
    parseStatement(`05/09/2026 NETFLIX${' '.repeat(150000)}89.00`);
    parseStatement(`05/09/2026 ${'1,'.repeat(100000)}`);
    parseStatement(`05/09/2026 NETFLIX ${'- '.repeat(100000)}`);
    assert.ok(Date.now() - t0 < 2000);
  });

  test('un comercio con cientos de cobros no cuelga la detección', () => {
    const t = [];
    for (let i = 0; i < 3000; i++) {
      t.push({ date: `2026-${p2(1 + (i % 12))}-${p2(1 + (i % 28))}`, description: 'NETFLIX', amount: 89, currency: 'GTQ' });
    }
    const t0 = Date.now();
    detectRecurring(t);
    assert.ok(Date.now() - t0 < 3000);
  });

  test('separador | (barra vertical) pegado del portal', () => {
    const txt = [
      'Fecha | Descripción | Débito | Crédito | Saldo',
      '03/09/2026 | DLO*NETFLIX.COM GUATEMALA | 89.00 | | 5,000.00',
      '03/10/2026 | DLO*NETFLIX.COM GUATEMALA | 89.00 | | 4,500.00',
      '03/11/2026 | DLO*NETFLIX.COM GUATEMALA | 89.00 | | 4,000.00',
      '05/11/2026 | DEPOSITO PLANILLA | | 7,500.00 | 11,500.00',
    ].join('\n');
    const txs = parseStatement(txt);
    assert.equal(txs.length, 3);
    assert.equal(detectRecurring(txs)[0].amount, 89);
  });

  test('columnas Débito / Crédito / Saldo en texto con espacios: usa la variación del saldo', () => {
    const txt = [
      '01/09/2026   TRANSF ACH RECIBIDA JORGE RAMIREZ     400.00     5,400.00',
      '03/09/2026   DLO*NETFLIX.COM GUATEMALA              89.00     5,311.00',
      '03/10/2026   DLO*NETFLIX.COM GUATEMALA              89.00     5,222.00',
      '03/11/2026   DLO*NETFLIX.COM GUATEMALA              89.00     5,133.00',
    ].join('\n');
    const txs = parseStatement(txt);
    assert.equal(txs.some((t) => /RAMIREZ/.test(t.description)), false, 'abono sin palabra clave');
    assert.equal(txs.length, 3);
  });

  test('retiros de cajero, transferencias y pagos de tarjeta no son suscripciones', () => {
    const t = [];
    for (const m of ['09', '10', '11']) {
      t.push({ date: `2026-${m}-05`, description: 'RETIRADA CAJERO ATM', amount: 60, currency: 'EUR' });
      t.push({ date: `2026-${m}-10`, description: 'SPEI ENVIADO RENTA DEPARTAMENTO', amount: 6500, currency: 'MXN' });
      t.push({ date: `2026-${m}-18`, description: 'PAGO TARJETA DE CREDITO BBVA', amount: 3000, currency: 'MXN' });
      t.push({ date: `2026-${m}-20`, description: 'TRANSF ACH ENVIADA MARIA LOPEZ', amount: 500, currency: 'GTQ' });
    }
    assert.deepEqual(detectRecurring(t), []);
  });

  test('compras repetidas del mismo monto cada ~2 semanas no son una suscripción mensual', () => {
    const days = ['2026-09-02', '2026-09-14', '2026-09-29', '2026-10-11', '2026-10-26', '2026-11-08', '2026-11-22'];
    const t = days.map((date) => ({ date, description: 'PARQUEO CENTRO COMERCIAL', amount: 25, currency: 'GTQ' }));
    assert.deepEqual(detectRecurring(t), []);
  });

  test('una suscripción real sigue detectándose aunque el comercio tenga otras compras sueltas', () => {
    const t = [
      { date: '2026-09-05', description: 'SPOTIFY', amount: 59, currency: 'GTQ' },
      { date: '2026-10-05', description: 'SPOTIFY', amount: 59, currency: 'GTQ' },
      { date: '2026-11-05', description: 'SPOTIFY', amount: 59, currency: 'GTQ' },
      { date: '2026-10-20', description: 'SPOTIFY MERCH', amount: 300, currency: 'GTQ' },
    ];
    assert.equal(detectRecurring(t).filter((s) => s.merchantKey === 'spotify').length >= 1, true);
  });

  test('normalizeMerchant: pasarelas del estado en USD', () => {
    assert.equal(normalizeMerchant('PAYPAL *SPOTIFY 4029357733 LU'), 'SPOTIFY');
    assert.equal(normalizeMerchant('GOOGLE *YouTube 650-253-0000 CA'), 'YOUTUBE');
    assert.equal(normalizeMerchant('DLO*NETFLIX 442-5821 MX'), 'NETFLIX');
    assert.equal(normalizeMerchant('OPENAI *CHATGPT SUBSCR SAN FRANCISCO CA'), 'OPENAI CHATGPT SUBSCR');
  });

  test('entradas hostiles: HTML y scripts en la descripción se conservan como texto', () => {
    const csv = [
      'Fecha,Descripción,Monto',
      '05/09/2026,<img src=x onerror=alert(1)> TIENDA,50.00',
      '05/10/2026,<img src=x onerror=alert(1)> TIENDA,50.00',
      '05/11/2026,<img src=x onerror=alert(1)> TIENDA,50.00',
    ].join('\n');
    const subs = detectRecurring(parseStatement(csv));
    assert.equal(subs.length, 1);
    assert.ok(subs[0].occurrences[0].description.includes('<img'));
  });
});
