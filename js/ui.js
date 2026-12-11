// ui.js — أدوات الشاشة: تنسيق الأرقام، اللوحة السفلية، النماذج، "اتحسب إزاي".
import { parseYM, parseDate } from './calc.js';

export const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const nf0 = new Intl.NumberFormat('ar-EG', { maximumFractionDigits: 0 });
const nf2 = new Intl.NumberFormat('ar-EG', { maximumFractionDigits: 2 });
const nfInt = new Intl.NumberFormat('ar-EG', { useGrouping: false });

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const money = (x) => (Number.isFinite(+x) ? nf0.format(Math.round(+x)) : '—');
export const money2 = (x) => (Number.isFinite(+x) ? nf2.format(+x) : '∞');
export const pct = (x, d = 1) => (Number.isFinite(+x) ? new Intl.NumberFormat('ar-EG', { maximumFractionDigits: d }).format(x * 100) + '٪' : '—');
export const int = (x) => nfInt.format(x);
export const monthName = (key) => { if (!key) return '—'; const { y, m } = parseYM(key); return `${MONTHS[m - 1]} ${int(y)}`; };
export const dayMonth = (iso) => { const { m, d } = parseDate(iso); return `${int(d)} ${MONTHS[m - 1]}`; };
export const fullDate = (iso) => { if (!iso) return '—'; const { y, m, d } = parseDate(iso); return `${int(d)} ${MONTHS[m - 1]} ${int(y)}`; };
/** عدد مع التمييز الصح: شهر، شهرين، ٣ شهور، ١١ شهر */
export function count(n, [one, two, few, many]) {
  if (n === 1) return one;
  if (n === 2) return two;
  return `${int(n)} ${n >= 3 && n <= 10 ? few : many}`;
}
export const months = (n) => count(n, ['شهر', 'شهرين', 'شهور', 'شهر']);
export const days = (n) => count(n, ['يوم', 'يومين', 'أيام', 'يوم']);
export function duration(m) {
  if (m == null) return 'مش هيوصل بالأرقام دي';
  const y = Math.floor(m / 12), r = m % 12;
  const parts = [];
  if (y) parts.push(count(y, ['سنة', 'سنتين', 'سنين', 'سنة']));
  if (r) parts.push(months(r));
  return parts.join(' و') || 'دلوقتي';
}
/** بيحوّل الأرقام العربية والفواصل لرقم */
export function parseNum(v) {
  if (v === '' || v == null) return '';
  const s = String(v).replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))
    .replace(/[٬,\s]/g, '').replace('٫', '.');
  const n = Number(s);
  return Number.isFinite(n) ? n : '';
}

/* ---------- "اتحسب إزاي؟" ---------- */
let howReg = [];
export function resetHow() { howReg = []; }
/** رقم محسوب تقدر تضغط عليه. lines = سطور الشرح */
export function num(text, title, lines, cls = '') {
  const id = howReg.push({ title, lines }) - 1;
  return `<button class="num ${cls}" data-how="${id}">${text}</button>`;
}
export function showHow(id) {
  const h = howReg[id];
  if (!h) return;
  openSheet(`<h3>${esc(h.title)}</h3><div class="how">${h.lines.map((l) => `<p>${l}</p>`).join('')}</div>
    <button class="btn wide" data-act="closeSheet">تمام</button>`, { small: true });
}

/* ---------- اللوحة السفلية ---------- */
const stack = [];
export function openSheet(html, opts = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'sheet-wrap';
  wrap.innerHTML = `<div class="sheet-bg" data-act="closeSheet"></div><div class="sheet ${opts.small ? 'small' : ''}" role="dialog"><div class="grab"></div>${html}</div>`;
  document.body.append(wrap);
  stack.push(wrap);
  requestAnimationFrame(() => wrap.classList.add('open'));
  if (opts.focus) setTimeout(() => wrap.querySelector(opts.focus)?.focus(), 60);
  return wrap.querySelector('.sheet');
}
export function closeSheet() {
  const w = stack.pop();
  if (!w) return;
  w.classList.remove('open');
  setTimeout(() => w.remove(), 260);
}
export function closeAllSheets() { while (stack.length) closeSheet(); }

export function toast(msg) {
  const t = document.createElement('div');
  t.className = 'toast'; t.textContent = msg;
  document.body.append(t);
  requestAnimationFrame(() => t.classList.add('show'));
  setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, 2200);
}

/* ---------- النماذج ---------- */
/**
 * fields: [{key, label, type: text|number|date|month|select|check|months|day, options, hint, show(values)}]
 * بيرجّع القيم عند الحفظ لـ onSave، ولو فيه onDelete بيظهر زرار مسح.
 */
