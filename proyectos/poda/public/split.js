// Poda — dividir la cuenta: lee el texto de un ticket y reparte el total entre personas.
// ES module puro, sin dependencias. Corre en el navegador y en Node 22.
// Todo se procesa en local. Contrato: ../CONTRATO.md ("Contrato v2")

const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const pad = (n) => String(n).padStart(2, '0');
const fold = (s) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase();

/* ========================================================================== */
/* Números y fechas                                                           */
/* ========================================================================== */

/** "1,234.50" | "1.234,50" | "15,50" | "12.5" | "5.00-" -> número (o null). */
function toNumber(raw) {
  let t = String(raw).trim().replace(/\s+/g, '');
  if (!t) return null;
  const neg = /^-/.test(t) || /-$/.test(t) || /^\(.*\)$/.test(t);
  t = t.replace(/[-()]/g, '');
  if (!/^\d[\d.,]*$/.test(t)) return null;
  const lastDot = t.lastIndexOf('.');
  const lastComma = t.lastIndexOf(',');
  if (lastDot >= 0 && lastComma >= 0) {
    // El último separador es el decimal.
    if (lastComma > lastDot) t = t.replace(/\./g, '').replace(',', '.');
    else t = t.replace(/,/g, '');
  } else if (lastComma >= 0) {
    const after = t.length - lastComma - 1;
    const commas = (t.match(/,/g) || []).length;
    t = after === 3 || commas > 1 ? t.replace(/,/g, '') : t.replace(',', '.');
  } else if ((t.match(/\./g) || []).length > 1) {
    t = t.replace(/\./g, '');
  }
  const n = Number(t);
  return Number.isFinite(n) ? (neg ? -n : n) : null;
}

// Un número suelto: no pegado a letras (2L, 500g) ni a % ni a fechas/horas.
const NUM_RE = () => /(?<![\w.,/:-])-?\(?\d[\d.,]*\)?-?(?![\w%/:]|[.,]\d)/g;

const MESES = { ene: 1, feb: 2, mar: 3, abr: 4, may: 5, jun: 6, jul: 7, ago: 8, sep: 9, set: 9, oct: 10, nov: 11, dic: 12 };

function validYMD(y, m, d) {
  if (y < 2000 || y > 2100 || m < 1 || m > 12 || d < 1) return false;
  return d <= new Date(Date.UTC(y, m, 0)).getUTCDate();
}

function findDate(text) {
  let m = text.match(/\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/);
  if (m && validYMD(+m[1], +m[2], +m[3])) return `${m[1]}-${pad(+m[2])}-${pad(+m[3])}`;
  m = text.match(/\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})\b/);
  if (m) {
    const y = m[3].length === 2 ? 2000 + +m[3] : +m[3];
    if (validYMD(y, +m[2], +m[1])) return `${y}-${pad(+m[2])}-${pad(+m[1])}`;
  }
  m = fold(text).match(/\b(\d{1,2})\s*(?:DE\s+)?(ENE|FEB|MAR|ABR|MAY|JUN|JUL|AGO|SEP|SET|OCT|NOV|DIC)[A-Z]*\.?\s*(?:DE\s+)?(\d{4})\b/);
  if (m) {
    const mo = MESES[m[2].toLowerCase()];
    if (validYMD(+m[3], mo, +m[1])) return `${m[3]}-${pad(mo)}-${pad(+m[1])}`;
  }
  return '';
}

function findCurrency(text) {
  const f = fold(text);
  if (/\bUS\$|\bUSD\b|\bDOLARES\b/.test(f)) return 'USD';
  if (/\bMXN\b|\bMX\$|\bPESOS MEXICANOS\b/.test(f)) return 'MXN';
  if (/\bEUR\b/.test(f) || text.includes('€')) return 'EUR';
  if (/\bCOP\b/.test(f)) return 'COP';
  if (/\bGTQ\b|\bQTZ\b|\bQUETZALES\b|(?:^|[^A-Z])Q\s?\d/.test(f)) return 'GTQ';
  if (/\$\s?\d/.test(text)) return 'USD';
  return 'GTQ';
}

