import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseStatement,
  detectRecurring,
  detectAntSpending,
  buildChallengeIcs,
  insights,
  SAMPLE_STATEMENT,
} from '../public/engine.js';

const tx = (date, description, amount, currency = 'GTQ') => ({ date, description, amount, currency });
const rep = (n, description, amount, currency = 'GTQ', startDay = 1, stepDays = 3) =>
  Array.from({ length: n }, (_, i) => {
    const d = new Date(Date.UTC(2026, 8, startDay + i * stepDays + (i % 2)));
    return tx(d.toISOString().slice(0, 10), description, amount + (i % 3), currency);
  });

describe('detectAntSpending: diccionario', () => {
  test('clasifica cafés, comida rápida, delivery, tienda, transporte y antojos', () => {
    const txs = [
      ...rep(3, 'STARBUCKS ZONA 10', 35),
      ...rep(3, 'POLLO CAMPERO ZONA 9', 55),
      ...rep(3, 'UBER EATS HELP.UBER.COM', 60),
      ...rep(3, 'OXXO ZONA 11', 20),
      ...rep(3, 'UBER *TRIP HELP.UBER.COM', 40),
      ...rep(3, 'DUNKIN DONUTS ZONA 10', 25),
    ];
    const r = detectAntSpending(txs);
    const cat = (name) => r.items.find((i) => i.name === name)?.category;
    assert.equal(cat('Starbucks'), 'Café');
    assert.equal(cat('Pollo Campero'), 'Comida rápida');
    assert.equal(cat('Uber Eats'), 'Delivery');
    assert.equal(cat('Oxxo'), 'Tienda y snacks');
    assert.equal(cat('Uber'), 'Transporte por app');
    assert.equal(cat('Dunkin'), 'Antojos');
  });

  test('Uber Eats no se mezcla con Uber (viajes)', () => {
    const r = detectAntSpending([...rep(3, 'UBER EATS HELP.UBER.COM', 60), ...rep(3, 'UBER *TRIP HELP.UBER.COM', 40)]);
    assert.equal(r.items.length, 2);
    assert.deepEqual(r.items.map((i) => i.category).sort(), ['Delivery', 'Transporte por app']);
  });

  test('otros comercios del diccionario: Rappi, PedidosYa, Burger King, KFC, DiDi, inDrive, Cabify', () => {
    const names = ['RAPPI GT', 'PEDIDOSYA GUATEMALA', 'BURGER KING MIXCO', 'KFC ZONA 4', 'DIDI RIDES', 'INDRIVE', 'CABIFY', 'JUAN VALDEZ', 'CAFE SAUL', 'TACO BELL'];
    const txs = names.flatMap((n) => rep(2, n, 30));
    const r = detectAntSpending(txs);
    assert.equal(r.items.length, names.length);
  });

  test('gasolinera "SHOP" cuenta como tienda; gasolinera sola (combustible) no', () => {
    const shop = detectAntSpending(rep(3, 'GASOLINERA SHELL SHOP ZONA 1', 25));
    assert.equal(shop.items[0]?.category, 'Tienda y snacks');
    const fuel = detectAntSpending(rep(5, 'GASOLINERA EL PORTAL', 60));
    assert.equal(fuel.items.length, 0);
  });
});

describe('detectAntSpending: exclusiones', () => {
  test('no cuenta supermercado, farmacia, retiros, transferencias ni compras grandes', () => {
    const txs = [
      ...rep(6, 'SUPERMERCADO DEL BARRIO', 40),
      ...rep(6, 'FARMACIA SAN RAFAEL', 30),
      ...rep(6, 'RETIRO CAJERO ATM', 50),
      ...rep(6, 'TRANSFERENCIA A JUAN', 50),
      ...rep(6, 'PAGO DE TARJETA', 50),
      ...rep(6, 'GASOLINERA EL PORTAL GUATEMALA', 70),
      ...rep(5, 'STARBUCKS ZONA 10', 120), // arriba del tope de Q75
    ];
    assert.deepEqual(detectAntSpending(txs).items, []);
  });

  test('una sola compra no es un gasto hormiga', () => {
    assert.equal(detectAntSpending([tx('2026-09-05', 'STARBUCKS ZONA 10', 35)]).items.length, 0);
  });

  test('no cuenta lo que ya es suscripción (Netflix, Uber One)', () => {
    const txs = [...rep(4, 'NETFLIX.COM', 5, 'USD', 1, 8), ...rep(3, 'UBER ONE', 9, 'USD', 1, 9)];
    assert.equal(detectAntSpending(txs).items.length, 0);
    const subs = detectRecurring(parseStatement(SAMPLE_STATEMENT));
    const ant = detectAntSpending(parseStatement(SAMPLE_STATEMENT), { subscriptions: subs });
    const subSigs = new Set(subs.flatMap((s) => s.occurrences.map((o) => `${o.date}|${o.description}`)));
    for (const it of ant.items) for (const e of it.examples) assert.ok(!subSigs.has(`${e.date}|${e.description}`), e.description);
  });

  test('respeta el tope por moneda', () => {
    const usd = detectAntSpending([...rep(3, 'STARBUCKS MIAMI', 6, 'USD'), ...rep(3, 'MCDONALDS MIAMI', 25, 'USD')]);
    assert.deepEqual(usd.items.map((i) => i.name), ["Starbucks"]);
    const mxn = detectAntSpending([...rep(3, 'OXXO CDMX', 150, 'MXN'), ...rep(3, 'KFC CDMX', 350, 'MXN')]);
    assert.deepEqual(mxn.items.map((i) => i.name), ['Oxxo']);
  });
});

