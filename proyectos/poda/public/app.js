// Poda — interfaz. Todo corre en el navegador; nada se sube.
import {
  parseStatement,
  detectRecurring,
  summarize,
  buildIcs,
  cancelLetter,
  SAMPLE_STATEMENT,
} from './engine.js';

/* ---------- Utilidades ---------- */
const $ = (sel, root = document) => root.querySelector(sel);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const LS = {
  get(key, fallback) {
    try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* modo privado o lleno */ }
  },
};
const K = { decisions: 'poda:decisions', dismissed: 'poda:dismissed', edits: 'poda:edits', letter: 'poda:letter', waitlist: 'poda:waitlist' };

const fmtCache = new Map();
function money(n, currency, digits = 2) {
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

function parseISO(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || '');
  return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
}
const dateFmt = new Intl.DateTimeFormat('es-GT', { day: 'numeric', month: 'short', year: 'numeric' });
function fmtDate(s) { const d = parseISO(s); return d ? dateFmt.format(d) : '—'; }
function relDays(s) {
  const d = parseISO(s); if (!d) return '';
  const t = new Date(); t.setHours(0, 0, 0, 0);
  const diff = Math.round((d - t) / 86400000);
  if (diff === 0) return 'hoy';
  if (diff === 1) return 'mañana';
  if (diff > 1) return `en ${diff} días`;
  if (diff === -1) return 'ayer';
  return `hace ${-diff} días`;
}

const FREQ = {
  semanal: { short: '/semana', label: 'Semanal' },
  mensual: { short: '/mes', label: 'Mensual' },
  trimestral: { short: '/trimestre', label: 'Trimestral' },
  anual: { short: '/año', label: 'Anual' },
};

const CATEGORIES = ['IA', 'Streaming', 'Música', 'Software', 'Nube', 'Gimnasio', 'Telefonía', 'Noticias', 'Juegos', 'Otro'];
const CAT_COLOR = {
  IA: '#6a4bc4',
  Streaming: '#c4363b',
  'Música': '#1d9a58',
  Software: '#2463b5',
  Nube: '#1990a8',
  Gimnasio: '#d0661c',
  'Telefonía': '#7a5a3a',
  Noticias: '#4b5563',
  Juegos: '#b83a8f',
  Otro: '#6b7f6e',
};
const catColor = (c) => (Object.hasOwn(CAT_COLOR, c) ? CAT_COLOR[c] : CAT_COLOR.Otro);

const ALERT_LABEL = { aumento: 'Aumento', duplicado: 'Posible duplicado', prueba: 'Era prueba gratis', 'anual-proximo': 'Anual próximo' };
const CONF_LABEL = { alta: 'Confianza alta', media: 'Confianza media', baja: 'Confianza baja' };

function initials(name) {
  const clean = String(name || '?').replace(/[^\p{L}\p{N}\s]/gu, ' ').trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  return (parts.length > 1 && parts[0].length <= 2 ? parts[0][0] + parts[1][0] : parts[0][0]).toUpperCase();
}

/* ---------- Estado ---------- */
const state = {
  raw: [],                          // Subscription[] tal como viene del motor
  decisions: LS.get(K.decisions, {}),
  dismissed: new Set(LS.get(K.dismissed, [])),
  edits: LS.get(K.edits, {}),
  letter: LS.get(K.letter, { name: '', country: '', email: '' }),
  openCancel: new Set(),
  editing: null,
  txCount: 0,
};

function view(s) {
  const e = state.edits[s.id];
  return e ? { ...s, name: e.name || s.name, category: e.category || s.category } : s;
}
const activeSubs = () => state.raw.filter((s) => !state.dismissed.has(s.id)).map(view);
const saveDecisions = () => LS.set(K.decisions, state.decisions);

