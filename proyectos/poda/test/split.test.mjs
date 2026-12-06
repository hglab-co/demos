import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { parseReceiptText, splitBill, collectMessage, whatsappLink, SAMPLE_RECEIPT } from '../public/split.js';

const sum = (arr) => Math.round(arr.reduce((s, n) => s + n, 0) * 100) / 100;

describe('parseReceiptText', () => {
  test('lee las formas de línea comunes', () => {
    const r = parseReceiptText(
      [
        'SUPER LA ESQUINA',
        '2 x Coca Cola 2L 15.50 31.00',
        'POLLO ASADO 89.00',
        '3 @ 4.25 AGUACATE',
        'Pan de caja Q 12.50',
        'TOTAL 144.25',
      ].join('\n'),
    );
    assert.equal(r.merchant, 'SUPER LA ESQUINA');
    assert.equal(r.items.length, 4);
    assert.deepEqual(r.items[0], { id: 'i1', name: 'Coca Cola 2L', qty: 2, unitPrice: 15.5, price: 31 });
    assert.deepEqual(r.items[1], { id: 'i2', name: 'POLLO ASADO', qty: 1, unitPrice: 89, price: 89 });
    assert.deepEqual(r.items[2], { id: 'i3', name: 'AGUACATE', qty: 3, unitPrice: 4.25, price: 12.75 });
    assert.deepEqual(r.items[3], { id: 'i4', name: 'Pan de caja', qty: 1, unitPrice: 12.5, price: 12.5 });
    assert.equal(r.total, 144.25);
    assert.equal(r.currency, 'GTQ');
  });

  test('el monto puede venir en la línea siguiente ("Q 12.50")', () => {
    const r = parseReceiptText(['TIENDA DON PEDRO', 'Galletas de avena', 'Q 12.50', 'Jugo de naranja', 'Q 9.00', 'Total', 'Q 21.50'].join('\n'));
    assert.deepEqual(r.items.map((i) => [i.name, i.price]), [['Galletas de avena', 12.5], ['Jugo de naranja', 9]]);
    assert.equal(r.total, 21.5);
  });

  test('cantidad con "2 Coca Cola 15.50 31.00" y "Coca Cola 2 x 15.50 31.00"', () => {
    const a = parseReceiptText('MI TIENDA\n2 Coca Cola 15.50 31.00\nTotal 31.00').items[0];
    assert.deepEqual([a.name, a.qty, a.unitPrice, a.price], ['Coca Cola', 2, 15.5, 31]);
    const b = parseReceiptText('MI TIENDA\nCoca Cola 2 x 15.50 31.00\nTotal 31.00').items[0];
    assert.deepEqual([b.name, b.qty, b.unitPrice, b.price], ['Coca Cola', 2, 15.5, 31]);
  });

  test('tamaños como 2L, 500g o "6 pack" no se confunden con precios', () => {
    const r = parseReceiptText('MI TIENDA\nCERVEZA GALLO 6 PACK 54.00\nLECHE 1L 12.00\nQUESO 500G 30.00\nTOTAL 96.00');
    assert.deepEqual(r.items.map((i) => [i.name, i.price]), [['CERVEZA GALLO 6 PACK', 54], ['LECHE 1L', 12], ['QUESO 500G', 30]]);
  });

  test('subtotal, IVA, propina y total', () => {
    const r = parseReceiptText(
      ['RESTAURANTE EL FOGON', 'FECHA: 05/11/2026', 'Pizza grande 120.00', 'Limonada 2 x 15.00 30.00', 'SUBTOTAL 150.00', 'IVA 12% 16.07', 'PROPINA 15.00', 'TOTAL 165.00'].join('\n'),
    );
    assert.equal(r.merchant, 'RESTAURANTE EL FOGON');
    assert.equal(r.date, '2026-11-05');
    assert.equal(r.subtotal, 150);
    assert.equal(r.tax, 16.07);
    assert.equal(r.tip, 15);
    assert.equal(r.total, 165);
    assert.equal(r.items.length, 2);
  });

  test('descuentos son negativos y restan', () => {
    const r = parseReceiptText('SUPER X\nPOLLO 80.00\nDESCUENTO PROMO -10.00\nOFERTA 2x1 5.00\nTOTAL 65.00');
    assert.deepEqual(r.items.map((i) => i.price), [80, -10, -5]);
    assert.equal(r.subtotal, 65);
    assert.equal(r.total, 65);
  });

  test('ignora NIT, dirección, cajero, cambio, efectivo y fechas/horas', () => {
    const r = parseReceiptText(SAMPLE_RECEIPT);
    for (const it of r.items) assert.doesNotMatch(it.name, /NIT|AVENIDA|CAJERO|CAMBIO|EFECTIVO|FACTURA|TEL|ZONA|ARTICULOS|GRACIAS/i);
    assert.equal(r.merchant, 'SUPERMERCADO LA ECONOMICA, S.A.');
    assert.equal(r.date, '2026-11-14');
    assert.equal(r.currency, 'GTQ');
  });

  test('sin TOTAL: lo calcula con los precios', () => {
    const r = parseReceiptText('TIENDA\nPAN 10.00\nLECHE 15.50');
    assert.equal(r.total, 25.5);
    assert.equal(r.subtotal, 25.5);
  });

  test('moneda y formatos de número', () => {
    const usd = parseReceiptText('COFFEE SHOP\nLatte US$ 4.50\nMuffin $3.25\nTOTAL US$ 7.75');
    assert.equal(usd.currency, 'USD');
    assert.equal(usd.total, 7.75);
    assert.deepEqual(usd.items.map((i) => i.price), [4.5, 3.25]);
    const miles = parseReceiptText('SUPER\nTELEVISOR 1,234.50\nTOTAL 1,234.50');
    assert.equal(miles.items[0].price, 1234.5);
    const coma = parseReceiptText('SUPER\nPAN 12,50\nTOTAL 12,50');
    assert.equal(coma.items[0].price, 12.5);
  });

  test('fechas en varios formatos', () => {
    assert.equal(parseReceiptText('X\nFecha 2026-03-09\nPAN 5.00').date, '2026-03-09');
    assert.equal(parseReceiptText('X\n09-03-2026 10:15\nPAN 5.00').date, '2026-03-09');
    assert.equal(parseReceiptText('X\n9 mar 2026\nPAN 5.00').date, '2026-03-09');
    assert.equal(parseReceiptText('X\nPAN 5.00').date, '');
  });

  test('SAMPLE_RECEIPT: ~12 cosas, IVA incluido, y los precios suman el total', () => {
    const r = parseReceiptText(SAMPLE_RECEIPT);
    assert.ok(r.items.length >= 12);
    assert.equal(sum(r.items.map((i) => i.price)), r.total);
    assert.equal(r.total, 313.8);
    assert.equal(r.tax, 33.62);
    assert.ok(r.items.some((i) => i.price < 0), 'trae un descuento');
    assert.deepEqual(r.items.map((i) => i.id), r.items.map((_, i) => `i${i + 1}`));
  });

  test('entrada vacía o rara no truena', () => {
    for (const bad of ['', null, undefined, '\n\n', '-----', '12345']) {
      const r = parseReceiptText(bad);
      assert.deepEqual(r.items, []);
      assert.equal(r.total, 0);
    }
  });
});