describe('detectAntSpending: regla genérica y proyecciones', () => {
  test('compras pequeñas repetidas >= 4 veces del mismo comercio van a "Otros pequeños"', () => {
    const four = detectAntSpending(rep(4, 'PARQUEO CENTRO COMERCIAL', 25));
    assert.equal(four.items.length, 1);
    assert.equal(four.items[0].category, 'Otros pequeños');
    assert.equal(four.items[0].count, 4);
    const three = detectAntSpending(rep(3, 'PARQUEO CENTRO COMERCIAL', 25));
    assert.equal(three.items.length, 0);
  });

  test('periodDays es el rango de fechas y las proyecciones usan total/periodDays*30.4', () => {
    const txs = [tx('2026-09-01', 'STARBUCKS', 40), tx('2026-09-10', 'STARBUCKS', 40), tx('2026-09-30', 'STARBUCKS', 40)];
    const r = detectAntSpending(txs);
    assert.equal(r.periodDays, 30);
    const it = r.items[0];
    assert.equal(it.count, 3);
    assert.equal(it.total, 120);
    assert.equal(it.avgTicket, 40);
    assert.equal(it.monthlyProjection, Math.round(((120 / 30) * 30.4) * 100) / 100);
    assert.equal(it.annualProjection, Math.round(it.monthlyProjection * 12 * 100) / 100);
    assert.equal(it.perWeek, 0.7);
    assert.ok(it.examples.length <= 5 && it.examples[0].date === '2026-09-30');
    assert.equal(r.monthlyByCurrency.GTQ, it.monthlyProjection);
  });

  test('entrada vacía o rara no truena', () => {
    assert.deepEqual(detectAntSpending([]).items, []);
    assert.deepEqual(detectAntSpending(undefined).byCategory, []);
    assert.equal(detectAntSpending([{ foo: 1 }, null]).periodDays, 0);
  });
});

describe('SAMPLE_STATEMENT con gastos hormiga', () => {
  const txs = parseStatement(SAMPLE_STATEMENT);
  const subs = detectRecurring(txs);
  const ant = detectAntSpending(txs, { subscriptions: subs });

  test('siguen detectándose exactamente las mismas 10 suscripciones', () => {
    assert.equal(subs.length, 10);
    const keys = subs.map((s) => s.merchantKey).sort();
    assert.deepEqual(keys, ['amazon-prime', 'apple-icloud', 'canva', 'chatgpt', 'claude', 'google-one', 'netflix', 'netflix', 'smart-fit', 'spotify']);
  });

  test('tiene gastos hormiga verosímiles por categoría', () => {
    const cat = (c) => ant.byCategory.find((x) => x.category === c);
    assert.ok(cat('Café').count >= 20 && cat('Café').count <= 32);
    assert.ok(cat('Comida rápida').count >= 8 && cat('Comida rápida').count <= 14);
    assert.ok(cat('Delivery').count >= 6 && cat('Delivery').count <= 12);
    assert.ok(cat('Tienda y snacks').count >= 5);
    assert.ok(cat('Transporte por app').count >= 8);
    assert.equal(ant.periodDays, 90);
    assert.ok(ant.monthlyByCurrency.GTQ > 500);
  });

  test('ninguna compra hormiga es supermercado, farmacia ni gasolina', () => {
    for (const it of ant.items) for (const e of it.examples) assert.doesNotMatch(e.description, /SUPERMERCADO|FARMACIA|GASOLINERA|DEPOSITO/);
  });

  test('items y categorías van ordenados por proyección mensual', () => {
    for (let i = 1; i < ant.items.length; i++) assert.ok(ant.items[i - 1].monthlyProjection >= ant.items[i].monthlyProjection);
    for (let i = 1; i < ant.byCategory.length; i++) assert.ok(ant.byCategory[i - 1].monthlyProjection >= ant.byCategory[i].monthlyProjection);
  });
});

