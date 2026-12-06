// Poda — interfaz. Simple a propósito: dos botones, frases claras, una acción por pantalla.
// Los archivos (CSV/TXT/texto) se revisan en el navegador. Solo las FOTOS se envían a api/leer-imagen
// para convertirlas en texto; el servidor no las guarda.
import * as E from './engine.js';
import * as S from './split.js';

/* ====================================================================== */
/* Utilidades                                                              */
/* ====================================================================== */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

const LS = {
  get(key, fallback) {
    try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* modo privado o lleno */ }
  },
  del(key) { try { localStorage.removeItem(key); } catch { /* nada */ } },
};
const K = {
  decisions: 'poda:decisions', dismissed: 'poda:dismissed', letter: 'poda:letter',
  big: 'poda:big', ad: 'poda:ad-hidden-until', reto: 'poda:reto',
};

const fmtCache = new Map();
function money(n, currency = 'GTQ', digits = 2) {
  const key = currency + digits;
  if (!fmtCache.has(key)) {
    let f;
    try {
      f = new Intl.NumberFormat('es-GT', { style: 'currency', currency, minimumFractionDigits: digits, maximumFractionDigits: digits });
    } catch {
      f = { format: (x) => `${currency} ${Number(x).toFixed(digits)}` };
    }
    fmtCache.set(key, f);
  }
  return fmtCache.get(key).format(Number(n) || 0);
}
const CUR_ORDER = ['GTQ', 'USD'];
const sortCurrencies = (list) => [...list].sort((a, b) => {
  const ia = CUR_ORDER.indexOf(a), ib = CUR_ORDER.indexOf(b);
  return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b);
});
function moneyMap(map, digits = 0) {
  const curs = sortCurrencies(Object.keys(map || {}).filter((c) => map[c] > 0));
  return curs.map((c) => money(map[c], c, digits)).join(' + ');
}

function parseISO(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || '');
  return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
}
const dateFmt = new Intl.DateTimeFormat('es-GT', { day: 'numeric', month: 'long' });
const fmtDate = (s) => { const d = parseISO(s); return d ? dateFmt.format(d) : '—'; };
const slug = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const plural = (n, one, many) => (n === 1 ? one : many);

let toastTimer;
let toastAt = 0;
function toast(text) {
  toastAt = Date.now();
  const t = $('#toast');
  t.textContent = text;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 3200);
}

async function copyText(text, okMsg = 'Copiado.') {
  try {
    await navigator.clipboard.writeText(text);
    toast(okMsg);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.append(ta); ta.select();
    let ok = false;
    try { ok = document.execCommand && document.execCommand('copy'); } catch { ok = false; }
    ta.remove();
    toast(ok ? okMsg : 'No pude copiar. Mantén presionado el texto para copiarlo.');
    return ok;
  }
}

/* ---------- Descargas ---------- */
// Dentro del visor de artifacts de Claude las descargas pasan por la capacidad "downloads";
// en la web normal (demos.hglab.co/poda) se usa un enlace de descarga clásico.
let dlApi = null;
try { window.claude?.use?.('downloads').then((d) => { dlApi = d; }, () => {}); } catch {}

