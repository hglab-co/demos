import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseStatement,
  detectRecurring,
  summarize,
  buildIcs,
  cancelLetter,
  normalizeMerchant,
  MERCHANTS,
  SAMPLE_STATEMENT,
} from '../public/engine.js';

const tx = (date, description, amount, currency = 'GTQ') => ({ date, description, amount, currency });

describe('parseStatement', () => {
  test('CSV con coma, encabezado y montos entre comillas', () => {
    const csv = [
      'Fecha,Descripción,Monto,Moneda',
      '05/09/2026,NETFLIX.COM,89.00,GTQ',
      '10/09/2026,"FARMACIA, ZONA 11","1,234.50",GTQ',
      '11/09/2026,OPENAI CHATGPT,20.00,USD',
    ].join('\n');
    const r = parseStatement(csv);
    assert.equal(r.length, 3);
    assert.deepEqual(r[0], { date: '2026-09-05', description: 'NETFLIX.COM', amount: 89, currency: 'GTQ' });
    assert.equal(r[1].amount, 1234.5);
    assert.equal(r[1].description, 'FARMACIA, ZONA 11');
    assert.equal(r[2].currency, 'USD');
  });

  test('punto y coma con coma decimal y punto de miles', () => {
    const csv = [
      'Fecha;Concepto;Importe;Divisa',
      '05-09-2026;SPOTIFY;79,00;GTQ',
      '06-09-2026;SUPERMERCADO;1.234,50;GTQ',
      '07-09-2026;CLAUDE.AI;20,00;USD',
    ].join('\n');
    const r = parseStatement(csv);
    assert.equal(r.length, 3);
    assert.equal(r[0].amount, 79);
    assert.equal(r[1].amount, 1234.5);
    assert.equal(r[2].currency, 'USD');
    assert.equal(r[2].date, '2026-09-07');
  });

  test('texto pegado con espacios, símbolos de moneda y fechas variadas', () => {
    const text = [
      'ESTADO DE CUENTA ENERO',
      '05/01/2026   NETFLIX.COM 8005   Q 79.00',
      '2026-01-08 SPOTIFY P3F2A1 USD 11.99',
      '12 ene 2026 COMPRA POS SUPER CENTRAL Q1,234.50',
      '15-01-2026 UBER TRIP $20',
      'Total del periodo 1,500.00',
    ].join('\n');
    const r = parseStatement(text);
    assert.equal(r.length, 4);
    assert.equal(r[0].date, '2026-01-05');
    assert.equal(r[0].amount, 79);
    assert.equal(r[0].currency, 'GTQ');
    assert.match(r[0].description, /NETFLIX\.COM 8005/);
    assert.equal(r[1].currency, 'USD');
    assert.equal(r[1].amount, 11.99);
    assert.equal(r[2].date, '2026-01-12');
    assert.equal(r[2].amount, 1234.5);
    assert.equal(r[3].amount, 20);
    assert.equal(r[3].currency, 'USD');
  });

  test('columnas débito/crédito: ignora abonos', () => {
    const csv = [
      'Fecha,Descripción,Débito,Crédito,Saldo',
      '05/09/2026,NETFLIX.COM,89.00,,5000.00',
      '10/09/2026,DEPOSITO PLANILLA,,7500.00,12500.00',
      '11/09/2026,SPOTIFY,79.00,,12421.00',
    ].join('\n');
    const r = parseStatement(csv);
    assert.equal(r.length, 2);
    assert.deepEqual(r.map((x) => x.amount), [89, 79]);
  });

  test('columna única con signo: los negativos son cargos y se ignoran los positivos', () => {
    const csv = ['Fecha,Descripción,Monto', '05/09/2026,NETFLIX.COM,-89.00', '06/09/2026,NETFLIX.COM,-89.00', '07/09/2026,TRANSFERENCIA,500.00'].join('\n');
    const r = parseStatement(csv);
    assert.equal(r.length, 2);
    assert.ok(r.every((x) => x.amount === 89));
  });

  test('tabuladores (copiar y pegar desde tabla del banco)', () => {
    const text = '05/09/2026\tNETFLIX.COM\t89.00\n06/09/2026\tSPOTIFY\t79.00\n';
    const r = parseStatement(text);
    assert.equal(r.length, 2);
    assert.equal(r[1].description, 'SPOTIFY');
  });

  test('entrada vacía o sin fechas devuelve []', () => {
    assert.deepEqual(parseStatement(''), []);
    assert.deepEqual(parseStatement('hola mundo\nsin datos'), []);
  });
});

