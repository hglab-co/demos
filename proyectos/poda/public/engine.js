// Poda — motor de detección de suscripciones y cobros recurrentes.
// ES module puro, sin dependencias. Corre en el navegador y en Node 22.
// Todo se procesa en local: nada se sube a ningún servidor.
// Contrato: ../CONTRATO.md

/* ========================================================================== */
/* Utilidades generales                                                       */
/* ========================================================================== */

const pad = (n) => String(n).padStart(2, '0');
const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

/** Mayúsculas, sin acentos, '+' como PLUS, todo lo no alfanumérico a espacio. */
const fold = (s) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/\+/g, ' PLUS ')
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim();

const stripAccents = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const isoFromUTC = (dt) => `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
const utcMs = (iso) => {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
};
const daysBetween = (a, b) => Math.round((utcMs(b) - utcMs(a)) / 86400000);

function addDays(iso, n) {
  return isoFromUTC(new Date(utcMs(iso) + n * 86400000));
}
function addMonths(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1 + n, 1));
  const dim = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(d, dim));
  return isoFromUTC(first);
}

const fmtDate = (iso) => {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
};

const MESES = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
];

function fmtMoney(amount, currency) {
  const n = Number(amount).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return currency === 'GTQ' ? `Q${n}` : `${currency} ${n}`;
}

// Tipos de cambio aproximados (unidades por 1 USD). Solo sirven para ordenar.
const RATES = {
  USD: 1, PAB: 1, GTQ: 7.7, MXN: 18, EUR: 0.92, COP: 4000, PEN: 3.75, CLP: 950, ARS: 1000,
  CRC: 520, HNL: 25, NIO: 37, DOP: 60, BRL: 5.2, CAD: 1.37, GBP: 0.79,
};
const toUSD = (amount, currency) => amount / (RATES[currency] || 1);

/* ========================================================================== */
/* Parseo de fechas y montos                                                  */
/* ========================================================================== */

const MONTH_NUM = {
  ene: 1, jan: 1, feb: 2, mar: 3, abr: 4, apr: 4, may: 5, jun: 6, jul: 7,
  ago: 8, aug: 8, sep: 9, set: 9, oct: 10, nov: 11, dic: 12, dec: 12,
};

function validYMD(y, m, d) {
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 1990 || y > 2100) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/** Devuelve 'YYYY-MM-DD' o null. Asume DD/MM/YYYY (Latinoamérica). */
function parseDate(input) {
  const s = stripAccents(input).trim().toLowerCase();
  if (!s) return null;
  let m;
  // Tras una fecha ISO solo se admite una hora ("2026-01-05 10:23"); así una celda
  // "2026/09/02   NETFLIX ..." de un texto pegado no se confunde con una fecha sola.
  if ((m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[t\s]\d{1,2}:\d{2}.*)?$/))) {
    const [y, mo, d] = [+m[1], +m[2], +m[3]];
    return validYMD(y, mo, d) ? `${y}-${pad(mo)}-${pad(d)}` : null;
  }
  if ((m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/))) {
    let [d, mo, y] = [+m[1], +m[2], +m[3]];
    if (y < 100) y += 2000;
    if (mo > 12 && d <= 12) [d, mo] = [mo, d];
    return validYMD(y, mo, d) ? `${y}-${pad(mo)}-${pad(d)}` : null;
  }
  if ((m = s.match(/^(\d{1,2})(?:\s+de)?[\s\-/.]+([a-z]{3,10})\.?(?:\s+de)?[\s\-/.,]+(\d{2}|\d{4})$/))) {
    const mo = MONTH_NUM[m[2].slice(0, 3)];
    let y = +m[3];
    if (y < 100) y += 2000;
    const d = +m[1];
    return mo && validYMD(y, mo, d) ? `${y}-${pad(mo)}-${pad(d)}` : null;
  }
  return null;
}

const CODES = 'US\\$|USD|GTQ|QTZ|MXN|EUR|COP|PEN|CRC|HNL|NIO|DOP|PAB|CLP|ARS|BRL|CAD|GBP';

const DATE_FIND = new RegExp(
  '(\\d{4}[-/.]\\d{1,2}[-/.]\\d{1,2}|\\d{1,2}[-/.]\\d{1,2}[-/.]\\d{2,4}|' +
    '\\d{1,2}(?:\\s+de)?[\\s\\-/.]+(?:ene|feb|mar|abr|may|jun|jul|ago|sep|set|oct|nov|dic|jan|apr|aug|dec)[a-z]*\\.?(?:\\s+de)?[\\s\\-/.,]+\\d{2,4})(?![\\d])',
  'i',
);

function normalizeCurrency(raw) {
  const s = fold(raw).replace(/ /g, '');
  if (!s) return null;
  if (['Q', 'GTQ', 'QTZ', 'GT', 'QUETZAL', 'QUETZALES'].includes(s)) return 'GTQ';
  if (['USD', 'US', 'DOLAR', 'DOLARES', 'DOLLAR', 'DOLLARS'].includes(s)) return 'USD';
  if (s === 'EUR' || s === 'EUROS' || s === 'EURO') return 'EUR';
  if (/^[A-Z]{3}$/.test(s) && RATES[s]) return s;
  if (/^[A-Z]{3}$/.test(s)) return s;
  return null;
}

/** Interpreta "1,234.50", "1.234,50", "45,5", "1.234" ... */
function parseNumberString(t) {
  if (!/\d/.test(t)) return NaN;
  const lastDot = t.lastIndexOf('.');
  const lastCom = t.lastIndexOf(',');
  let normalized;
  if (lastDot >= 0 && lastCom >= 0) {
    const dec = lastDot > lastCom ? '.' : ',';
    const thou = dec === '.' ? ',' : '.';
    normalized = t.split(thou).join('').replace(dec, '.');
  } else if (lastDot >= 0 || lastCom >= 0) {
    const sep = lastDot >= 0 ? '.' : ',';
    const idx = t.lastIndexOf(sep);
    const count = t.split(sep).length - 1;
    const after = t.length - idx - 1;
    const before = t.slice(0, idx);
    if (count > 1 || (after === 3 && before !== '' && before !== '0')) normalized = t.split(sep).join('');
    else normalized = t.replace(sep, '.');
  } else normalized = t;
  return Number(normalized);
}

/** parseMoney("Q1,234.50") -> { value, currency|null, credit, decimals } | null */
function parseMoney(raw) {
  let s = String(raw ?? '').trim();
  if (!s || !/\d/.test(s)) return null;
  let neg = false;
  let credit = false;
  let currency = null;
  let dollar = false; // "$" suelto: en México, Colombia, Chile... son pesos
  if (/^\(.*\)$/.test(s)) {
    neg = true;
    s = s.slice(1, -1);
  }
  const code = s.match(new RegExp(`(?:^|[^A-Za-z])(${CODES})(?![A-Za-z])`, 'i'));
  if (code) currency = code[1].toUpperCase() === 'US$' ? 'USD' : normalizeCurrency(code[1]);
  else if (/€/.test(s)) currency = 'EUR';
  else if (/(^|[^A-Za-z0-9])Q\s*(?=[\d.,])/i.test(s)) currency = 'GTQ';
  else if (/\$/.test(s)) {
    currency = 'USD';
    dollar = true;
  }
  const suffix = s.match(/(?:^|\s)(CR|CRED|DB|DR|DEB)\.?\s*-?$/i);
  if (suffix) credit = /^CR/i.test(suffix[1]);
  let t = s.replace(/US\$|[A-Za-z€$]/g, ' ').replace(/\s+/g, '');
  if (/-/.test(t)) neg = true;
  t = t.replace(/[^\d.,]/g, '');
  if (!t || /^[.,]+$/.test(t)) return null;
  // Rechaza cosas que claramente no son montos (p. ej. "12.34.56.78" como IP).
  const value = parseNumberString(t);
  if (!Number.isFinite(value)) return null;
  const decimals = /[.,]\d{1,2}$/.test(t) && !/[.,]\d{3}$/.test(t);
  return { value: neg ? -value : value, currency, dollar, credit, decimals: decimals || !!currency };
}

const CREDIT_RE =
  /\b(ABONO|DEPOSITO|NOMINA|SALARIO|SUELDO|PAGO RECIBIDO|TRANSFERENCIA RECIBIDA|INTERESES GANADOS|REEMBOLSO|DEVOLUCION|REVERSO|REVERSA|RECIBID[OA]|ACREDITAD[OA]|ACREDITACION)\b/;

function splitFields(line, d) {
  const out = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) {
      if (c === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i++;
        } else q = false;
      } else cur += c;
    } else if (c === '"' && cur.trim() === '') {
      q = true;
      cur = '';
    } else if (c === d) {
      out.push(cur.trim());
      cur = '';
    } else cur += c;
  }
  out.push(cur.trim());
  return out;
}

function detectDelimiter(lines) {
  let best = null;
  let bestCount = 0;
  for (const d of ['\t', ';', ',']) {
    let count = 0;
    for (const line of lines) {
      if (!line.includes(d)) continue;
      const f = splitFields(line, d);
      if (f.length >= 3 && f.some((x) => parseDate(x))) count++;
    }
    if (count > bestCount) {
      best = d;
      bestCount = count;
    }
  }
  return best;
}

function headerMap(fields) {
  const cols = {};
  fields.forEach((raw, i) => {
    const h = stripAccents(raw).toLowerCase().trim();
    if (!h) return;
    let key = null;
    if (/fecha|date/.test(h)) key = cols.date === undefined ? 'date' : null;
    else if (/saldo|balance/.test(h)) key = 'balance';
    else if (/debito|cargo|retiro|egreso|debit|withdraw|salida/.test(h)) key = 'debit';
    else if (/credito|abono|deposito|ingreso|credit|deposit|entrada/.test(h)) key = 'credit';
    else if (/moneda|currency|divisa/.test(h)) key = 'currency';
    else if (/monto|importe|valor|amount|total|cantidad/.test(h)) key = 'amount';
    else if (/^tipo|^d\/?c$|naturaleza/.test(h)) key = 'type';
    else if (/descrip|concepto|detalle|comercio|establecimiento|referencia|movimiento|merchant|narrativa|transaccion|glosa/.test(h))
      key = 'desc';
    if (key && cols[key] === undefined) cols[key] = i;
  });
  const recognized = Object.keys(cols).length;
  if (recognized >= 2 && (cols.date !== undefined || cols.desc !== undefined)) return cols;
  return null;
}

const CURRENCY_ONLY = new RegExp(`^(?:${CODES}|Q|\\$|€|DOLARES|QUETZALES)$`, 'i');

function rowFromFields(f, map) {
  let date = null;
  let desc = '';
  let money = null; // { value, currency, dollar }
  let currency = null;
  let kind = 'signed';
  let credit = false;
  let balance = null;
  let dollar = false;

  if (map && map.date !== undefined) {
    date = parseDate(f[map.date] ?? '');
    if (!date) return null;
    if (map.desc !== undefined) desc = f[map.desc] ?? '';
    if (map.currency !== undefined) currency = normalizeCurrency(f[map.currency] ?? '');
    if (map.debit !== undefined || map.credit !== undefined) {
      const dv = map.debit !== undefined ? parseMoney(f[map.debit] ?? '') : null;
      const cv = map.credit !== undefined ? parseMoney(f[map.credit] ?? '') : null;
      if (dv && dv.value !== 0) {
        money = { value: Math.abs(dv.value), currency: dv.currency, dollar: dv.dollar };
        kind = 'charge';
      } else if (cv && cv.value !== 0) {
        return null; // abono
      }
    }
    if (!money && map.amount !== undefined) {
      const mv = parseMoney(f[map.amount] ?? '');
      if (mv) {
        money = { value: mv.value, currency: mv.currency, dollar: mv.dollar };
        credit = mv.credit;
      }
    }
    if (map.balance !== undefined) balance = parseMoney(f[map.balance] ?? '');
    if (map.type !== undefined) {
      const t = fold(f[map.type] ?? '');
      if (/^(C|CR|CRED|CREDITO|ABONO|DEPOSITO)$/.test(t)) credit = true;
    }
    if (!desc) {
      desc = f
        .filter((x, i) => ![map.date, map.amount, map.debit, map.credit, map.currency, map.balance, map.type].includes(i) && x)
        .join(' ');
    }
  } else {
    const di = f.findIndex((x) => parseDate(x));
    if (di < 0) return null;
    date = parseDate(f[di]);
    const moneyCands = [];
    const textParts = [];
    f.forEach((x, i) => {
      if (i === di || !x) return;
      if (CURRENCY_ONLY.test(x.trim())) {
        currency = normalizeCurrency(x.trim().replace(/^\$$/, 'USD'));
        if (x.trim() === '$') dollar = true;
        return;
      }
      const mv = /^[^A-Za-z]*(?:(?:US\$|[A-Za-z]{1,3})\s*)?[-(]?\s*[\d.,]+\)?\s*(?:[A-Za-z]{2,3})?\s*-?$/.test(x) ? parseMoney(x) : null;
      if (mv) moneyCands.push(mv);
      else textParts.push(x);
    });
    desc = textParts.join(' ');
    const chosen = moneyCands.find((m) => m.decimals) || moneyCands[moneyCands.length - 1];
    if (chosen) {
      money = { value: chosen.value, currency: chosen.currency, dollar: chosen.dollar };
      credit = chosen.credit;
      // Lo que sigue al monto (columna Saldo) sirve para distinguir cargos de abonos.
      balance = moneyCands[moneyCands.indexOf(chosen) + 1] || null;
    }
  }
  if (!money) return null;
  return {
    date,
    description: desc,
    value: money.value,
    currency: currency || money.currency,
    dollar: dollar || (!currency && !!money.dollar),
    balance: balance ? balance.value : null,
    credit,
    kind,
  };
}

const TRAIL_MONEY = new RegExp(
  `(?:^|\\s)((?:[-(]\\s*)?(?:(?:${CODES}|Q|\\$|€)\\s*)?(?:[-(]\\s*)?\\d[\\d.,]*\\)?(?:\\s*(?:${CODES}|CR|DB|DR))?-?)\\s*$`,
  'i',
);

function rowFromText(line) {
  const m = DATE_FIND.exec(line);
  if (!m || m.index > 12) return null;
  const date = parseDate(m[0]);
  if (!date) return null;
  let rest = line.slice(m.index + m[0].length).trim();
  // segunda fecha (fecha valor)
  for (;;) {
    const m2 = DATE_FIND.exec(rest);
    if (m2 && m2.index === 0 && parseDate(m2[0])) rest = rest.slice(m2[0].length).trim();
    else break;
  }
  const tokens = [];
  for (let guard = 0; guard < 4; guard++) {
    rest = rest.replace(/\s+[-–—]+\s*$/, '');
    const mm = TRAIL_MONEY.exec(rest);
    if (!mm) break;
    const t = mm[1].trim();
    const parsed = parseMoney(t);
    if (!parsed) break;
    const qualifies = parsed.decimals;
    if (tokens.some((x) => x.q) && !qualifies) break;
    tokens.unshift({ t, q: qualifies, parsed });
    rest = rest.slice(0, mm.index).trim();
  }
  if (!tokens.length) return null;
  const chosen = tokens.find((x) => x.q) || tokens[tokens.length - 1];
  const p = chosen.parsed;
  // Un segundo monto a la derecha es el saldo corrido de la cuenta.
  const after = tokens[tokens.indexOf(chosen) + 1];
  const row = {
    date,
    description: rest,
    value: p.value,
    currency: p.currency,
    dollar: p.dollar,
    balance: after ? after.parsed.value : null,
    credit: p.credit,
    kind: 'signed',
  };
  // Montos sin decimales (COP, CLP...): "monto saldo" o "referencia monto saldo" son
  // ambiguos fila por fila. Se guarda la lectura alternativa y parseStatement decide
  // para todo el estado según si el saldo cuadra.
  if (!tokens.some((x) => x.q) && tokens.length >= 2) {
    const a = tokens[tokens.length - 2].parsed;
    const b = tokens[tokens.length - 1].parsed;
    row.alt = { value: a.value, balance: b.value, currency: a.currency || b.currency, dollar: a.dollar, credit: a.credit };
  }
  return row;
}

/* ---------- Pistas de moneda del encabezado ---------- */

// Países donde "$" suelto son pesos y no dólares.
const DOLLAR_PESOS = new Set(['MXN', 'COP', 'CLP', 'ARS', 'DOP', 'UYU', 'CUP']);

const HEADER_CURRENCY = [
  [/\b(MXN|PESOS MEXICANOS|BANORTE|BANAMEX|BBVA MEXICO)\b/g, 'MXN'],
  [/\b(COP|PESOS COLOMBIANOS|BANCOLOMBIA|DAVIVIENDA)\b/g, 'COP'],
  [/\b(CLP|PESOS CHILENOS)\b/g, 'CLP'],
  [/\b(ARS|PESOS ARGENTINOS)\b/g, 'ARS'],
  [/\b(PEN|SOLES)\b/g, 'PEN'],
  [/\b(EUR|EUROS?)\b/g, 'EUR'],
  [/\b(GTQ|QTZ|QUETZALES)\b/g, 'GTQ'],
  [/\b(USD|DOLARES|DOLLARS?)\b/g, 'USD'],
];

/**
 * Moneda que anuncia el encabezado del estado ("Moneda: MXN", "Importe (EUR)",
 * "valores en pesos colombianos"). Solo mira las líneas ANTES del primer movimiento
 * y solo si anuncia una única moneda; si no, devuelve null.
 */
function headerCurrency(linesBeforeFirstRow) {
  const text = fold(linesBeforeFirstRow.join(' ')) + (/€/.test(linesBeforeFirstRow.join(' ')) ? ' EUR' : '');
  const found = new Set();
  for (const [re, cur] of HEADER_CURRENCY) {
    re.lastIndex = 0;
    if (re.test(text)) found.add(cur);
  }
  return found.size === 1 ? [...found][0] : null;
}

const startsWithDate = (line, maxIndex) => {
  const m = DATE_FIND.exec(line);
  return !!m && m.index <= maxIndex && !!parseDate(m[0]);
};

const PAGE_NOISE = /^(?:pagina|page|saldo|total|subtotal|fecha|trans\b|posteo|continua|periodo|resumen)/i;

/**
 * Texto pegado desde un PDF: la descripción puede partirse en varias líneas y el
 * monto caer en la última (o solo en su línea). Une las líneas sueltas a la fila
 * de fecha que quedó incompleta.
 */
function rowsFromTextLines(lines) {
  const rows = [];
  let pending = null;
  let pendingLines = 0;
  const flush = () => {
    pending = null;
    pendingLines = 0;
  };
  for (const raw of lines) {
    const line = raw.trim();
    if (pending && !startsWithDate(line, 12)) {
      if (PAGE_NOISE.test(stripAccents(line)) || pendingLines >= 4) {
        flush();
        continue;
      }
      pending += ` ${line}`;
      pendingLines++;
      const row = rowFromText(pending);
      if (row) {
        rows.push(row);
        flush();
      }
      continue;
    }
    flush();
    const row = rowFromText(line);
    if (row) {
      rows.push(row);
    } else if (startsWithDate(line, 2)) {
      const m = DATE_FIND.exec(line);
      let rest = line.slice(m.index + m[0].length).trim();
      const m2 = DATE_FIND.exec(rest);
      if (m2 && m2.index === 0) rest = rest.slice(m2[0].length).trim();
      if (/[A-Za-z]{3}/.test(rest)) {
        pending = line;
        pendingLines = 0;
      }
    }
  }
  return rows;
}

const directionOf = (rows) => {
  const first = rows.find((r) => r.balance != null || r.alt);
  const last = [...rows].reverse().find((r) => r.balance != null || r.alt);
  return !first || first.date <= last.date;
};

/** Si "monto + saldo" cuadra fila contra fila en casi todo el estado, esa es la lectura correcta. */
function adoptBalanceColumn(rows) {
  const withAlt = rows.filter((r) => r.alt);
  if (withAlt.length < 3) return;
  const ascending = directionOf(rows);
  let pairs = 0;
  let ok = 0;
  for (let i = 0; i + 1 < rows.length; i++) {
    const a = rows[i];
    const b = rows[i + 1];
    if (!a.alt || !b.alt) continue;
    pairs++;
    const target = ascending ? b : a;
    const diff = ascending ? b.alt.balance - a.alt.balance : a.alt.balance - b.alt.balance;
    if (Math.abs(Math.abs(diff) - Math.abs(target.alt.value)) <= 0.011) ok++;
  }
  if (ok >= 2 && ok >= pairs * 0.5) {
    for (const r of withAlt) {
      r.value = r.alt.value;
      r.balance = r.alt.balance;
      r.credit = r.alt.credit;
      r.currency = r.alt.currency || r.currency;
      r.dollar = r.alt.dollar;
    }
  }
  for (const r of withAlt) delete r.alt;
}

/**
 * El saldo corrido confirma qué es cargo y qué es abono: si el saldo baja por el
 * monto de la fila, es un cargo; si sube, es un abono (aunque la descripción no lo diga).
 */
function applyBalanceDeltas(rows) {
  if (rows.filter((r) => r.balance != null).length < 2) return;
  const ascending = directionOf(rows);
  for (let i = 0; i + 1 < rows.length; i++) {
    const a = rows[i];
    const b = rows[i + 1];
    if (a.balance == null || b.balance == null) continue;
    const target = ascending ? b : a;
    const diff = ascending ? b.balance - a.balance : a.balance - b.balance;
    if (Math.abs(Math.abs(diff) - Math.abs(target.value)) > 0.011) continue;
    if (diff > 0) target.credit = true;
    else target.debit = true;
  }
}

/**
 * parseStatement(text) -> Transaction[]
 * Acepta CSV (, ; o tab) o texto pegado. Ignora encabezados, abonos y créditos.
 */
export function parseStatement(text) {
  // Las líneas reales de un estado miden unos cientos de caracteres. Se descartan las
  // descomunales (y se compactan los espacios repetidos) para que ninguna expresión
  // regular se vuelva lenta con texto hostil o corrupto.
  const lines = String(text ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/[\u00a0\u2000-\u200b\ufeff]/g, ' ')
    .split('\n')
    .map((l) => (l.length > 4000 ? '' : l.replace(/[ \t]{40,}/g, '  ')))
    .filter((l) => l.trim() && l.length <= 2000);
  let delim = detectDelimiter(lines);
  // El separador "|" (columnas pegadas del portal) se normaliza a tabulador.
  if (!delim && lines.filter((l) => l.includes('|') && splitFields(l, '|').length >= 3 && splitFields(l, '|').some((x) => parseDate(x))).length >= 2) {
    delim = '|';
  }
  let map = null;
  let rows = [];
  let firstRowAt = -1;
  if (delim) {
    for (let i = 0; i < lines.length; i++) {
      const f = splitFields(lines[i], delim);
      if (!f.some((x) => parseDate(x))) {
        const h = headerMap(f);
        if (h) map = h;
        continue;
      }
      const row = rowFromFields(f, map);
      if (row) {
        if (firstRowAt < 0) firstRowAt = i;
        rows.push(row);
      }
    }
  } else {
    firstRowAt = lines.findIndex((l) => startsWithDate(l, 12));
    rows = rowsFromTextLines(lines);
  }
  const hint = headerCurrency(firstRowAt > 0 ? lines.slice(0, firstRowAt) : []);
  adoptBalanceColumn(rows);
  applyBalanceDeltas(rows);

  // Columna única con signo: la señal mayoritaria son los cargos.
  const signed = rows.filter((r) => r.kind === 'signed' && !r.credit);
  const neg = signed.filter((r) => r.value < 0).length;
  const pos = signed.filter((r) => r.value > 0).length;
  const chargesNegative = neg > 0 && neg >= pos;

  const out = [];
  for (const r of rows) {
    if (r.credit) continue;
    const description = r.description.replace(/\s+/g, ' ').trim();
    if (!description) continue;
    if (!r.debit && CREDIT_RE.test(fold(description))) continue;
    let amount;
    if (r.kind === 'charge') amount = Math.abs(r.value);
    else if (chargesNegative) {
      if (r.value >= 0) continue;
      amount = Math.abs(r.value);
    } else {
      if (r.value <= 0) continue;
      amount = r.value;
    }
    amount = round2(amount);
    if (!(amount > 0)) continue;
    // "$" suelto en un estado en pesos son pesos; sin símbolo, la moneda del encabezado.
    let currency = r.currency;
    if (hint) {
      if (!currency) currency = hint;
      else if (r.dollar && DOLLAR_PESOS.has(hint)) currency = hint;
    }
    out.push({ date: r.date, description, amount, currency: currency || 'GTQ' });
  }
  return out
    .map((t, i) => [t, i])
    .sort((a, b) => (a[0].date < b[0].date ? -1 : a[0].date > b[0].date ? 1 : a[1] - b[1]))
    .map((x) => x[0]);
}

/* ========================================================================== */
/* Normalización de comercios                                                 */
/* ========================================================================== */

const LOCATIONS = new Set([
  'CIUDAD DE GUATEMALA', 'CIUDAD GUATEMALA', 'GUATEMALA CITY', 'GUATEMALA', 'GUATE', 'MIXCO', 'VILLA NUEVA',
  'VILLA CANALES', 'ANTIGUA', 'ANTIGUA GUATEMALA', 'QUETZALTENANGO', 'XELA', 'MEXICO', 'CDMX', 'PANAMA',
  'COSTA RICA', 'EL SALVADOR', 'HONDURAS', 'NICARAGUA', 'COLOMBIA', 'BOGOTA', 'USA', 'US', 'GT', 'GTM', 'MX',
  'CR', 'SV', 'HN', 'PA', 'NI', 'CO', 'CA', 'WA', 'NY', 'TX', 'FL', 'IE', 'LU', 'NL', 'GB', 'UK', 'DE', 'ES',
  'SE', 'AU', 'CL', 'PE', 'BR', 'AR', 'IRELAND', 'DUBLIN', 'LUXEMBOURG', 'STOCKHOLM', 'SYDNEY', 'SAN FRANCISCO',
  'CALIFORNIA', 'SEATTLE', 'NEW YORK', 'LOS GATOS', 'CUPERTINO', 'MOUNTAIN VIEW', 'AMSTERDAM', 'LONDON',
  'SAN JOSE', 'MIAMI', 'HELP UBER', 'ZONA',
]);

const PREFIX_RES = [
  /^(?:COMPRA POS|COMPRA|CONSUMO|POS|CARGO RECURRENTE|CARGO AUTOMATICO|PAGO RECURRENTE|DEBITO AUTOMATICO|RECURRENTE|CARGO|PAGO|TC|TD)\b[\s:.\-]*/,
  /^(?:PAYPAL|PP|SQ|SQUARE|TST|GOOGLE|DLO|DLOCAL|DL|STRIPE|MP|MERCADOPAGO|MERCADO PAGO|PAYU|PADDLE|2CO|FS|WWW)\s*\*\s*/,
  /^(?:DLOCAL|DLO)\s+/,
  /^(?:APPLE|ITUNES)\.COM\/BILL\s*/,
  /^(?:HTTPS?:\/\/)?WWW\./,
];

const tooRefLike = (tok) =>
  /^#/.test(tok) ||
  /^\d{3,}$/.test(tok) ||
  /^(?:REF|AUT|AUTH|NO|NUM|ID|TRX|TXN)\.?\d*$/.test(tok) ||
  ((tok.match(/\d/g) || []).length >= 2 && /^[A-Z0-9-]{6,}$/.test(tok));

/**
 * normalizeMerchant("PAYPAL *SPOTIFY P3F2A1B2C1 STOCKHOLM SE") -> "SPOTIFY"
 * Devuelve el nombre limpio en MAYÚSCULAS sin acentos.
 */
export function normalizeMerchant(description) {
  const original = stripAccents(description).toUpperCase().replace(/\s+/g, ' ').trim();
  let s = original;
  for (let changed = true; changed; ) {
    changed = false;
    for (const re of PREFIX_RES) {
      const n = s.replace(re, '');
      if (n !== s) {
        s = n.trim();
        changed = true;
      }
    }
  }
  s = s.replace(/\*+/g, ' ');
  s = s.replace(/([A-Z0-9-]+)\.(?:COM|NET|ORG|IO|AI|CO|GT|MX|APP|DEV|TV|ME)(?:\.[A-Z]{2})?(?:\/\S*)?/g, '$1');
  s = s.replace(/\([^)]*\)/g, ' ').replace(/[^A-Z0-9&+' ]+/g, ' ');
  let tokens = s.split(/\s+/).filter(Boolean).filter((t) => !tooRefLike(t));
  for (let guard = 0; guard < 8 && tokens.length > 1; guard++) {
    let popped = false;
    for (const n of [3, 2, 1]) {
      if (tokens.length <= n) continue;
      const tail = tokens.slice(-n).join(' ');
      if (LOCATIONS.has(tail) || (n === 1 && /^\d{1,2}$/.test(tail) && LOCATIONS.has(tokens[tokens.length - 2]))) {
        tokens = tokens.slice(0, -n);
        popped = true;
        break;
      }
    }
    if (!popped) break;
  }
  const out = tokens.join(' ').trim();
  return out || fold(original);
}

const titleCase = (s) =>
  s
    .toLowerCase()
    .split(' ')
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w))
    .join(' ');

/* ========================================================================== */
/* Diccionario de comercios                                                   */
/* ========================================================================== */

const hostOf = (url) => url.replace(/^https?:\/\//, '').split('/')[0].replace(/^www\./, '');

/** Pasos genéricos y prudentes: sin rutas de menú inventadas. */
function cancel(url, difficulty, extra) {
  const steps = [
    `Entra a tu cuenta en ${hostOf(url)}.`,
    'Ve a la sección de Suscripción, Plan o Facturación (el nombre puede variar).',
    'Elige Cancelar suscripción (o Administrar plan) y confirma.',
  ];
  if (extra) steps.push(extra);
  steps.push('Guarda el correo de confirmación y revisa que no aparezca otro cobro en tu próximo estado de cuenta.');
  return { url, steps, difficulty };
}

const STORE_NOTE = 'Si lo pagas desde el celular, puede estar cobrado por Apple o Google Play: cancela desde la tienda de aplicaciones.';

const M = (key, name, category, patterns, cancelInfo, extra = {}) => ({
  key,
  name,
  patterns,
  category,
  ...(cancelInfo ? { cancel: cancelInfo } : {}),
  ...extra,
});

/**
 * Orden importa: gana el primer comercio que coincide, así que los más
 * específicos van antes (p. ej. Apple iCloud antes del cargo genérico de Apple).
 * Extras opcionales: freq (frecuencia fija) y annualUsd (monto en USD a partir
 * del cual un cargo único probablemente es plan anual).
 */
export const MERCHANTS = [
  // IA
  M('chatgpt', 'ChatGPT (OpenAI)', 'IA', ['CHATGPT', 'CHAT GPT', 'OPENAI'], cancel('https://chatgpt.com/', 'fácil', STORE_NOTE)),
  M('claude', 'Claude (Anthropic)', 'IA', ['CLAUDE AI', 'CLAUDE', 'ANTHROPIC'], cancel('https://claude.ai/settings/billing', 'fácil', STORE_NOTE)),
  M('midjourney', 'Midjourney', 'IA', ['MIDJOURNEY'], cancel('https://www.midjourney.com/account', 'fácil'), { annualUsd: 90 }),
  M('perplexity', 'Perplexity', 'IA', ['PERPLEXITY'], cancel('https://www.perplexity.ai/settings/account', 'fácil'), { annualUsd: 100 }),
  M('gemini', 'Gemini (Google AI)', 'IA', ['GEMINI', 'GOOGLE ONE AI', 'GOOGLE AI PRO', 'GOOGLE AI ULTRA']),
  M('cursor', 'Cursor', 'IA', ['CURSOR AI', 'CURSOR', 'ANYSPHERE'], cancel('https://cursor.com/dashboard', 'fácil')),
  M('elevenlabs', 'ElevenLabs', 'IA', ['ELEVENLABS', 'ELEVEN LABS'], cancel('https://elevenlabs.io/app/subscription', 'fácil')),
  M('runway', 'Runway', 'IA', ['RUNWAYML', 'RUNWAY ML']),
  M('suno', 'Suno', 'IA', ['SUNO AI', 'SUNO']),

  // Streaming
  M('netflix', 'Netflix', 'Streaming', ['NETFLIX'], cancel('https://www.netflix.com/cancelplan', 'fácil')),
  M('disney-plus', 'Disney+', 'Streaming', ['DISNEY PLUS', 'DISNEYPLUS', 'DISNEY'], cancel('https://www.disneyplus.com/account', 'fácil', STORE_NOTE)),
  M('star-plus', 'Star+', 'Streaming', ['STAR PLUS', 'STARPLUS']),
  M('max', 'Max (HBO)', 'Streaming', ['HBO MAX', 'HBOMAX', 'MAX COM', 'HBO'], cancel('https://www.max.com/', 'fácil', STORE_NOTE)),
  M('prime-video', 'Prime Video', 'Streaming', ['PRIME VIDEO', 'PRIMEVIDEO', 'AMAZON VIDEO', 'AMZN VIDEO'], cancel('https://www.amazon.com/gp/primecentral', 'fácil')),
  M('amazon-prime', 'Amazon Prime', 'Streaming', ['AMAZON PRIME', 'AMZN PRIME', 'PRIME MEMBERSHIP'], cancel('https://www.amazon.com/gp/primecentral', 'fácil'), { annualUsd: 80 }),
  M('youtube-music', 'YouTube Music', 'Música', ['YOUTUBE MUSIC', 'YOUTUBEMUSIC'], cancel('https://www.youtube.com/paid_memberships', 'fácil', STORE_NOTE)),
  M('youtube-premium', 'YouTube Premium', 'Streaming', ['YOUTUBE PREMIUM', 'YOUTUBEPREMIUM', 'YOUTUBE'], cancel('https://www.youtube.com/paid_memberships', 'fácil', STORE_NOTE)),
  M('apple-tv', 'Apple TV+', 'Streaming', ['APPLE TV', 'APPLETV'], cancel('https://apps.apple.com/account/subscriptions', 'fácil', 'En el iPhone también puedes ir a Ajustes > tu nombre > Suscripciones.')),
  M('crunchyroll', 'Crunchyroll', 'Streaming', ['CRUNCHYROLL'], cancel('https://www.crunchyroll.com/account/membership', 'fácil', STORE_NOTE)),
  M('paramount-plus', 'Paramount+', 'Streaming', ['PARAMOUNT PLUS', 'PARAMOUNT'], cancel('https://www.paramountplus.com/account/', 'fácil', STORE_NOTE)),
  M('vix', 'ViX', 'Streaming', ['VIX PREMIUM', 'VIX COM', 'VIX']),
  M('claro-video', 'Claro video', 'Streaming', ['CLARO VIDEO', 'CLAROVIDEO']),
  M('directv-go', 'DGO / DirecTV Go', 'Streaming', ['DIRECTV GO', 'DGO']),
  M('twitch', 'Twitch', 'Streaming', ['TWITCH']),

  // Música
  M('spotify', 'Spotify', 'Música', ['SPOTIFY'], cancel('https://www.spotify.com/account/subscription/', 'fácil', 'Si lo pagas con tu operador o con Apple, puede cancelarse solo desde ahí.')),
  M('apple-music', 'Apple Music', 'Música', ['APPLE MUSIC'], cancel('https://apps.apple.com/account/subscriptions', 'fácil', 'En el iPhone también puedes ir a Ajustes > tu nombre > Suscripciones.')),
  M('tidal', 'Tidal', 'Música', ['TIDAL']),
  M('deezer', 'Deezer', 'Música', ['DEEZER'], cancel('https://www.deezer.com/account/subscription', 'fácil')),
  M('amazon-music', 'Amazon Music', 'Música', ['AMAZON MUSIC']),
  M('soundcloud', 'SoundCloud', 'Música', ['SOUNDCLOUD']),

  // Nube
  M('apple-icloud', 'iCloud (Apple)', 'Nube', ['ICLOUD', 'APPLE ICLOUD'], cancel('https://apps.apple.com/account/subscriptions', 'fácil', 'En el iPhone también puedes ir a Ajustes > tu nombre > iCloud > Administrar almacenamiento.')),
  M('google-one', 'Google One', 'Nube', ['GOOGLE ONE', 'GOOGLE STORAGE'], cancel('https://one.google.com/settings', 'fácil')),
  M('dropbox', 'Dropbox', 'Nube', ['DROPBOX'], cancel('https://www.dropbox.com/account/plan', 'fácil'), { annualUsd: 80 }),
  M('cloudflare', 'Cloudflare', 'Nube', ['CLOUDFLARE'], cancel('https://dash.cloudflare.com/', 'media')),
  M('hostinger', 'Hostinger', 'Nube', ['HOSTINGER'], cancel('https://hpanel.hostinger.com/', 'media', 'Revisa si tu plan tiene devolución o renovación automática.'), { annualUsd: 25 }),
  M('godaddy', 'GoDaddy', 'Nube', ['GODADDY', 'GO DADDY'], cancel('https://account.godaddy.com/subscriptions', 'media', 'Desactiva la renovación automática del dominio o producto que quieras soltar.'), { freq: 'anual' }),
  M('namecheap', 'Namecheap', 'Nube', ['NAMECHEAP'], null, { freq: 'anual' }),
  M('vercel', 'Vercel', 'Nube', ['VERCEL']),
  M('digitalocean', 'DigitalOcean', 'Nube', ['DIGITALOCEAN', 'DIGITAL OCEAN']),
  M('google-workspace', 'Google Workspace', 'Nube', ['GOOGLE WORKSPACE', 'GSUITE', 'G SUITE']),

  // Software
  M('apple-servicios', 'Apple (servicios)', 'Software', ['APPLE COM BILL', 'ITUNES COM BILL', 'ITUNES', 'APPLE SERVICES'], cancel('https://apps.apple.com/account/subscriptions', 'fácil', 'En el iPhone también puedes ir a Ajustes > tu nombre > Suscripciones.')),
  M('adobe', 'Adobe', 'Software', ['ADOBE'], cancel('https://account.adobe.com/plans', 'media', 'Revisa si hay cargo por cancelar antes de terminar el plan anual.'), { annualUsd: 250 }),
  M('microsoft-365', 'Microsoft 365', 'Software', ['MICROSOFT 365', 'MICROSOFT365', 'OFFICE 365', 'MSFT 365', 'MICROSOFT OFFICE'], cancel('https://account.microsoft.com/services', 'media'), { annualUsd: 45 }),
  M('canva', 'Canva', 'Software', ['CANVA'], cancel('https://www.canva.com/settings', 'fácil', STORE_NOTE), { annualUsd: 60 }),
  M('notion', 'Notion', 'Software', ['NOTION'], cancel('https://www.notion.so/', 'fácil'), { annualUsd: 50 }),
  M('zoom', 'Zoom', 'Software', ['ZOOM US', 'ZOOM COM', 'ZOOM VIDEO', 'ZOOM'], cancel('https://zoom.us/billing', 'fácil'), { annualUsd: 100 }),
  M('slack', 'Slack', 'Software', ['SLACK']),
  M('github', 'GitHub', 'Software', ['GITHUB'], cancel('https://github.com/settings/billing', 'fácil'), { annualUsd: 40 }),
  M('shopify', 'Shopify', 'Software', ['SHOPIFY'], cancel('https://admin.shopify.com/', 'media', 'Antes de pausar o cerrar la tienda, revisa si tienes apps de pago instaladas.')),
  M('grammarly', 'Grammarly', 'Software', ['GRAMMARLY'], cancel('https://account.grammarly.com/subscription', 'media'), { annualUsd: 40 }),
  M('capcut', 'CapCut', 'Software', ['CAPCUT'], null),
  M('figma', 'Figma', 'Software', ['FIGMA']),
  M('1password', '1Password', 'Software', ['1PASSWORD'], null, { annualUsd: 20 }),
  M('nordvpn', 'NordVPN', 'Software', ['NORDVPN', 'NORD VPN'], null, { annualUsd: 60 }),
  M('expressvpn', 'ExpressVPN', 'Software', ['EXPRESSVPN', 'EXPRESS VPN'], null, { annualUsd: 60 }),
  M('proton', 'Proton', 'Software', ['PROTON'], null, { annualUsd: 40 }),
  M('todoist', 'Todoist', 'Software', ['TODOIST'], null, { annualUsd: 30 }),
  M('mailchimp', 'Mailchimp', 'Software', ['MAILCHIMP']),
  M('linkedin-premium', 'LinkedIn Premium', 'Software', ['LINKEDIN'], cancel('https://www.linkedin.com/premium/manage', 'media'), { annualUsd: 120 }),
  M('duolingo', 'Duolingo', 'Software', ['DUOLINGO'], cancel('https://www.duolingo.com/settings', 'fácil', STORE_NOTE), { annualUsd: 50 }),

  // Juegos
  M('xbox-game-pass', 'Xbox Game Pass', 'Juegos', ['XBOX GAME PASS', 'GAME PASS', 'XBOX'], cancel('https://account.microsoft.com/services', 'fácil')),
  M('playstation-plus', 'PlayStation Plus', 'Juegos', ['PLAYSTATION PLUS', 'PLAYSTATION', 'PSN', 'SONY INTERACTIVE']),
  M('nintendo', 'Nintendo Switch Online', 'Juegos', ['NINTENDO']),
  M('ea-play', 'EA Play', 'Juegos', ['EA PLAY', 'ELECTRONIC ARTS']),

  // Gimnasio
  M('smart-fit', 'Smart Fit', 'Gimnasio', ['SMART FIT', 'SMARTFIT'], cancel('https://www.smartfit.com.gt/', 'difícil', 'Muchos gimnasios piden cancelar en la sucursal o por escrito: revisa tu contrato antes de pedirlo.')),
  M('golds-gym', "Gold's Gym", 'Gimnasio', ['GOLDS GYM', 'GOLD S GYM']),
  M('bodytech', 'Bodytech', 'Gimnasio', ['BODYTECH', 'BODY TECH']),
  M('wellhub', 'Wellhub (Gympass)', 'Gimnasio', ['WELLHUB', 'GYMPASS']),
  M('strava', 'Strava', 'Gimnasio', ['STRAVA'], null, { annualUsd: 40 }),

  // Telefonía
  M('tigo', 'Tigo', 'Telefonía', ['TIGO'], cancel('https://www.tigo.com.gt/', 'difícil', 'Suele requerir llamada, WhatsApp oficial o visita a una agencia; pide un número de caso.')),
  M('claro', 'Claro', 'Telefonía', ['CLARO', 'TELGUA'], cancel('https://www.claro.com.gt/', 'difícil', 'Suele requerir llamada, mensaje oficial o visita a una agencia; pide un número de caso.')),
  M('movistar', 'Movistar', 'Telefonía', ['MOVISTAR']),
  M('starlink', 'Starlink', 'Telefonía', ['STARLINK']),

  // Noticias
  M('nyt', 'The New York Times', 'Noticias', ['NEW YORK TIMES', 'NYTIMES', 'NYT']),
  M('medium', 'Medium', 'Noticias', ['MEDIUM COM', 'MEDIUM MEMBERSHIP']),
  M('substack', 'Substack', 'Noticias', ['SUBSTACK']),
  M('economist', 'The Economist', 'Noticias', ['THE ECONOMIST', 'ECONOMIST']),
  M('prensa-libre', 'Prensa Libre', 'Noticias', ['PRENSA LIBRE']),

  // Otro
  M('uber-one', 'Uber One', 'Otro', ['UBER ONE']),
  M('rappi-prime', 'Rappi Prime', 'Otro', ['RAPPI PRIME', 'RAPPIPRIME']),
  M('pedidosya-plus', 'PedidosYa Plus', 'Otro', ['PEDIDOSYA PLUS', 'PEDIDOS YA PLUS', 'PEDIDOSYA PRIME']),
  M('tinder', 'Tinder', 'Otro', ['TINDER']),
  M('bumble', 'Bumble', 'Otro', ['BUMBLE']),
  M('audible', 'Audible', 'Otro', ['AUDIBLE'], cancel('https://www.audible.com/account/overview', 'fácil')),
  M('kindle-unlimited', 'Kindle Unlimited', 'Otro', ['KINDLE UNLIMITED', 'KINDLE']),
  M('meli-plus', 'Meli+ (Mercado Libre)', 'Otro', ['MELI PLUS', 'MELIPLUS']),
  M('patreon', 'Patreon', 'Otro', ['PATREON']),
];

const compiledCache = new WeakMap();
function compilePatterns(merchant) {
  const cached = compiledCache.get(merchant);
  if (cached && cached.src === merchant.patterns) return cached.tests;
  const list = Array.isArray(merchant.patterns) ? merchant.patterns : [merchant.patterns];
  const tests = list.map((p) => {
    if (p instanceof RegExp) return (folded) => p.test(folded);
    const f = fold(p);
    const re = new RegExp(f.length >= 6 ? `(?:^| )${escapeRe(f)}` : `(?:^| )${escapeRe(f)}(?: |$)`);
    return (folded) => re.test(folded);
  });
  compiledCache.set(merchant, { src: merchant.patterns, tests });
  return tests;
}

/** Devuelve el comercio del diccionario que coincide con la descripción, o null. */
export function matchMerchant(description) {
  const folded = fold(description);
  if (!folded) return null;
  for (const m of MERCHANTS) {
    if (compilePatterns(m).some((t) => t(folded))) return m;
  }
  return null;
}

/* ========================================================================== */
/* Detección de recurrentes                                                   */
/* ========================================================================== */

const FREQ = {
  semanal: { lo: 6, hi: 8, days: 7, perYear: 52 },
  mensual: { lo: 26, hi: 35, days: 30, perYear: 12 },
  trimestral: { lo: 85, hi: 95, days: 91, perYear: 4 },
  anual: { lo: 350, hi: 380, days: 365, perYear: 1 },
};
const FREQ_ORDER = ['mensual', 'trimestral', 'anual', 'semanal'];
const ACTIVE_DAYS = { semanal: 7, mensual: 31, trimestral: 92, anual: 366 };

const SMALL_LIMIT = { USD: 1, EUR: 1, PAB: 1, GTQ: 8, MXN: 20, COP: 4000 };
const isSmall = (tx) => tx.amount <= (SMALL_LIMIT[tx.currency] ?? 1);

// Movimientos que se repiten pero no son suscripciones: cajeros, transferencias, pagos de tarjeta y
// comercios de compra diaria (gasolineras, restaurantes...). Solo aplica si el comercio no está en el diccionario.
const NOT_A_SUBSCRIPTION = new RegExp(
  '^(?:RETIRO|RETIRADA|DISPOSICION|CAJERO|ATM|TRANSFERENCIA|TRANSF|TRF|SPEI|ACH|BIZUM|PAGO (?:DE |A )?(?:TARJETA|TC)|PAGO TARJETA|' +
    'ABONO|DEPOSITO|INTERESES?|IMPUESTO|COMISION)\\b|' +
    '\\b(?:CAJERO|ATM|GASOLINERA|SERVICENTRO|RESTAURANTE|SUPERMERCADO|HIPERMERCADO|FARMACIA|PEAJE|' +
    'PANADERIA|CARNICERIA|FERRETERIA|LIBRERIA|CAFETERIA)\\b',
);

const similar = (prev, next, tol) => prev > 0 && Math.abs(next - prev) / prev <= tol;

function nextDateFor(lastDate, frequency) {
  if (frequency === 'semanal') return addDays(lastDate, 7);
  if (frequency === 'mensual') return addMonths(lastDate, 1);
  if (frequency === 'trimestral') return addMonths(lastDate, 3);
  return addMonths(lastDate, 12);
}

const monthlyOf = (amount, f) => round2((amount * FREQ[f].perYear) / 12);
const annualOf = (amount, f) => round2(amount * FREQ[f].perYear);

function amountOK(lane, tx) {
  const prev = lane[lane.length - 1];
  if (similar(prev.amount, tx.amount, 0.25)) return true;
  // Prueba / verificación seguida de cobro completo.
  return lane.every(isSmall) && !isSmall(tx) && tx.amount >= prev.amount * 2;
}

function buildLanes(txs, freq) {
  const { lo, hi, days } = FREQ[freq];
  const lanes = [];
  for (const tx of txs) {
    let best = null;
    let bestScore = Infinity;
    for (const lane of lanes) {
      const last = lane[lane.length - 1];
      const d = daysBetween(last.date, tx.date);
      if (d < lo || d > hi || !amountOK(lane, tx)) continue;
      const score = Math.abs(d - days);
      if (score < bestScore) {
        best = lane;
        bestScore = score;
      }
    }
    if (best) best.push(tx);
    else lanes.push([tx]);
  }
  return lanes;
}

/** Separa los cargos de un mismo comercio en "carriles" (series periódicas). */
function extractLanes(txs) {
  let remaining = txs.slice();
  const found = [];
  for (;;) {
    let best = null;
    for (const freq of FREQ_ORDER) {
      const lanes = buildLanes(remaining, freq).filter((l) => l.length >= 2);
      const cover = lanes.reduce((s, l) => s + l.length * l.length, 0);
      if (cover > 0 && (!best || cover > best.cover)) best = { freq, lanes, cover };
    }
    if (!best) break;
    for (const lane of best.lanes) found.push({ freq: best.freq, txs: lane });
    const taken = new Set(best.lanes.flat());
    remaining = remaining.filter((t) => !taken.has(t));
  }
  return { lanes: found, singles: remaining };
}

function slug(s) {
  return (
    fold(s)
      .toLowerCase()
      .replace(/ /g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'cobro'
  );
}

const cloneCancel = (c) => (c ? { url: c.url, steps: c.steps.slice(), difficulty: c.difficulty } : null);

/**
 * detectRecurring(transactions) -> Subscription[] (ordenado por annualCost desc, normalizado)
 */
export function detectRecurring(transactions) {
  const txs = (transactions || [])
    .filter((t) => t && /^\d{4}-\d{2}-\d{2}$/.test(t.date) && Number.isFinite(t.amount) && t.amount >= 0)
    .map((t) => ({ ...t, currency: t.currency || 'GTQ' }));
  if (!txs.length) return [];
  const refDate = txs.reduce((m, t) => (t.date > m ? t.date : m), txs[0].date);

  // Agrupar por comercio (diccionario o descripción normalizada) y moneda.
  const groups = new Map();
  for (const t of txs) {
    const merchant = matchMerchant(t.description);
    // Retiros de cajero, transferencias, pagos de tarjeta, etc. no son suscripciones.
    if (!merchant && NOT_A_SUBSCRIPTION.test(fold(t.description))) continue;
    // Cafés, comida rápida, delivery, viajes en app... se repiten pero son gastos hormiga (ver detectAntSpending).
    if (!merchant && isAntMerchant(t.description)) continue;
    const clean = merchant ? null : normalizeMerchant(t.description);
    const key = merchant ? merchant.key : `x-${slug(clean)}`;
    const gk = `${key}|${t.currency}`;
    if (!groups.has(gk)) groups.set(gk, { key, merchant, clean, currency: t.currency, txs: [] });
    groups.get(gk).txs.push(t);
  }

  const subs = [];
  const idCount = new Map();
  const uniqueId = (base) => {
    const n = (idCount.get(base) || 0) + 1;
    idCount.set(base, n);
    return n === 1 ? base : `${base}-${n}`;
  };

  for (const g of groups.values()) {
    // Ninguna suscripción real acumula cientos de cobros en un estado: se acota para no colgar la página.
    const sorted = g.txs
      .slice()
      .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
      .slice(-400);
    const { lanes, singles } = extractLanes(sorted);
    lanes.sort((a, b) => (a.txs[0].date < b.txs[0].date ? -1 : 1));
    const made = [];

    // Comercio fuera del diccionario con varias series que se cruzan en el tiempo y
    // montos parecidos: es un lugar donde compras seguido (gasolinera, parqueo), no
    // dos cuentas de un servicio.
    const habitual =
      !g.merchant &&
      lanes.some((a, i) =>
        lanes.some((b, j) => {
          if (j <= i) return false;
          const overlap = a.txs[0].date <= b.txs[b.txs.length - 1].date && b.txs[0].date <= a.txs[a.txs.length - 1].date;
          const mean = (l) => l.txs.reduce((x, t) => x + t.amount, 0) / l.txs.length;
          return overlap && similar(mean(a), mean(b), 0.25);
        }),
      );

    for (const { freq, txs: lane } of lanes) {
      const trial = lane.length >= 2 && isSmall(lane[0]) && !isSmall(lane[1]) && lane[1].amount >= lane[0].amount * 2;
      const full = trial ? lane.slice(1) : lane;
      if (!g.merchant) {
        // Comercios fuera del diccionario: exigir más evidencia.
        if (habitual) continue;
        // Muchos más cargos que los de la serie: compras sueltas, no una cuota.
        if (g.txs.length > lane.length * 2) continue;
        // Cuota fija: salvo el último cobro (puede ser un aumento), los montos casi no varían.
        const base = full.length >= 3 ? full.slice(0, -1) : full;
        const amounts = base.map((t) => t.amount);
        if (Math.max(...amounts) > Math.min(...amounts) * 1.1) continue;
        if (freq === 'semanal' && lane.length < 4) continue;
      }
      const last = lane[lane.length - 1];
      let confidence;
      if (full.length >= 3) confidence = 'alta';
      else if (full.length === 2) confidence = g.merchant ? 'alta' : 'media';
      else confidence = 'media';
      made.push({ lane, full, trial, freq, last, confidence });
    }

    // Cargos únicos: solo si el comercio está en el diccionario y no hay series.
    if (!lanes.length && g.merchant && singles.length) {
      const last = singles[singles.length - 1];
      const m = g.merchant;
      const freq = m.freq || (m.annualUsd && toUSD(last.amount, last.currency) >= m.annualUsd ? 'anual' : 'mensual');
      const next = nextDateFor(last.date, freq);
      if (daysBetween(next, refDate) <= 10) {
        made.push({
          lane: [last],
          full: [last],
          trial: false,
          freq,
          last,
          confidence: m.freq ? 'media' : 'baja',
          single: true,
        });
      }
    }

    for (const item of made) {
      const { lane, full, trial, freq, last, confidence, single } = item;
      const m = g.merchant;
      const nextDate = nextDateFor(last.date, freq);
      const alerts = [];

      // aumento
      if (full.length >= 2) {
        const prev = full[full.length - 2].amount;
        if (prev > 0 && last.amount > prev * 1.03) {
          const pct = ((last.amount - prev) / prev) * 100;
          alerts.push({
            type: 'aumento',
            message: `Subió de ${fmtMoney(prev, last.currency)} a ${fmtMoney(last.amount, last.currency)} (+${pct.toFixed(1)}%)`,
          });
        }
      }

      // prueba
      if (trial) {
        alerts.push({
          type: 'prueba',
          message: `Empezó con un cargo de prueba de ${fmtMoney(lane[0].amount, lane[0].currency)} (${fmtDate(lane[0].date)}) y luego pasó al precio completo: ${fmtMoney(last.amount, last.currency)}. Si no lo quieres, cancela antes del próximo cobro (${fmtDate(nextDate)}).`,
        });
      } else if (single && m && isSmall(last) && daysBetween(last.date, refDate) <= 35) {
        alerts.push({
          type: 'prueba',
          message: `Cargo pequeño de ${fmtMoney(last.amount, last.currency)} el ${fmtDate(last.date)}: parece una verificación o prueba gratis. Si no lo reconoces, revisa antes de que llegue el cobro completo.`,
        });
      }

      // anual-proximo
      if (freq === 'anual') {
        const left = daysBetween(refDate, nextDate);
        if (left >= 0 && left <= 45) {
          alerts.push({
            type: 'anual-proximo',
            message: `Renueva en ${left} ${left === 1 ? 'día' : 'días'} (${fmtDate(nextDate)}): se cobrarán ${fmtMoney(last.amount, last.currency)}.`,
          });
        }
      }

      subs.push({
        id: uniqueId(g.key),
        name: m ? m.name : titleCase(g.clean),
        merchantKey: g.key,
        category: m ? m.category : 'Otro',
        amount: last.amount,
        currency: last.currency,
        frequency: freq,
        lastDate: last.date,
        nextDate,
        monthlyCost: monthlyOf(last.amount, freq),
        annualCost: annualOf(last.amount, freq),
        confidence,
        occurrences: lane.map((t) => ({ ...t })),
        alerts,
        cancel: cloneCancel(m && m.cancel),
      });
    }
  }

  // duplicado: dos suscripciones activas del mismo servicio.
  const byKey = new Map();
  for (const s of subs) {
    if (daysBetween(s.lastDate, refDate) > ACTIVE_DAYS[s.frequency] * 1.5) continue;
    if (!byKey.has(s.merchantKey)) byKey.set(s.merchantKey, []);
    byKey.get(s.merchantKey).push(s);
  }
  for (const list of byKey.values()) {
    if (list.length < 2) continue;
    const amounts = list.map((s) => fmtMoney(s.amount, s.currency));
    let text = amounts.length === 2 ? amounts.join(' y ') : `${amounts.slice(0, -1).join(', ')} y ${amounts[amounts.length - 1]}`;
    if (new Set(list.map((s) => s.frequency)).size === 1) {
      text += { semanal: ' a la semana', mensual: ' al mes', trimestral: ' por trimestre', anual: ' al año' }[list[0].frequency];
    }
    for (const s of list) {
      s.alerts.unshift({
        type: 'duplicado',
        message: `Tienes ${list.length} suscripciones activas de ${s.name} (${text}). Si es el mismo servicio, podrías quedarte con una sola.`,
      });
    }
  }

  return subs.sort(
    (a, b) => toUSD(b.annualCost, b.currency) - toUSD(a.annualCost, a.currency) || a.name.localeCompare(b.name),
  );
}

/* ========================================================================== */
/* Resumen                                                                    */
/* ========================================================================== */

/**
 * summarize(subscriptions, decisions?) -> { count, monthlyByCurrency, annualByCurrency, savingsAnnualByCurrency }
 * decisions: { [id]: 'conservar' | 'dudar' | 'podar' }
 */
export function summarize(subscriptions, decisions = {}) {
  const monthlyByCurrency = {};
  const annualByCurrency = {};
  const savingsAnnualByCurrency = {};
  const subs = subscriptions || [];
  for (const s of subs) {
    monthlyByCurrency[s.currency] = round2((monthlyByCurrency[s.currency] || 0) + s.monthlyCost);
    annualByCurrency[s.currency] = round2((annualByCurrency[s.currency] || 0) + s.annualCost);
    if (decisions && decisions[s.id] === 'podar') {
      savingsAnnualByCurrency[s.currency] = round2((savingsAnnualByCurrency[s.currency] || 0) + s.annualCost);
    }
  }
  return { count: subs.length, monthlyByCurrency, annualByCurrency, savingsAnnualByCurrency };
}

/* ========================================================================== */
/* Calendario .ics (RFC 5545)                                                 */
/* ========================================================================== */

const icsEscape = (t) =>
  String(t ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');

/** Pliega líneas a 75 octetos sin partir caracteres UTF-8. */
function foldLine(line) {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const parts = [];
  let cur = '';
  let bytes = 0;
  let limit = 75;
  for (const ch of line) {
    const b = enc.encode(ch).length;
    if (bytes + b > limit) {
      parts.push(cur);
      cur = '';
      bytes = 0;
      limit = 74; // el espacio inicial de la continuación cuenta
    }
    cur += ch;
    bytes += b;
  }
  parts.push(cur);
  return parts.join('\r\n ');
}

/** buildIcs(subscriptions) -> string (VCALENDAR, CRLF, un VEVENT por próxima renovación, alarma -P3D) */
export function buildIcs(subscriptions) {
  const now = new Date();
  const stamp = `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}T${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}Z`;
  const rand = Math.random().toString(36).slice(2, 8);
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//hglab.co//Poda//ES',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:Poda - renovaciones',
  ];
  (subscriptions || []).forEach((s, i) => {
    if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s.nextDate || '')) return;
    const money = fmtMoney(s.amount, s.currency);
    const desc = [
      `${s.name} se renueva (${s.frequency}) por ${money}.`,
      s.alerts && s.alerts.length ? `Ojo: ${s.alerts.map((a) => a.message).join(' ')}` : '',
      s.cancel && s.cancel.url ? `Para cancelar: ${s.cancel.url}` : '',
      'Creado con Poda (hglab.co).',
    ]
      .filter(Boolean)
      .join('\n');
    lines.push(
      'BEGIN:VEVENT',
      `UID:poda-${slug(s.id || s.name)}-${s.nextDate.replace(/-/g, '')}-${i}-${rand}@poda.hglab.co`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${s.nextDate.replace(/-/g, '')}`,
      `SUMMARY:${icsEscape(`Renovación de ${s.name}: ${money}`)}`,
      `DESCRIPTION:${icsEscape(desc)}`,
      'TRANSP:TRANSPARENT',
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${icsEscape(`En 3 días se renueva ${s.name} (${money}). ¿Lo conservas o lo podas?`)}`,
      'TRIGGER:-P3D',
      'END:VALARM',
      'END:VEVENT',
    );
  });
  lines.push('END:VCALENDAR');
  return lines.map(foldLine).join('\r\n') + '\r\n';
}

/* ========================================================================== */
/* Carta de cancelación / reclamo                                             */
/* ========================================================================== */

/** cancelLetter(subscription, { name, country, email }) -> string (español formal, "usted") */
export function cancelLetter(subscription, user = {}) {
  const s = subscription || {};
  const name = (user.name || '').trim() || '[TU NOMBRE COMPLETO]';
  const country = (user.country || '').trim() || '[TU PAÍS]';
  const email = (user.email || '').trim() || '[TU CORREO]';
  const now = new Date();
  const today = `${now.getDate()} de ${MESES[now.getMonth()]} de ${now.getFullYear()}`;
  const service = s.name || '[NOMBRE DEL SERVICIO]';
  const occ = Array.isArray(s.occurrences) ? s.occurrences : [];
  const last = occ[occ.length - 1];
  const money = s.amount != null && s.currency ? fmtMoney(s.amount, s.currency) : '[MONTO]';
  const lastDate = s.lastDate ? fmtDate(s.lastDate) : '[FECHA DEL ÚLTIMO COBRO]';
  const alerts = Array.isArray(s.alerts) ? s.alerts : [];
  const aumento = alerts.find((a) => a.type === 'aumento');
  const prueba = alerts.find((a) => a.type === 'prueba');
  const duplicado = alerts.find((a) => a.type === 'duplicado');

  const detalle = [
    `- Servicio: ${service}`,
    `- Descripción del cargo en mi estado de cuenta: ${last && last.description ? last.description : '[DESCRIPCIÓN DEL CARGO]'}`,
    `- Último cobro: ${money} el ${lastDate}`,
    `- Frecuencia de cobro: ${s.frequency || '[FRECUENCIA]'}`,
  ];
  if (s.nextDate) detalle.push(`- Próximo cobro previsto: ${fmtDate(s.nextDate)}`);
  if (occ.length) {
    const recent = occ.slice(-3).map((t) => `${fmtDate(t.date)}: ${fmtMoney(t.amount, t.currency)}`);
    detalle.push(`- Cobros recientes: ${recent.join('; ')}`);
  }
  detalle.push(`- Correo de contacto de la cuenta: ${email}`);

  const parrafos = [
    `${country}, ${today}`,
    `Señores\nAtención al Cliente / Facturación\n${service}`,
    `Asunto: Solicitud de cancelación inmediata de suscripción`,
    'Estimados señores:',
    `Por medio de la presente, yo, ${name}, solicito la cancelación inmediata de mi suscripción al servicio ${service}, asociada a la cuenta con el correo ${email}. Solicito también que, a partir de la fecha de esta carta, no se realice ningún cobro adicional a mi tarjeta o cuenta bancaria por este concepto, y que se desactive cualquier renovación automática.`,
    `Datos de la suscripción:\n${detalle.join('\n')}`,
  ];
  if (aumento) {
    parrafos.push(
      `Reclamo por aumento de precio: ${aumento.message}. No recuerdo haber sido notificado ni haber aceptado ese aumento de forma expresa, por lo que solicito la revisión del cobro y el reembolso de la diferencia cobrada de más.`,
    );
  }
  if (prueba) {
    parrafos.push(
      `Reclamo por cobro posterior a una prueba: ${prueba.message} Si el cobro completo se aplicó sin que yo lo hubiera autorizado de forma clara, solicito el reembolso de dichos montos.`,
    );
  }
  if (duplicado) {
    parrafos.push(
      `Además, detecté más de una suscripción activa de este mismo servicio en mi estado de cuenta. Solicito que verifiquen y, de tratarse de un cobro duplicado, lo cancelen y me reembolsen los montos correspondientes.`,
    );
  }
  parrafos.push(
    'Les ruego confirmarme por escrito, al correo indicado, la cancelación de la suscripción, la fecha efectiva y, en su caso, el trámite del reembolso solicitado. De no recibir respuesta, me reservo el derecho de disputar los cargos con mi entidad financiera.',
    'Atentamente,',
    `${name}\n${email}\n${country}`,
  );
  return parrafos.join('\n\n');
}

/* ========================================================================== */
/* Gastos hormiga (v2)                                                        */
/* ========================================================================== */

// "Pequeña" = a lo sumo este monto por compra (por moneda). Otras monedas: USD 10 convertido.
const ANT_LIMIT = { GTQ: 75, USD: 10, MXN: 200, COP: 40000, EUR: 10, PAB: 10 };
const antLimit = (currency) => ANT_LIMIT[currency] ?? Math.round(10 * (RATES[currency] || 1));

const ANT_CATEGORIES = ['Café', 'Comida rápida', 'Delivery', 'Tienda y snacks', 'Transporte por app', 'Antojos', 'Otros pequeños'];

// Patrones sobre texto "fold" (MAYÚSCULAS, sin acentos, símbolos como espacio). El orden importa: lo específico primero.
const A = (key, name, category, re) => ({ key, name, category, re });
const ANT_MERCHANTS = [
  // Delivery antes que "Uber"/"Rappi" sueltos
  A('uber-eats', 'Uber Eats', 'Delivery', /\bUBER ?EATS\b/),
  A('rappi', 'Rappi', 'Delivery', /\bRAPPI\b/),
  A('pedidosya', 'PedidosYa', 'Delivery', /\bPEDIDOS ?YA\b/),
  A('hugo-app', 'Hugo App', 'Delivery', /\bHUGO (?:APP|DELIVERY)\b|\bHUGOAPP\b/),
  A('didi-food', 'DiDi Food', 'Delivery', /\bDIDI ?FOOD\b/),
  A('ifood', 'iFood', 'Delivery', /\bI ?FOOD\b/),
  // Café
  A('starbucks', 'Starbucks', 'Café', /\bSTARBUCKS\b/),
  A('cafe-barista', 'Café Barista', 'Café', /\bCAFE BARISTA\b|\bBARISTA\b/),
  A('juan-valdez', 'Juan Valdez', 'Café', /\bJUAN VALDEZ\b/),
  A('tim-hortons', 'Tim Hortons', 'Café', /\bTIM HORTON/),
  A('cafe-saul', 'Café Saúl', 'Café', /\bCAFE SAUL\b/),
  A('cafe', 'Café', 'Café', /\bCAFE\b|\bCAFETERIA\b|\bCOFFEE\b/),
  // Comida rápida
  A('mcdonalds', "McDonald's", 'Comida rápida', /\bMC ?DONALD/),
  A('pollo-campero', 'Pollo Campero', 'Comida rápida', /\bPOLLO CAMPERO\b|\bCAMPERO\b/),
  A('burger-king', 'Burger King', 'Comida rápida', /\bBURGER KING\b/),
  A('taco-bell', 'Taco Bell', 'Comida rápida', /\bTACO BELL\b/),
  A('pizza-hut', 'Pizza Hut', 'Comida rápida', /\bPIZZA HUT\b/),
  A('dominos', "Domino's", 'Comida rápida', /\bDOMINO/),
  A('little-caesars', 'Little Caesars', 'Comida rápida', /\bLITTLE CAESAR/),
  A('kfc', 'KFC', 'Comida rápida', /\bKFC\b|\bKENTUCKY FRIED\b/),
  A('subway', 'Subway', 'Comida rápida', /\bSUBWAY\b/),
  A('wendys', "Wendy's", 'Comida rápida', /\bWENDY/),
  A('pollo-granjero', 'Pollo Granjero', 'Comida rápida', /\bPOLLO GRANJERO\b|\bGRANJERO\b/),
  // Tienda y snacks
  A('oxxo', 'Oxxo', 'Tienda y snacks', /\bOXXO\b/),
  A('7-eleven', '7-Eleven', 'Tienda y snacks', /\b7 ?ELEVEN\b|\bSEVEN ELEVEN\b/),
  A('super-24', 'Super 24', 'Tienda y snacks', /\bSUPER 24\b/),
  A('pronto', 'Pronto', 'Tienda y snacks', /\bPRONTO\b/),
  A('circle-k', 'Circle K', 'Tienda y snacks', /\bCIRCLE K\b/),
  A('gasolinera-shop', 'Tienda de gasolinera', 'Tienda y snacks', /\b(?:GASOLINERA|SHELL|TEXACO|PUMA|UNO|CHEVRON)\b.*\bSHOP\b|\bSHELL SELECT\b|\bUNO MART\b|\bON THE RUN\b/),
  A('tienda', 'Tienda', 'Tienda y snacks', /\bTIENDA\b(?! (?:EN LINEA|ONLINE|VIRTUAL|APPLE|GOOGLE))/),
  // Transporte por app
  A('uber', 'Uber', 'Transporte por app', /\bUBER\b/),
  A('indrive', 'inDrive', 'Transporte por app', /\bIN ?DRIVE\b/),
  A('didi', 'DiDi', 'Transporte por app', /\bDIDI\b/),
  A('cabify', 'Cabify', 'Transporte por app', /\bCABIFY\b/),
  A('yango', 'Yango', 'Transporte por app', /\bYANGO\b/),
  // Antojos
  A('pops', 'Pops', 'Antojos', /\bPOPS\b/),
  A('sarita', 'Sarita', 'Antojos', /\bSARITA\b/),
  A('dunkin', 'Dunkin', 'Antojos', /\bDUNKIN\b/),
  A('krispy-kreme', 'Krispy Kreme', 'Antojos', /\bKRISPY KREME\b/),
  A('cinnabon', 'Cinnabon', 'Antojos', /\bCINNABON\b/),
  A('panaderia', 'Panadería', 'Antojos', /\bPANADERIA\b|\bPASTELERIA\b|\bHELADERIA\b|\bHELADOS\b|\bREPOSTERIA\b/),
];

// Nunca son gasto hormiga: supermercado grande, farmacia, combustible, retiros, transferencias, depósitos.
const ANT_EXCLUDE = new RegExp(
  '\\b(?:SUPERMERCADO|HIPERMERCADO|SUPERMERCADOS|WALMART|PAIZ|LA TORRE|MAXI ?DESPENSA|DESPENSA FAMILIAR|SUPER SELECTOS|SUPER MERCADO|' +
    'FARMACIA|FARMACIAS|FARMA|CAJERO|ATM|RETIRO|RETIRADA|TRANSFERENCIA|TRANSF|TRF|SPEI|ACH|DEPOSITO|NOMINA|ABONO|' +
    'PAGO (?:DE )?(?:TARJETA|TC)|COMISION|INTERES|INTERESES|IMPUESTO|COMBUSTIBLE|DIESEL|GASOLINA|SUPER|REGULAR)\\b',
);
// Gasolinera / servicentro sin "SHOP" = combustible.
const FUEL_RE = /\b(?:GASOLINERA|SERVICENTRO|SHELL|TEXACO|PUMA|UNO|CHEVRON|DELTA)\b/;
const SHOP_RE = /\bSHOP\b|\bSELECT\b|\bMART\b|\bON THE RUN\b/;

/** Devuelve la entrada del diccionario hormiga, 'excluir' o null (comercio desconocido). */
function antMatch(description) {
  const f = fold(description);
  if (!f) return 'excluir';
  if (ANT_EXCLUDE.test(f) && !/\bSUPER 24\b/.test(f)) return 'excluir';
  if (FUEL_RE.test(f) && !SHOP_RE.test(f)) return 'excluir';
  for (const m of ANT_MERCHANTS) if (m.re.test(f)) return m;
  return null;
}

const txSig = (t) => `${t.date}|${t.description}|${t.amount}|${t.currency}`;

/** ¿Esta descripción es de un comercio del diccionario de gastos hormiga? (la usa detectRecurring para no confundirlos con suscripciones) */
const isAntMerchant = (description) => {
  const m = antMatch(description);
  return !!m && m !== 'excluir' && m.key !== 'tienda'; // "tienda" suelta es muy genérica: se deja a la detección normal
};

function periodDaysOf(txs) {
  let lo = null;
  let hi = null;
  for (const t of txs) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(t.date || '')) continue;
    if (lo === null || t.date < lo) lo = t.date;
    if (hi === null || t.date > hi) hi = t.date;
  }
  return lo === null ? 0 : daysBetween(lo, hi) + 1;
}

/**
 * detectAntSpending(transactions, { subscriptions }) -> AntReport (ver CONTRATO.md)
 * Compras pequeñas y frecuentes. Excluye suscripciones, supermercado grande, farmacia, combustible,
 * retiros y transferencias. periodDays = rango de fechas del estado (ambos extremos incluidos);
 * monthly = total / periodDays * 30.4; annual = monthly * 12.
 */
export function detectAntSpending(transactions, { subscriptions } = {}) {
  const txs = (transactions || []).filter((t) => t && /^\d{4}-\d{2}-\d{2}$/.test(t.date || '') && Number.isFinite(t.amount) && t.amount > 0);
  const periodDays = periodDaysOf(txs);
  const empty = { items: [], byCategory: [], monthlyByCurrency: {}, annualByCurrency: {}, periodDays };
  if (!txs.length) return empty;

  // Cargos que ya son una suscripción (por ocurrencia), salvo series falsas de comercios hormiga conocidos.
  const subSigs = new Set();
  for (const s of subscriptions || []) {
    if (!s || !Array.isArray(s.occurrences)) continue;
    for (const o of s.occurrences) subSigs.add(txSig({ currency: s.currency, ...o }));
  }

  const groups = new Map();
  const add = (key, name, category, t) => {
    const cur = t.currency || 'GTQ';
    const gk = `${key}|${cur}`;
    if (!groups.has(gk)) groups.set(gk, { key, name, category, currency: cur, txs: [], generic: category === 'Otros pequeños' });
    groups.get(gk).txs.push({ ...t, currency: cur });
  };

  for (const t of txs) {
    const cur = t.currency || 'GTQ';
    if (t.amount > antLimit(cur)) continue;
    if (matchMerchant(t.description)) continue; // servicio de suscripción conocido
    const am = antMatch(t.description);
    if (am === 'excluir') continue;
    const sig = txSig({ ...t, currency: cur });
    if (am) {
      add(am.key, am.name, am.category, t);
      continue;
    }
    if (subSigs.has(sig)) continue;
    const clean = normalizeMerchant(t.description);
    if (!clean || /^\d+$/.test(clean)) continue;
    add(`x-${slug(clean)}`, titleCase(clean), 'Otros pequeños', t);
  }

  const items = [];
  for (const g of groups.values()) {
    if (g.generic ? g.txs.length < 4 : g.txs.length < 2) continue;
    const sorted = g.txs.slice().sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
    const total = round2(sorted.reduce((s, t) => s + t.amount, 0));
    const days = Math.max(periodDays, 1);
    const monthly = round2((total / days) * 30.4);
    items.push({
      key: g.key,
      name: g.name,
      category: g.category,
      count: sorted.length,
      total,
      currency: g.currency,
      avgTicket: round2(total / sorted.length),
      perWeek: round2((sorted.length / days) * 7),
      monthlyProjection: monthly,
      annualProjection: round2(monthly * 12),
      examples: sorted.slice(0, 5),
    });
  }
  items.sort((a, b) => toUSD(b.monthlyProjection, b.currency) - toUSD(a.monthlyProjection, a.currency));

  const catMap = new Map();
  for (const it of items) {
    const ck = `${it.category}|${it.currency}`;
    if (!catMap.has(ck)) catMap.set(ck, { category: it.category, count: 0, total: 0, currency: it.currency, monthlyProjection: 0, annualProjection: 0 });
    const c = catMap.get(ck);
    c.count += it.count;
    c.total += it.total;
    c.monthlyProjection += it.monthlyProjection;
    c.annualProjection += it.annualProjection;
  }
  const byCategory = [...catMap.values()]
    .map((c) => ({ ...c, total: round2(c.total), monthlyProjection: round2(c.monthlyProjection), annualProjection: round2(c.annualProjection) }))
    .sort((a, b) => toUSD(b.monthlyProjection, b.currency) - toUSD(a.monthlyProjection, a.currency));

  const monthlyByCurrency = {};
  const annualByCurrency = {};
  for (const it of items) {
    monthlyByCurrency[it.currency] = round2((monthlyByCurrency[it.currency] || 0) + it.monthlyProjection);
    annualByCurrency[it.currency] = round2((annualByCurrency[it.currency] || 0) + it.annualProjection);
  }
  return { items, byCategory, monthlyByCurrency, annualByCurrency, periodDays };
}

/* ========================================================================== */
/* Reto semanal (.ics)                                                        */
/* ========================================================================== */

const CAT_NOUN = {
  'Café': ['café', 'cafés'],
  'Comida rápida': ['comida rápida', 'comidas rápidas'],
  'Delivery': ['pedido de delivery', 'pedidos de delivery'],
  'Tienda y snacks': ['compra en la tienda', 'compras en la tienda'],
  'Transporte por app': ['viaje en app', 'viajes en app'],
  'Antojos': ['antojo', 'antojos'],
  'Otros pequeños': ['compra pequeña', 'compras pequeñas'],
};
const nounFor = (category, n) => (CAT_NOUN[category] || ['compra', 'compras'])[n === 1 ? 0 : 1];

const MONEY_SYM = { GTQ: 'Q', USD: 'US$', MXN: 'MX$', EUR: '€', COP: 'COL$', PEN: 'S/', CRC: '₡', HNL: 'L', DOP: 'RD$' };
/** Monto redondeado y con símbolo: Q7,680 · US$ 24 */
function fmtShort(amount, currency) {
  const n = Math.round(Math.abs(amount)).toLocaleString('en-US');
  const sym = MONEY_SYM[currency];
  return sym ? `${sym}${n}` : `${currency} ${n}`;
}

const BYDAY = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];

/**
 * buildChallengeIcs(item, { weeks = 4, weekday = 1, hour = 8, goalPerWeek, start })
 * Recordatorio semanal (RRULE) tipo "Reto Poda: esta semana máximo 2 cafés (ahorras Q120)".
 * weekday: 1 = lunes ... 7 = domingo. goalPerWeek por defecto = la mitad de lo que gastas hoy.
 * start (opcional, 'YYYY-MM-DD'): primer día; si no, el próximo weekday.
 */
export function buildChallengeIcs(item, opts = {}) {
  const it = item || {};
  const weeks = Math.max(1, Math.floor(opts.weeks ?? 4));
  const weekday = Math.min(7, Math.max(1, Math.floor(opts.weekday ?? 1)));
  const hour = Math.min(23, Math.max(0, Math.floor(opts.hour ?? 8)));
  const currency = it.currency || 'GTQ';
  const category = it.category || 'Otros pequeños';
  const count = Number(it.count) || 0;
  const perWeek = Number.isFinite(it.perWeek) ? it.perWeek : 0;
  const avg = Number.isFinite(it.avgTicket) ? it.avgTicket : count ? (Number(it.total) || 0) / count : 0;
  const goal = Math.max(0, Math.floor(opts.goalPerWeek ?? Math.floor(perWeek / 2)));
  const saved = Math.max(0, Math.round((perWeek - goal) * avg));
  const goalText = goal === 0 ? `ningún ${nounFor(category, 1)}` : `máximo ${goal} ${nounFor(category, goal)}`;
  const title = `Reto Poda: esta semana ${goalText}${saved ? ` (ahorras ${fmtShort(saved, currency)})` : ''}`;
  const desc = [
    perWeek ? `Hoy gastas en promedio ${perWeek.toFixed(1)} ${nounFor(category, 2)} por semana${avg ? ` (${fmtShort(avg, currency)} cada uno)` : ''}.` : '',
    `Meta de esta semana: ${goal === 0 ? 'ninguno' : `máximo ${goal}`}.`,
    saved ? `Si lo cumples, ahorras unos ${fmtShort(saved, currency)} esta semana.` : '',
    'Creado con Poda (hglab.co).',
  ]
    .filter(Boolean)
    .join('\n');

  const now = new Date();
  const today = isoFromUTC(now);
  let startIso = /^\d{4}-\d{2}-\d{2}$/.test(opts.start || '') ? opts.start : null;
  if (!startIso) {
    const dow = ((new Date(utcMs(today)).getUTCDay() + 6) % 7) + 1; // 1 = lunes
    startIso = addDays(today, (weekday - dow + 7) % 7 || 7);
  }
  const stamp = `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}T${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}Z`;
  const startDow = ((new Date(utcMs(startIso)).getUTCDay() + 6) % 7);
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//hglab.co//Poda//ES',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:Poda - reto semanal',
    'BEGIN:VEVENT',
    `UID:poda-reto-${slug(it.key || category)}-${startIso.replace(/-/g, '')}-${Math.random().toString(36).slice(2, 8)}@poda.hglab.co`,
    `DTSTAMP:${stamp}`,
    `DTSTART:${startIso.replace(/-/g, '')}T${pad(hour)}0000`,
    'DURATION:PT15M',
    `RRULE:FREQ=WEEKLY;COUNT=${weeks};BYDAY=${BYDAY[startDow]}`,
    `SUMMARY:${icsEscape(title)}`,
    `DESCRIPTION:${icsEscape(desc)}`,
    'TRANSP:TRANSPARENT',
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${icsEscape(title)}`,
    'TRIGGER:PT0M',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return lines.map(foldLine).join('\r\n') + '\r\n';
}