async function download(filename, blob) {
  if (dlApi) {
    try { await dlApi.save({ filename, data: blob }); return true; }
    catch (e) { if (e && e.code === 'declined') return false; toast('Tu visor no permite descargar archivos aquí. Abre Poda en el navegador.'); return false; }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  return true;
}

/* ---------- Iconos (SVG en línea) ---------- */
const svg = (body, vb = '0 0 24 24') => `<svg viewBox="${vb}" aria-hidden="true" focusable="false">${body}</svg>`;
const S2 = 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"';
const ICON = {
  ojo: svg(`<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" ${S2}/><circle cx="12" cy="12" r="3.2" ${S2}/>`),
  bien: svg(`<circle cx="12" cy="12" r="9.5" ${S2}/><path d="M7.5 12.5l3 3 6-6.5" ${S2}/>`),
  dato: svg(`<circle cx="12" cy="12" r="9.5" ${S2}/><path d="M12 11v6M12 7.5v.2" ${S2}/>`),
  sub: svg(`<path d="M4 9a8 8 0 0114-4l2 2M20 15a8 8 0 01-14 4l-2-2" ${S2}/><path d="M20 3v4h-4M4 21v-4h4" ${S2}/>`),
  'Café': svg(`<path d="M4 9h12v5a5 5 0 01-5 5H9a5 5 0 01-5-5z" ${S2}/><path d="M16 10h1.5a2.5 2.5 0 010 5H16M8 3c0 1.5 1 1.5 1 3M12 3c0 1.5 1 1.5 1 3" ${S2}/>`),
  'Comida rápida': svg(`<path d="M4 11a8 6 0 0116 0z" ${S2}/><path d="M3.5 14.5h17M5 18h14a0 0 0 010 0 2 2 0 01-2 2H7a2 2 0 01-2-2z" ${S2}/>`),
  Delivery: svg(`<path d="M5 8h10v9H5z" ${S2}/><path d="M15 11h3l2 3v3h-5" ${S2}/><circle cx="8" cy="18" r="1.8" ${S2}/><circle cx="17" cy="18" r="1.8" ${S2}/>`),
  'Tienda y snacks': svg(`<path d="M4 9l1.5-5h13L20 9M4 9h16v11H4zM9 20v-5h6v5" ${S2}/>`),
  'Transporte por app': svg(`<path d="M5 16V11l2-5h10l2 5v5zM3 16h18v2H3z" ${S2}/><circle cx="7.5" cy="13" r=".8" fill="currentColor"/><circle cx="16.5" cy="13" r=".8" fill="currentColor"/>`),
  Antojos: svg(`<path d="M8 10a4 4 0 118 0l-4 11z" ${S2}/><path d="M8 10h8" ${S2}/>`),
  'Otros pequeños': svg(`<ellipse cx="12" cy="7" rx="7" ry="3" ${S2}/><path d="M5 7v5c0 1.7 3.1 3 7 3s7-1.3 7-3V7M5 12v5c0 1.7 3.1 3 7 3s7-1.3 7-3v-5" ${S2}/>`),
  calendar: svg(`<rect x="3" y="5" width="18" height="16" rx="3" ${S2}/><path d="M3 10h18M8 3v4M16 3v4" ${S2}/>`),
  bell: svg(`<path d="M6 16V11a6 6 0 0112 0v5l2 2H4zM10 20a2 2 0 004 0" ${S2}/>`),
  wa: svg('<path d="M12 2a10 10 0 00-8.6 15.1L2 22l5-1.3A10 10 0 1012 2zm5.3 14.1c-.2.6-1.3 1.2-1.8 1.3-.5 0-1 .3-3.4-.7-2.9-1.2-4.7-4.1-4.8-4.3-.1-.2-1.2-1.6-1.2-3s.7-2.2 1-2.5c.3-.3.6-.3.8-.3h.6c.2 0 .4 0 .6.5l.9 2.1c.1.2.1.4 0 .6l-.4.6-.4.5c-.1.2-.3.3-.1.6.2.3.8 1.4 1.8 2.2 1.2 1.1 2.2 1.4 2.5 1.6.3.1.5.1.7-.1l.9-1.1c.2-.3.4-.2.7-.1l2 1c.3.1.5.2.6.3.1.2.1.8-.1 1.4z" fill="currentColor"/>'),
  cut: svg(`<circle cx="6" cy="6" r="3" ${S2}/><circle cx="6" cy="18" r="3" ${S2}/><path d="M8.2 8.2L20 20M8.2 15.8L20 4" ${S2}/>`),
  target: svg(`<circle cx="12" cy="12" r="9" ${S2}/><circle cx="12" cy="12" r="5" ${S2}/><circle cx="12" cy="12" r="1.5" fill="currentColor"/>`),
  ext: svg(`<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 01-1 1H5a1 1 0 01-1-1V7a1 1 0 011-1h5" ${S2}/>`),
  trash: svg(`<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13" ${S2}/>`),
};
const catIcon = (c) => ICON[c] || ICON['Otros pequeños'];

/* ====================================================================== */
/* Navegación (pantallas)                                                  */
/* ====================================================================== */
const TITLES = {
  inicio: 'Poda · Cuida tu dinero, fácil y gratis',
  gastos: 'Revisar mis gastos · Poda',
  resultado: 'Lo que encontré · Poda',
  podar: 'Podar una suscripción · Poda',
  reto: 'Mi reto · Poda',
  dividir: 'Dividir una cuenta · Poda',
};
const current = { screen: 'inicio', arg: '' };

function urlFor(screen, arg) {
  const base = location.pathname + location.search;
  return screen === 'inicio' ? base : `${base}#${screen}${arg ? '/' + encodeURIComponent(arg) : ''}`;
}

function go(screen, arg = '', { replace = false } = {}) {
  const depth = (history.state?.depth || 0) + (replace ? 0 : 1);
  const st = { screen, arg, depth: screen === 'inicio' ? 0 : depth };
  try { history[replace ? 'replaceState' : 'pushState'](st, '', urlFor(screen, arg)); } catch { /* visor sin historial */ }
  show(screen, arg);
}

function routeFromLocation() {
  const [screen = '', arg = ''] = location.hash.replace(/^#/, '').split('/');
  show(TITLES[screen] ? screen : 'inicio', decodeURIComponent(arg || ''));
}

/** Pantalla "padre" para el botón Volver cuando no hay historial propio. */
function parentOf(screen, arg) {
  if (screen === 'resultado') return ['inicio'];
  if (screen === 'podar') return state.subs.length ? ['resultado'] : ['inicio'];
  if (screen === 'reto') return state.subs.length || state.ant ? ['resultado'] : ['inicio'];
  if (screen === 'dividir' && +arg > 1) return ['dividir', String(+arg - 1)];
  return ['inicio'];
}

function show(screen, arg = '') {
  // Valida que haya datos para la pantalla pedida (por ejemplo, al recargar).
  if (screen === 'resultado' && !state.analyzed) screen = 'gastos';
  if (screen === 'podar' && !findSub(arg)) screen = state.analyzed ? 'resultado' : 'inicio';
  if (screen === 'reto' && !arg && !LS.get(K.reto, null)) screen = 'inicio';
  if (screen === 'reto' && arg && !findAnt(arg)) { screen = LS.get(K.reto, null) ? 'reto' : 'inicio'; arg = ''; }
  if (screen === 'dividir') { const n = +arg || 1; arg = String(n > 1 && !split.items.length ? 1 : Math.min(Math.max(n, 1), 4)); }

  current.screen = screen; current.arg = arg;
  if (Date.now() - toastAt > 400) $('#toast').classList.remove('show'); // no arrastrar avisos de otra pantalla
  if (screen === 'inicio') renderRetoHome();
  if (screen === 'podar') renderPodar(arg);
  if (screen === 'reto') renderReto(arg);
  if (screen === 'dividir') showSplitStep(+arg);

  $$('.screen').forEach((s) => { s.hidden = s.dataset.screen !== screen; });
  $('#btn-back').hidden = screen === 'inicio';
  document.title = TITLES[screen] || TITLES.inicio;
  window.scrollTo({ top: 0, behavior: 'auto' });
  const sec = $(`.screen[data-screen="${screen}"]`);
  const h = sec && ($$('h1', sec).find((x) => !x.closest('[hidden]')));
  if (h && screen !== 'inicio') { h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); }
}

window.addEventListener('popstate', routeFromLocation);

$('#btn-back').addEventListener('click', () => {
  if ((history.state?.depth || 0) > 0) { history.back(); return; }
  const [s, a] = parentOf(current.screen, current.arg);
  go(s, a || '', { replace: true });
});
$('#brand').addEventListener('click', (e) => { e.preventDefault(); go('inicio'); });

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-go]');
  if (!b) return;
  if (b.dataset.go === 'gastos') resetUploader('estado');
  if (b.dataset.go === 'dividir') resetSplit();
  go(b.dataset.go);
});

/* ---------- Letra más grande ---------- */
const fontBtn = $('#btn-font');
function applyFont(big) {
  document.documentElement.classList.toggle('big', big);
  fontBtn.setAttribute('aria-pressed', String(big));
  fontBtn.title = big ? 'Letra normal' : 'Letra más grande';
}
applyFont(!!LS.get(K.big, false));
fontBtn.addEventListener('click', () => {
  const big = !document.documentElement.classList.contains('big');
  applyFont(big);
  LS.set(K.big, big);
  toast(big ? 'Letra más grande activada.' : 'Letra normal.');
});

/* ====================================================================== */
/* Entrada universal (archivo, foto o texto pegado)                        */
/* ====================================================================== */
const UPLOAD_TEXT = {
  estado: {
    placeholder: 'Ejemplo:\n05/11/2026  NETFLIX.COM        Q89.00\n09/11/2026  CAFE LA ESQUINA    Q38.00',
    sample: 'Usar un estado de cuenta de ejemplo',
    photoFail: 'No pude leer la foto. Pega aquí el texto de tu estado de cuenta o sube el archivo que te da tu banco.',
  },
  ticket: {
    placeholder: 'Ejemplo:\nPizza grande  120.00\n2 x Limonada  30.00\nPapas  35.00',
    sample: 'Usar un ticket de ejemplo',
    photoFail: 'No pude leer la foto, escribe o pega el ticket.',
  },
};
const uploaders = {};

function mountUploader(root) {
  const kind = root.dataset.kind;
  root.append($('#tpl-uploader').content.cloneNode(true));
  const u = {
    root, kind,
    file: $('[data-role="file"]', root),
    text: $('[data-role="text"]', root),
    status: $('[data-role="status"]', root),
    go: $('[data-role="go"]', root),
    sample: $('[data-role="sample"]', root),
    label: $('[data-role="paste-label"]', root),
  };
  const id = `paste-${kind}`;
  u.text.id = id;
  u.label.htmlFor = id;
  u.text.placeholder = UPLOAD_TEXT[kind].placeholder;
  u.sample.textContent = UPLOAD_TEXT[kind].sample;
  uploaders[kind] = u;

  u.go.addEventListener('click', () => handleText(kind, u.text.value));
  u.sample.addEventListener('click', () => {
    const t = kind === 'estado' ? E.SAMPLE_STATEMENT : S.SAMPLE_RECEIPT;
    u.text.value = t;
    handleText(kind, t, { sample: true });
  });
  u.file.addEventListener('change', () => {
    const f = u.file.files?.[0];
    u.file.value = '';
    if (f) handleFile(kind, f);
  });
  root.addEventListener('dragover', (e) => { e.preventDefault(); root.classList.add('drag'); });
  root.addEventListener('dragleave', () => root.classList.remove('drag'));
  root.addEventListener('drop', (e) => {
    root.classList.remove('drag');
    const f = e.dataTransfer?.files?.[0];
    if (!f) return;
    e.preventDefault();
    handleFile(kind, f);
  });
}
$$('.uploader').forEach(mountUploader);