describe('splitBill', () => {
  const receipt = parseReceiptText(SAMPLE_RECEIPT);
  const people = ['Hugo', 'Ana', 'Luis', 'Eva', 'Mario'];

  test('igual: reparte el total y el pagador absorbe los centavos', () => {
    const r = parseReceiptText('X\nPAN 100.00\nTOTAL 100.00');
    const s = splitBill(r, { people: ['Hugo', 'Ana', 'Luis'], mode: 'igual' });
    assert.equal(s.total, 100);
    assert.deepEqual(s.people.map((p) => p.amount), [33.34, 33.33, 33.33]);
    assert.equal(s.rounding, 0.01);
    assert.equal(sum(s.people.map((p) => p.amount)), s.total);
  });

  test('igual con el ticket de ejemplo (5 personas)', () => {
    const s = splitBill(receipt, { people, mode: 'igual' });
    assert.equal(s.total, 313.8);
    assert.equal(sum(s.people.map((p) => p.amount)), 313.8);
    assert.ok(s.people.every((p) => Math.abs(p.amount - 62.76) < 0.02));
    assert.deepEqual(s.people.map((p) => p.name), people);
  });

  test('por-cosa: cada cosa a una o varias personas; lo sin asignar se comparte', () => {
    const r = parseReceiptText('X\nPIZZA 120.00\nCERVEZA 40.00\nENSALADA 30.00\nTOTAL 190.00');
    const [pizza, cerveza] = r.items;
    const s = splitBill(r, { people: ['Hugo', 'Ana'], mode: 'por-cosa', assign: { [pizza.id]: ['Hugo', 'Ana'], [cerveza.id]: ['Ana'] } });
    // Pizza 60/60, cerveza Ana 40, ensalada (sin asignar) 15/15
    assert.deepEqual(s.people.map((p) => p.amount), [75, 115]);
    assert.equal(s.total, 190);
    assert.ok(s.people[1].items.some((i) => i.name.startsWith('CERVEZA')));
  });

  test('por-cosa reparte el IVA que no venía en los precios en proporción', () => {
    const r = { items: [{ id: 'a', name: 'A', qty: 1, unitPrice: 100, price: 100 }, { id: 'b', name: 'B', qty: 1, unitPrice: 300, price: 300 }], subtotal: 400, tax: 48, tip: 0, total: 448 };
    const s = splitBill(r, { people: ['Hugo', 'Ana'], mode: 'por-cosa', assign: { a: ['Hugo'], b: ['Ana'] } });
    assert.deepEqual(s.people.map((p) => p.amount), [112, 336]);
    assert.ok(s.people[0].items.some((i) => i.name === 'IVA y otros cargos' && i.share === 12));
  });

  test('propina por porcentaje (sobre el subtotal), igual y por-cosa', () => {
    const r = parseReceiptText('X\nPAN 100.00\nQUESO 100.00\nTOTAL 200.00');
    const igual = splitBill(r, { people: ['Hugo', 'Ana'], mode: 'igual', tipPct: 10 });
    assert.equal(igual.total, 220);
    assert.deepEqual(igual.people.map((p) => p.amount), [110, 110]);
    const porCosa = splitBill(r, { people: ['Hugo', 'Ana'], mode: 'por-cosa', assign: { i1: ['Hugo'], i2: ['Ana'] }, tipPct: 10 });
    assert.deepEqual(porCosa.people.map((p) => p.amount), [110, 110]);
    assert.ok(porCosa.people[0].items.some((i) => i.name === 'Propina' && i.share === 10));
  });

  test('la propina del ticket ya viene en el total y no se duplica', () => {
    const r = parseReceiptText('X\nPAN 100.00\nPROPINA 10.00\nTOTAL 110.00');
    const s = splitBill(r, { people: ['Hugo', 'Ana'], mode: 'igual' });
    assert.equal(s.total, 110);
    assert.equal(sum(s.people.map((p) => p.amount)), 110);
    const sinPropina = splitBill(r, { people: ['Hugo', 'Ana'], mode: 'igual', tipPct: 0 });
    assert.equal(sinPropina.total, 100);
  });

  test('siempre cuadra a centavos con descuentos, decimales y muchas personas', () => {
    for (const n of [2, 3, 4, 6, 7]) {
      const ppl = Array.from({ length: n }, (_, i) => `P${i + 1}`);
      for (const mode of ['igual', 'por-cosa']) {
        const assign = Object.fromEntries(receipt.items.map((it, i) => [it.id, [ppl[i % n], ppl[(i + 1) % n]]]));
        const s = splitBill(receipt, { people: ppl, mode, assign, tipPct: 10 });
        assert.equal(sum(s.people.map((p) => p.amount)), s.total, `${mode} ${n}`);
        assert.equal(s.total, 313.8 + 31.38);
      }
    }
  });

  test('nombres repetidos o vacíos y sin personas no truenan', () => {
    const s = splitBill(receipt, { people: ['Ana', ' ', 'ana', 'Luis'], mode: 'igual' });
    assert.deepEqual(s.people.map((p) => p.name), ['Ana', 'ana 2', 'Luis']);
    assert.deepEqual(splitBill(receipt, { people: [] }).people, []);
  });

  test('nombres en assign sin importar mayúsculas; nombres desconocidos se ignoran', () => {
    const r = parseReceiptText('X\nPAN 50.00\nTOTAL 50.00');
    const s = splitBill(r, { people: ['Hugo', 'Ana'], mode: 'por-cosa', assign: { i1: ['ana', 'Pedro'] } });
    assert.deepEqual(s.people.map((p) => p.amount), [0, 50]);
  });
});