/* ========================================================================== */
/* Lectura del ticket                                                         */
/* ========================================================================== */

// Líneas que no son cosas compradas: datos fiscales, dirección, caja, pago, cambio...
const IGNORE =
  /\b(?:NIT|DIRECCION|DIR|CAJERO|CAJERA|SERIE|AUTORIZACION|AUT|FACTURA|FEL|DTE|UUID|TEL|TELEFONO|CEL|GRACIAS|VUELVA|BIENVENIDO|CAMBIO|VUELTO|EFECTIVO|TARJETA|VISA|MASTERCARD|CREDOMATIC|DEBITO|CREDITO|PAGO|PAGADO|RECIBIDO|FECHA|HORA|ORDEN|MESA|MESERO|MESERA|CLIENTE|CONSUMIDOR|RESOLUCION|SAT|WWW|HTTP|HTTPS|DOCUMENTO|TRIBUTARIO|ORIGINAL|COPIA|TICKET|RECIBO|COMPROBANTE|SUCURSAL|REGIMEN|CERTIFICADOR|NUMERO|NO|NRO|REF|REFERENCIA|APROBACION|TERMINAL|LOTE|CUENTA|PERSONAS|COMENSALES|PUNTOS|ZONA|AVENIDA|AV|CALLE|CALZADA|BLVD|BOULEVARD|COLONIA|CIUDAD|KM|MUNICIPIO|DEPARTAMENTO|CC)\b|\S@\S|\bC\/F\b/;
const COUNT_LINE = /\b(?:ARTICULOS|ITEMS|PRODUCTOS|UNIDADES|CANTIDAD|PIEZAS)\b/;
const DISCOUNT = /\b(?:DESCUENTO|DESCUENTOS|DESC|DCTO|DTO|PROMO|PROMOCION|OFERTA|REBAJA|AHORRO|CUPON)\b/;

// Símbolos de moneda pegados a un monto.
const CUR_STRIP = /(?:US\$|MX\$|GTQ|QTZ|USD|MXN|EUR|COP|€)\s*|\bQ\s*(?=\d)|\$\s*(?=\d)/gi;

function numbersIn(text) {
  const out = [];
  for (const m of text.matchAll(NUM_RE())) {
    const value = toNumber(m[0]);
    if (value !== null) out.push({ raw: m[0], value, index: m.index });
  }
  return out;
}