function setStatus(kind, text, type = '') {
  const u = uploaders[kind];
  u.status.textContent = text;
  u.status.className = `up-status${type ? ' is-' + type : ''}`;
  u.root.classList.toggle('busy', type === 'busy');
}
function resetUploader(kind) {
  const u = uploaders[kind];
  if (!u) return;
  u.text.value = '';
  setStatus(kind, '');
}

function readFileText(file, encoding) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result || ''));
    r.onerror = () => reject(r.error);
    r.readAsText(file, encoding);
  });
}

const isImage = (f) => /^image\//.test(f.type) || /\.(jpe?g|png|webp|heic|heif|gif)$/i.test(f.name || '');

async function handleFile(kind, f) {
  if (isImage(f)) return handlePhoto(kind, f);
  if (f.size > 5 * 1024 * 1024) { setStatus(kind, 'El archivo es muy grande (máximo 5 MB).', 'error'); return; }
  if (/\.pdf$/i.test(f.name) || f.type === 'application/pdf') {
    setStatus(kind, 'Todavía no leo PDF. Tómale una foto, o abre el PDF, copia el texto y pégalo abajo.', 'error');
    uploaders[kind].text.focus();
    return;
  }
  try {
    let text = await readFileText(f, 'utf-8');
    if (text.includes('�')) text = await readFileText(f, 'windows-1252'); // CSV de bancos en Windows
    uploaders[kind].text.value = text;
    handleText(kind, text, { fileName: f.name });
  } catch {
    setStatus(kind, 'No pude abrir el archivo. Ábrelo, copia el texto y pégalo abajo.', 'error');
  }
}

/** Reduce la foto a 1600 px (lado mayor) y la devuelve como JPEG 0.8 en data URL. */
async function photoToDataUrl(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const max = 1600;
    const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    return c.toDataURL('image/jpeg', 0.8);
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function handlePhoto(kind, file) {
  const u = uploaders[kind];
  setStatus(kind, 'Leyendo la foto… espera unos segundos.', 'busy');
  let text = '';
  try {
    const image = await photoToDataUrl(file);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 45000);
    const res = await fetch('api/leer-imagen', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ kind, image }),
      signal: ctrl.signal,
    }).finally(() => clearTimeout(timer));
    const data = res.ok ? await res.json().catch(() => null) : null;
    if (data?.ok && typeof data.text === 'string' && data.text.trim() && !/^NO_ES_(TICKET|ESTADO)/.test(data.text.trim())) text = data.text;
  } catch { text = ''; }

  if (!text) {
    setStatus(kind, UPLOAD_TEXT[kind].photoFail, 'error');
    u.text.focus();
    return;
  }
  u.text.value = text;
  setStatus(kind, 'Listo, leí la foto. Revisa que esté bien.', 'ok');
  handleText(kind, text, { photo: true });
}

function handleText(kind, text, opts = {}) {
  const input = String(text || '').trim();
  if (!input) {
    setStatus(kind, kind === 'estado'
      ? 'Primero sube tu archivo o pega el texto de tu estado de cuenta.'
      : 'Primero toma la foto o escribe lo que dice el ticket.', 'error');
    uploaders[kind].text.focus();
    return;
  }
  if (kind === 'estado') analyzeStatement(input, opts);
  else readReceipt(input, opts);
}

/* ====================================================================== */
/* Revisar mis gastos                                                      */
/* ====================================================================== */
const state = {
  analyzed: false,
  txs: [],
  subs: [],
  ant: null,
  insights: [],
  decisions: LS.get(K.decisions, {}),
  dismissed: new Set(LS.get(K.dismissed, [])),
  letter: LS.get(K.letter, { name: '', country: '', email: '' }),
  sample: false,
};

const findSub = (id) => state.subs.find((s) => s.id === id) || null;
/** Gastos hormiga agrupados por categoría (los retos son por categoría: "Café", no "Starbucks"). */
function antGroups() {
  const ant = state.ant;
  if (!ant) return [];
  const weeks = Math.max(1, (ant.periodDays || 30) / 7);
  const cats = ant.byCategory?.length ? ant.byCategory : [];
  return cats.map((c) => {
    const items = (ant.items || []).filter((i) => i.category === c.category && i.currency === c.currency);
    return {
      key: slug(c.category) + (c.currency && c.currency !== 'GTQ' ? '-' + c.currency.toLowerCase() : ''),
      name: c.category, category: c.category, currency: c.currency,
      count: c.count, total: c.total,
      avgTicket: c.count ? c.total / c.count : 0,
      perWeek: c.count / weeks,
      monthlyProjection: c.monthlyProjection, annualProjection: c.annualProjection,
      items,
    };
  }).sort((a, b) => b.monthlyProjection - a.monthlyProjection);
}
const findAnt = (key) => antGroups().find((g) => g.key === key)
  || (() => { const i = state.ant?.items?.find((x) => x.key === key); return i ? { ...i, perWeek: i.perWeek, items: [i] } : null; })();
const activeSubs = () => state.subs.filter((s) => !state.dismissed.has(s.id));
const saveDecisions = () => LS.set(K.decisions, state.decisions);

function analyzeStatement(text, opts = {}) {
  let txs;
  try {
    txs = E.parseStatement(text);
  } catch (err) {
    console.warn(err);
    txs = [];
  }
  if (!txs.length) {
    setStatus('estado', 'No encontré movimientos con fecha y monto. Copia la tabla completa de movimientos de tu banco.', 'error');
    return;
  }
  const subs = E.detectRecurring(txs);
  const ant = E.detectAntSpending(txs, { subscriptions: subs });
  let ins = [];
  try { ins = E.insights({ subscriptions: subs, ant, transactions: txs }) || []; } catch (err) { console.warn(err); }
  Object.assign(state, { analyzed: true, txs, subs, ant, insights: ins, sample: !!opts.sample });
  setStatus('estado', '');
  renderResult();
  go('resultado');
}

function renderResult() {
  const months = Math.max(1, Math.round((state.ant?.periodDays || 30) / 30));
  $('#res-sub').textContent = `Revisé ${state.txs.length} movimientos de unos ${months} ${plural(months, 'mes', 'meses')}${state.sample ? ' (datos de ejemplo, inventados)' : ''}.`;
  renderInsights();
  renderSubs();
  renderAnts();
  $('#detail').open = false;
}

/* ---------- Tarjetas principales ---------- */
const LEVEL = { ojo: 'Ojo', bien: 'Bien', dato: 'Dato' };
const MONEY_RE = /((?:US\$|USD|MXN|COP|EUR|GTQ|Q|\$|€)\s?\d[\d.,]*(?:\s+(?:al|por|cada)\s+(?:mes|año|semana))?)/;

/** Separa el título en etiqueta y cifra grande. "Café: Q640 al mes" → { label: 'Café', fig: 'Q640 al mes' } */
function figureOf(ins) {
  const title = String(ins.title || '');
  if (ins.figure) return { label: title, fig: String(ins.figure) };
  const colon = /^([^:]{1,40}):\s*(.+)$/.exec(title);
  if (colon && MONEY_RE.test(colon[2])) return { label: colon[1], fig: colon[2] };
  const m = MONEY_RE.exec(title);
  if (m) return { label: title, fig: m[1], inline: true };
  const n = /^(\d+)\s+(.+)$/.exec(title);
  if (n) return { label: n[2], fig: n[1] };
  return { label: title, fig: '' };
}