describe('collectMessage y whatsappLink', () => {
  const r = parseReceiptText('X\nPOLLO ASADO 89.00\n2 x Coca Cola 2L 15.50 31.00\nTOTAL 120.00');
  const s = splitBill(r, { people: ['Hugo', 'Ana', 'Luis'], mode: 'por-cosa', assign: { i1: ['Ana', 'Luis'], i2: ['Ana'] } });

  test('un mensaje amable por persona, sin el pagador', () => {
    const m = collectMessage(s, { payer: 'Hugo', note: 'almuerzo del sábado' });
    assert.deepEqual(Object.keys(m), ['Ana', 'Luis']);
    assert.match(m.Ana, /^Hola Ana 👋 del almuerzo del sábado te toca Q75\.50:/);
    assert.match(m.Ana, /• 2 x Coca Cola 2L: Q31\.00/);
    assert.match(m.Ana, /POLLO ASADO \(entre 2\): Q44\.50/);
    assert.match(m.Luis, /te toca Q44\.50/);
    assert.match(m.Ana, /gracias/i);
  });

  test('el pagador por defecto es la primera persona; sin nota dice "de la cuenta"', () => {
    const m = collectMessage(s, {});
    assert.deepEqual(Object.keys(m), ['Ana', 'Luis']);
    assert.match(m.Luis, /^Hola Luis 👋 de la cuenta te toca/);
  });

  test('concordancia de la nota: cena -> de la cena; con artículo se respeta', () => {
    assert.match(collectMessage(s, { note: 'cena' }).Ana, /de la cena te toca/);
    assert.match(collectMessage(s, { note: 'del asado' }).Ana, /Hola Ana 👋 del asado te toca/);
    assert.match(collectMessage(s, { note: 'la fiesta' }).Ana, /de la fiesta te toca/);
  });

  test('tuteo, no voseo', () => {
    const txt = Object.values(collectMessage(s, { note: 'cena' })).join(' ');
    assert.doesNotMatch(txt, /\b(?:pasame|debés|tenés|podés)\b/i);
  });

  test('formatea otras monedas y miles', () => {
    const big = { total: 1500.5, currency: 'USD', people: [{ name: 'A', amount: 750.25, items: [] }, { name: 'B', amount: 750.25, items: [{ name: 'Cena', share: 750.25 }] }] };
    assert.match(collectMessage(big, { payer: 'A' }).B, /US\$750\.25/);
    assert.match(collectMessage({ ...big, people: [{ name: 'A', amount: 1, items: [] }, { name: 'B', amount: 1234.5, items: [] }], currency: 'GTQ' }, { payer: 'A' }).B, /Q1,234\.50/);
  });

  test('whatsappLink codifica el texto', () => {
    const link = whatsappLink('Hola Ana 👋 te toca Q85.40\n• Pollo: Q44.50 & más');
    assert.match(link, /^https:\/\/wa\.me\/\?text=/);
    assert.equal(decodeURIComponent(link.split('?text=')[1]), 'Hola Ana 👋 te toca Q85.40\n• Pollo: Q44.50 & más');
    assert.ok(!link.includes(' ') && !link.includes('\n'));
  });
});