/* ---------- Elementos ---------- */
const el = {
  form: $('#input-form'),
  textarea: $('#statement'),
  file: $('#file'),
  msg: $('#form-msg'),
  btnSample: $('#btn-sample'),
  results: $('#results'),
  resultsSub: $('#results-sub'),
  stats: $('#stats'),
  subs: $('#subs'),
  dismissed: $('#dismissed'),
  dismissedText: $('#dismissed-text'),
  btnRestore: $('#btn-restore'),
  btnIcs: $('#btn-ics'),
  btnShare: $('#btn-share'),
  btnReset: $('#btn-reset'),
  toast: $('#toast'),
};

let toastTimer;
function toast(text) {
  el.toast.textContent = text;
  el.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.toast.classList.remove('show'), 2600);
}

function setMsg(text, ok = false) {
  el.msg.textContent = text;
  el.msg.classList.toggle('ok', ok);
}

/* ---------- Análisis ---------- */
function analyze(text) {
  setMsg('');
  const input = String(text || '').trim();
  if (!input) {
    setMsg('Pega primero los movimientos de tu estado de cuenta, o prueba con los datos de ejemplo.');
    el.textarea.focus();
    return;
  }
  let txs, subs;
  try {
    txs = parseStatement(input);
    subs = detectRecurring(txs);
  } catch (err) {
    console.error(err);
    setMsg('No pudimos leer ese texto. Revisa que tenga fecha, descripción y monto en cada línea.');
    return;
  }
  if (!txs.length) {
    setMsg('No encontramos movimientos con fecha y monto. Prueba copiando la tabla completa de movimientos.');
    return;
  }
  state.raw = subs;
  state.txCount = txs.length;
  state.openCancel = new Set(Object.keys(state.decisions).filter((id) => state.decisions[id] === 'podar' && subs.some((s) => s.id === id)));
  state.editing = null;
  renderAll();
  el.results.hidden = false;
  requestAnimationFrame(() => {
    el.results.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
    el.results.focus({ preventScroll: true });
  });
}

/* ---------- Render ---------- */
function renderAll() {
  renderStats();
  renderList();
}

function currencyLines(map, digits, suffix = '') {
  const curs = sortCurrencies(Object.keys(map || {}).filter((c) => map[c] > 0));
  if (!curs.length) return '';
  return curs.map((c) => `<span class="stat-value">${esc(money(map[c], c, digits))}${suffix ? `<small>${suffix}</small>` : ''}</span>`).join('');
}

function renderStats() {
  const subs = activeSubs();
  const sum = summarize(subs, state.decisions);
  const curs = sortCurrencies(Object.keys(sum.annualByCurrency || {}));
  const multi = curs.length > 1;

  el.resultsSub.textContent = subs.length
    ? `Revisamos ${state.txCount} movimientos y encontramos ${sum.count} cobro${sum.count === 1 ? '' : 's'} recurrente${sum.count === 1 ? '' : 's'}.${multi ? ' Cada moneda se muestra por separado, sin convertir.' : ''}`
    : `Revisamos ${state.txCount} movimientos.`;

  const savingsHtml = currencyLines(sum.savingsAnnualByCurrency, 0, 'al año')
    || `<span class="stat-value">${esc(money(0, curs[0] || 'GTQ', 0))}<small>al año</small></span>`;
  const podadas = subs.filter((s) => state.decisions[s.id] === 'podar').length;

  el.stats.innerHTML = `
    <div class="stat">
      <p class="stat-label">Pagas al mes</p>
      <div class="stat-values">${currencyLines(sum.monthlyByCurrency, 2) || `<span class="stat-value">${esc(money(0, 'GTQ'))}</span>`}</div>
      <p class="stat-foot">Promedio mensual normalizado</p>
    </div>
    <div class="stat">
      <p class="stat-label">Pagas al año</p>
      <div class="stat-values">${currencyLines(sum.annualByCurrency, 0) || `<span class="stat-value">${esc(money(0, 'GTQ', 0))}</span>`}</div>
      <p class="stat-foot">Si no cambias nada</p>
    </div>
    <div class="stat stat-count">
      <p class="stat-label">Suscripciones</p>
      <div class="stat-values"><span class="stat-value">${sum.count}</span></div>
      <p class="stat-foot">${podadas ? `${podadas} para podar` : 'detectadas'}</p>
    </div>
    <div class="stat stat-savings" aria-live="polite">
      <p class="stat-label">Ahorro si podas</p>
      <div class="stat-values" id="savings-values">${savingsHtml}</div>
      <p class="stat-foot">${podadas ? `Con ${podadas} suscripci${podadas === 1 ? 'ón' : 'ones'} marcada${podadas === 1 ? '' : 's'} para podar` : 'Marca “Podar” en las que ya no usas'}</p>
    </div>`;
}