/** Traduce `action` del motor a algo que la interfaz sabe hacer. */
function resolveAction(action) {
  const a = String(action || '');
  if (!a) return null;
  const rest = a.replace(/^(reto|podar|cancelar)[-:]/, '');
  if (/^reto[-:]/.test(a)) {
    const g = antGroups().find((x) => x.key === rest || slug(x.category) === rest) || findAnt(rest);
    if (g) return { type: 'reto', key: g.key };
  }
  if (/^(podar|cancelar)[-:]suscripciones$/.test(a) && state.subs.length) return { type: 'lista' };
  if (/^(podar|cancelar)[-:]/.test(a) || findSub(a)) {
    const sub = findSub(rest) || findSub(a) || state.subs.find((s) => slug(s.name) === rest || s.merchantKey === rest);
    if (sub) return { type: 'podar', id: sub.id };
  }
  return null;
}

function renderInsights() {
  const list = state.insights.length ? state.insights : fallbackInsights();
  $('#insights').innerHTML = list.slice(0, 6).map((ins, i) => {
    const level = LEVEL[ins.level] ? ins.level : 'dato';
    const { label, fig, inline } = figureOf(ins);
    const act = resolveAction(ins.action);
    const head = fig && !inline
      ? `<p class="ins-label">${esc(label)}</p><p class="ins-fig">${esc(fig).replace(/\s+((?:al|por|cada) (?:mes|año|semana))$/, ' <small>$1</small>')}</p>`
      : `<p class="ins-title">${fig ? esc(label).replace(esc(fig), `<span class="ins-fig-inline">${esc(fig)}</span>`) : esc(label)}</p>`;
    let btn = '';
    if (act?.type === 'reto') btn = `<button type="button" class="btn btn-primary btn-lg btn-block" data-act="reto" data-key="${esc(act.key)}">${ICON.target} Hacer un reto</button>`;
    else if (act?.type === 'podar') btn = `<button type="button" class="btn btn-primary btn-lg btn-block" data-act="podar" data-id="${esc(act.id)}">${ICON.cut} Podar</button>`;
    else if (act?.type === 'lista') btn = `<button type="button" class="btn btn-primary btn-lg btn-block" data-act="lista">${ICON.cut} Podar</button>`;
    else btn = `<button type="button" class="btn btn-ghost btn-block" data-act="detalle">Ver el detalle</button>`;
    return `
      <article class="ins ins-${level}" style="animation-delay:${i * 60}ms">
        <p class="ins-level"><span class="ins-icon">${ICON[level]}</span>${LEVEL[level]}</p>
        ${head}
        ${ins.text ? `<p class="ins-text">${esc(ins.text)}</p>` : ''}
        ${btn}
      </article>`;
  }).join('');
}

/** Si el motor no dio frases (p. ej. pocos datos), armamos unas mínimas. */
function fallbackInsights() {
  const out = [];
  const sum = E.summarize(activeSubs(), {});
  if (state.subs.length) out.push({ level: 'dato', title: `Suscripciones: ${moneyMap(sum.monthlyByCurrency, 0)} al mes`, text: `Encontré ${state.subs.length} ${plural(state.subs.length, 'cobro que se repite', 'cobros que se repiten')} solo.` });
  const top = antGroups()[0];
  if (top) out.push({ level: 'ojo', title: `${top.name}: ${money(top.monthlyProjection, top.currency, 0)} al mes`, text: `Fueron ${top.count} compras pequeñas.`, action: `reto-${top.key}` });
  if (!out.length) out.push({ level: 'bien', title: 'No vi nada raro', text: 'No encontré cobros que se repitan ni muchas compras pequeñas. Si pegas 2 o 3 meses, reviso mejor.' });
  return out;
}

$('#insights').addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  if (b.dataset.act === 'reto') go('reto', b.dataset.key);
  else if (b.dataset.act === 'podar') openPodar(b.dataset.id);
  else if (b.dataset.act === 'detalle' || b.dataset.act === 'lista') {
    const d = $('#detail');
    d.open = true;
    const target = b.dataset.act === 'lista' ? $('#subs-title') : d;
    target.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'start' });
    if (b.dataset.act === 'lista') toast('Toca “Podar” en las que ya no usas.');
  }
});

/* ---------- Detalle: suscripciones ---------- */
const FREQ = { semanal: 'cada semana', mensual: 'cada mes', trimestral: 'cada 3 meses', anual: 'cada año' };

function initials(name) {
  const parts = String(name || '?').replace(/[^\p{L}\p{N}\s]/gu, ' ').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  return (parts.length > 1 && parts[0].length <= 2 ? parts[0][0] + parts[1][0] : parts[0][0]).toUpperCase();
}

function renderSubs() {
  const subs = activeSubs();
  const sum = E.summarize(subs, state.decisions);
  $('#subs-count').textContent = `(${subs.length})`;
  const saving = moneyMap(sum.savingsAnnualByCurrency, 0);
  $('#subs-sum').innerHTML = subs.length
    ? `<p>Pagas <strong>${esc(moneyMap(sum.monthlyByCurrency, 0))}</strong> al mes, o sea <strong>${esc(moneyMap(sum.annualByCurrency, 0))}</strong> al año.</p>
       ${saving ? `<p class="good">Si podas las que marcaste, ahorras <strong>${esc(saving)}</strong> al año.</p>` : ''}`
    : '';
  $('#subs').innerHTML = subs.length ? subs.map((s) => {
    const podada = state.decisions[s.id] === 'podar';
    const alerts = (s.alerts || []).map((a) => `<li>${esc(a.message)}</li>`).join('');
    return `
      <li class="sub${podada ? ' is-podada' : ''}" data-id="${esc(s.id)}">
        <div class="sub-top">
          <span class="logo" aria-hidden="true">${esc(initials(s.name))}</span>
          <div class="sub-info">
            <h3 class="sub-name">${esc(s.name)}${podada ? ' <span class="tag">La vas a podar</span>' : ''}</h3>
            <p class="sub-amount"><strong>${esc(money(s.amount, s.currency))}</strong> ${esc(FREQ[s.frequency] || s.frequency)}</p>
            <p class="muted small">Próximo cobro: ${esc(fmtDate(s.nextDate))}${s.frequency !== 'anual' ? ` · Al año: ${esc(money(s.annualCost, s.currency, 0))}` : ''}</p>
          </div>
        </div>
        ${alerts ? `<ul class="sub-alerts">${alerts}</ul>` : ''}
        <div class="sub-actions">
          <button type="button" class="btn ${podada ? 'btn-ghost' : 'btn-primary'}" data-act="podar">${podada ? 'Ver los pasos' : 'Podar'}</button>
          <button type="button" class="link-btn" data-act="dismiss">No es suscripción</button>
        </div>
      </li>`;
  }).join('') : `<li class="empty">${state.subs.length ? 'Quitaste todas de la lista.' : 'No encontré cobros que se repitan. Con 2 o 3 meses de movimientos reviso mejor.'}</li>`;

  const nDis = state.subs.filter((s) => state.dismissed.has(s.id)).length;
  $('#dismissed').hidden = nDis === 0;
  $('#dismissed-text').textContent = `Quitaste ${nDis} de la lista.`;
  $('#btn-ics').hidden = !subs.length;
}