/* ========================================================================== */
/* Frases simples para la pantalla principal                                  */
/* ========================================================================== */

const joinY = (parts) => (parts.length <= 1 ? parts.join('') : `${parts.slice(0, -1).join(', ')} y ${parts[parts.length - 1]}`);
const sortedCurrencies = (obj) => Object.keys(obj).sort((a, b) => toUSD(obj[b], b) - toUSD(obj[a], a));
const moneyList = (obj) => joinY(sortedCurrencies(obj).map((c) => fmtShort(obj[c], c)));
const slugAction = (s) => stripAccents(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function spanText(periodDays) {
  if (periodDays >= 45) {
    const m = Math.round(periodDays / 30.4);
    return `${m} ${m === 1 ? 'mes' : 'meses'}`;
  }
  return `${periodDays} ${periodDays === 1 ? 'día' : 'días'}`;
}

const MAX_INSIGHTS = 6;

/**
 * insights({ subscriptions, ant, transactions }) -> [{ level: 'ojo'|'bien'|'dato', title, text, action? }]
 * Entre 3 y 6 frases muy simples, con tuteo; lo más caro primero y un "bien" si algo va bajo control.
 */
export function insights({ subscriptions, ant, transactions } = {}) {
  const txs = transactions || [];
  const subs = subscriptions || (txs.length ? detectRecurring(txs) : []);
  const report = ant || (txs.length ? detectAntSpending(txs, { subscriptions: subs }) : { items: [], byCategory: [], monthlyByCurrency: {}, annualByCurrency: {}, periodDays: 0 });
  const periodDays = report.periodDays || periodDaysOf(txs);
  const span = spanText(periodDays || 30);

  const ojos = []; // { score (USD al año), insight }
  const goods = [];

  // Gastos hormiga por categoría (lo más caro primero).
  for (const c of report.byCategory) {
    const word = nounFor(c.category, c.count);
    ojos.push({
      score: toUSD(c.annualProjection, c.currency),
      insight: {
        level: 'ojo',
        title: `${c.category}: ${fmtShort(c.monthlyProjection, c.currency)} al mes`,
        text: `Fueron ${c.count} ${word} en ${span}. Al año serían ${fmtShort(c.annualProjection, c.currency)}.`,
        action: `reto-${slugAction(c.category)}`,
      },
    });
  }

  // Suscripciones.
  const activeSubs = subs.filter((s) => s && Number.isFinite(s.annualCost));
  if (activeSubs.length) {
    const sum = summarize(activeSubs);
    const annualUSD = Object.entries(sum.annualByCurrency).reduce((s, [c, v]) => s + toUSD(v, c), 0);
    ojos.push({
      score: annualUSD * 0.9,
      insight: {
        level: 'ojo',
        title: `Suscripciones: ${moneyList(sum.monthlyByCurrency)} al mes`,
        text: `Tienes ${sum.count} cobros que se repiten. Al año serían ${moneyList(sum.annualByCurrency)}. Revisa cuáles ya no usas.`,
        action: 'podar-suscripciones',
      },
    });
  }
  for (const s of activeSubs) {
    for (const a of s.alerts || []) {
      const annual = toUSD(s.annualCost, s.currency);
      if (a.type === 'duplicado') {
        ojos.push({
          score: annual * 1.5,
          insight: {
            level: 'ojo',
            title: `Pagas ${s.name} más de una vez`,
            text: `Hay dos cobros de ${s.name}. Si cancelas uno, ahorras ${fmtShort(s.annualCost, s.currency)} al año.`,
            action: `podar-${s.id}`,
          },
        });
      } else if (a.type === 'aumento') {
        ojos.push({
          score: annual * 0.5,
          insight: { level: 'ojo', title: `${s.name} subió de precio`, text: `${a.message}. Ahora pagas ${fmtShort(s.annualCost, s.currency)} al año.`, action: `podar-${s.id}` },
        });
      } else if (a.type === 'prueba') {
        ojos.push({
          score: annual * 0.4,
          insight: { level: 'ojo', title: `${s.name}: la prueba ya se cobra`, text: 'Era una prueba y ahora te cobran completo. ¿Lo sigues usando?', action: `podar-${s.id}` },
        });
      } else if (a.type === 'anual-proximo') {
        ojos.push({
          score: annual * 0.3,
          insight: { level: 'ojo', title: `${s.name} se renueva pronto`, text: `${a.message}. Decide antes de que te cobren ${fmtShort(s.amount, s.currency)}.`, action: `podar-${s.id}` },
        });
      }
    }
  }
  ojos.sort((a, b) => b.score - a.score);

  // Lo que va bien.
  const hasDup = activeSubs.some((s) => (s.alerts || []).some((a) => a.type === 'duplicado'));
  const hasRise = activeSubs.some((s) => (s.alerts || []).some((a) => a.type === 'aumento'));
  const seenCats = new Set(report.byCategory.map((c) => c.category));
  const missing = ['Delivery', 'Comida rápida', 'Café', 'Transporte por app', 'Antojos'].filter((c) => !seenCats.has(c) && txs.length >= 10);
  if (activeSubs.length && !hasDup && !hasRise) goods.push({ level: 'bien', title: 'Tus suscripciones están en orden', text: 'No vimos cobros repetidos ni subidas de precio. Sigue así.' });
  if (missing.length) {
    const what = { 'Delivery': 'pedidos de delivery', 'Comida rápida': 'comida rápida', 'Café': 'cafés', 'Transporte por app': 'viajes en app', 'Antojos': 'antojos' }[missing[0]];
    goods.push({ level: 'bien', title: `Casi no gastas en ${what}`, text: `No vimos gastos repetidos en ${what}. Eso ya te ahorra dinero.` });
  }
  if (!report.items.length && txs.length) goods.push({ level: 'bien', title: 'Sin gastos hormiga', text: 'No vimos compras chiquitas que se repitan mucho. Vas muy bien.' });

  const out = [];
  const maxOjos = goods.length ? MAX_INSIGHTS - 1 : MAX_INSIGHTS;
  for (const o of ojos) if (out.length < maxOjos) out.push(o.insight);
  if (goods.length) out.push(goods[0]);

  // Dato de contexto si hay pocas frases.
  if (out.length < 3 && txs.length) {
    const dates = txs.map((t) => t.date).sort();
    out.push({ level: 'dato', title: 'Esto es lo que revisamos', text: `Miramos ${txs.length} movimientos entre el ${fmtDate(dates[0])} y el ${fmtDate(dates[dates.length - 1])}.` });
  }
  if (out.length < 3 && !txs.length && !subs.length) out.push({ level: 'dato', title: 'Aún no hay datos', text: 'Pega tu estado de cuenta y te decimos en qué se va tu dinero.' });
  if (out.length < 3) out.push({ level: 'dato', title: 'Pega más meses', text: 'Mientras más meses pegues de tu estado de cuenta, más exactos son los números.' });
  if (out.length < 3) out.push({ level: 'dato', title: 'Todo queda en tu teléfono', text: 'Lo revisamos aquí mismo, en tu navegador. Nada se sube a internet.' });
  return out.slice(0, MAX_INSIGHTS);
}

/* ========================================================================== */
/* Estado de cuenta de ejemplo                                                */
/* ========================================================================== */

// DATOS 100% FICTICIOS: "Banco Ejemplo", comercios locales inventados y montos
// inventados para demostración. Nada de esto corresponde a una persona real.
// Incluye además ~57 gastos hormiga (cafés, comida rápida, delivery, tienda, viajes en app) para probar
// detectAntSpending; ninguno debe contarse como suscripción. Contiene 9 servicios recurrentes: Netflix (2 cuentas: duplicado), Spotify
// (aumento en noviembre), ChatGPT Plus, Claude Pro, Canva (prueba de USD 1.00 y
// luego cobro completo), Smart Fit, Google One, iCloud y Amazon Prime anual
// (un solo cargo).
export const SAMPLE_STATEMENT = [
  'Fecha,Descripción,Monto,Moneda',
  '01/09/2026,SUPERMERCADO CENTRAL ZONA 10 GUATEMALA,456.30,GTQ',
  '01/09/2026,STARBUCKS ZONA 10 GUATEMALA,33.25,GTQ',
  '02/09/2026,GASOLINERA EL PORTAL GUATEMALA,250.00,GTQ',
  '02/09/2026,TIENDA LA BENDICION,25.75,GTQ',
  '03/09/2026,SMART FIT GUATEMALA ZONA 10,275.00,GTQ',
  '04/09/2026,RESTAURANTE EL FOGON ZONA 14,187.50,GTQ',
  '04/09/2026,UBER EATS HELP.UBER.COM,73.75,GTQ',
  '05/09/2026,DLO*NETFLIX.COM GUATEMALA,89.00,GTQ',
  '05/09/2026,STARBUCKS ZONA 10 GUATEMALA,40.00,GTQ',
  '05/09/2026,POLLO CAMPERO ZONA 9 GUATEMALA,57.25,GTQ',
  '06/09/2026,FARMACIA SAN RAFAEL ZONA 11,132.75,GTQ',
  '08/09/2026,SPOTIFY P3F2A1B2C1 STOCKHOLM SE,79.00,GTQ',
  '09/09/2026,CAFE LA ESQUINA,38.00,GTQ',
  '09/09/2026,UBER *TRIP HELP.UBER.COM,52.50,GTQ',
  '10/09/2026,DEPOSITO NOMINA EMPRESA EJEMPLO,"7,500.00",GTQ',
  '11/09/2026,OPENAI *CHATGPT SUBSCR SAN FRANCISCO CA,20.00,USD',
  '12/09/2026,UBER *TRIP HELP.UBER.COM,48.25,GTQ',
  '13/09/2026,STARBUCKS ZONA 10 GUATEMALA,41.00,GTQ',
  '14/09/2026,GOOGLE *GOOGLE ONE 650-253-0000 CA,2.99,USD',
  '14/09/2026,UBER EATS HELP.UBER.COM,60.75,GTQ',
  '15/09/2026,AMAZON PRIME*2K4HT9 AMZN.COM/BILL WA,139.00,USD',
  '15/09/2026,UBER EATS HELP.UBER.COM,55.25,GTQ',
  '15/09/2026,UBER *TRIP HELP.UBER.COM,30.00,GTQ',
  '16/09/2026,SUPERMERCADO DEL BARRIO,312.40,GTQ',
  '16/09/2026,PEDIDOSYA GUATEMALA,65.00,GTQ',
  '18/09/2026,CLINICA DENTAL SONRISA,450.00,GTQ',
  '18/09/2026,CAFE BARISTA ZONA 14 GUATEMALA,34.25,GTQ',
  '19/09/2026,PAYPAL *NETFLIX 4029357733,89.00,GTQ',
  '19/09/2026,GASOLINERA EL PORTAL GUATEMALA,275.00,GTQ',
  '19/09/2026,STARBUCKS ZONA 10 GUATEMALA,34.00,GTQ',
  '19/09/2026,UBER *TRIP HELP.UBER.COM,48.25,GTQ',
  '20/09/2026,OXXO ZONA 11 GUATEMALA,33.75,GTQ',
  '22/09/2026,CLAUDE.AI SUBSCRIPTION ANTHROPIC SAN FRANCISCO CA,20.00,USD',
  '23/09/2026,POLLO ASADO DON CHEPE,96.00,GTQ',
  '25/09/2026,LIBRERIA EL SABER,215.00,GTQ',
  '25/09/2026,POLLO CAMPERO ZONA 9 GUATEMALA,69.00,GTQ',
  '27/09/2026,APPLE.COM/BILL ICLOUD 866-712-7753 CA,0.99,USD',
  '28/09/2026,FERRETERIA LA UNION,164.80,GTQ',
  '30/09/2026,STARBUCKS ZONA 10 GUATEMALA,35.50,GTQ',
  '01/10/2026,COMPRA POS TIENDA LA BENDICION,45.00,GTQ',
  '01/10/2026,MCDONALD\'S MIXCO GUATEMALA,67.00,GTQ',
  '03/10/2026,SMART FIT GUATEMALA ZONA 10,275.00,GTQ',
  '04/10/2026,RESTAURANTE EL FOGON ZONA 14,214.00,GTQ',
  '05/10/2026,DLO*NETFLIX.COM GUATEMALA,89.00,GTQ',
  '06/10/2026,STARBUCKS ZONA 10 GUATEMALA,41.75,GTQ',
  '06/10/2026,STARBUCKS ZONA 10 GUATEMALA,32.50,GTQ',
  '06/10/2026,MCDONALD\'S MIXCO GUATEMALA,68.00,GTQ',
  '06/10/2026,PEDIDOSYA GUATEMALA,61.75,GTQ',
  '07/10/2026,FARMACIA SAN RAFAEL ZONA 11,78.25,GTQ',
  '08/10/2026,SPOTIFY P3F2A1B2C1 STOCKHOLM SE,79.00,GTQ',
  '08/10/2026,UBER *TRIP HELP.UBER.COM,46.50,GTQ',
  '09/10/2026,UBER *TRIP HELP.UBER.COM,35.60,GTQ',
  '10/10/2026,DEPOSITO NOMINA EMPRESA EJEMPLO,"7,500.00",GTQ',
  '11/10/2026,OPENAI *CHATGPT SUBSCR SAN FRANCISCO CA,20.00,USD',
  '12/10/2026,CANVA* 04512 SYDNEY AU,1.00,USD',
  '12/10/2026,GASOLINERA EL PORTAL GUATEMALA,262.50,GTQ',
  '14/10/2026,GOOGLE *GOOGLE ONE 650-253-0000 CA,2.99,USD',
  '16/10/2026,STARBUCKS OAKLAND MALL GUATEMALA,41.75,GTQ',
  '17/10/2026,CINE CENTRO MIXCO,120.00,GTQ',
  '17/10/2026,MCDONALD\'S MIXCO GUATEMALA,40.25,GTQ',
  '19/10/2026,PAYPAL *NETFLIX 4029357733,89.00,GTQ',
  '19/10/2026,CAFE BARISTA ZONA 14 GUATEMALA,32.50,GTQ',
  '19/10/2026,POLLO CAMPERO ZONA 9 GUATEMALA,69.50,GTQ',
  '20/10/2026,OXXO ZONA 11 GUATEMALA,28.50,GTQ',
  '22/10/2026,CLAUDE.AI SUBSCRIPTION ANTHROPIC SAN FRANCISCO CA,20.00,USD',
  '23/10/2026,STARBUCKS OAKLAND MALL GUATEMALA,34.75,GTQ',
  '23/10/2026,CAFE BARISTA ZONA 14 GUATEMALA,28.00,GTQ',
  '24/10/2026,SUPERMERCADO DEL BARRIO,287.90,GTQ',
  '24/10/2026,CAFE BARISTA ZONA 14 GUATEMALA,33.75,GTQ',
  '24/10/2026,POLLO CAMPERO ZONA 9 GUATEMALA,50.00,GTQ',
  '24/10/2026,TIENDA LA BENDICION,18.25,GTQ',
  '26/10/2026,CAFE BARISTA ZONA 14 GUATEMALA,32.75,GTQ',
  '27/10/2026,APPLE.COM/BILL ICLOUD 866-712-7753 CA,0.99,USD',
  '28/10/2026,PEDIDOSYA GUATEMALA,72.00,GTQ',
  '29/10/2026,GASOLINERA EL PORTAL GUATEMALA,280.00,GTQ',
  '29/10/2026,AMAZON MKTP US*2H7KL SEATTLE WA,34.50,USD',
  '30/10/2026,PARQUEO CENTRO COMERCIAL,25.00,GTQ',
  '31/10/2026,PIZZERIA NAPOLI ZONA 15,165.00,GTQ',
  '01/11/2026,POLLO CAMPERO ZONA 9 GUATEMALA,71.25,GTQ',
  '03/11/2026,SMART FIT GUATEMALA ZONA 10,275.00,GTQ',
  '03/11/2026,UBER *TRIP HELP.UBER.COM,26.75,GTQ',
  '04/11/2026,CAFE BARISTA ZONA 14 GUATEMALA,33.00,GTQ',
  '05/11/2026,DLO*NETFLIX.COM GUATEMALA,89.00,GTQ',
  '06/11/2026,FARMACIA SAN RAFAEL ZONA 11,156.40,GTQ',
  '06/11/2026,MCDONALD\'S MIXCO GUATEMALA,51.25,GTQ',
  '08/11/2026,SPOTIFY P3F2A1B2C1 STOCKHOLM SE,89.00,GTQ',
  '08/11/2026,STARBUCKS ZONA 10 GUATEMALA,42.25,GTQ',
  '09/11/2026,SUPERMERCADO DEL BARRIO,341.20,GTQ',
  '09/11/2026,CAFE BARISTA ZONA 14 GUATEMALA,36.75,GTQ',
  '10/11/2026,DEPOSITO NOMINA EMPRESA EJEMPLO,"7,500.00",GTQ',
  '11/11/2026,OPENAI *CHATGPT SUBSCR SAN FRANCISCO CA,20.00,USD',
  '12/11/2026,CANVA* 04512 SYDNEY AU,15.00,USD',
  '12/11/2026,STARBUCKS OAKLAND MALL GUATEMALA,37.00,GTQ',
  '13/11/2026,RESTAURANTE EL FOGON ZONA 14,198.50,GTQ',
  '14/11/2026,GOOGLE *GOOGLE ONE 650-253-0000 CA,2.99,USD',
  '14/11/2026,CAFE BARISTA ZONA 14 GUATEMALA,31.25,GTQ',
  '14/11/2026,OXXO ZONA 11 GUATEMALA,21.75,GTQ',
  '14/11/2026,UBER *TRIP HELP.UBER.COM,28.50,GTQ',
  '15/11/2026,OXXO ZONA 11 GUATEMALA,31.50,GTQ',
  '16/11/2026,POLLO CAMPERO ZONA 9 GUATEMALA,56.25,GTQ',
  '18/11/2026,UBER *TRIP HELP.UBER.COM,59.25,GTQ',
  '19/11/2026,PAYPAL *NETFLIX 4029357733,89.00,GTQ',
  '20/11/2026,UBER *TRIP HELP.UBER.COM,52.10,GTQ',
  '20/11/2026,CAFE BARISTA ZONA 14 GUATEMALA,31.75,GTQ',
  '21/11/2026,STARBUCKS ZONA 10 GUATEMALA,40.75,GTQ',
  '21/11/2026,UBER EATS HELP.UBER.COM,74.00,GTQ',
  '22/11/2026,CLAUDE.AI SUBSCRIPTION ANTHROPIC SAN FRANCISCO CA,20.00,USD',
  '22/11/2026,GASOLINERA EL PORTAL GUATEMALA,268.00,GTQ',
  '24/11/2026,CAFE LA ESQUINA,42.00,GTQ',
  '24/11/2026,UBER *TRIP HELP.UBER.COM,49.00,GTQ',
  '25/11/2026,STARBUCKS ZONA 10 GUATEMALA,41.25,GTQ',
  '27/11/2026,APPLE.COM/BILL ICLOUD 866-712-7753 CA,0.99,USD',
  '27/11/2026,STARBUCKS OAKLAND MALL GUATEMALA,32.00,GTQ',
  '27/11/2026,CAFE BARISTA ZONA 14 GUATEMALA,33.75,GTQ',
  '27/11/2026,CAFE BARISTA ZONA 14 GUATEMALA,28.75,GTQ',
  '28/11/2026,SUPERMERCADO CENTRAL ZONA 10 GUATEMALA,604.75,GTQ',
  '28/11/2026,UBER EATS HELP.UBER.COM,55.00,GTQ',
  '29/11/2026,COMPRA POS TIENDA LA BENDICION,38.50,GTQ',
    'BANCO EJEMPLO - ESTADO DE CUENTA DE DEMOSTRACION - DATOS FICTICIOS',
].join('\n');