function updateStatsLive() {
  const before = $('#savings-values')?.textContent;
  renderStats();
  const vals = $('#savings-values');
  if (vals && vals.textContent !== before) {
    vals.querySelectorAll('.stat-value').forEach((n) => { n.classList.remove('bump'); void n.offsetWidth; n.classList.add('bump'); });
  }
}

function renderList() {
  const subs = activeSubs();
  el.subs.innerHTML = '';
  if (!subs.length) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.innerHTML = state.raw.length
      ? '<h3>Descartaste todas las detecciones</h3><p class="muted">Puedes restaurarlas abajo.</p>'
      : '<h3>No encontramos cobros recurrentes</h3><p class="muted">Necesitamos al menos dos cobros parecidos del mismo comercio. Prueba pegando 2 o 3 meses de movimientos.</p>';
    el.subs.append(li);
  } else {
    subs.forEach((s, i) => {
      const node = renderRow(s);
      node.style.animationDelay = `${Math.min(i, 10) * 40}ms`;
      el.subs.append(node);
    });
  }
  const nDismissed = state.raw.filter((s) => state.dismissed.has(s.id)).length;
  el.dismissed.hidden = nDismissed === 0;
  el.dismissedText.textContent = `${nDismissed} detección${nDismissed === 1 ? '' : 'es'} marcada${nDismissed === 1 ? '' : 's'} como “No es suscripción”.`;
  const hasSubs = subs.length > 0;
  el.btnIcs.disabled = !hasSubs;
  el.btnShare.disabled = !hasSubs;
}

function renderRow(s) {
  const li = document.createElement('li');
  li.className = 'sub';
  li.dataset.id = s.id;
  const decision = state.decisions[s.id] || '';
  if (decision) li.dataset.decision = decision;
  const color = catColor(s.category);
  const freq = FREQ[s.frequency] || { short: '', label: s.frequency };
  const nameId = `n-${cssId(s.id)}`;
  li.setAttribute('aria-labelledby', nameId);

  const alerts = (s.alerts || []).map((a) =>
    `<span class="chip chip-${esc(a.type)}" title="${esc(a.message)}">${esc(ALERT_LABEL[a.type] || a.type)}</span>`).join('');

  const showAnnual = s.frequency !== 'anual';
  li.innerHTML = `
    <div class="sub-main">
      <div class="logo" style="background:${color}" aria-hidden="true">${esc(initials(s.name))}</div>
      <div class="sub-info">
        <div class="sub-top">
          <h4 class="sub-name" id="${nameId}">${esc(s.name)}</h4>
          <span class="sub-amount">${esc(money(s.amount, s.currency))}<small> ${esc(freq.short)}</small></span>
        </div>
        <div class="sub-meta">
          <span>${esc(s.category)} · ${esc(freq.label)}</span>
          <span>Próximo cobro: <strong>${esc(fmtDate(s.nextDate))}</strong> <span class="rel">(${esc(relDays(s.nextDate))})</span></span>
          ${showAnnual ? `<span>Al año: <strong>${esc(money(s.annualCost, s.currency, 0))}</strong></span>` : ''}
        </div>
        <div class="chips">
          <span class="chip chip-cat" style="color:${color};background:color-mix(in srgb, ${color} 14%, transparent)">${esc(s.category)}</span>
          <span class="chip chip-conf-${esc(s.confidence)}">${esc(CONF_LABEL[s.confidence] || s.confidence)}</span>
          ${alerts}
        </div>
        ${(s.alerts || []).length ? `<p class="small muted alert-text" style="margin-top:8px">${s.alerts.map((a) => esc(a.message)).join(' · ')}</p>` : ''}
      </div>
    </div>
    <div class="sub-controls">
      <div class="seg" role="group" aria-label="Decisión para ${esc(s.name)}">
        ${['conservar', 'dudar', 'podar'].map((d) => `<button type="button" data-act="decide" data-d="${d}" aria-pressed="${decision === d}">${{ conservar: 'Conservar', dudar: 'Dudar', podar: 'Podar' }[d]}</button>`).join('')}
      </div>
      <div class="sub-tools">
        <button type="button" class="tool-btn" data-act="toggle-cancel" aria-expanded="${state.openCancel.has(s.id)}">Cómo cancelar</button>
        <button type="button" class="tool-btn" data-act="edit" aria-expanded="${state.editing === s.id}">Editar</button>
        <button type="button" class="tool-btn" data-act="dismiss">No es suscripción</button>
      </div>
    </div>`;

  if (state.editing === s.id) li.append(renderEdit(s));
  if (state.openCancel.has(s.id)) li.append(renderCancel(s));
  return li;
}