$('#subs').addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  const row = b?.closest('.sub');
  if (!row) return;
  const s = findSub(row.dataset.id);
  if (!s) return;
  if (b.dataset.act === 'podar') openPodar(s.id);
  if (b.dataset.act === 'dismiss') {
    state.dismissed.add(s.id);
    LS.set(K.dismissed, [...state.dismissed]);
    delete state.decisions[s.id];
    saveDecisions();
    renderSubs();
    toast(`Quité ${s.name} de la lista.`);
  }
});
$('#btn-restore').addEventListener('click', () => {
  state.dismissed.clear();
  LS.set(K.dismissed, []);
  renderSubs();
});
$('#btn-ics').addEventListener('click', async () => {
  const subs = activeSubs();
  if (!subs.length) return;
  try {
    const ics = E.buildIcs(subs);
    if (await download('poda-recordatorios.ics', new Blob([ics], { type: 'text/calendar;charset=utf-8' }))) {
      toast('Ábrelo para agregarlo a tu calendario. Te avisa 3 días antes de cada cobro.');
    }
  } catch (err) { console.warn(err); toast('No pude crear el archivo del calendario.'); }
});

/* ---------- Detalle: gastos hormiga ---------- */
function renderAnts() {
  const groups = antGroups();
  $('#ants').innerHTML = groups.length ? groups.map((it) => `
    <li class="ant">
      <span class="ant-icon">${catIcon(it.category)}</span>
      <div class="ant-info">
        <h3>${esc(it.category)}</h3>
        <p class="muted small">${it.count} ${plural(it.count, 'compra', 'compras')} · unos ${esc(money(it.avgTicket, it.currency, 0))} cada una</p>
      </div>
      ${it.items.length ? `<p class="ant-where small muted">${esc(it.items.map((x) => `${x.name} (${x.count})`).join(', '))}</p>` : ''}
      <div class="ant-amt"><strong>${esc(money(it.monthlyProjection, it.currency, 0))}</strong><small>al mes</small></div>
      <button type="button" class="btn btn-ghost btn-sm" data-key="${esc(it.key)}">Hacer un reto</button>
    </li>`).join('') : '<li class="empty">No encontré compras pequeñas repetidas. ¡Bien!</li>';
}
$('#ants').addEventListener('click', (e) => {
  const b = e.target.closest('[data-key]');
  if (b) go('reto', b.dataset.key);
});

/* ---------- Podar una suscripción ---------- */
function openPodar(id) {
  const s = findSub(id);
  if (!s) return;
  if (state.decisions[id] !== 'podar') {
    state.decisions[id] = 'podar';
    saveDecisions();
    renderSubs();
  }
  go('podar', id);
}

function makeLetter(s) {
  try { return E.cancelLetter(s, { ...state.letter }); } catch (err) { console.warn(err); return ''; }
}

function renderPodar(id) {
  const s = findSub(id);
  if (!s) return;
  const c = s.cancel;
  const steps = c?.steps?.length ? c.steps : [
    `Entra a tu cuenta de ${s.name} (en la app o en la página) y busca “Suscripción”, “Plan” o “Pagos”.`,
    'Toca “Cancelar” o “Quitar renovación automática”. Guarda la confirmación.',
    'Si no encuentras cómo, manda la carta de abajo. Si te siguen cobrando, llama a tu banco.',
  ];
  const safeUrl = c?.url && /^https?:\/\//i.test(c.url) ? c.url : '';
  let host = '';
  try { host = safeUrl ? new URL(safeUrl).hostname.replace(/^www\./, '') : ''; } catch { host = ''; }
  const alerts = (s.alerts || []).map((a) => `<li>${esc(a.message)}</li>`).join('');

  $('#podar-body').innerHTML = `
    <p class="step-label">Podar una suscripción</p>
    <h1 id="t-podar">Cancelar ${esc(s.name)}</h1>
    <div class="save-box">
      <p>Si la cancelas, ahorras</p>
      <p class="save-fig">${esc(money(s.annualCost, s.currency, 0))} <small>al año</small></p>
      <p class="muted small">Hoy pagas ${esc(money(s.amount, s.currency))} ${esc(FREQ[s.frequency] || '')}. Próximo cobro: ${esc(fmtDate(s.nextDate))}.</p>
    </div>
    ${alerts ? `<ul class="sub-alerts">${alerts}</ul>` : ''}
    <h2 class="h3">Cómo cancelarla</h2>
    <ol class="steps">${steps.map((st) => `<li>${esc(st)}</li>`).join('')}</ol>
    ${safeUrl
      ? `<a class="btn btn-primary btn-lg btn-block" href="${esc(safeUrl)}" target="_blank" rel="noopener noreferrer">${ICON.ext} Ir a ${esc(host)}</a>`
      : '<p class="muted small">No tengo el enlace oficial de este comercio. Búscalo en su app o página.</p>'}
    <details class="letter">
      <summary>¿No te dejan cancelar? Usa esta carta</summary>
      <p class="muted small">Pon tus datos y la carta se llena sola. Se guardan solo en este teléfono.</p>
      <label class="field"><span>Tu nombre</span><input data-letter="name" autocomplete="name" value="${esc(state.letter.name)}"></label>
      <label class="field"><span>Tu país</span><input data-letter="country" autocomplete="country-name" value="${esc(state.letter.country)}"></label>
      <label class="field"><span>Correo de tu cuenta</span><input data-letter="email" type="email" autocomplete="email" value="${esc(state.letter.email)}"></label>
      <label class="field"><span>La carta</span><textarea id="letter-text" rows="10">${esc(makeLetter(s))}</textarea></label>
      <button type="button" class="btn btn-dark btn-lg btn-block" id="btn-copy-letter">Copiar la carta</button>
    </details>
    <p class="center mt"><button type="button" class="link-btn" id="btn-keep">Mejor la conservo</button></p>`;

  $('#podar-body').oninput = (e) => {
    const key = e.target.dataset.letter;
    if (!key) return;
    state.letter[key] = e.target.value;
    LS.set(K.letter, state.letter);
    $('#letter-text').value = makeLetter(s);
  };
  $('#btn-copy-letter').onclick = () => copyText($('#letter-text').value, 'Carta copiada. Pégala en un correo o en el chat de ayuda.');
  $('#btn-keep').onclick = () => {
    delete state.decisions[s.id];
    saveDecisions();
    renderSubs();
    toast(`Bien, conservas ${s.name}.`);
    $('#btn-back').click();
  };
}

/* ====================================================================== */
/* Retos (gastos hormiga)                                                  */
/* ====================================================================== */
const UNIT = {
  'Café': ['café', 'cafés'],
  'Comida rápida': ['comida rápida', 'comidas rápidas'],
  Delivery: ['pedido a domicilio', 'pedidos a domicilio'],
  'Tienda y snacks': ['compra en la tienda', 'compras en la tienda'],
  'Transporte por app': ['viaje en app', 'viajes en app'],
  Antojos: ['antojo', 'antojos'],
  'Otros pequeños': ['compra pequeña', 'compras pequeñas'],
};
const unitFor = (cat, n) => { const u = UNIT[cat] || UNIT['Otros pequeños']; return n === 1 ? u[0] : u[1]; };
const goalText = (r) => (r.goal === 0 ? `Ningún ${unitFor(r.category, 1)} esta semana` : `Máximo ${r.goal} ${unitFor(r.category, r.goal)} por semana`);
const WEEK = 7 * 86400000;

function retoWeek(r) {
  const start = new Date(r.start); start.setHours(0, 0, 0, 0);
  return Math.floor((Date.now() - start.getTime()) / WEEK) + 1;
}

function goalOptions(item) {
  const pw = Math.max(1, Math.round(item.perWeek || 1));
  const set = new Set([Math.max(0, pw - 1), Math.floor(pw / 2), 0]);
  return [...set].filter((g) => g < (item.perWeek || 1)).sort((a, b) => b - a).slice(0, 3);
}