export function openForm({ title, fields, values = {}, onSave, onDelete, saveText = 'حفظ', extra = '' }) {
  const field = (f) => {
    const v = values[f.key];
    const id = 'f_' + f.key;
    const hint = f.hint ? `<small>${f.hint}</small>` : '';
    if (f.type === 'header') return `<h4 class="form-h">${f.label}</h4>`;
    if (f.type === 'check') return `<label class="field check" data-key="${f.key}"><input type="checkbox" id="${id}" ${v ? 'checked' : ''}><span>${f.label}</span>${hint}</label>`;
    if (f.type === 'select') return `<label class="field" data-key="${f.key}"><span>${f.label}</span><select id="${id}">${f.options.map(([val, lab]) =>
      `<option value="${esc(val)}" ${String(v) === String(val) ? 'selected' : ''}>${esc(lab)}</option>`).join('')}</select>${hint}</label>`;
    if (f.type === 'months') return `<div class="field" data-key="${f.key}"><span>${f.label}</span><div class="chips">${MONTHS.map((m, i) =>
      `<label class="chip"><input type="checkbox" value="${i + 1}" ${(v || []).includes(i + 1) ? 'checked' : ''}><span>${m}</span></label>`).join('')}</div>${hint}</div>`;
    const type = f.type === 'number' || f.type === 'day' ? 'text' : f.type || 'text';
    const mode = f.type === 'number' ? 'inputmode="decimal"' : f.type === 'day' ? 'inputmode="numeric"' : '';
    const val = v == null ? '' : v;
    return `<label class="field" data-key="${f.key}"><span>${f.label}</span><input id="${id}" type="${type}" ${mode} value="${esc(val)}" ${f.placeholder ? `placeholder="${esc(f.placeholder)}"` : ''} autocomplete="off">${hint}</label>`;
  };
  const sheet = openSheet(`<h3>${esc(title)}</h3><form class="form" novalidate>${fields.map(field).join('')}${extra}
    <div class="row-btns"><button type="submit" class="btn">${saveText}</button>${onDelete ? '<button type="button" class="btn danger" data-del>مسح</button>' : ''}</div></form>`);
  const form = sheet.querySelector('form');
  const read = () => {
    const out = {};
    for (const f of fields) {
      if (f.type === 'header') continue;
      const el = form.querySelector(`[data-key="${f.key}"]`);
      if (f.type === 'check') out[f.key] = el.querySelector('input').checked;
      else if (f.type === 'months') out[f.key] = [...el.querySelectorAll('input:checked')].map((i) => +i.value);
      else if (f.type === 'number') out[f.key] = parseNum(el.querySelector('input').value);
      else if (f.type === 'day') { const n = parseNum(el.querySelector('input').value); out[f.key] = n === '' ? '' : Math.min(31, Math.max(1, Math.round(n))); }
      else out[f.key] = (el.querySelector('input,select').value || '').trim();
    }
    return out;
  };
  const refresh = () => { const v = read(); for (const f of fields) if (f.show && f.key) form.querySelector(`[data-key="${f.key}"]`).hidden = !f.show(v); };
  form.addEventListener('input', refresh); form.addEventListener('change', refresh); refresh();
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const v = read();
    for (const f of fields) {
      if (f.required && (v[f.key] === '' || v[f.key] == null) && (!f.show || f.show(v))) {
        const el = form.querySelector(`[data-key="${f.key}"]`);
        el.classList.add('err'); el.querySelector('input,select')?.focus();
        return toast(`اكتب ${f.label}`);
      }
    }
    const err = onSave(v);
    if (err) return toast(err);
    closeSheet();
  });
  form.querySelector('[data-del]')?.addEventListener('click', () => { if (confirm('متأكد إنك عاوز تمسح ده؟')) { onDelete(); closeSheet(); } });
  return sheet;
}

/* ---------- رسوم SVG ---------- */
export function lineChart(points, { height = 150 } = {}) {
  if (points.length < 2) return `<div class="empty small">الرسم هيظهر بعد شهرين من التسجيل</div>`;
  const W = 320, H = height, P = 8;
  const ys = points.map((p) => p.y);
  let min = Math.min(...ys, 0), max = Math.max(...ys, 0);
  if (max === min) max = min + 1;
  const x = (i) => W - P - (i * (W - 2 * P)) / (points.length - 1); // من اليمين للشمال
  const y = (v) => H - P - ((v - min) * (H - 2 * P)) / (max - min);
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.y).toFixed(1)}`).join(' ');
  return `<svg viewBox="0 0 ${W} ${H}" class="chart" preserveAspectRatio="none" role="img">
    <line x1="${P}" x2="${W - P}" y1="${y(0)}" y2="${y(0)}" class="zero"/>
    <path d="${d}" class="line"/>
    ${points.map((p, i) => `<circle cx="${x(i)}" cy="${y(p.y)}" r="3" class="dot"><title>${esc(p.label)}: ${money(p.y)}</title></circle>`).join('')}
  </svg><div class="chart-x"><span>${esc(points[0].label)}</span><span>${esc(points[points.length - 1].label)}</span></div>`;
}
export function progress(ratio, cls = '') {
  const w = Math.max(0, Math.min(1, ratio || 0)) * 100;
  return `<div class="bar ${cls}"><i style="width:${w.toFixed(1)}%"></i></div>`;
}