describe('buildChallengeIcs', () => {
  const item = { key: 'starbucks', name: 'Starbucks', category: 'Café', count: 24, total: 960, currency: 'GTQ', avgTicket: 40, perWeek: 4, monthlyProjection: 324, annualProjection: 3888 };

  test('genera un VEVENT semanal con RRULE y alarma', () => {
    const ics = buildChallengeIcs(item, { start: '2026-12-07' });
    assert.match(ics, /^BEGIN:VCALENDAR\r\n/);
    assert.match(ics, /END:VCALENDAR\r\n$/);
    assert.equal((ics.match(/BEGIN:VEVENT/g) || []).length, 1);
    assert.match(ics, /RRULE:FREQ=WEEKLY;COUNT=4;BYDAY=MO/);
    assert.match(ics, /DTSTART:20261207T080000/);
    assert.match(ics, /BEGIN:VALARM/);
    assert.match(ics, /SUMMARY:Reto Poda: esta semana máximo 2 cafés \(ahorras Q80\)/);
  });

  test('respeta weeks, weekday, hour y goalPerWeek', () => {
    const ics = buildChallengeIcs(item, { weeks: 6, weekday: 5, hour: 17, goalPerWeek: 1, start: '2026-12-11' });
    assert.match(ics, /COUNT=6;BYDAY=FR/);
    assert.match(ics, /DTSTART:20261211T170000/);
    assert.match(ics, /máximo 1 café \(ahorras Q120\)/);
  });

  test('sin fecha de inicio elige el próximo día de la semana (en el futuro)', () => {
    const ics = buildChallengeIcs(item, { weekday: 1 });
    const d = ics.match(/DTSTART:(\d{4})(\d{2})(\d{2})T080000/);
    const start = Date.UTC(+d[1], +d[2] - 1, +d[3]);
    assert.ok(start > Date.now() - 86400000);
    assert.equal(new Date(start).getUTCDay(), 1);
  });

  test('líneas de 75 octetos o menos', () => {
    const ics = buildChallengeIcs(item, { start: '2026-12-07' });
    for (const l of ics.split('\r\n')) assert.ok(new TextEncoder().encode(l).length <= 75, l);
  });

  test('funciona con una categoría (sin avgTicket)', () => {
    const ics = buildChallengeIcs({ category: 'Delivery', count: 8, total: 520, currency: 'GTQ', perWeek: 4 }, { start: '2026-12-07' });
    assert.match(ics, /máximo 2 pedidos de delivery/);
  });
});

describe('insights', () => {
  const txs = parseStatement(SAMPLE_STATEMENT);
  const subs = detectRecurring(txs);
  const ant = detectAntSpending(txs, { subscriptions: subs });
  const list = insights({ subscriptions: subs, ant, transactions: txs });

  test('entre 3 y 6 frases con la forma del contrato', () => {
    assert.ok(list.length >= 3 && list.length <= 6, `n=${list.length}`);
    for (const i of list) {
      assert.ok(['ojo', 'bien', 'dato'].includes(i.level));
      assert.equal(typeof i.title, 'string');
      assert.ok(i.title.length > 0 && i.text.length > 0);
      assert.ok(i.action === undefined || typeof i.action === 'string');
    }
  });

  test('tuteo, sin voseo, montos con símbolo', () => {
    const all = list.map((i) => `${i.title} ${i.text}`).join(' ');
    assert.doesNotMatch(all, /\b(?:tenés|gastás|podés|mirá|sos|pagás|querés)\b/i);
    assert.match(all, /Q[\d,]+/);
  });

  test('lo más caro primero y al menos un "bien"', () => {
    assert.ok(list.some((i) => i.level === 'bien'));
    assert.equal(list[0].level, 'ojo');
    const cafe = list.find((i) => i.title.startsWith('Café:'));
    assert.ok(cafe);
    assert.match(cafe.text, /^Fueron \d+ cafés en 3 meses\. Al año serían Q[\d,]+\.$/);
    assert.equal(cafe.action, 'reto-cafe');
  });

  test('calcula ant y suscripciones si solo recibe transacciones', () => {
    const l = insights({ transactions: txs });
    assert.ok(l.length >= 3 && l.length <= 6);
  });

  test('con pocos datos igual devuelve 3 frases y no truena', () => {
    const few = insights({ transactions: [tx('2026-09-01', 'COMPRA X', 100)] });
    assert.ok(few.length >= 3 && few.length <= 6);
    const none = insights({});
    assert.ok(none.length >= 3 && none.length <= 6);
  });

  test('máximo 6 aunque haya muchas categorías', () => {
    const many = ['STARBUCKS', 'POLLO CAMPERO', 'UBER EATS', 'OXXO', 'UBER TRIP', 'DUNKIN', 'PARQUEO CENTRO'].flatMap((n) => rep(5, n, 30));
    assert.ok(insights({ transactions: many }).length <= 6);
  });
});