function renderReto(key) {
  const body = $('#reto-body');
  const active = LS.get(K.reto, null);
  const item = key ? findAnt(key) : null;

  if (!item) { renderRetoActive(body, active); return; }

  const pw = item.perWeek || 0;
  const opts = goalOptions(item);
  const weekly = (g) => Math.max(0, (pw - g) * (item.avgTicket || 0));
  body.innerHTML = `
    <p class="step-label">Hacer un reto</p>
    <h1 id="t-reto">${esc(item.name)}: gasta menos sin dejarlo del todo</h1>
    <div class="save-box">
      <p>Hoy gastas en esto unos</p>
      <p class="save-fig">${esc(money(item.monthlyProjection, item.currency, 0))} <small>al mes</small></p>
      <p class="muted small">Son como ${esc(String(Math.round(pw * 10) / 10))} ${esc(unitFor(item.category, Math.round(pw)))} por semana, de ${esc(money(item.avgTicket, item.currency, 0))} cada uno.</p>
    </div>
    ${active ? `<p class="note">Ya tienes un reto (${esc(goalText(active))}). Si eliges otro, cambias de reto.</p>` : ''}
    <h2 class="h3">Elige tu meta para las próximas 4 semanas</h2>
    <div class="goal-list">
      ${opts.map((g) => `
        <button type="button" class="goal" data-goal="${g}">
          <strong>${esc(goalText({ goal: g, category: item.category }))}</strong>
          <span>Ahorras unos ${esc(money(weekly(g) * 4.33, item.currency, 0))} al mes</span>
        </button>`).join('')}
    </div>`;
  body.onclick = (e) => {
    const b = e.target.closest('[data-goal]');
    if (!b) return;
    const g = +b.dataset.goal;
    const r = {
      key: item.key, name: item.name, category: item.category, currency: item.currency,
      goal: g, perWeek: pw, avgTicket: item.avgTicket, weeks: 4,
      savingWeek: weekly(g), start: new Date().toISOString(), notifiedWeek: 0,
      item: { key: item.key, name: item.name, category: item.category, currency: item.currency, count: item.count, total: item.total, avgTicket: item.avgTicket, perWeek: pw, monthlyProjection: item.monthlyProjection, annualProjection: item.annualProjection },
    };
    LS.set(K.reto, r);
    toast('¡Tu reto empezó!');
    go('reto', '', { replace: true });
  };
}

function renderRetoActive(body, r) {
  body.onclick = null;
  if (!r) { body.innerHTML = ''; return; }
  const w = retoWeek(r);
  const done = w > r.weeks;
  const pct = Math.min(100, Math.round((Math.min(w, r.weeks) / r.weeks) * 100));
  const canNotify = 'Notification' in window && Notification.permission !== 'denied';
  const notifOn = canNotify && Notification.permission === 'granted';
  body.innerHTML = `
    <p class="step-label">Mi reto</p>
    <h1 id="t-reto">${done ? '¡Terminaste tu reto!' : '¡Tu reto empezó!'}</h1>
    <div class="reto-card">
      <p class="reto-goal">${ICON.target}<span>${esc(goalText(r))}</span></p>
      <p class="reto-week">${done ? `Lo hiciste ${r.weeks} semanas` : `Semana ${w} de ${r.weeks}`}</p>
      <div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="${r.weeks}" aria-valuenow="${Math.min(w, r.weeks)}" aria-label="Avance del reto"><span style="width:${pct}%"></span></div>
      <p class="muted">Si lo cumples, ahorras unos <strong>${esc(money(r.savingWeek * 4.33, r.currency, 0))} al mes</strong>.</p>
    </div>
    ${done ? `
      <button type="button" class="btn btn-primary btn-lg btn-block" id="reto-end">Cerrar el reto</button>` : `
      <button type="button" class="btn btn-primary btn-lg btn-block" id="reto-ics">${ICON.calendar} Ponerlo en mi calendario</button>
      <p class="muted small center">Te llega un aviso cada lunes a las 8 de la mañana.</p>
      ${canNotify && !notifOn ? `<button type="button" class="btn btn-ghost btn-block" id="reto-notif">${ICON.bell} Avisarme en este teléfono</button>` : ''}
      ${notifOn ? '<p class="muted small center">Avisos activados: te recuerdo tu meta cuando empiece cada semana y abras Poda.</p>' : ''}
      <p class="center mt"><button type="button" class="link-btn" id="reto-end">Dejar el reto</button></p>`}`;

  $('#reto-ics')?.addEventListener('click', async () => {
    try {
      const ics = E.buildChallengeIcs(r.item || r, { weeks: r.weeks, weekday: 1, hour: 8, goalPerWeek: r.goal });
      if (await download('poda-reto.ics', new Blob([ics], { type: 'text/calendar;charset=utf-8' }))) {
        toast('Ábrelo para agregarlo a tu calendario.');
      }
    } catch (err) { console.warn(err); toast('No pude crear el recordatorio.'); }
  });
  $('#reto-notif')?.addEventListener('click', async () => {
    try {
      const p = await Notification.requestPermission();
      if (p === 'granted') {
        r.notifiedWeek = retoWeek(r);
        LS.set(K.reto, r);
        notify('Reto Poda', `${goalText(r)}. ¡Tú puedes!`);
        toast('Listo, avisos activados.');
      } else {
        toast('Sin permiso para avisos. Usa el calendario.');
      }
    } catch { toast('Este navegador no permite avisos. Usa el calendario.'); }
    renderRetoActive(body, LS.get(K.reto, null));
  });
  $('#reto-end')?.addEventListener('click', () => {
    LS.del(K.reto);
    toast(done ? '¡Felicidades por terminar tu reto!' : 'Dejaste el reto. Puedes empezar otro cuando quieras.');
    go('inicio', '', { replace: true });
  });
}

function renderRetoHome() {
  const box = $('#reto-home');
  const r = LS.get(K.reto, null);
  if (!r) { box.hidden = true; box.innerHTML = ''; return; }
  const w = retoWeek(r);
  const done = w > r.weeks;
  const pct = Math.min(100, Math.round((Math.min(w, r.weeks) / r.weeks) * 100));
  box.hidden = false;
  box.innerHTML = `
    <button type="button" class="reto-mini" data-go="reto">
      <span class="reto-mini-top">${ICON.target}<span><strong>Tu reto:</strong> ${esc(goalText(r))}</span></span>
      <span class="reto-mini-week">${done ? '¡Terminaste! Toca para cerrar' : `Semana ${w} de ${r.weeks}`}</span>
      <span class="bar" aria-hidden="true"><span style="width:${pct}%"></span></span>
    </button>`;
}

async function notify(title, body) {
  try {
    const reg = await navigator.serviceWorker?.getRegistration?.();
    if (reg?.showNotification) { await reg.showNotification(title, { body, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: 'poda-reto' }); return; }
    new Notification(title, { body, icon: 'icons/icon-192.png' });
  } catch { /* sin avisos */ }
}

/** Al volver a abrir la app en una semana nueva del reto, recuerda la meta (si diste permiso). */
function weeklyReminder() {
  const r = LS.get(K.reto, null);
  if (!r || !('Notification' in window) || Notification.permission !== 'granted') return;
  const w = retoWeek(r);
  if (w > r.notifiedWeek && w <= r.weeks) {
    r.notifiedWeek = w;
    LS.set(K.reto, r);
    notify(`Reto Poda · semana ${w} de ${r.weeks}`, `${goalText(r)}. ¡Tú puedes!`);
  }
}