function cssId(id) { return String(id).replace(/[^a-zA-Z0-9_-]/g, '_'); }

function renderEdit(s) {
  const f = document.createElement('form');
  f.className = 'edit-form';
  f.dataset.role = 'edit';
  const id = cssId(s.id);
  f.innerHTML = `
    <div class="edit-row">
      <label class="field"><span>Nombre</span><input name="name" id="e-name-${id}" value="${esc(s.name)}" maxlength="60" required></label>
      <label class="field"><span>Categoría</span>
        <select name="category">${CATEGORIES.map((c) => `<option ${c === s.category ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
      </label>
    </div>
    <div class="edit-actions">
      ${state.edits[s.id] ? '<button type="button" class="btn btn-ghost btn-sm" data-act="edit-reset">Volver al original</button>' : ''}
      <button type="button" class="btn btn-ghost btn-sm" data-act="edit-cancel">Cancelar</button>
      <button type="submit" class="btn btn-primary btn-sm">Guardar</button>
    </div>`;
  return f;
}

function renderCancel(s) {
  const box = document.createElement('div');
  box.className = 'cancel-panel';
  const id = cssId(s.id);
  const c = s.cancel;
  const steps = c?.steps?.length
    ? `<ol class="steps">${c.steps.map((st) => `<li><span>${esc(st)}</span></li>`).join('')}</ol>`
    : `<ol class="steps">
         <li><span>Entra a tu cuenta de ${esc(s.name)} (web o app) y busca “Suscripción”, “Plan” o “Facturación”.</span></li>
         <li><span>Elige cancelar o desactivar la renovación automática. Guarda la confirmación.</span></li>
         <li><span>Si no encuentras la opción, envía la carta de abajo a su soporte. Si siguen cobrando, llama a tu banco.</span></li>
       </ol>`;
  const safeUrl = c?.url && /^https?:\/\//i.test(c.url) ? c.url : '';
  let host = '';
  try { host = safeUrl ? new URL(safeUrl).hostname.replace(/^www\./, '') : ''; } catch { host = ''; }

  box.innerHTML = `
    <h4>Cómo cancelar ${esc(s.name)} ${c?.difficulty ? `<span class="difficulty d-${esc(c.difficulty)}">Dificultad: ${esc(c.difficulty)}</span>` : ''}</h4>
    ${steps}
    ${safeUrl ? `<a class="official" href="${esc(safeUrl)}" target="_blank" rel="noopener noreferrer">Ir al sitio oficial (${esc(host)}) <span aria-hidden="true">↗</span></a>` : '<p class="small muted">No tenemos un enlace oficial verificado para este comercio. Búscalo desde su app o sitio.</p>'}
    <div class="letter">
      <h4 style="margin-bottom:8px">Carta de cancelación</h4>
      <p class="small muted" style="margin-bottom:10px">Opcional: completa tus datos y la carta se actualiza. Se guardan solo en este navegador.</p>
      <div class="letter-fields">
        <label class="field"><span>Tu nombre</span><input data-letter="name" autocomplete="name" value="${esc(state.letter.name)}"></label>
        <label class="field"><span>País</span><input data-letter="country" autocomplete="country-name" value="${esc(state.letter.country)}"></label>
        <label class="field"><span>Correo de la cuenta</span><input data-letter="email" type="email" autocomplete="email" value="${esc(state.letter.email)}"></label>
      </div>
      <label class="field" style="margin-top:10px"><span>Texto de la carta</span>
        <textarea id="letter-${id}" data-role="letter" rows="10">${esc(makeLetter(s))}</textarea>
      </label>
      <div class="letter-actions" style="margin-top:10px">
        <span class="small muted">Puedes editarla antes de copiar.</span>
        <button type="button" class="btn btn-primary btn-sm" data-act="copy">Copiar carta</button>
      </div>
    </div>`;
  return box;
}

function makeLetter(s) {
  try { return cancelLetter(s, { ...state.letter }); } catch (e) { console.error(e); return ''; }
}

/* ---------- Eventos de la lista ---------- */
function findSub(id) { const s = state.raw.find((x) => x.id === id); return s ? view(s) : null; }

function replaceRow(id, focusSel) {
  const old = el.subs.querySelector(`.sub[data-id="${CSS.escape(id)}"]`);
  const s = findSub(id);
  if (!old || !s) return renderList();
  const fresh = renderRow(s);
  fresh.style.animation = 'none';
  old.replaceWith(fresh);
  if (focusSel) fresh.querySelector(focusSel)?.focus();
  return fresh;
}

el.subs.addEventListener('click', async (ev) => {
  const btn = ev.target.closest('[data-act]');
  if (!btn) return;
  const row = btn.closest('.sub');
  if (!row) return;
  const id = row.dataset.id;
  const s = findSub(id);
  if (!s) return;
  const act = btn.dataset.act;

  if (act === 'decide') {
    const d = btn.dataset.d;
    const prev = state.decisions[id];
    if (prev === d) delete state.decisions[id]; else state.decisions[id] = d;
    saveDecisions();
    if (state.decisions[id] === 'podar') state.openCancel.add(id);
    else if (prev === 'podar') state.openCancel.delete(id);
    const fresh = replaceRow(id, `[data-act="decide"][data-d="${d}"]`);
    updateStatsLive();
    if (state.decisions[id] === 'podar') {
      toast(`Marcaste ${s.name} para podar. Abajo tienes los pasos.`);
      fresh?.querySelector('.cancel-panel')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  } else if (act === 'toggle-cancel') {
    if (state.openCancel.has(id)) state.openCancel.delete(id); else state.openCancel.add(id);
    replaceRow(id, '[data-act="toggle-cancel"]');
  } else if (act === 'edit') {
    state.editing = state.editing === id ? null : id;
    replaceRow(id, state.editing ? 'input[name="name"]' : '[data-act="edit"]');
  } else if (act === 'edit-cancel') {
    state.editing = null;
    replaceRow(id, '[data-act="edit"]');
  } else if (act === 'edit-reset') {
    delete state.edits[id];
    LS.set(K.edits, state.edits);
    state.editing = null;
    replaceRow(id, '[data-act="edit"]');
    toast('Volvimos al nombre y categoría detectados.');
  } else if (act === 'dismiss') {
    state.dismissed.add(id);
    LS.set(K.dismissed, [...state.dismissed]);
    delete state.decisions[id];
    saveDecisions();
    state.openCancel.delete(id);
    renderAll();
    toast(`Quitamos ${s.name} de tus suscripciones.`);
    el.subs.querySelector('.sub [data-act="decide"]')?.focus();
  } else if (act === 'copy') {
    const ta = row.querySelector('[data-role="letter"]');
    await copyText(ta.value, ta);
  }
});

el.subs.addEventListener('submit', (ev) => {
  const f = ev.target.closest('[data-role="edit"]');
  if (!f) return;
  ev.preventDefault();
  const id = f.closest('.sub').dataset.id;
  const orig = state.raw.find((x) => x.id === id);
  const name = f.elements.name.value.trim();
  const category = f.elements.category.value;
  if (!name) { f.elements.name.focus(); return; }
  const edit = {};
  if (name !== orig.name) edit.name = name;
  if (category !== orig.category) edit.category = category;
  if (Object.keys(edit).length) state.edits[id] = edit; else delete state.edits[id];
  LS.set(K.edits, state.edits);
  state.editing = null;
  replaceRow(id, '[data-act="edit"]');
  toast('Cambios guardados.');
});

el.subs.addEventListener('input', (ev) => {
  const key = ev.target.dataset.letter;
  if (!key) return;
  state.letter[key] = ev.target.value;
  LS.set(K.letter, state.letter);
  // Actualiza todas las cartas abiertas y sincroniza los demás campos iguales.
  el.subs.querySelectorAll('.sub').forEach((row) => {
    const ta = row.querySelector('[data-role="letter"]');
    if (!ta) return;
    const s = findSub(row.dataset.id);
    if (s) ta.value = makeLetter(s);
    row.querySelectorAll(`[data-letter="${key}"]`).forEach((inp) => { if (inp !== ev.target) inp.value = state.letter[key]; });
  });
});

async function copyText(text, fallbackEl) {
  try {
    await navigator.clipboard.writeText(text);
    toast('Carta copiada. Pégala en un correo o en el chat de soporte.');
  } catch {
    if (fallbackEl) {
      fallbackEl.focus();
      fallbackEl.select();
      const ok = document.execCommand && document.execCommand('copy');
      toast(ok ? 'Carta copiada.' : 'Selecciónala y cópiala con Ctrl+C (o mantén presionado en el celular).');
    }
  }
}

el.btnRestore.addEventListener('click', () => {
  state.dismissed.clear();
  LS.set(K.dismissed, []);
  renderAll();
  toast('Restauramos las detecciones descartadas.');
});

/* ---------- Entrada ---------- */
el.form.addEventListener('submit', (ev) => { ev.preventDefault(); analyze(el.textarea.value); });

el.btnSample.addEventListener('click', () => {
  el.textarea.value = SAMPLE_STATEMENT;
  analyze(SAMPLE_STATEMENT);
  setMsg('Cargamos un estado de cuenta ficticio de ejemplo (septiembre a noviembre 2026).', true);
});

el.file.addEventListener('change', () => {
  const f = el.file.files?.[0];
  if (!f) return;
  if (f.size > 5 * 1024 * 1024) { setMsg('El archivo es muy grande (máximo 5 MB). Exporta solo los últimos 3 meses.'); el.file.value = ''; return; }
  readFile(f, 'utf-8').then((text) => {
    // Muchos bancos exportan CSV en Windows-1252: si hay caracteres rotos, se relee.
    if (text.includes('�')) return readFile(f, 'windows-1252');
    return text;
  }).then((text) => {
    el.textarea.value = text;
    setMsg(`Leímos “${f.name}” en tu navegador. No se subió a ningún lado.`, true);
    analyze(text);
    if (!el.results.hidden) setMsg(`Leímos “${f.name}” en tu navegador. No se subió a ningún lado.`, true);
  }).catch(() => setMsg('No pudimos leer el archivo. Prueba abrirlo y copiar el contenido aquí.'))
    .finally(() => { el.file.value = ''; });
});

function readFile(file, encoding) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result || ''));
    r.onerror = () => reject(r.error);
    r.readAsText(file, encoding);
  });
}

// Permite soltar un archivo sobre el área de texto.
el.textarea.addEventListener('dragover', (e) => { e.preventDefault(); });
el.textarea.addEventListener('drop', (e) => {
  const f = e.dataTransfer?.files?.[0];
  if (!f) return;
  e.preventDefault();
  const dt = new DataTransfer(); dt.items.add(f);
  el.file.files = dt.files;
  el.file.dispatchEvent(new Event('change'));
});

/* ---------- Acciones ---------- */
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

el.btnIcs.addEventListener('click', async () => {
  const subs = activeSubs(); // incluye las podadas: sirve para cancelar antes de que renueven
  if (!subs.length) return;
  try {
    const ics = buildIcs(subs);
    if (!(await download('poda-recordatorios.ics', new Blob([ics], { type: 'text/calendar;charset=utf-8' })))) return;
    toast(`Listo: ${subs.length} recordatorio${subs.length === 1 ? '' : 's'}, con aviso 3 días antes de cada cobro.`);
  } catch (e) {
    console.error(e);
    toast('No pudimos generar el calendario.');
  }
});

el.btnReset.addEventListener('click', () => {
  el.results.hidden = true;
  state.raw = [];
  state.openCancel.clear();
  state.editing = null;
  el.textarea.value = '';
  setMsg('');
  window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  el.textarea.focus({ preventScroll: true });
});

/* ---------- Tarjeta para compartir (canvas) ---------- */
const shareModal = $('#share-modal');
const canvas = $('#share-canvas');
const shareDl = $('#share-download');

function fitFont(ctx, text, maxW, start, min, weight = 800) {
  let size = start;
  do { ctx.font = `${weight} ${size}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`; size -= 2; }
  while (ctx.measureText(text).width > maxW && size > min);
  return size + 2;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawShareCard() {
  const subs = activeSubs();
  const sum = summarize(subs, state.decisions);
  const W = 1080, H = 1080;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, W, H);

  // Fondo crema con brillo verde
  ctx.fillStyle = '#f7f3ea';
  ctx.fillRect(0, 0, W, H);
  const g = ctx.createRadialGradient(W * 0.85, H * 0.05, 40, W * 0.85, H * 0.05, 700);
  g.addColorStop(0, '#d7e8d3'); g.addColorStop(1, 'rgba(247,243,234,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);

  // Hoja decorativa
  ctx.save();
  ctx.translate(820, 830); ctx.rotate(-0.5);
  ctx.fillStyle = 'rgba(63,122,82,0.12)';
  ctx.beginPath(); ctx.moveTo(0, 220); ctx.bezierCurveTo(-170, 80, -120, -160, 0, -240); ctx.bezierCurveTo(120, -160, 170, 80, 0, 220); ctx.fill();
  ctx.strokeStyle = 'rgba(63,122,82,0.18)'; ctx.lineWidth = 6;
  ctx.beginPath(); ctx.moveTo(0, 210); ctx.lineTo(0, -200); ctx.stroke();
  ctx.restore();

  // Marca
  ctx.fillStyle = '#3f7a52';
  roundRect(ctx, 90, 90, 72, 72, 20); ctx.fill();
  ctx.fillStyle = '#d9ead9';
  ctx.beginPath(); ctx.moveTo(112, 142); ctx.bezierCurveTo(112, 122, 124, 106, 146, 104); ctx.bezierCurveTo(144, 126, 132, 140, 112, 142); ctx.fill();
  ctx.fillStyle = '#1f2a22';
  ctx.font = '800 44px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText('Poda', 182, 128);

  const saveCurs = sortCurrencies(Object.keys(sum.savingsAnnualByCurrency || {}).filter((c) => sum.savingsAnnualByCurrency[c] > 0));
  const maxW = W - 180;
  ctx.textBaseline = 'alphabetic';

  let y = 380;
  if (saveCurs.length) {
    ctx.fillStyle = '#5e6a60';
    ctx.font = '600 50px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
    ctx.fillText('Podé', 90, y);
    y += 30;
    ctx.fillStyle = '#2f5f3f';
    for (const c of saveCurs.slice(0, 3)) {
      const txt = money(sum.savingsAnnualByCurrency[c], c, 0);
      const size = fitFont(ctx, txt, maxW, saveCurs.length > 1 ? 150 : 190, 60, 850);
      y += size * 0.95;
      ctx.fillText(txt, 90, y);
      y += 14;
    }
    ctx.fillStyle = '#1f2a22';
    ctx.font = '700 64px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
    y += 92;
    ctx.fillText('al año con Poda', 90, y);
  } else {
    ctx.fillStyle = '#1f2a22';
    ctx.font = '800 92px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
    ctx.fillText('Revisé mis', 90, y);
    ctx.fillText('suscripciones', 90, y + 104);
    ctx.fillStyle = '#2f5f3f';
    ctx.fillText('con Poda', 90, y + 208);
    y += 208;
  }

  ctx.fillStyle = '#5e6a60';
  ctx.font = '500 40px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  ctx.fillText(`Encontré ${sum.count} cobro${sum.count === 1 ? '' : 's'} recurrente${sum.count === 1 ? '' : 's'}.`, 90, Math.min(y + 90, 900));

  // Pie
  ctx.fillStyle = '#3f7a52';
  roundRect(ctx, 90, 948, 560, 64, 32); ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = '650 30px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText('Poda los cobros que ya no usas', 118, 981);
  ctx.fillStyle = '#5e6a60';
  ctx.font = '500 26px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText('hecho por hglab.co', W - 90, 981);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  return saveCurs.length
    ? `Podé ${saveCurs.map((c) => money(sum.savingsAnnualByCurrency[c], c, 0)).join(' y ')} al año con Poda`
    : `Revisé mis suscripciones con Poda: ${sum.count} cobros recurrentes`;
}

el.btnShare.addEventListener('click', () => {
  const alt = drawShareCard();
  canvas.setAttribute('aria-label', `Tarjeta: ${alt}`);
  shareDl.href = canvas.toDataURL('image/png');
  shareModal.showModal();
});
$('#share-close').addEventListener('click', () => shareModal.close());
$('#share-x').addEventListener('click', () => shareModal.close());
shareDl.addEventListener('click', async (ev) => {
  if (dlApi) {
    ev.preventDefault();
    const blob = await new Promise((r) => canvas.toBlob(r, 'image/png'));
    if (!blob || !(await download('poda-resultado.png', blob))) return;
  }
  toast('Imagen descargada. Solo incluye totales, sin datos de tu cuenta.');
});

/* ---------- Lista de espera ---------- */
const wl = $('#waitlist');
const wlEmail = $('#wl-email');
const wlMsg = $('#wl-msg');
document.querySelectorAll('[data-plan]').forEach((b) => b.addEventListener('click', () => {
  $('#wl-plan').textContent = b.dataset.plan;
  wl.dataset.plan = b.dataset.plan;
  wlMsg.textContent = '';
  wlMsg.classList.remove('ok');
  $('#wl-submit').hidden = false;
  wl.showModal();
  wlEmail.focus();
}));
$('#wl-cancel').addEventListener('click', () => wl.close());
function submitWaitlist() {
  const email = wlEmail.value.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    wlMsg.textContent = 'Revisa tu correo: parece que le falta algo.';
    wlMsg.classList.remove('ok');
    wlEmail.focus();
    return;
  }
  const list = LS.get(K.waitlist, []);
  if (!list.some((x) => x.email === email && x.plan === wl.dataset.plan)) {
    list.push({ email, plan: wl.dataset.plan, date: new Date().toISOString() });
    LS.set(K.waitlist, list);
  }
  wlMsg.textContent = 'Listo, quedaste anotado. Recuerda: en esta demo tu correo solo se guardó en este navegador, no se envió a nadie.';
  wlMsg.classList.add('ok');
  $('#wl-submit').hidden = true;
}
$('#wl-submit').addEventListener('click', submitWaitlist);
$('#wl-form').addEventListener('submit', (e) => {
  if (e.submitter?.value === 'cancel') return;
  e.preventDefault(); submitWaitlist();
});
wlEmail.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); submitWaitlist(); } });

// Cierra modales al hacer clic en el fondo.
[wl, shareModal].forEach((d) => d.addEventListener('click', (e) => { if (e.target === d) d.close(); }));