describe('normalizeMerchant y diccionario', () => {
  test('quita pasarelas, referencias y ciudades', () => {
    assert.equal(normalizeMerchant('PAYPAL *SPOTIFY P3F2A1B2C1 STOCKHOLM SE'), 'SPOTIFY');
    assert.equal(normalizeMerchant('COMPRA POS TIENDA LA BENDICION ZONA 10 GUATEMALA GT'), 'TIENDA LA BENDICION');
    assert.equal(normalizeMerchant('SQ *CAFÉ EL PUNTO 12345 CIUDAD DE GUATEMALA'), 'CAFE EL PUNTO');
    assert.equal(normalizeMerchant('DLO*NETFLIX.COM GUATEMALA'), 'NETFLIX');
  });

  test('MERCHANTS tiene ~80 comercios y ~30 con cancelación válida', () => {
    assert.ok(MERCHANTS.length >= 75, `solo ${MERCHANTS.length}`);
    const keys = new Set(MERCHANTS.map((m) => m.key));
    assert.equal(keys.size, MERCHANTS.length, 'keys duplicadas');
    const withCancel = MERCHANTS.filter((m) => m.cancel);
    assert.ok(withCancel.length >= 28);
    for (const m of MERCHANTS) {
      assert.ok(m.name && m.category && m.patterns, m.key);
    }
    for (const m of withCancel) {
      assert.match(m.cancel.url, /^https:\/\//, m.key);
      assert.ok(m.cancel.steps.length >= 3 && m.cancel.steps.length <= 5, `${m.key}: ${m.cancel.steps.length} pasos`);
      assert.ok(['fácil', 'media', 'difícil'].includes(m.cancel.difficulty), m.key);
    }
  });
});

describe('detectRecurring sobre SAMPLE_STATEMENT', () => {
  const txs = parseStatement(SAMPLE_STATEMENT);
  const subs = detectRecurring(txs);
  const byKey = (k) => subs.filter((s) => s.merchantKey === k);

  test('el ejemplo tiene fechas dentro de sep-nov 2026 y ~115 líneas (60 base + gastos hormiga)', () => {
    assert.ok(txs.length >= 55 && txs.length <= 130, `tx: ${txs.length}`);
    assert.ok(txs.every((t) => t.date >= '2026-09-01' && t.date <= '2026-11-30'));
    assert.ok(txs.some((t) => t.currency === 'USD') && txs.some((t) => t.currency === 'GTQ'));
  });

  test('encuentra al menos 8 de los 9 recurrentes', () => {
    const esperados = ['netflix', 'spotify', 'chatgpt', 'claude', 'canva', 'smart-fit', 'google-one', 'apple-icloud', 'amazon-prime'];
    const hallados = esperados.filter((k) => byKey(k).length > 0);
    assert.ok(hallados.length >= 8, `solo ${hallados.join(', ')}`);
    assert.equal(hallados.length, 9);
  });

  test('no marca compras normales como suscripciones', () => {
    const ruido = subs.filter((s) => s.category === 'Otro');
    assert.deepEqual(ruido.map((s) => s.name), []);
  });

  test('detecta el duplicado de Netflix (dos cuentas)', () => {
    const nf = byKey('netflix');
    assert.equal(nf.length, 2);
    assert.notEqual(nf[0].id, nf[1].id);
    for (const s of nf) assert.ok(s.alerts.some((a) => a.type === 'duplicado'));
    assert.ok(nf.every((s) => s.frequency === 'mensual' && s.occurrences.length === 3 && s.currency === 'GTQ'));
  });

  test('detecta el aumento de Spotify con el mensaje del contrato', () => {
    const sp = byKey('spotify')[0];
    const a = sp.alerts.find((x) => x.type === 'aumento');
    assert.ok(a);
    assert.equal(a.message, 'Subió de Q79.00 a Q89.00 (+12.7%)');
    assert.equal(sp.amount, 89);
    assert.equal(sp.confidence, 'alta');
  });

  test('detecta la prueba de Canva (USD 1.00 y luego cobro completo)', () => {
    const c = byKey('canva')[0];
    assert.ok(c.alerts.some((x) => x.type === 'prueba'));
    assert.equal(c.amount, 15);
    assert.equal(c.frequency, 'mensual');
    assert.equal(c.occurrences.length, 2);
    assert.ok(!c.alerts.some((x) => x.type === 'aumento'), 'la prueba no es un aumento');
  });

  test('Amazon Prime: un solo cargo detectado por diccionario, anual, confianza baja o media', () => {
    const p = byKey('amazon-prime')[0];
    assert.equal(p.frequency, 'anual');
    assert.equal(p.occurrences.length, 1);
    assert.ok(['baja', 'media'].includes(p.confidence));
    assert.equal(p.nextDate, '2027-09-15');
    assert.equal(p.annualCost, 139);
    assert.equal(p.monthlyCost, 11.58);
  });

  test('iCloud de USD 0.99 constante no se confunde con una prueba', () => {
    const i = byKey('apple-icloud')[0];
    assert.equal(i.alerts.length, 0);
    assert.equal(i.confidence, 'alta');
  });

  test('forma de cada Subscription y orden por costo anual', () => {
    const cats = ['IA', 'Streaming', 'Música', 'Software', 'Nube', 'Gimnasio', 'Telefonía', 'Noticias', 'Juegos', 'Otro'];
    for (const s of subs) {
      assert.ok(s.id && s.name && s.merchantKey);
      assert.ok(cats.includes(s.category), s.category);
      assert.ok(['semanal', 'mensual', 'trimestral', 'anual'].includes(s.frequency));
      assert.match(s.lastDate, /^\d{4}-\d{2}-\d{2}$/);
      assert.match(s.nextDate, /^\d{4}-\d{2}-\d{2}$/);
      assert.ok(['alta', 'media', 'baja'].includes(s.confidence));
      assert.ok(Array.isArray(s.occurrences) && s.occurrences.length >= 1);
      assert.ok(Array.isArray(s.alerts));
      assert.ok(s.cancel === null || (s.cancel.url && Array.isArray(s.cancel.steps) && s.cancel.difficulty));
    }
    assert.equal(new Set(subs.map((s) => s.id)).size, subs.length, 'ids únicos');
    assert.equal(byKey('smart-fit')[0].cancel.difficulty, 'difícil');
    assert.equal(byKey('netflix')[0].cancel.url, 'https://www.netflix.com/cancelplan');
    const usd = (s) => s.annualCost / ({ GTQ: 7.7, USD: 1 }[s.currency]);
    for (let i = 1; i < subs.length; i++) assert.ok(usd(subs[i - 1]) >= usd(subs[i]) - 1e-9);
  });

  test('nextDate = lastDate + periodo', () => {
    const s = byKey('chatgpt')[0];
    assert.equal(s.lastDate, '2026-11-11');
    assert.equal(s.nextDate, '2026-12-11');
    assert.equal(s.monthlyCost, 20);
    assert.equal(s.annualCost, 240);
  });
});

describe('detección: reglas sueltas', () => {
  test('frecuencias semanal, trimestral y anual con costos normalizados', () => {
    const subs = detectRecurring([
      tx('2026-10-05', 'GIMNASIO DEL BARRIO PASE', 40),
      tx('2026-10-12', 'GIMNASIO DEL BARRIO PASE', 40),
      tx('2026-10-19', 'GIMNASIO DEL BARRIO PASE', 40),
      tx('2026-10-26', 'GIMNASIO DEL BARRIO PASE', 40),
      tx('2026-01-10', 'SEGURO VIDA TRIMESTRAL', 300),
      tx('2026-04-10', 'SEGURO VIDA TRIMESTRAL', 300),
      tx('2026-07-10', 'SEGURO VIDA TRIMESTRAL', 300),
      tx('2026-10-10', 'SEGURO VIDA TRIMESTRAL', 300),
    ]);
    const sem = subs.find((s) => s.frequency === 'semanal');
    const tri = subs.find((s) => s.frequency === 'trimestral');
    assert.ok(sem && tri);
    assert.equal(sem.annualCost, 2080);
    assert.equal(sem.monthlyCost, 173.33);
    assert.equal(sem.nextDate, '2026-11-02');
    assert.equal(tri.annualCost, 1200);
    assert.equal(tri.monthlyCost, 100);
    assert.equal(tri.nextDate, '2027-01-10');
  });

  test('anual próximo: renueva en <= 45 días respecto a la fecha más reciente', () => {
    const subs = detectRecurring([
      tx('2025-12-20', 'ADOBE SYSTEMS CREATIVE CLOUD', 600, 'USD'),
      tx('2026-12-20', 'ADOBE SYSTEMS CREATIVE CLOUD', 600, 'USD'),
      tx('2027-01-31', 'SUPERMERCADO', 100),
    ]);
    assert.equal(subs.length, 1);
    const a = subs[0];
    assert.equal(a.frequency, 'anual');
    assert.equal(a.confidence, 'alta'); // 2 ocurrencias + diccionario
    assert.equal(a.nextDate, '2027-12-20');
    assert.ok(!a.alerts.some((x) => x.type === 'anual-proximo'), 'faltan casi 11 meses');

    const near = detectRecurring([
      tx('2024-12-20', 'MICROSOFT 365 FAMILY', 99.99, 'USD'),
      tx('2025-12-20', 'MICROSOFT 365 FAMILY', 99.99, 'USD'),
      tx('2026-12-03', 'COMPRA CUALQUIERA', 50),
    ]);
    // lastDate 2025-12-20 -> nextDate 2026-12-20; referencia 2026-12-03 -> 17 días
    const m = near.find((s) => s.merchantKey === 'microsoft-365');
    assert.ok(m);
    const alert = m.alerts.find((x) => x.type === 'anual-proximo');
    assert.ok(alert, JSON.stringify(m.alerts));
    assert.match(alert.message, /17 días/);
  });

  test('prueba: primer cargo 0 o pequeño y luego cargo completo', () => {
    const subs = detectRecurring([
      tx('2026-09-01', 'CAPCUT PRO', 0.5, 'USD'),
      tx('2026-10-01', 'CAPCUT PRO', 9.99, 'USD'),
    ]);
    assert.equal(subs.length, 1);
    assert.ok(subs[0].alerts.some((a) => a.type === 'prueba'));
    assert.equal(subs[0].confidence, 'media');
  });

  test('prueba: cargo de verificación reciente de un servicio conocido', () => {
    const subs = detectRecurring([tx('2026-11-20', 'GOOGLE *CURSOR AI', 1.0, 'USD'), tx('2026-11-30', 'SUPER', 50)]);
    const s = subs.find((x) => x.merchantKey === 'cursor');
    assert.ok(s);
    assert.ok(s.alerts.some((a) => a.type === 'prueba'));
    assert.equal(s.confidence, 'baja');
  });

  test('un solo cargo de un comercio desconocido no es suscripción', () => {
    assert.deepEqual(detectRecurring([tx('2026-11-20', 'FERRETERIA LA UNION', 164.8)]), []);
  });

  test('dos cargos de comercio desconocido solo cuentan si el monto es casi igual', () => {
    const igual = detectRecurring([tx('2026-10-01', 'CLUB SOCIAL LAS PALMAS', 150), tx('2026-10-31', 'CLUB SOCIAL LAS PALMAS', 150)]);
    assert.equal(igual.length, 1);
    assert.equal(igual[0].confidence, 'media');
    const distinto = detectRecurring([tx('2026-10-01', 'CLUB SOCIAL LAS PALMAS', 150), tx('2026-10-31', 'CLUB SOCIAL LAS PALMAS', 200)]);
    assert.equal(distinto.length, 0);
  });

  test('aumento menor o igual a 3% no genera alerta', () => {
    const subs = detectRecurring([
      tx('2026-09-05', 'SPOTIFY', 100),
      tx('2026-10-05', 'SPOTIFY', 100),
      tx('2026-11-05', 'SPOTIFY', 102),
    ]);
    assert.equal(subs[0].alerts.filter((a) => a.type === 'aumento').length, 0);
  });

  test('montos que cambian más de 25% rompen la serie', () => {
    const subs = detectRecurring([tx('2026-09-05', 'SPOTIFY', 50), tx('2026-10-05', 'SPOTIFY', 100)]);
    // no hay serie; queda un cargo único del diccionario
    assert.equal(subs.length, 1);
    assert.equal(subs[0].occurrences.length, 1);
    assert.equal(subs[0].confidence, 'baja');
  });
});

describe('summarize', () => {
  const subs = detectRecurring(parseStatement(SAMPLE_STATEMENT));
  test('totales por moneda y ahorro por decisiones', () => {
    const s0 = summarize(subs);
    assert.equal(s0.count, subs.length);
    assert.equal(s0.monthlyByCurrency.GTQ, 542);
    assert.equal(s0.annualByCurrency.GTQ, 6504);
    assert.deepEqual(s0.savingsAnnualByCurrency, {});
    const ids = subs.filter((s) => s.merchantKey === 'netflix').map((s) => s.id);
    const s1 = summarize(subs, { [ids[0]]: 'podar', [ids[1]]: 'dudar', chatgpt: 'podar', claude: 'conservar' });
    assert.equal(s1.savingsAnnualByCurrency.GTQ, 89 * 12);
    assert.equal(s1.savingsAnnualByCurrency.USD, 240);
  });
});

describe('buildIcs', () => {
  const subs = detectRecurring(parseStatement(SAMPLE_STATEMENT));
  const ics = buildIcs(subs);

  test('estructura RFC 5545 con CRLF', () => {
    assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n'));
    assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
    assert.ok(!/(^|[^\r])\n/.test(ics), 'hay saltos LF sin CR');
    assert.match(ics, /\r\nVERSION:2\.0\r\n/);
    assert.match(ics, /\r\nPRODID:/);
    assert.equal((ics.match(/BEGIN:VEVENT/g) || []).length, subs.length);
    assert.equal((ics.match(/END:VEVENT/g) || []).length, subs.length);
    assert.equal((ics.match(/BEGIN:VALARM/g) || []).length, subs.length);
    assert.equal((ics.match(/END:VALARM/g) || []).length, subs.length);
  });

  test('UID únicos, DTSTART de día completo y alarma -P3D', () => {
    const uids = [...ics.matchAll(/^UID:(.+)$/gm)].map((m) => m[1].trim());
    assert.equal(uids.length, subs.length);
    assert.equal(new Set(uids).size, uids.length);
    const starts = [...ics.matchAll(/^DTSTART;VALUE=DATE:(\d{8})\r?$/gm)].map((m) => m[1]);
    assert.equal(starts.length, subs.length);
    assert.deepEqual(starts.sort(), subs.map((s) => s.nextDate.replace(/-/g, '')).sort());
    assert.equal((ics.match(/^TRIGGER:-P3D\r?$/gm) || []).length, subs.length);
    assert.equal((ics.match(/^DTSTAMP:\d{8}T\d{6}Z\r?$/gm) || []).length, subs.length);
  });

  test('ninguna línea supera 75 octetos y el plegado conserva el texto', () => {
    const enc = new TextEncoder();
    for (const line of ics.split('\r\n')) assert.ok(enc.encode(line).length <= 75, line);
    const unfolded = ics.replace(/\r\n /g, '');
    assert.match(unfolded, /SUMMARY:Renovación de Netflix: Q89\.00/);
    assert.match(unfolded, /Subió de Q79\.00 a Q89\.00/);
  });

  test('escapa comas y punto y coma en el texto', () => {
    const out = buildIcs([
      { id: 'x', name: 'Mi, servicio; raro', amount: 10, currency: 'USD', frequency: 'mensual', nextDate: '2026-12-31', alerts: [], cancel: null },
    ]);
    assert.match(out, /SUMMARY:Renovación de Mi\\, servicio\\; raro: USD 10\.00/);
  });

  test('sin suscripciones sigue siendo un VCALENDAR válido', () => {
    const empty = buildIcs([]);
    assert.ok(empty.startsWith('BEGIN:VCALENDAR\r\n') && empty.endsWith('END:VCALENDAR\r\n'));
    assert.ok(!empty.includes('VEVENT'));
  });
});

describe('cancelLetter', () => {
  const subs = detectRecurring(parseStatement(SAMPLE_STATEMENT));
  const user = { name: 'María López', country: 'Guatemala', email: 'maria@example.com' };

  test('incluye el nombre del servicio, los datos del usuario y la fecha de hoy', () => {
    const spotify = subs.find((s) => s.merchantKey === 'spotify');
    const letter = cancelLetter(spotify, user);
    assert.match(letter, /Spotify/);
    assert.match(letter, /María López/);
    assert.match(letter, /maria@example\.com/);
    assert.match(letter, /cancelación inmediata/);
    assert.match(letter, /ningún cobro adicional/);
    assert.match(letter, /SPOTIFY P3F2A1B2C1/);
    const now = new Date();
    assert.match(letter, new RegExp(`${now.getDate()} de [a-z]+ de ${now.getFullYear()}`));
    assert.match(letter, /Q89\.00/);
  });

  test('menciona reclamo y reembolso cuando hay aumento o prueba', () => {
    const spotify = subs.find((s) => s.merchantKey === 'spotify');
    const canva = subs.find((s) => s.merchantKey === 'canva');
    const netflix = subs.find((s) => s.merchantKey === 'netflix');
    const l1 = cancelLetter(spotify, user);
    assert.match(l1, /Reclamo por aumento/);
    assert.match(l1, /reembolso/);
    assert.match(l1, /Subió de Q79\.00 a Q89\.00/);
    const l2 = cancelLetter(canva, user);
    assert.match(l2, /Canva/);
    assert.match(l2, /prueba/);
    assert.match(l2, /reembolso/);
    const l3 = cancelLetter(netflix, user);
    assert.ok(!/Reclamo por aumento/.test(l3));
  });

  test('usa placeholders cuando faltan datos y trato formal', () => {
    const sub = subs.find((s) => s.merchantKey === 'chatgpt');
    const letter = cancelLetter(sub, {});
    assert.match(letter, /\[TU NOMBRE COMPLETO\]/);
    assert.match(letter, /\[TU CORREO\]/);
    assert.match(letter, /\[TU PAÍS\]/);
    assert.match(letter, /ChatGPT/);
    assert.match(letter, /Estimados señores/);
    assert.ok(!/\btú\b|\bpuedes\b/i.test(letter), 'debe ser formal, no tuteo');
  });
});