/* ====================================================================== */
/* Dividir una cuenta                                                      */
/* ====================================================================== */
const split = {
  receipt: null, items: [], count: 2, names: [], mode: 'igual', assign: {}, tip: false, result: null, nextId: 1,
};
function resetSplit() {
  Object.assign(split, { receipt: null, items: [], count: 2, names: [], mode: 'igual', assign: {}, tip: false, result: null, extra: 0 });
  resetUploader('ticket');
  $('#tip').checked = false;
  $$('input[name="mode"]').forEach((r) => { r.checked = r.value === 'igual'; });
}
const cur = () => split.receipt?.currency || 'GTQ';
const itemsSum = () => Math.round(split.items.reduce((a, it) => a + (Number(it.price) || 0), 0) * 100) / 100;

function readReceipt(text) {
  let r;
  try { r = S.parseReceiptText(text); } catch (err) { console.warn(err); r = null; }
  const items = (r?.items || []).filter((it) => it && (Number(it.price) || 0) !== 0);
  if (!items.length) {
    setStatus('ticket', 'No encontré cosas con precio. Escribe una por línea, por ejemplo: Pizza 120', 'error');
    uploaders.ticket.text.focus();
    return;
  }
  split.receipt = r;
  split.items = items.map((it) => ({
    id: String(it.id ?? `i${split.nextId++}`),
    name: (it.qty > 1 && !/^\d+\s*x/i.test(it.name) ? `${it.qty} × ` : '') + String(it.name || 'Sin nombre'),
    price: Math.round((Number(it.price) || 0) * 100) / 100,
  }));
  split.original = JSON.stringify(split.items);
  // Cargos que el ticket suma aparte (impuesto no incluido, servicio): se respetan aunque edites la lista.
  const parsedSum = items.reduce((a, it) => a + (Number(it.price) || 0), 0);
  split.extra = r.total > parsedSum + 0.004 ? Math.round((r.total - parsedSum) * 100) / 100 : 0;
  split.assign = {};
  setStatus('ticket', '');
  renderItems();
  go('dividir', '2');
}

function showSplitStep(n) {
  $$('.split-step').forEach((s) => { s.hidden = +s.dataset.step !== n; });
  $('#split-step').textContent = `Paso ${n} de 4`;
  if (n === 2) renderItems();
  if (n === 3) renderPeople();
  if (n === 4) renderSplitResult();
}

/* Paso 2: lista editable */
function renderItems() {
  const c = cur();
  $('#items').innerHTML = split.items.map((it, i) => `
    <li class="item" data-id="${esc(it.id)}">
      <label class="sr-only" for="it-n-${i}">Cosa ${i + 1}</label>
      <input class="item-name" id="it-n-${i}" data-f="name" value="${esc(it.name)}" placeholder="¿Qué es?">
      <label class="sr-only" for="it-p-${i}">Precio de ${esc(it.name || 'esta cosa')}</label>
      <input class="item-price" id="it-p-${i}" data-f="price" inputmode="decimal" value="${it.price ? esc(it.price.toFixed(2)) : ''}" placeholder="0.00">
      <button type="button" class="icon-btn" data-act="del" aria-label="Quitar ${esc(it.name || 'esta cosa')}">${ICON.trash}</button>
    </li>`).join('');
  updateItemsTotal();
  void c;
}
function updateItemsTotal() {
  const sum = itemsSum();
  const extra = split.extra || 0;
  $('#items-total').innerHTML = `Total: <strong>${esc(money(sum + extra, cur()))}</strong> · ${split.items.length} ${plural(split.items.length, 'cosa', 'cosas')}${extra ? ` <span class="muted small">(incluye ${esc(money(extra, cur()))} de impuesto o cargos del ticket)</span>` : ''}`;
  $('#btn-step3').disabled = !split.items.some((it) => it.price > 0);
}
$('#items').addEventListener('input', (e) => {
  const li = e.target.closest('.item');
  const it = split.items.find((x) => x.id === li?.dataset.id);
  if (!it) return;
  if (e.target.dataset.f === 'name') it.name = e.target.value;
  if (e.target.dataset.f === 'price') {
    const v = parseFloat(String(e.target.value).replace(/[^\d.,-]/g, '').replace(/,(?=\d{1,2}$)/, '.').replace(/,/g, ''));
    it.price = Number.isFinite(v) ? Math.round(v * 100) / 100 : 0;
  }
  updateItemsTotal();
});
$('#items').addEventListener('click', (e) => {
  const b = e.target.closest('[data-act="del"]');
  if (!b) return;
  const id = b.closest('.item').dataset.id;
  const it = split.items.find((x) => x.id === id);
  split.items = split.items.filter((x) => x.id !== id);
  delete split.assign[id];
  renderItems();
  toast(`Quité ${it?.name || 'la cosa'}.`);
  $('#items .item:last-child .item-name')?.focus();
});
$('#btn-add-item').addEventListener('click', () => {
  split.items.push({ id: `n${split.nextId++}`, name: '', price: 0 });
  renderItems();
  $('#items .item:last-child .item-name').focus();
});
$('#btn-step3').addEventListener('click', () => {
  split.items = split.items.filter((it) => it.price !== 0).map((it) => ({ ...it, name: it.name.trim() || 'Sin nombre' }));
  go('dividir', '3');
});

/* Paso 3: personas y modo */
function peopleNames() {
  const out = [];
  for (let i = 0; i < split.count; i++) {
    let n = (split.names[i] || '').trim() || (i === 0 ? 'Yo' : `Persona ${i + 1}`);
    while (out.includes(n)) n += ' (2)';
    out.push(n);
  }
  return out;
}
function renderPeople() {
  $('#ppl-count').textContent = String(split.count);
  $('#ppl-minus').disabled = split.count <= 2;
  $('#ppl-plus').disabled = split.count >= 20;
  const box = $('#names');
  const existing = $$('input', box).length;
  if (existing !== split.count) {
    box.innerHTML = Array.from({ length: split.count }, (_, i) => `
      <label class="field name-field"><span class="sr-only">Nombre de la persona ${i + 1}</span>
        <input data-i="${i}" value="${esc(split.names[i] || '')}" placeholder="${i === 0 ? 'Tú (quien pagó)' : `Persona ${i + 1}`}" autocomplete="off" maxlength="30">
      </label>`).join('');
  }
  $$('input[name="mode"]').forEach((r) => { r.checked = r.value === split.mode; });
  $('#tip').checked = split.tip;
  renderAssign();
}
function renderAssign() {
  const box = $('#assign');
  box.hidden = split.mode !== 'por-cosa';
  if (box.hidden) return;
  const names = peopleNames();
  box.innerHTML = `<p class="muted small">Toca los nombres de quienes comieron o usaron cada cosa. Si no eliges a nadie, se divide entre todos.</p>
    <ul class="assign-list">${split.items.map((it) => {
      const who = split.assign[it.id] || [];
      return `<li class="assign-item" data-id="${esc(it.id)}">
        <p class="assign-head"><span>${esc(it.name)}</span><strong>${esc(money(it.price, cur()))}</strong></p>
        <div class="chips" role="group" aria-label="¿Quién pidió ${esc(it.name)}?">
          ${names.map((n) => `<button type="button" class="pchip" data-name="${esc(n)}" aria-pressed="${who.includes(n)}">${esc(n)}</button>`).join('')}
        </div>
      </li>`;
    }).join('')}</ul>`;
}
function setCount(n) {
  const old = peopleNames();
  split.count = Math.min(20, Math.max(2, n));
  const names = peopleNames();
  // Quita asignaciones de personas que ya no están.
  for (const id of Object.keys(split.assign)) split.assign[id] = split.assign[id].filter((x) => names.includes(x));
  void old;
  renderPeople();
}
$('#ppl-minus').addEventListener('click', () => setCount(split.count - 1));
$('#ppl-plus').addEventListener('click', () => setCount(split.count + 1));
$('#names').addEventListener('input', (e) => {
  const i = +e.target.dataset.i;
  const before = peopleNames();
  split.names[i] = e.target.value;
  const after = peopleNames();
  // Renombra en las asignaciones.
  for (const id of Object.keys(split.assign)) split.assign[id] = split.assign[id].map((n) => (n === before[i] ? after[i] : n));
  if (split.mode === 'por-cosa') renderAssign();
});
$$('input[name="mode"]').forEach((r) => r.addEventListener('change', () => { split.mode = r.value; renderAssign(); }));
$('#tip').addEventListener('change', (e) => { split.tip = e.target.checked; });
$('#assign').addEventListener('click', (e) => {
  const b = e.target.closest('.pchip');
  if (!b) return;
  const id = b.closest('.assign-item').dataset.id;
  const name = b.dataset.name;
  const set = new Set(split.assign[id] || []);
  if (set.has(name)) set.delete(name); else set.add(name);
  split.assign[id] = [...set];
  b.setAttribute('aria-pressed', String(set.has(name)));
});
$('#btn-step4').addEventListener('click', () => go('dividir', '4'));