const cleanName = (s) =>
  s
    .replace(/\b\d{6,}\b/g, ' ') // códigos de barras
    .replace(/[|*#_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s.:;,\-–—]+|[\s:;,\-–—]+$/g, '')
    .replace(/(?<![A-Za-z]\.[A-Za-z])\.$/, '')
    .trim();

const hasLetters = (s) => /[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]{2,}/.test(s);

/** Interpreta una línea que parece una cosa comprada. Devuelve { name, qty, unitPrice, price } o null. */
function parseItemLine(rawLine) {
  const line = rawLine.replace(CUR_STRIP, ' ').replace(/\s+/g, ' ').trim();
  if (!line) return null;
  let qty = null;
  let unit = null;
  let total = null;
  let name = '';

  const at = line.match(/(\d+(?:[.,]\d+)?)\s*@\s*(\d[\d.,]*)/); // "3 @ 4.25 AGUACATE [12.75]"
  const lead = line.match(/^(\d+(?:[.,]\d+)?)\s*[xX*×]\s+(.+)$/); // "2 x Coca Cola 15.50 31.00"
  const mid = line.match(/^(.*?\S)\s+(\d+(?:[.,]\d+)?)\s*[xX×]\s*(\d[\d.,]*)\b(.*)$/); // "Coca Cola 2 x 15.50 31.00"

  if (at) {
    qty = toNumber(at[1]);
    unit = toNumber(at[2]);
    const rest = `${line.slice(0, at.index)} ${line.slice(at.index + at[0].length)}`.trim();
    const nums = numbersIn(rest);
    const last = nums[nums.length - 1];
    if (last) {
      total = last.value;
      name = `${rest.slice(0, last.index)} ${rest.slice(last.index + last.raw.length)}`;
    } else {
      name = rest;
      total = round2(qty * unit);
    }
  } else if (lead) {
    qty = toNumber(lead[1]);
    const rest = lead[2];
    const nums = numbersIn(rest);
    if (nums.length >= 2) {
      const a = nums[nums.length - 2];
      unit = a.value;
      total = nums[nums.length - 1].value;
      name = rest.slice(0, a.index);
    } else if (nums.length === 1) {
      total = nums[0].value;
      unit = qty ? round2(total / qty) : total;
      name = rest.slice(0, nums[0].index);
    } else name = rest;
  } else if (mid && hasLetters(mid[1])) {
    name = mid[1];
    qty = toNumber(mid[2]);
    unit = toNumber(mid[3]);
    const nums = numbersIn(mid[4]);
    total = nums.length ? nums[nums.length - 1].value : round2(qty * unit);
  } else {
    const nums = numbersIn(line);
    if (!nums.length) return null;
    const last = nums[nums.length - 1];
    const prev = nums[nums.length - 2];
    total = last.value;
    name = `${line.slice(0, last.index)} ${line.slice(last.index + last.raw.length)}`;
    if (prev) {
      const beforePrev = line.slice(0, prev.index);
      const between = line.slice(prev.index + prev.raw.length, last.index);
      const q2 = beforePrev.match(/^\s*(\d{1,3})\s+(?=\D)/);
      if (q2 && Number(q2[1]) > 1 && Math.abs(Number(q2[1]) * prev.value - last.value) < 0.02) {
        // "2 Coca Cola 15.50 31.00"
        qty = Number(q2[1]);
        unit = prev.value;
        name = beforePrev.slice(q2[0].length);
      } else if (!between.trim() && prev.value > 0 && last.value / prev.value >= 1 && Math.abs(last.value / prev.value - Math.round(last.value / prev.value)) < 0.01) {
        // "Coca Cola 15.50 31.00": unitario y total sin cantidad escrita
        qty = Math.round(last.value / prev.value);
        unit = prev.value;
        name = beforePrev;
      } else {
        name = line.slice(0, last.index); // el número anterior es parte del nombre ("6 pack")
      }
    }
  }

  name = cleanName(name);
  if (total === null || !hasLetters(name)) return null;
  if (qty === null || !(qty > 0)) qty = 1;
  let price = total;
  if (DISCOUNT.test(fold(name)) && price > 0) price = -price; // los descuentos siempre restan
  if (unit === null) unit = round2(price / qty);
  if (price < 0 && unit > 0) unit = -unit;
  if (Math.abs(qty * unit - price) > 0.05) unit = round2(price / qty); // si no cuadra, manda el total
  return { name, qty, unitPrice: round2(unit), price: round2(price) };
}

function classify(folded) {
  if (/\bSUB ?-?TOTAL\b/.test(folded)) return 'subtotal';
  if (/\b(?:IVA|I V A|IMPUESTO|ITBMS|IGV)\b/.test(folded) && !/\bTOTAL\b/.test(folded)) return 'tax';
  if (/\b(?:PROPINA|TIP|GRATUITY)\b/.test(folded)) return /SUGERID/.test(folded) ? 'ignore' : 'tip';
  if (/\bSERVICIO\b/.test(folded) && /\d/.test(folded)) return 'tip';
  if (/\bTOTAL\b/.test(folded) && !COUNT_LINE.test(folded) && !DISCOUNT.test(folded)) return 'total';
  return null;
}

/**
 * parseReceiptText(text) -> { merchant, date, currency, items:[{id,name,qty,unitPrice,price}], subtotal, tax, tip, total }
 * Lee tickets de supermercado/restaurante. Ignora NIT, dirección, cajero, cambio, efectivo.
 */
export function parseReceiptText(text) {
  const raw = String(text ?? '').replace(/\r/g, '');
  const lines = raw.split('\n').map((l) => l.replace(/\t/g, ' ').trim()).filter(Boolean);
  const receipt = { merchant: '', date: findDate(raw), currency: findCurrency(raw), items: [], subtotal: 0, tax: 0, tip: 0, total: 0 };

  const explicit = { subtotal: null, tax: null, tip: null, total: null };
  let taxIncluded = false;
  let pending = null; // línea sin monto, a la espera del monto en la siguiente
  let done = false; // ya se leyó el TOTAL: lo que sigue es pago/cambio

  for (const line of lines) {
    const folded = fold(line);
    const stripped = line.replace(CUR_STRIP, ' ').trim();
    const amountOnly = !hasLetters(stripped) && numbersIn(stripped).length > 0;

    // Monto suelto ("Q 12.50") en la línea siguiente a un nombre o a una palabra clave.
    if (amountOnly && pending && !done) {
      const nums = numbersIn(stripped);
      const value = nums[nums.length - 1].value;
      if (pending.kind === 'item') {
        const it = parseItemLine(`${pending.name} ${stripped}`);
        if (it) receipt.items.push(it);
      } else if (pending.kind === 'total') {
        explicit.total = value;
        done = true;
      } else explicit[pending.kind] = (explicit[pending.kind] ?? 0) + value;
      pending = null;
      continue;
    }
    pending = null;

    const kind = classify(folded);
    if (kind === 'ignore') continue;
    if (kind) {
      const nums = numbersIn(stripped);
      const value = nums.length ? nums[nums.length - 1].value : null;
      if (kind === 'tax' && /INCLUID/.test(folded)) taxIncluded = true;
      if (value === null) {
        if (!done) pending = { kind, name: line };
        continue;
      }
      if (done && kind !== 'tip') continue;
      if (kind === 'total') {
        explicit.total = value;
        done = true;
      } else if (kind === 'subtotal') explicit.subtotal = value;
      else explicit[kind] = (explicit[kind] ?? 0) + value;
      continue;
    }
    if (done) continue;

    // El comercio es la primera línea de texto que parece un nombre.
    if (!receipt.merchant && !receipt.items.length && hasLetters(line) && !IGNORE.test(folded) && !findDate(line) && !numbersIn(stripped).length) {
      receipt.merchant = cleanName(line);
      continue;
    }
    if (IGNORE.test(folded) || COUNT_LINE.test(folded)) continue;

    const item = parseItemLine(line);
    if (item && item.price !== 0) receipt.items.push(item);
    else if (!item && hasLetters(line) && !numbersIn(stripped).length && receipt.merchant) pending = { kind: 'item', name: line };
  }

  receipt.items = receipt.items.map((it, i) => ({ id: `i${i + 1}`, name: it.name, qty: it.qty, unitPrice: it.unitPrice, price: it.price }));

  const sumItems = round2(receipt.items.reduce((s, it) => s + it.price, 0));
  receipt.tip = round2(explicit.tip ?? 0);
  receipt.tax = round2(explicit.tax ?? 0);
  receipt.subtotal = round2(explicit.subtotal ?? sumItems);
  if (explicit.total !== null) receipt.total = round2(explicit.total);
  else {
    // Sin TOTAL: el IVA se suma solo si el ticket lo muestra aparte del subtotal.
    const addTax = explicit.subtotal !== null && !taxIncluded && Math.abs(explicit.subtotal - sumItems) < 0.02;
    receipt.total = round2(receipt.subtotal + receipt.tip + (addTax ? receipt.tax : 0));
  }
  return receipt;
}

/* ========================================================================== */
/* Dividir la cuenta                                                          */
/* ========================================================================== */

const SYMBOL = { GTQ: 'Q', USD: 'US$', MXN: 'MX$', EUR: '€', COP: 'COL$', PEN: 'S/', CRC: '₡', HNL: 'L', DOP: 'RD$' };
function fmt(amount, currency = 'GTQ') {
  const n = Math.abs(amount).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const sym = SYMBOL[currency] ?? `${currency} `;
  return `${amount < 0 ? '-' : ''}${sym}${n}`;
}

function uniquePeople(people) {
  const seen = new Map();
  const out = [];
  for (const p of people || []) {
    const base = String(p ?? '').trim();
    if (!base) continue;
    const n = (seen.get(base.toLowerCase()) || 0) + 1;
    seen.set(base.toLowerCase(), n);
    out.push(n === 1 ? base : `${base} ${n}`);
  }
  return out;
}

const itemLabel = (it) => (it.qty && it.qty !== 1 ? `${it.qty} x ${it.name}` : it.name);

/**
 * splitBill(receipt, { people, mode: 'igual'|'por-cosa', assign?, tipPct? })
 *   -> { total, people:[{ name, amount, items:[{ name, share }] }], rounding, ... }
 * Redondea a centavos; la diferencia de centavos la absorbe quien pagó (people[0]).
 * En 'por-cosa', lo que no se asigna se reparte entre todos. tipPct reemplaza la propina del ticket
 * (se calcula sobre el subtotal). Además devuelve currency, mode, tip, merchant y date.
 */
export function splitBill(receipt, opts = {}) {
  const r = receipt || { items: [] };
  const names = uniquePeople(opts.people);
  const mode = opts.mode === 'por-cosa' ? 'por-cosa' : 'igual';
  const currency = r.currency || 'GTQ';
  const items = r.items || [];
  const itemsTotal = round2(items.reduce((s, it) => s + it.price, 0));
  const ticketTip = Number(r.tip) || 0;
  const ticketTotal = Number(r.total) ? Number(r.total) : round2(itemsTotal + ticketTip);
  const base = round2(ticketTotal - ticketTip); // total sin propina (con IVA)
  const subtotal = Number(r.subtotal) || itemsTotal;
  const hasTipPct = opts.tipPct !== undefined && opts.tipPct !== null && opts.tipPct !== '';
  const tip = hasTipPct ? round2((subtotal * Number(opts.tipPct)) / 100) : round2(ticketTip);
  const total = round2(base + tip);

  const result = { total, people: [], rounding: 0, currency, mode, tip, merchant: r.merchant || '', date: r.date || '' };
  if (!names.length) return result;

  const people = names.map((name) => ({ name, amount: 0, items: [], exact: 0 }));
  const idx = new Map(names.map((n, i) => [n.toLowerCase(), i]));
  const extra = round2(base - itemsTotal); // IVA que no venía en los precios, o ajuste global

  if (mode === 'igual') {
    const n = names.length;
    for (const p of people) {
      p.exact = total / n;
      p.items.push({ name: `Tu parte de la cuenta (entre ${n})`, share: round2(base / n) });
      if (tip) p.items.push({ name: 'Propina', share: round2(tip / n) });
    }
  } else {
    const assign = opts.assign || {};
    const weight = new Array(names.length).fill(0);
    for (const it of items) {
      let who = (assign[it.id] || []).map((n) => idx.get(String(n).trim().toLowerCase())).filter((i) => i !== undefined);
      who = [...new Set(who)];
      if (!who.length) who = names.map((_, i) => i);
      const each = it.price / who.length;
      for (const i of who) {
        weight[i] += each;
        const label = who.length > 1 ? `${itemLabel(it)} (entre ${who.length})` : itemLabel(it);
        people[i].items.push({ name: label, share: round2(each) });
      }
    }
    const wsum = weight.reduce((s, w) => s + w, 0);
    people.forEach((p, i) => {
      const prop = wsum !== 0 ? weight[i] / wsum : 1 / names.length;
      const myExtra = extra * prop;
      const myTip = tip * prop;
      if (Math.abs(myExtra) >= 0.005) p.items.push({ name: myExtra > 0 ? 'IVA y otros cargos' : 'Descuento', share: round2(myExtra) });
      if (tip) p.items.push({ name: 'Propina', share: round2(myTip) });
      p.exact = weight[i] + myExtra + myTip;
    });
  }

  for (const p of people) p.amount = round2(p.exact);
  const diff = round2(total - people.reduce((s, p) => s + p.amount, 0));
  people[0].amount = round2(people[0].amount + diff);
  result.rounding = diff;
  result.people = people.map(({ name, amount, items: its }) => ({ name, amount, items: its }));
  return result;
}

/* ========================================================================== */
/* Mensajes para cobrar                                                       */
/* ========================================================================== */

function ofNote(note) {
  const n = String(note ?? '').trim();
  if (!n) return 'de la cuenta';
  if (/^(?:del|de la|de los|de las|de)\s/i.test(n)) return n;
  if (/^el\s/i.test(n)) return `del ${n.slice(3)}`;
  if (/^la\s/i.test(n)) return `de ${n}`;
  // Sin artículo: "almuerzo del sábado" -> "del almuerzo del sábado"; "cena" -> "de la cena".
  return /^[^\s]*a\b/i.test(n) ? `de la ${n}` : `del ${n}`;
}

/**
 * collectMessage(split, { payer, note }) -> { [name]: texto para WhatsApp }
 * Un mensaje amable por persona (menos quien pagó, por defecto people[0]), con el detalle.
 * note: "almuerzo del sábado" -> "Hola Ana 👋 del almuerzo del sábado te toca Q85.40: ..."
 */
export function collectMessage(split, { payer, note } = {}) {
  const people = (split && split.people) || [];
  const currency = (split && split.currency) || 'GTQ';
  const payerName = payer ? String(payer).trim() : people[0] && people[0].name;
  const out = {};
  for (const p of people) {
    if (payerName && p.name.toLowerCase() === payerName.toLowerCase()) continue;
    const detail = (p.items || []).filter((it) => Math.abs(it.share) >= 0.005).map((it) => `• ${it.name}: ${fmt(it.share, currency)}`);
    const lines = [`Hola ${p.name} 👋 ${ofNote(note)} te toca ${fmt(p.amount, currency)}:`, ...detail, ''];
    lines.push(`Cuando puedas me lo pasas, ¡gracias! 🙌`);
    out[p.name] = lines.join('\n');
  }
  return out;
}

export function whatsappLink(text) {
  return `https://wa.me/?text=${encodeURIComponent(String(text ?? ''))}`;
}

/* ========================================================================== */
/* Ticket de ejemplo                                                          */
/* ========================================================================== */

// DATOS 100% FICTICIOS: comercio, NIT, dirección y precios inventados para demostración.
export const SAMPLE_RECEIPT = [
  'SUPERMERCADO LA ECONOMICA, S.A.',
  'NIT: 1234567-8',
  '12 AVENIDA 5-20 ZONA 10, GUATEMALA',
  'TEL: 2222-0000',
  'FECHA: 14/11/2026 18:42',
  'CAJERO: MARIA L.   CAJA 03',
  'FACTURA SERIE A No. 004512',
  '-----------------------------',
  'POLLO ASADO ENTERO 89.00',
  '2 x Coca Cola 2L 15.50 31.00',
  'TORTILLAS 1 LB 8.00',
  '3 @ 4.25 AGUACATE 12.75',
  'ARROZ BLANCO 2 LB 11.50',
  'TOMATE 2 LB 9.80',
  'CEBOLLA 1 LB 4.50',
  'QUESO FRESCO 250G 22.00',
  'CREMA 200ML 12.75',
  '2 x PAN FRANCES BOLSA 14.00 28.00',
  'HELADO VAINILLA 1L 36.50',
  'CERVEZA GALLO 6 PACK 54.00',
  'DESCUENTO PROMO COCA COLA -6.00',
  '-----------------------------',
  'ARTICULOS: 16',
  'SUBTOTAL Q 313.80',
  'IVA 12% INCLUIDO Q 33.62',
  'TOTAL Q 313.80',
  'EFECTIVO Q 400.00',
  'CAMBIO Q 86.20',
  'GRACIAS POR SU COMPRA',
].join('\n');