/* Paso 4: resultado */
function receiptForSplit() {
  const r = split.receipt || { merchant: '', date: '', currency: 'GTQ', tax: 0, tip: 0 };
  const items = split.items.map((it) => ({ id: it.id, name: it.name, qty: 1, unitPrice: it.price, price: it.price }));
  const sum = itemsSum();
  const extra = split.extra || 0;
  return { ...r, items, subtotal: sum, total: Math.round((sum + extra) * 100) / 100 };
}

function renderSplitResult() {
  const people = peopleNames();
  const assign = {};
  if (split.mode === 'por-cosa') for (const [id, who] of Object.entries(split.assign)) if (who.length) assign[id] = who;
  let res;
  try {
    res = S.splitBill(receiptForSplit(), { people, mode: split.mode, assign, tipPct: split.tip ? 10 : 0 });
  } catch (err) {
    console.warn(err);
    $('#pay-cards').innerHTML = '<p class="note">No pude dividir esta cuenta. Revisa los precios.</p>';
    return;
  }
  let msgs = {};
  try { msgs = S.collectMessage(res, { payer: people[0] }) || {}; } catch (err) { console.warn(err); }
  split.result = res; split.msgs = msgs;
  const c = cur();
  $('#split-sub').innerHTML = `Total: <strong>${esc(money(res.total, c))}</strong>${split.tip ? ' (con 10% de propina)' : ''} · ${split.mode === 'igual' ? 'partes iguales' : 'cada quien lo suyo'}.`;
  $('#pay-cards').innerHTML = res.people.map((p, i) => {
    const msg = msgs[p.name];
    const items = split.mode === 'por-cosa' && p.items?.length
      ? `<details class="pay-items"><summary>Qué le toca</summary><ul>${p.items.map((x) => `<li><span>${esc(x.name)}</span><span>${esc(money(x.share, c))}</span></li>`).join('')}</ul></details>` : '';
    return `
      <article class="pay${i === 0 ? ' pay-me' : ''}">
        <p class="pay-name">${esc(p.name)}${i === 0 ? ' <span class="tag">Pagó la cuenta</span>' : ''}</p>
        <p class="pay-amt">${esc(money(p.amount, c))}</p>
        ${items}
        ${i === 0
          ? '<p class="muted small">Esta es tu parte. Los demás te pagan a ti.</p>'
          : msg ? `<a class="btn btn-wa btn-lg btn-block" href="${esc(S.whatsappLink(msg))}" target="_blank" rel="noopener noreferrer">${ICON.wa} Cobrar por WhatsApp</a>` : ''}
      </article>`;
  }).join('');
}

$('#btn-copy-all').addEventListener('click', () => {
  const res = split.result;
  if (!res) return;
  const c = cur();
  const lines = [`Cuenta: ${money(res.total, c)}${split.tip ? ' (con 10% de propina)' : ''}`, ...res.people.map((p) => `• ${p.name}: ${money(p.amount, c)}`)];
  const msgs = Object.entries(split.msgs || {});
  const text = lines.join('\n') + (msgs.length ? '\n\n' + msgs.map(([, m]) => m).join('\n\n') : '');
  copyText(text, 'Copiado. Pégalo en el chat del grupo.');
});
$('#btn-split-new').addEventListener('click', () => { resetSplit(); go('dividir', '1', { replace: true }); });

/* ====================================================================== */
/* Inicio: ejemplo                                                         */
/* ====================================================================== */
$('#btn-example').addEventListener('click', () => {
  resetUploader('estado');
  uploaders.estado.text.value = E.SAMPLE_STATEMENT;
  history.pushState({ screen: 'gastos', depth: 1 }, '', urlFor('gastos'));
  analyzeStatement(E.SAMPLE_STATEMENT, { sample: true });
});

/* ====================================================================== */
/* Publicidad discreta                                                     */
/* ====================================================================== */
const ad = $('#ad-slot');
function showAd() {
  const hiddenUntil = Number(LS.get(K.ad, 0)) || 0;
  const visible = Date.now() > hiddenUntil;
  ad.hidden = !visible;
  document.body.classList.toggle('has-ad', visible);
}
$('#ad-close').addEventListener('click', () => {
  LS.set(K.ad, Date.now() + 24 * 3600 * 1000);
  showAd();
});
showAd();

/* ====================================================================== */
/* App instalable (PWA)                                                    */
/* ====================================================================== */
let deferredInstall = null;
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
function updateInstall() { $('#install-box').hidden = isStandalone(); }
updateInstall();

window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredInstall = e; });
window.addEventListener('appinstalled', () => { deferredInstall = null; toast('¡Listo! Poda ya está en tu pantalla de inicio.'); updateInstall(); });

const installModal = $('#install-modal');
$('#btn-install').addEventListener('click', async () => {
  if (deferredInstall) {
    deferredInstall.prompt();
    try { await deferredInstall.userChoice; } catch { /* nada */ }
    deferredInstall = null;
    return;
  }
  $('#install-steps').innerHTML = isIOS()
    ? `<ol class="steps">
         <li>Abre esta página en <strong>Safari</strong>.</li>
         <li>Toca el botón <strong>Compartir</strong> (el cuadrito con una flecha hacia arriba).</li>
         <li>Baja y toca <strong>Agregar a inicio</strong>.</li>
         <li>Toca <strong>Agregar</strong>. Listo: Poda queda como una app.</li>
       </ol>`
    : `<ol class="steps">
         <li>Abre el menú del navegador (los <strong>tres puntitos ⋮</strong> arriba a la derecha).</li>
         <li>Toca <strong>Instalar app</strong> o <strong>Agregar a pantalla de inicio</strong>.</li>
         <li>Confirma. Listo: Poda queda como una app.</li>
       </ol>`;
  installModal.showModal();
});
$('#install-ok').addEventListener('click', () => installModal.close());
installModal.addEventListener('click', (e) => { if (e.target === installModal) installModal.close(); });

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').then(() => weeklyReminder()).catch(() => { /* visor sin SW */ });
  });
}

/* ====================================================================== */
/* Arranque                                                                */
/* ====================================================================== */
try { history.replaceState({ screen: 'inicio', depth: 0 }, '', urlFor('inicio')); } catch { /* nada */ }
show('inicio');
