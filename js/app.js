// app.js — الشاشات والتنقل والأوامر.
import * as C from './calc.js';
import * as M from './model.js';
import * as S from './store.js';
import { esc, money, money2, pct, int, months, days, monthName, dayMonth, fullDate, duration, num, resetHow, showHow,
  openSheet, closeSheet, closeAllSheets, toast, openForm, lineChart, progress, parseNum, MONTHS } from './ui.js';

let state;
let today = C.todayISO();
let tab = 'month';
let viewKey = null;
let qaType = 'expense';
let whatIf = { savings: '', income: '', expense: '' };

const TABS = [
  ['month', 'الشهر', '<path d="M4 6h16v14H4z M4 10h16 M8 3v5 M16 3v5"/>'],
  ['obligations', 'الالتزامات', '<path d="M3 7h18v11H3z M3 11h18 M7 15h4"/>'],
  ['goals', 'الأهداف', '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r="0.8"/>'],
  ['invest', 'الاستثمار', '<path d="M4 19V5 M4 19h16 M8 15l4-4 3 3 5-6"/>'],
  ['freedom', 'الحرية', '<path d="M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.4 6.7 19.4l1.2-6L3.4 9.3l6-.7z"/>'],
];
const ACCOUNTS = ['كاش', 'بنك', 'محفظة إلكترونية'];
const KIND_LABEL = { expense: 'مصروف', recurring: 'التزام', big: 'احتياطي', card: 'كارت', loan: 'قسط', invest: 'ادخار', other: '' };

const $ = (sel, root = document) => root.querySelector(sel);
const curKey = () => M.currentKey(state, today);
const st = () => state.settings;

/* ===================== البداية ===================== */
async function init() {
  const { state: s, fresh } = await S.load();
  state = s;
  const key = M.currentKey(state, today);
  if (!st().openingMonth) st().openingMonth = key;
  if (!st().trackingStart) st().trackingStart = key;
  if (fresh) await S.saveNow(state);
  S.requestPersistence();
  buildShell();
  render();
  registerSW();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { const t = C.todayISO(); if (t !== today) { today = t; render(); } } });
}

function commit(msg) {
  M.snapshot(state, today);
  S.save(state);
  render();
  if (msg) toast(msg);
}

function buildShell() {
  document.body.innerHTML = `
    <header class="top"><h1 id="title"></h1><div id="topExtra"></div>
      <button class="icon-btn" data-act="menu" aria-label="القائمة"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/></svg></button></header>
    <main id="page" class="page"></main>
    <button class="fab" data-act="quickAdd" aria-label="تسجيل سريع" title="تسجيل سريع (N)"><b>+</b><em>تسجيل سريع</em></button>
    <nav class="tabs"><div class="brand"><img src="icons/icon-192.png" alt=""><span>خطتي المالية</span></div>${TABS.map(([id, label, icon], i) => `<button data-act="tab" data-tab="${id}" title="${label} (${i + 1})"><svg viewBox="0 0 24 24">${icon}</svg><span>${label}</span></button>`).join('')}</nav>`;
  document.addEventListener('click', onClick);
  document.addEventListener('keydown', onKey);
  $('#page').addEventListener('input', (e) => { if (e.target.dataset.wi !== undefined) { whatIf[e.target.dataset.wi] = e.target.value; updateWhatIf(); } });
}

function onClick(e) {
  const how = e.target.closest('[data-how]');
  if (how) { showHow(+how.dataset.how); return; }
  const a = e.target.closest('[data-act]');
  if (!a) return;
  const fn = ACTIONS[a.dataset.act];
  if (fn) { e.preventDefault(); fn(a.dataset, a); }
}

/** اختصارات الكيبورد على الكمبيوتر: Esc يقفل، 1-5 للتابات، N تسجيل سريع، ← → للشهور */
function onKey(e) {
  if (e.key === 'Escape') { if (document.querySelector('.sheet-wrap')) { e.preventDefault(); closeSheet(); } return; }
  if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector('.sheet-wrap')) return;
  if (e.target.closest('input, select, textarea, [contenteditable]')) return;
  const k = e.key.replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
  if (/^[1-5]$/.test(k)) { e.preventDefault(); ACTIONS.tab({ tab: TABS[+k - 1][0] }); }
  else if (k === 'n' || k === 'N' || k === 'ى') { e.preventDefault(); ACTIONS.quickAdd(); }
  else if (tab === 'month' && (k === 'ArrowRight' || k === 'ArrowLeft')) { e.preventDefault(); ACTIONS.month({ d: k === 'ArrowRight' ? -1 : 1 }); }
}

/* ===================== الرسم ===================== */
function render(direction) {
  today = C.todayISO();
  resetHow();
  if (M.snapshot(state, today)) S.save(state);
  const page = $('#page');
  const titles = Object.fromEntries(TABS.map(([id, l]) => [id, l]));
  $('#title').textContent = tab === 'month' ? 'الشهر' : titles[tab];
  $('#topExtra').innerHTML = tab === 'month' ? monthSwitcher() : '';
  document.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
  page.innerHTML = ({ month: monthTab, obligations: obligationsTab, goals: goalsTab, invest: investTab, freedom: freedomTab }[tab])();
  if (direction) {
    page.classList.remove('from-left', 'from-right');
    void page.offsetWidth;
    page.classList.add(direction);
  }
}

const section = (title, body, add, extraCls = '') => `<section class="card ${extraCls}"><div class="card-h"><h2>${title}</h2>${add ? `<button class="add" data-act="${add.act}" ${add.data || ''} aria-label="إضافة">+ ${add.label || 'إضافة'}</button>` : ''}</div>${body}</section>`;
const empty = (t) => `<div class="empty">${t}</div>`;
const stat = (label, value, sub = '') => `<div class="stat"><span>${label}</span>${value}${sub ? `<small>${sub}</small>` : ''}</div>`;

/* ===================== تاب الشهر ===================== */
function monthSwitcher() {
  const key = viewKey || curKey();
  return `<div class="msw"><button data-act="month" data-d="-1" aria-label="الشهر اللي فات">›</button>
    <button class="mname" data-act="month" data-d="0">${monthName(key)}</button>
    <button data-act="month" data-d="1" aria-label="الشهر الجاي">‹</button></div>`;
}

function banners() {
  const out = [];
  const hasData = state.incomes.length || state.expenses.length || state.transactions.length || state.obligations.length;
  const last = st().lastBackupAt;
  const daysAgo = last ? C.daysBetween(last, today) : null;
  if (hasData && (daysAgo == null || daysAgo >= (+st().backupDays || 14)))
    out.push(`<div class="banner warn"><span>${daysAgo == null ? 'لسه مخدتش أي نسخة احتياطية.' : `آخر نسخة احتياطية من ${days(daysAgo)}.`}</span><button class="btn small" data-act="backup">خد نسخة دلوقتي</button></div>`);
  if ((!state.incomes.length || !state.expenses.length) && !state.transactions.length)
    out.push(`<div class="banner intro"><b>أهلًا 👋 البرنامج فاضي ومستني بياناتك.</b>
      <ol><li><a data-act="settings">الإعدادات</a>: يوم بداية الشهر، ورصيدك الحالي، وهدف الطوارئ.</li>
      <li>ضيف بنود <b>الدخل</b> و<b>المصروفات</b> هنا تحت.</li>
      <li>ضيف الكروت والأقساط في تاب <a data-act="tab" data-tab="obligations">الالتزامات</a>.</li>
      <li>سجّل أي مصروف بزرار <b>+</b> اللي تحت.</li></ol></div>`);
  return out.join('');
}

function monthTab() {
  const key = viewKey || curKey();
  const v = M.monthView(state, key, today);
  const isCur = key === curKey();
  const uncovered = C.round2(C.sum(v.lines, (l) => l.uncovered));
  const tl = v.timeline;
  const openM = monthName(st().openingMonth);

  let html = banners();
  html += `<div class="range">${fullDate(v.range.from)} ← ${fullDate(v.range.to)}${isCur ? '' : ' <button class="link" data-act="month" data-d="0">ارجع للشهر الحالي</button>'}</div>`;
  html += `<section class="card hero"><div class="grid2">
    ${stat('المرحّل من اللي فات', num(money(v.carryIn), 'المرحّل لبداية الشهر', [
      `رصيد البداية في ${openM} = <bdi>${money2(st().openingBalance)}</bdi>`,
      'زائد صافي كل شهر من وقتها لحد الشهر اللي فات (الدخل الفعلي − كل المدفوع).',
      `النتيجة = <bdi>${money2(v.carryIn)}</bdi>`]))}
    ${stat('الدخل الفعلي', num(money(v.actualIncome), 'الدخل الفعلي', [`مجموع المقبوض المسجّل في الشهر = <bdi>${money2(v.actualIncome)}</bdi>`, `المتوقع = <bdi>${money2(v.expectedIncome)}</bdi>`]), `من ${money(v.expectedIncome)} متوقع`)}
    ${stat('المدفوع', num(money(v.outflow), 'المدفوع', [`مجموع كل المصروفات والادخار المسجّل في الشهر = <bdi>${money2(v.outflow)}</bdi>`]), `من ${money(v.totalDue)} مستحق`)}
    ${stat('الباقي في إيدك', num(money(v.carryOut), 'الباقي (بيترحّل للشهر الجاي)', [
      'الباقي = المرحّل + الدخل الفعلي − المدفوع',
      `= <bdi>${money2(v.carryIn)} + ${money2(v.actualIncome)} − ${money2(v.outflow)}</bdi>`, `= <bdi>${money2(v.carryOut)}</bdi>`], v.carryOut < 0 ? 'neg' : ''), 'بيترحّل للشهر الجاي')}
  </div></section>`;

  if (tl.firstNegative)
    html += `<div class="banner danger">⚠️ الرصيد هينزل تحت الصفر يوم <b>${dayMonth(tl.firstNegative)}</b> (أقل رصيد ${money(tl.min)}). راجع ترتيب السداد أو مواعيد الدفع.</div>`;
  if (uncovered > 0)
    html += `<div class="banner warn">الفلوس اللي في إيدك دلوقتي مش مغطية كل المتبقي: ناقص ${num(money(uncovered), 'الناقص', [
      'الفلوس اللي في إيدك بتتوزع على المتبقي من كل بند بترتيب السداد.', `الفلوس دلوقتي = <bdi>${money2(v.carryOut)}</bdi>`,
      `المتبقي اللي ملحقش ياخد = <bdi>${money2(uncovered)}</bdi>`, 'الدخل اللي لسه هييجي هيغطي جزء منه.'])}</div>`;

  // الدخل
  const incRows = v.incomes.map((i) => `<div class="item" data-act="incomeLine" data-id="${i.id}">
      <div class="i-main"><b>${esc(i.name)}</b><small>يوم ${int(i.day || 1)} · ${dayMonth(i.date)}</small></div>
      <div class="i-side"><b>${money(i.received ? i.actual : i.expected)}</b><small class="${i.received ? 'ok' : 'muted'}">${i.received ? (i.actual === i.expected ? 'اتقبض ✓' : `اتقبض · متوقع ${money(i.expected)}`) : 'متوقع'}</small></div></div>`).join('');
  html += section('الدخل', incRows || empty('ضيف مرتبك وأي دخل تاني متوقع.'), { act: 'addIncome' });

  // المصروفات
  const lineRows = v.lines.map((l) => {
    const done = l.due > 0 && l.paid >= l.due;
    let status;
    if (done) status = '<small class="ok">تم السداد ✓</small>';
    else if (l.need > 0 && l.allocated >= l.need) status = `<small class="ok2">${l.paid ? `متبقي ${money(l.need)} · ` : ''}متغطي</small>`;
    else if (l.allocated > 0) status = `<small class="warn">متبقي ${money(l.need)} · متغطي ${money(l.allocated)}</small>`;
    else if (l.need > 0) status = `<small class="bad">متبقي ${money(l.need)} · مش متغطي</small>`;
    else status = `<small>${money(l.paid)} مدفوع</small>`;
    return `<div class="item ${done ? 'done' : ''}" data-act="line" data-id="${l.id}">
      <div class="i-main"><b>${esc(l.name)}</b><small>${KIND_LABEL[l.kind] ? KIND_LABEL[l.kind] + ' · ' : ''}${dayMonth(l.date)}${l.seq ? ` · قسط ${int(l.seq[0])} من ${int(l.seq[1])}` : ''}${l.min != null ? ` · الحد الأدنى ${money(l.min)}` : ''}</small></div>
      <div class="i-side"><b>${money(l.due || l.paid)}</b>${status}</div></div>`;
  }).join('');
  html += section('المصروفات بترتيب السداد', lineRows || empty('ضيف مصروفاتك الشهرية (أكل، مواصلات، فواتير…). الأقساط والكروت بتنزل هنا لوحدها من تاب الالتزامات.'), { act: 'addExpense' });

  // حركة الشهر
  if (tl.rows.length) {
    html += section('حركة الشهر بالأيام', `<div class="tl">${tl.rows.map((r) => `<div class="tl-row ${r.balance < 0 ? 'neg' : ''} ${r.expected ? 'exp' : ''} ${r.done ? 'done' : ''}">
      <span class="d">${dayMonth(r.date)}</span><span class="l">${esc(r.label)}${r.expected ? ' <i>(متوقع)</i>' : ''}</span>
      <span class="a ${r.amount > 0 ? 'in' : ''}">${r.amount > 0 ? '+' : '−'}${money(Math.abs(r.amount))}</span><span class="b">${money(r.balance)}</span></div>`).join('')}</div>
      <p class="note">الرصيد بعد كل حركة، بادئًا من المرحّل ${money(v.carryIn)}. الدخل اللي لسه مجاش محسوب بالمتوقع.</p>`);
  }

  // السجل
  if (v.tx.length) {
    const lines = new Map([...v.lines.map((l) => [l.id, l.name]), ...state.incomes.map((i) => [i.id, i.name])]);
    const rows = [...v.tx].sort((a, b) => (a.date < b.date ? 1 : -1)).map((t) => `<div class="item small" data-act="editTx" data-id="${t.id}">
      <div class="i-main"><b>${esc(lines.get(t.lineId) || 'بدون بند')}</b><small>${dayMonth(t.date)}${t.account ? ' · ' + esc(t.account) : ''}${t.note ? ' · ' + esc(t.note) : ''}</small></div>
      <div class="i-side"><b class="${t.type === 'income' ? 'in' : ''}">${t.type === 'income' ? '+' : '−'}${money(t.amount)}</b></div></div>`).join('');
    html += `<details class="card"><summary><h2>كل اللي اتسجّل (${int(v.tx.length)})</h2></summary>${rows}</details>`;
  }
  return html;
}

/* ===================== تاب الالتزامات ===================== */
function obligationsTab() {
  const up = M.upcoming(state, today, 30);
  const key = curKey();
  const dues = M.dueLines(state, key, today).filter((l) => ['recurring', 'big', 'card', 'loan'].includes(l.kind));
  const bs = M.balanceSheet(state, today);
  let html = `<section class="card hero"><div class="grid2">
    ${stat('مستحق الشهر ده', num(money(C.sum(dues, (d) => d.due)), 'التزامات الشهر', [...dues.map((d) => `${esc(d.name)}: <bdi>${money2(d.due)}</bdi>`), `المجموع = <bdi>${money2(C.sum(dues, (d) => d.due))}</bdi>`]))}
    ${stat('إجمالي الديون', num(money(bs.debts), 'إجمالي الديون', [`الكروت = <bdi>${money2(bs.cards)}</bdi>`, `المتبقي من القروض = <bdi>${money2(bs.loans)}</bdi>`, `ديون تانية = <bdi>${money2(bs.other)}</bdi>`, `المجموع = <bdi>${money2(bs.debts)}</bdi>`]), '', )}
  </div></section>`;

  html += section('القريب (٣٠ يوم)', up.length ? up.map((u) => `<div class="item" data-act="editOb" data-id="${u.id}">
    <div class="i-main"><b>${esc(u.name)}</b><small>${fullDate(u.date)}</small></div>
    <div class="i-side"><b>${money(u.amount)}</b><small class="${u.days <= 3 ? 'bad' : u.days <= 7 ? 'warn' : ''}">${u.days === 0 ? 'النهارده' : u.days === 1 ? 'بكرة' : `بعد ${days(u.days)}`}</small></div></div>`).join('') : empty('مفيش التزامات خلال ٣٠ يوم.'));

  const group = (kind, title, render, hint) => {
    const list = state.obligations.filter((o) => o.kind === kind);
    return section(title, list.length ? list.map(render).join('') : empty(hint), { act: 'addOb', data: `data-kind="${kind}"` });
  };

  html += group('card', 'كروت الائتمان', (o) => {
    const i = M.obligationInfo(state, o, today);
    const pm = i.payoffMonths;
    return `<div class="item col" data-act="editOb" data-id="${o.id}">
      <div class="i-row"><b>${esc(o.name)}</b><b>${money(o.balance)}</b></div>
      ${o.limit > 0 ? progress(i.util, i.util >= 0.9 ? 'bad' : i.util >= 0.7 ? 'warn' : '') : ''}
      <div class="i-meta">
        ${o.limit > 0 ? `<span>الاستخدام ${num(pct(i.util, 0), 'نسبة الاستخدام', [`الرصيد ÷ الحد = <bdi>${money2(o.balance)} ÷ ${money2(o.limit)}</bdi> = <bdi>${pct(i.util)}</bdi>`])}</span>` : ''}
        <span>الحد الأدنى ${num(money(i.min), 'الحد الأدنى', [`الرصيد × النسبة = <bdi>${money2(o.balance)} × ${money2(i.pct)}٪</bdi> = <bdi>${money2(i.min)}</bdi>`])}</span>
        <span>هتدفع ${money(i.planned)}/شهر</span>
        ${o.ratePct ? `<span>فايدة ${money2(o.ratePct)}٪ شهري</span>` : ''}
      </div>
      ${o.balance > 0 ? `<div class="i-foot">${pm === Infinity ? '<span class="bad">القسط ده مش مغطي الفايدة — الرصيد مش هيخلص</span>'
        : `هيخلص بعد ${num(duration(pm), 'مدة السداد', [
          'عدد الشهور = −ln(1 − الفايدة × الرصيد ÷ القسط) ÷ ln(1 + الفايدة)',
          `الرصيد <bdi>${money2(o.balance)}</bdi>، القسط <bdi>${money2(i.planned)}</bdi>، الفايدة <bdi>${money2(o.ratePct || 0)}٪</bdi> شهريًا`,
          `= <bdi>${int(pm)}</bdi> شهر (مقرّبة لفوق)`, 'ده على افتراض إنك مش هتسحب تاني من الكارت.'])} · ${monthName(i.payoffKey)}`}</div>` : ''}
    </div>`;
  }, 'ضيف كروتك: الرصيد والحد والفايدة.');

  html += group('loan', 'القروض والتقسيط', (o) => {
    const i = M.obligationInfo(state, o, today);
    return `<div class="item col" data-act="editOb" data-id="${o.id}">
      <div class="i-row"><b>${esc(o.name)}</b><b>${money(o.installment)}<small>/شهر</small></b></div>
      ${progress(o.count ? i.paidCount / o.count : 0)}
      <div class="i-meta"><span>اتدفع ${int(i.paidCount)} من ${int(o.count || 0)}</span>
      <span>المتبقي ${num(money(i.remaining), 'المتبقي من القرض', [`الأقساط الباقية × القسط = <bdi>${int(i.remainingCount)} × ${money2(o.installment)}</bdi> = <bdi>${money2(i.remaining)}</bdi>`, 'الأقساط المدفوعة محسوبة من الجدول: كل قسط ميعاده عدّى لحد النهارده.'])}</span>
      ${o.count ? `<span>آخر قسط ${fullDate(C.occurrenceDate({ ...o, everyMonths: 1 }, o.count - 1))}</span>` : ''}</div></div>`;
  }, 'ضيف أي قرض أو تقسيط (مول، عربية، أجهزة…).');

  html += group('recurring', 'التزامات دورية', (o) => {
    const i = M.obligationInfo(state, o, today);
    return `<div class="item" data-act="editOb" data-id="${o.id}">
      <div class="i-main"><b>${esc(o.name)}</b><small>${o.everyMonths > 1 ? `كل ${months(+o.everyMonths)}` : 'شهري'} · ${i.next ? 'الجاي ' + fullDate(i.next.date) : 'خلص'}</small></div>
      <div class="i-side"><b>${money(o.amount)}</b></div></div>`;
  }, 'اشتراكات ومصاريف بتتكرر شهريًا أو كل كام شهر.');

  html += group('big', 'التزامات كبيرة (بحوّش لها)', (o) => {
    const i = M.obligationInfo(state, o, today);
    if (!i.next) return `<div class="item" data-act="editOb" data-id="${o.id}"><div class="i-main"><b>${esc(o.name)}</b><small>خلص</small></div></div>`;
    return `<div class="item col" data-act="editOb" data-id="${o.id}">
      <div class="i-row"><b>${esc(o.name)}</b><b>${money(o.amount)}</b></div>
      ${progress(i.accumulated / o.amount, i.enough ? '' : 'warn')}
      <div class="i-meta"><span>المتجمع ${num(money(i.accumulated), 'المتجمع', [`اللي كان متجمع = <bdi>${money2(o.accumulatedOpening || 0)}</bdi>`, 'زائد كل احتياطي اتسجّل كمدفوع، ناقص اللي اتدفع من المتجمع.', `= <bdi>${money2(i.accumulated)}</bdi>`])}</span>
      <span>احتياطي ${num(money(i.reserve), 'الاحتياطي الشهري', [`المبلغ ÷ عدد الشهور = <bdi>${money2(o.amount)} ÷ ${int(o.everyMonths)}</bdi> = <bdi>${money2(i.reserve)}</bdi>`])}/شهر</span>
      <span>الميعاد ${fullDate(i.next.date)}</span></div>
      ${i.enough ? '<div class="i-foot ok">هيكفي في ميعاده ✓</div>' : `<div class="i-foot bad">مش هيكفي: ناقص ${num(money(i.shortfall), 'هل هيكفي؟', [
        `المتوقع في الميعاد = المتجمع + الاحتياطي × الشهور الباقية`, `= <bdi>${money2(i.accumulated)} + ${money2(i.reserve)} × ${int(i.monthsToDue)}</bdi> = <bdi>${money2(i.projected)}</bdi>`,
        `الناقص = <bdi>${money2(o.amount)} − ${money2(i.projected)}</bdi> = <bdi>${money2(i.shortfall)}</bdi>`,
        `عشان يكفي محتاج تحوّش <bdi>${money2(i.required)}</bdi> في الشهر`])} · محتاج ${money(i.required)}/شهر</div>`}
    </div>`;
  }, 'للمصاريف الكبيرة اللي بتيجي كل كام شهر (اشتراك سنوي، مدارس…): البرنامج بيقسّمها على الشهور.');

  html += section('ديون تانية', state.debts.length ? state.debts.map((d) => `<div class="item" data-act="editDebt" data-id="${d.id}"><div class="i-main"><b>${esc(d.name)}</b></div><div class="i-side"><b>${money(d.amount)}</b></div></div>`).join('')
    : empty('سلف أو أي دين مش كارت ولا قرض بجدول.'), { act: 'addDebt' });
  return html;
}

/* ===================== تاب الأهداف والخطة ===================== */
function goalsTab() {
  const key = curKey();
  const s = st();
  const em = M.emergencyBalance(state);
  const target = +s.emergencyTarget || 0;
  const opts = M.planOptions(state, key);
  let html = '';

  const comp = target > 0 ? C.emergencyCompletion({ ...opts, startKey: firstUndone(key) }) : null;
  html += section('صندوق الطوارئ', target > 0 ? `
    <div class="big-num">${num(money(em), 'رصيد الطوارئ', ['الرصيد اللي في الإعدادات، وبيزيد لوحده كل ما تعلّم شهر في الخطة «تم التنفيذ».'])}<small> من ${money(target)}</small></div>
    ${progress(em / target, em >= target ? 'ok' : '')}
    <div class="i-meta"><span>الإنجاز ${num(pct(em / target, 0), 'نسبة الإنجاز', [`<bdi>${money2(em)} ÷ ${money2(target)}</bdi> = <bdi>${pct(em / target)}</bdi>`])}</span>
    <span>${em >= target ? 'اكتمل ✓' : `هيكمل في ${num(comp ? monthName(comp) : 'مش هيكمل', 'شهر الاكتمال المتوقع', [
      `المتبقي = <bdi>${money2(target - em)}</bdi>`, `كل شهر بيروح للطوارئ <bdi>${money2(s.beforePct)}٪</bdi> من مبلغ الاستثمار (<bdi>${money2(s.monthlyInvestment)}</bdi>)`,
      'الحساب ماشي شهر بشهر من غير أي عوائد.'])}`}</span></div>` : empty('حدد هدف صندوق الطوارئ ورصيده من <a data-act="settings">الإعدادات</a>.'));

  html += section('أهداف تانية', state.goals.length ? state.goals.map((g) => {
    const left = g.date ? Math.max(1, C.monthsBetween(key, C.fiscalKey(g.date, +s.cycleStartDay)) + 1) : null;
    const need = left ? C.goalMonthly(+g.target, +g.saved || 0, left) : null;
    return `<div class="item col" data-act="editGoal" data-id="${g.id}">
      <div class="i-row"><b>${esc(g.name)}</b><b>${money(g.target)}</b></div>${progress((+g.saved || 0) / g.target)}
      <div class="i-meta"><span>متجمع ${money(g.saved || 0)}</span>${g.date ? `<span>${fullDate(g.date)}</span><span>محتاج ${num(money(need), 'المطلوب في الشهر', [
        `(المبلغ − المتجمع) ÷ الشهور الباقية`, `= <bdi>(${money2(g.target)} − ${money2(g.saved || 0)}) ÷ ${int(left)}</bdi> = <bdi>${money2(need)}</bdi>`])}/شهر</span>` : ''}</div></div>`;
  }).join('') : empty('عربية، جواز، سفر، شقة… أي هدف بمبلغ وتاريخ.'), { act: 'addGoal' });

  // الخطة
  if (!(+s.monthlyInvestment > 0)) {
    html += section('الخطة شهر بشهر', empty('حدد مبلغ الاستثمار الشهري والنسب المستهدفة من <a data-act="settings">الإعدادات</a> عشان تظهر الخطة.'));
    return html;
  }
  const startKey = firstUndone(key);
  const rows = C.buildPlan({ ...opts, startKey, months: 24 });
  const doneKeys = Object.keys(state.planDone).filter((k) => C.monthsBetween(k, key) <= 2).sort();
  const cell = (r) => ['emergency', 'stocks', 'gold', 'cash'].filter((c) => r[c] > 0).map((c) => `<span class="pill ${c}">${c === 'emergency' ? 'طوارئ' : M.CLASSES[c]} ${money(r[c])}</span>`).join('');
  const body = doneKeys.map((k) => {
    const d = state.planDone[k];
    return `<div class="plan-row done"><div class="p-h"><b>${monthName(k)}</b><button class="tick on" data-act="planDone" data-key="${k}">✓ تم التنفيذ</button></div><div class="pills">${cell(d)}</div></div>`;
  }).join('') + rows.map((r) => `<div class="plan-row"><div class="p-h"><b>${monthName(r.key)}</b><span class="phase">${r.phase === 'before' ? 'قبل اكتمال الطوارئ' : 'بعد الاكتمال'}</span>
      <button class="tick" data-act="planDone" data-key="${r.key}" data-row='${esc(JSON.stringify({ emergency: r.emergency, stocks: r.stocks, gold: r.gold, cash: r.cash }))}'>تم التنفيذ؟</button></div>
      <div class="pills">${cell(r)}</div>
      <div class="p-f">الطوارئ ${num(money(r.emergencyBalance), 'رصيد الطوارئ المتوقع', ['الرصيد الحالي + كل اللي هيتحط في الطوارئ لحد الشهر ده، من غير عوائد.'])} · المستثمر ${num(money(r.invested), 'المستثمر المتوقع', ['القيمة الحالية لاستثماراتك + كل اللي هيتحط لحد الشهر ده، من غير عوائد.'])}</div></div>`).join('');
  html += section('الخطة شهر بشهر', `<p class="note">توزيع ${money(s.monthlyInvestment)} كل شهر. الأرصدة متوقعة من غير عوائد.</p>${body}`);
  return html;
}
function firstUndone(key) { let k = key; while (state.planDone[k]) k = C.addMonths(k, 1); return k; }

/* ===================== تاب الاستثمار ===================== */
function investTab() {
  const s = st();
  const values = M.classValues(state);
  const chk = C.allocationCheck(values, s.targets, +s.rebalancePct || 0);
  const cost = C.round2(C.sum(state.holdings, (h) => h.cost));
  const val = C.round2(C.sum(state.holdings, (h) => h.value));
  const pl = C.holdingPL(cost, val);
  const calMonth = C.parseDate(today).m;
  let html = '';
  if ((s.reviewMonths || []).includes(calMonth)) html += `<div class="banner intro">📅 الشهر ده من شهور المراجعة: حدّث القيم الحالية وراجع التوزيع.</div>`;

  html += `<section class="card hero"><div class="grid2">
    ${stat('القيمة الحالية', num(money(val), 'القيمة الحالية', [`مجموع القيم الحالية لكل الأصول = <bdi>${money2(val)}</bdi>`, 'الودائع والشهادات محسوبة لوحدها تحت.']))}
    ${stat('الربح / الخسارة', num(`${money(pl.pl)}`, 'الربح والخسارة', [`القيمة − التكلفة = <bdi>${money2(val)} − ${money2(cost)}</bdi> = <bdi>${money2(pl.pl)}</bdi>`, pl.pct != null ? `النسبة = <bdi>${money2(val)} ÷ ${money2(cost)} − 1</bdi> = <bdi>${pct(pl.pct, 2)}</bdi>` : ''], pl.pl < 0 ? 'neg' : 'pos'), pl.pct != null ? pct(pl.pct) : '')}
  </div></section>`;

  const tSum = (+s.targets.stocks || 0) + (+s.targets.gold || 0) + (+s.targets.cash || 0);
  html += section('التوزيع الحالي مقابل المستهدف', chk.total > 0 ? `
    ${!tSum ? '<p class="note">حدد النسب المستهدفة من <a data-act="settings">الإعدادات</a> عشان يظهر تنبيه إعادة التوازن.</p>' : chk.needsRebalance ? `<div class="banner warn">⚖️ محتاج إعادة توازن: فيه فئة بعدت عن المستهدف أكتر من ${money2(s.rebalancePct)}٪.</div>` : tSum ? '<p class="note ok">التوزيع في الحدود ✓</p>' : ''}
    ${Object.entries(M.CLASSES).map(([c, label]) => { const x = chk.classes[c]; return `<div class="alloc">
      <div class="a-h"><b>${label}</b><span>${num(pct(x.pct / 100, 0), `نسبة ${label}`, [`<bdi>${money2(x.value)} ÷ ${money2(chk.total)}</bdi> = <bdi>${pct(x.pct / 100)}</bdi>`, `المستهدف <bdi>${money2(x.target)}٪</bdi>، الفرق <bdi>${money2(x.dev)}</bdi> نقطة`, `حد إعادة التوازن ±<bdi>${money2(s.rebalancePct)}</bdi> نقطة`], x.off ? 'neg' : '')} <small>/ ${int(x.target)}٪ · ${money(x.value)}</small></span></div>
      <div class="a-bar"><i class="${c}" style="width:${Math.min(100, x.pct).toFixed(1)}%"></i>${tSum ? `<em style="inset-inline-start:${Math.min(100, x.target)}%"></em>` : ''}</div></div>`; }).join('')}
    <p class="note">الخط الغامق = المستهدف. الودائع والشهادات محسوبة ضمن النقدي. صندوق الطوارئ مش محسوب هنا.</p>` : empty('ضيف أصولك عشان يظهر التوزيع.'));

  html += section('الأصول', state.holdings.length ? state.holdings.map((h) => {
    const p = C.holdingPL(+h.cost, +h.value);
    return `<div class="item col" data-act="editHolding" data-id="${h.id}">
      <div class="i-row"><b>${esc(h.name)}</b><b>${money(h.value)}</b></div>
      <div class="i-meta"><span>${M.CLASSES[h.cls] || ''}</span>${h.platform ? `<span>${esc(h.platform)}</span>` : ''}${h.units ? `<span>${money2(h.units)} وحدة</span>` : ''}<span>التكلفة ${money(h.cost)}</span>
      <span class="${p.pl < 0 ? 'bad' : 'ok'}">${num(`${p.pl >= 0 ? '+' : ''}${money(p.pl)} (${pct(p.pct)})`, 'الربح والخسارة', [`<bdi>${money2(h.value)} − ${money2(h.cost)}</bdi> = <bdi>${money2(p.pl)}</bdi>`, p.pct != null ? `<bdi>${money2(h.value)} ÷ ${money2(h.cost)} − 1</bdi> = <bdi>${pct(p.pct, 2)}</bdi>` : ''])}</span></div></div>`;
  }).join('') : empty('صناديق، أسهم، ذهب… حدّث القيمة الحالية بإيدك من التطبيق أو الكشف.'), { act: 'addHolding' });

  const tax = +s.depositTaxPct || 0;
  const totalYield = C.round2(C.sum(state.deposits, (d) => C.depositMonthlyYield(+d.amount, +d.ratePct, tax)));
  html += section('الودائع والشهادات', state.deposits.length ? `<div class="i-meta top">العائد الشهري المتوقع ${num(money(totalYield), 'العائد الشهري', [
    'لكل وديعة: المبلغ × العائد السنوي ÷ ١٢ × (١ − الضريبة)', `الضريبة <bdi>${money2(tax)}٪</bdi>`, `المجموع = <bdi>${money2(totalYield)}</bdi>`, 'حساب بسيط من غير عائد مركب.'])}</div>` + state.deposits.map((d) => {
    const end = d.startDate && d.months ? C.addMonthsDate(d.startDate, +d.months) : null;
    const left = end ? C.daysBetween(today, end) : null;
    return `<div class="item col" data-act="editDeposit" data-id="${d.id}">
      <div class="i-row"><b>${esc(d.bank)}${d.name ? ' · ' + esc(d.name) : ''}</b><b>${money(d.amount)}</b></div>
      <div class="i-meta"><span>${money2(d.ratePct)}٪ سنوي</span><span>${money(C.depositMonthlyYield(+d.amount, +d.ratePct, tax))}/شهر</span>
      ${end ? `<span class="${left < 0 ? 'bad' : left <= 30 ? 'warn' : ''}">${left < 0 ? 'استحقت' : 'تستحق'} ${fullDate(end)}</span>` : ''}</div></div>`;
  }).join('') : empty('سجّل الودائع والشهادات: عائدها بيدخل في حساب الحرية المالية.'), { act: 'addDeposit' });
  return html;
}

/* ===================== تاب الحرية المالية ===================== */
function freedomTab() {
  const s = st();
  const f = M.freedom(state, today);
  const { bs, ae } = f;
  const key = curKey();
  let html = '';
  const ready = f.swr > 0 && f.annual > 0;
  const provisional = ae.provisional && ae.approved == null;

  if (!ready) html += `<div class="banner intro">عشان يتحسب رقم الحرية محتاج: مصروفات (من تاب الشهر)، ونسبة السحب الآمن والعوائد والتضخم من <a data-act="settings">الإعدادات</a>.</div>`;

  const fnLines = [
    'رقم الحرية = المصروف السنوي ÷ نسبة السحب الآمن',
    `= <bdi>${money2(f.annual)} ÷ ${money2(s.swr)}٪</bdi> = <bdi>${money2(f.fn)}</bdi>`,
    'بقيمة فلوس النهارده. نسبة ٤٪ مبنية على السوق الأمريكي ومش مضمونة في مصر، وانت اللي بتحددها.'];
  html += `<section class="card hero center">
    <span class="lbl">رقم الحرية ${provisional ? '<em class="badge">مبدئي</em>' : ''}</span>
    <div class="huge">${ready ? num(money(f.fn), 'رقم الحرية', fnLines) : '—'}</div>
    ${ready ? `${progress(f.cover, 'gold')}<div class="i-meta center"><span>معاك ${num(money(bs.investable), 'الأصول المدرّة', [
      `الاستثمارات <bdi>${money2(bs.holdings)}</bdi> + الودائع والشهادات <bdi>${money2(bs.deposits)}</bdi> + أصول تانية مدرّة <bdi>${money2(bs.otherInv)}</bdi>`,
      `= <bdi>${money2(bs.investable)}</bdi>`, 'مش داخل فيها: بيت السكن، وصندوق الطوارئ، والاحتياطيات.'])}</span>
      <span>التغطية ${num(pct(f.cover, 0), 'نسبة التغطية', [
      'نسبة التغطية = الدخل من الاستثمارات ÷ المصروف السنوي', `الدخل من الاستثمارات = الأصول المدرّة × نسبة السحب = <bdi>${money2(bs.investable)} × ${money2(s.swr)}٪</bdi> = <bdi>${money2(f.passiveIncome)}</bdi>`,
      `<bdi>${money2(f.passiveIncome)} ÷ ${money2(f.annual)}</bdi> = <bdi>${pct(f.cover)}</bdi>`])}</span></div>` : ''}
    ${provisional ? `<p class="note">الرقم مبدئي لحد ما يكتمل ٣ شهور مصاريف فعلية (${int(Math.min(3, ae.months.length))} من ٣، من ${monthName(s.trackingStart)}).</p>` : ''}
  </section>`;

  // السيناريوهات
  if (ready) {
    const sc = [['low', 'متحفظ'], ['mid', 'متوسط'], ['high', 'متفائل']];
    html += section('هتوصل إمتى؟', `<div class="scen">${sc.map(([k, label]) => { const x = f.scen[k]; return `<div class="sc ${k}">
      <span>${label}</span><b>${x.key ? monthName(x.key) : '—'}</b><small>${x.months != null ? duration(x.months) : 'مش هيوصل'}</small>
      <small>${num(`عائد حقيقي ${pct(x.real)}`, `سيناريو ${label}`, [
        'العائد الحقيقي = (١ + العائد) ÷ (١ + التضخم) − ١', `= <bdi>(1 + ${money2(x.nominal)}٪) ÷ (1 + ${money2(s.inflation)}٪) − 1</bdi> = <bdi>${pct(x.real, 2)}</bdi>`,
        `البداية: الأصول المدرّة <bdi>${money2(bs.investable)}</bdi>`, `كل شهر: الرصيد × (١ + العائد الشهري) + اللي بيتحط في الاستثمار (أول شهر <bdi>${money2(f.contrib0)}</bdi>، وبعد اكتمال الطوارئ المبلغ كله)`,
        `لحد ما يوصل لرقم الحرية <bdi>${money2(f.fn)}</bdi>`, 'كل الأرقام بقيمة النهارده، ومفروض إن المساهمة الشهرية بتزيد مع التضخم.'])}</small></div>`; }).join('')}</div>`);

    // المراحل
    const realMid = f.scen.mid.real;
    const plan = C.buildPlan({ ...M.planOptions(state, key), months: 600 });
    const contrib = (i) => { const r = plan[Math.min(i, plan.length - 1)]; return r.stocks + r.gold + r.cash; };
    const stageAt = (p) => { const m = C.monthsToTarget(bs.investable, contrib, realMid, f.fn * p); return m == null ? 'مش هيوصل' : m === 0 ? '' : monthName(C.addMonths(key, m)); };
    const emT = +s.emergencyTarget || 0;
    const stages = [
      { t: 'سداد الديون', done: bs.debts <= 0, d: bs.debts > 0 ? `باقي ${money(bs.debts)}` : '' },
      { t: 'صندوق الطوارئ', done: emT > 0 && bs.emergency >= emT, d: emT > 0 ? `${money(bs.emergency)} من ${money(emT)}` : 'حدد الهدف' },
      ...[0.25, 0.5, 1].map((p) => ({ t: `تغطية ${pct(p, 0)} من المصروفات`, done: f.cover >= p, d: f.cover >= p ? '' : `محتاج ${money(f.fn * p - bs.investable)} · متوقع ${stageAt(p)}` })),
    ];
    html += section('المراحل', `<ol class="stages">${stages.map((x) => `<li class="${x.done ? 'done' : ''}"><b>${x.t}</b><small>${x.done ? 'تم ✓' : x.d}</small></li>`).join('')}</ol>
      <p class="note">التواريخ المتوقعة بالسيناريو المتوسط.</p>`);

    // ماذا لو
    html += section('ماذا لو؟', `<div class="wi">
      <label>زيادة الادخار الشهري<input data-wi="savings" inputmode="decimal" value="${esc(whatIf.savings)}" placeholder="٠"></label>
      <label>زيادة الدخل الشهري<input data-wi="income" inputmode="decimal" value="${esc(whatIf.income)}" placeholder="٠"></label>
      <label>زيادة المصروف الشهري<input data-wi="expense" inputmode="decimal" value="${esc(whatIf.expense)}" placeholder="٠"></label></div>
      <div id="wiOut" class="wi-out"></div>`);
  }

  // المصروف السنوي
  const aeLines = [`البنود الشهرية: <bdi>${money2(ae.monthlyEst)} × 12</bdi> = <bdi>${money2(ae.monthlyEst * 12)}</bdi>`,
    `الالتزامات الدورية والسنوية (المعيشة): <bdi>${money2(ae.seasonal)}</bdi> في السنة`, `التقدير = <bdi>${money2(ae.estimate)}</bdi>`];
  html += section('المصروف السنوي المستخدم', `
    <div class="grid2">${stat('تقديرك', num(money(ae.estimate), 'المصروف السنوي التقديري', aeLines))}
    ${stat('الفعلي', ae.ready ? num(money(ae.actual), 'المصروف السنوي الفعلي', [
      `متوسط المصروف الشهري الفعلي من ${months(ae.months.length)} = <bdi>${money2(ae.avgMonthly)}</bdi>`,
      ...ae.months.map((m) => `${monthName(m.key)}: <bdi>${money2(m.spend)}</bdi>`),
      `<bdi>${money2(ae.avgMonthly)} × 12 + ${money2(ae.seasonal)}</bdi> = <bdi>${money2(ae.actual)}</bdi>`, 'سداد الكروت والقروض والادخار مش داخلين.']) : '—',
      ae.ready ? `الفرق ${ae.diff > 0 ? '+' : ''}${money(ae.diff)}` : `بعد ٣ شهور (${int(ae.months.length)}/٣)`)}</div>
    <p class="note">المستخدم في الحساب: <b>${money(ae.used)}</b> ${ae.approved != null ? '(معتمد)' : '(تقديرك)'}</p>
    ${ae.ready ? `<button class="btn wide" data-act="approveAnnual" data-v="${ae.actual}">اعتمد الفعلي ${money(ae.actual)}</button>` : ''}
    ${ae.approved != null ? '<button class="btn wide ghost" data-act="approveAnnual" data-v="">ارجع للتقدير</button>' : ''}`);

  // صافي الثروة
  const hist = Object.keys(state.history).sort().map((k) => ({ label: monthName(k), y: state.history[k].net }));
  html += section('صافي الثروة', `<div class="big-num">${num(money(bs.net), 'صافي الثروة', [
    'صافي الثروة = الأصول − الديون', `الأصول: استثمارات <bdi>${money2(bs.holdings)}</bdi> + ودائع <bdi>${money2(bs.deposits)}</bdi> + أصول تانية <bdi>${money2(bs.otherInv)}</bdi> + بيت السكن <bdi>${money2(bs.home)}</bdi> + طوارئ <bdi>${money2(bs.emergency)}</bdi> + احتياطيات <bdi>${money2(bs.reserves)}</bdi> + نقدية الشهر <bdi>${money2(bs.cash)}</bdi> = <bdi>${money2(bs.assets)}</bdi>`,
    `الديون: كروت <bdi>${money2(bs.cards)}</bdi> + قروض <bdi>${money2(bs.loans)}</bdi> + تانية <bdi>${money2(bs.other)}</bdi> = <bdi>${money2(bs.debts)}</bdi>`,
    `<bdi>${money2(bs.assets)} − ${money2(bs.debts)}</bdi> = <bdi>${money2(bs.net)}</bdi>`], bs.net < 0 ? 'neg' : '')}</div>
    <div class="i-meta"><span>أصول ${money(bs.assets)}</span><span>ديون ${money(bs.debts)}</span></div>
    ${lineChart(hist)}
    <h3 class="sub">أصول تانية <button class="add" data-act="addAsset">+ إضافة</button></h3>
    ${state.assets.length ? state.assets.map((a) => `<div class="item small" data-act="editAsset" data-id="${a.id}"><div class="i-main"><b>${esc(a.name)}</b>${a.isHome ? '<small>بيت السكن · مش مدرّ للدخل</small>' : ''}</div><div class="i-side"><b>${money(a.value)}</b></div></div>`).join('') : '<p class="note">عربية، أرض، بيت السكن… (بيت السكن ميتحسبش في الحرية)</p>'}`);

  // معدل الادخار والمراجعة
  const rv = M.review(state, today);
  const lastFinal = [...rv.rows].reverse().find((r) => r.final && r.actualIncome > 0);
  const curV = rv.rows[rv.rows.length - 1];
  const sr = lastFinal ? lastFinal.rate : curV && curV.plannedIncome > 0 ? C.savingsRate(curV.plannedIncome, curV.plannedSpend) : null;
  html += section('المراجعة الشهرية', `
    <div class="grid2">${stat('معدل الادخار', sr == null ? '—' : num(pct(sr, 0), 'معدل الادخار', lastFinal ? [
      `من ${monthName(lastFinal.key)}: (الدخل − المصروف) ÷ الدخل`, `= <bdi>(${money2(lastFinal.actualIncome)} − ${money2(lastFinal.actualSpend)}) ÷ ${money2(lastFinal.actualIncome)}</bdi> = <bdi>${pct(sr)}</bdi>`, 'المصروف هنا كل المدفوع ما عدا الادخار والاستثمار.']
      : ['لسه مفيش شهر فعلي كامل، فده المخطط:', `(الدخل المتوقع − المستحق) ÷ الدخل المتوقع = <bdi>${pct(sr)}</bdi>`]), lastFinal ? monthName(lastFinal.key) : 'مخطط')}
    ${stat('انت', rv.rows.some((r) => r.final) ? num(rv.cum >= 0 ? `متقدم ${money(rv.cum)}` : `متأخر ${money(-rv.cum)}`, 'متقدم ولا متأخر؟', [
      'مجموع (الادخار الفعلي − المخطط) لكل الشهور اللي خلصت.', 'الادخار = الدخل − المصروف (من غير الادخار والاستثمار).', `= <bdi>${money2(rv.cum)}</bdi>`], rv.cum >= 0 ? 'pos' : 'neg') : '—', 'عن الخطة')}</div>
    ${rv.rows.length ? `<div class="rv"><div class="rv-h"><span>الشهر</span><span>الدخل</span><span>المصروف</span><span>الادخار</span></div>${[...rv.rows].reverse().map((r) => `<div class="rv-r ${r.final ? '' : 'cur'}">
      <span>${monthName(r.key)}</span><span>${money(r.actualIncome)}<small>${money(r.plannedIncome)}</small></span><span>${money(r.actualSpend)}<small>${money(r.plannedSpend)}</small></span>
      <span class="${r.actualSave >= r.plannedSave ? 'ok' : 'bad'}">${money(r.actualSave)}<small>${money(r.plannedSave)}</small></span></div>`).join('')}</div>
      <p class="note">الرقم الكبير فعلي، والصغير مخطط. الشهر الحالي لسه مخلصش.</p>` : ''}`);

  setTimeout(updateWhatIf, 0);
  return html;
}

function updateWhatIf() {
  const out = $('#wiOut');
  if (!out) return;
  const w = { savings: parseNum(whatIf.savings) || 0, income: parseNum(whatIf.income) || 0, expense: parseNum(whatIf.expense) || 0 };
  const base = M.freedom(state, today).scen.mid;
  if (!w.savings && !w.income && !w.expense) { out.innerHTML = `<p class="note">اكتب أي رقم وشوف تأثيره (بالسيناريو المتوسط). دلوقتي: ${base.months != null ? duration(base.months) : 'مش هيوصل'}.</p>`; return; }
  const x = M.freedom(state, today, w).scen.mid;
  let msg;
  if (x.months == null) msg = 'بالأرقام دي مش هتوصل.';
  else if (base.months == null) msg = `هتوصل في ${monthName(x.key)} (${duration(x.months)}).`;
  else {
    const d = base.months - x.months;
    msg = d === 0 ? 'مفيش فرق يُذكر.' : `${d > 0 ? 'هتوصل أسرع بـ' : 'هتتأخر'} <b>${duration(Math.abs(d))}</b> — ${monthName(x.key)} بدل ${monthName(base.key)}.`;
  }
  out.innerHTML = `<p>${msg}</p>`;
}

/* ===================== النماذج ===================== */
const today_in = (key) => { const r = C.cycleRange(key, +st().cycleStartDay); return today >= r.from && today <= r.to ? today : r.from; };
const byId = (list, id) => list.find((x) => x.id === id);
function upsert(list, item) { const i = list.findIndex((x) => x.id === item.id); if (i >= 0) list[i] = item; else list.push(item); }
const removeFrom = (list, id) => { const i = list.findIndex((x) => x.id === id); if (i >= 0) list.splice(i, 1); };

function incomeForm(item) {
  openForm({ title: item ? 'تعديل بند دخل' : 'بند دخل جديد', values: item || { day: st().cycleStartDay },
    fields: [{ key: 'name', label: 'الاسم', required: true, placeholder: 'مثلًا: المرتب' }, { key: 'expected', label: 'المبلغ المتوقع شهريًا', type: 'number', required: true },
      { key: 'day', label: 'يوم الاستلام', type: 'day', required: true }],
    onSave: (v) => { upsert(state.incomes, { ...(item || { id: M.uid() }), ...v }); commit('اتحفظ'); },
    onDelete: item && (() => { removeFrom(state.incomes, item.id); commit('اتمسح'); }) });
}
function expenseForm(item) {
  const maxOrder = Math.max(0, ...M.dueLines(state, curKey(), today).filter((l) => l.kind !== 'invest').map((l) => l.order));
  openForm({ title: item ? 'تعديل مصروف' : 'مصروف شهري جديد', values: item || { day: 1, order: maxOrder + 1, essential: true },
    fields: [{ key: 'name', label: 'الاسم', required: true, placeholder: 'مثلًا: أكل ومشروبات' }, { key: 'amount', label: 'المبلغ الشهري المتوقع', type: 'number', required: true },
      { key: 'day', label: 'يوم الدفع', type: 'day', required: true }, { key: 'order', label: 'ترتيب السداد', type: 'number', hint: 'الرقم الأصغر يتدفع الأول لما الفلوس متكفيش.' },
      { key: 'essential', label: 'مصروف أساسي (مش مرن)', type: 'check' }],
    onSave: (v) => { upsert(state.expenses, { ...(item || { id: M.uid() }), ...v, order: v.order === '' ? maxOrder + 1 : v.order }); commit('اتحفظ'); },
    onDelete: item && (() => { removeFrom(state.expenses, item.id); commit('اتمسح'); }) });
}
function txForm({ type, lineId, lineName, amount, tx, key }) {
  openForm({ title: tx ? 'تعديل حركة' : `${type === 'income' ? 'تسجيل مقبوض' : 'تسجيل دفعة'}: ${lineName}`,
    values: tx || { amount: amount > 0 ? amount : '', date: today_in(key || curKey()), account: localStorage.getItem('lastAccount') || ACCOUNTS[0] },
    fields: [{ key: 'amount', label: 'المبلغ', type: 'number', required: true }, { key: 'date', label: 'التاريخ', type: 'date', required: true },
      { key: 'account', label: 'من حساب', type: 'select', options: ACCOUNTS.map((a) => [a, a]) }, { key: 'note', label: 'ملاحظة' }],
    onSave: (v) => {
      if (!(v.amount > 0)) return 'المبلغ لازم يكون أكبر من صفر';
      localStorage.setItem('lastAccount', v.account);
      upsert(state.transactions, { ...(tx || { id: M.uid(), type, lineId }), ...v });
      closeAllSheets(); commit('اتسجّل ✓');
    },
    onDelete: tx && (() => { removeFrom(state.transactions, tx.id); closeAllSheets(); commit('اتمسح'); }) });
}

const OB_FIELDS = {
  recurring: [['amount', 'المبلغ', 'number', true], ['everyMonths', 'بيتكرر كل كام شهر', 'number', true], ['startDate', 'تاريخ أول استحقاق', 'date', true],
    ['count', 'عدد المرات (اختياري)', 'number'], ['endDate', 'أو تاريخ النهاية (اختياري)', 'date'], ['order', 'ترتيب السداد', 'number'], ['living', 'جزء من مصروف المعيشة (يدخل في رقم الحرية)', 'check']],
  big: [['amount', 'المبلغ', 'number', true], ['everyMonths', 'بيتكرر كل كام شهر', 'number', true], ['startDate', 'الميعاد الجاي', 'date', true],
    ['accumulatedOpening', 'المتجمع لحد دلوقتي', 'number'], ['day', 'يوم تجنيب الاحتياطي كل شهر', 'day'], ['order', 'ترتيب السداد', 'number'], ['living', 'جزء من مصروف المعيشة (يدخل في رقم الحرية)', 'check']],
  card: [['balance', 'الرصيد المستحق', 'number', true], ['limit', 'الحد الائتماني', 'number'], ['ratePct', 'الفايدة الشهرية ٪', 'number'],
    ['minPct', 'نسبة الحد الأدنى ٪ (فاضي = من الإعدادات)', 'number'], ['payment', 'هتدفع كام في الشهر؟ (فاضي = الحد الأدنى)', 'number'], ['day', 'يوم الاستحقاق', 'day', true], ['order', 'ترتيب السداد', 'number']],
  loan: [['installment', 'القسط الشهري', 'number', true], ['count', 'عدد الأقساط الكلي', 'number', true], ['startDate', 'تاريخ أول قسط', 'date', true],
    ['principal', 'أصل المبلغ (اختياري)', 'number'], ['order', 'ترتيب السداد', 'number']],
};
function obligationForm(kind, item) {
  const defaults = { everyMonths: 1, living: true, day: 1, order: 1 };
  openForm({ title: `${item ? 'تعديل' : 'إضافة'} ${M.OB_KINDS[kind]}`, values: item || defaults,
    fields: [{ key: 'name', label: 'الاسم', required: true }, ...OB_FIELDS[kind].map(([key, label, type, required]) => ({ key, label, type, required }))],
    extra: kind === 'big' && item ? '<button type="button" class="btn ghost wide" data-act="bigPaid" data-id="' + item.id + '">اتدفع من المتجمع</button>' : '',
    onSave: (v) => {
      if (v.everyMonths !== undefined && v.everyMonths !== '' && v.everyMonths < 1) return 'التكرار لازم يكون شهر أو أكتر';
      upsert(state.obligations, { ...(item || { id: M.uid(), kind, resets: [] }), ...v }); commit('اتحفظ');
    },
    onDelete: item && (() => { removeFrom(state.obligations, item.id); commit('اتمسح'); }) });
}
function simpleForm(list, title, fields, item, defaults = {}) {
  openForm({ title, values: item || defaults, fields,
    onSave: (v) => { upsert(list, { ...(item || { id: M.uid() }), ...v }); commit('اتحفظ'); },
    onDelete: item && (() => { removeFrom(list, item.id); commit('اتمسح'); }) });
}

function settingsForm() {
  const s = st();
  const fields = [
    { type: 'header', label: 'الشهر المالي' },
    { key: 'cycleStartDay', label: 'يوم بداية الشهر المالي', type: 'day', required: true, hint: 'لو 25: من 25 أكتوبر لـ 24 نوفمبر = شهر نوفمبر.' },
    { key: 'openingMonth', label: 'أول شهر في البرنامج', type: 'month', required: true },
    { key: 'openingBalance', label: 'الرصيد اللي كان معاك في بدايته', type: 'number' },
    { key: 'trackingStart', label: 'أول شهر تسجيل فعلي للمصاريف', type: 'month', hint: 'بعد ٣ شهور منه، رقم الحرية بيبطل يبقى مبدئي.' },
    { type: 'header', label: 'الطوارئ والاستثمار' },
    { key: 'emergencyTarget', label: 'هدف صندوق الطوارئ', type: 'number' },
    { key: 'emergencyOpening', label: 'رصيد الطوارئ الحالي', type: 'number' },
    { key: 'monthlyInvestment', label: 'مبلغ الاستثمار الشهري', type: 'number' },
    { key: 'investDay', label: 'يوم تحويل الاستثمار', type: 'day' },
    { key: 'investOrder', label: 'ترتيب الاستثمار في السداد', type: 'number' },
    { key: 'beforePct', label: 'قبل اكتمال الطوارئ: ٪ من المبلغ للطوارئ', type: 'number', hint: 'والباقي للاستثمار بالنسب المستهدفة.' },
    { key: 'afterPct', label: 'بعد اكتمال الطوارئ: ٪ للطوارئ', type: 'number' },
    { key: 't_stocks', label: 'المستهدف: أسهم ٪', type: 'number' },
    { key: 't_gold', label: 'المستهدف: ذهب ٪', type: 'number' },
    { key: 't_cash', label: 'المستهدف: نقدي ٪', type: 'number', hint: 'مجموع الثلاثة لازم يبقى 100.' },
    { key: 'rebalancePct', label: 'حد إعادة التوازن (نقطة مئوية)', type: 'number' },
    { key: 'reviewMonths', label: 'شهور المراجعة', type: 'months' },
    { type: 'header', label: 'الكروت والودائع' },
    { key: 'cardMinPct', label: 'نسبة الحد الأدنى لسداد الكروت ٪', type: 'number' },
    { key: 'depositTaxPct', label: 'ضريبة على عائد الودائع ٪', type: 'number' },
    { type: 'header', label: 'الحرية المالية' },
    { key: 'swr', label: 'نسبة السحب الآمن ٪', type: 'number', hint: 'قاعدة ٤٪ مبنية على السوق الأمريكي ومش مضمونة في مصر.' },
    { key: 'inflation', label: 'التضخم السنوي المتوقع ٪', type: 'number' },
    { key: 'r_low', label: 'العائد السنوي: متحفظ ٪', type: 'number' },
    { key: 'r_mid', label: 'العائد السنوي: متوسط ٪', type: 'number' },
    { key: 'r_high', label: 'العائد السنوي: متفائل ٪', type: 'number' },
    { type: 'header', label: 'النسخ الاحتياطي' },
    { key: 'backupDays', label: 'فكّرني بالنسخة كل كام يوم', type: 'number' },
  ];
  const values = { ...s, t_stocks: s.targets.stocks, t_gold: s.targets.gold, t_cash: s.targets.cash, r_low: s.returns.low, r_mid: s.returns.mid, r_high: s.returns.high };
  openForm({ title: 'الإعدادات', fields, values, onSave: (v) => {
    const t = (+v.t_stocks || 0) + (+v.t_gold || 0) + (+v.t_cash || 0);
    if (t !== 0 && Math.abs(t - 100) > 0.001) return `مجموع النسب المستهدفة ${money2(t)}٪ — لازم يبقى ١٠٠٪`;
    if (v.cycleStartDay > 28) return 'يوم بداية الشهر لازم يكون من ١ لـ ٢٨';
    const { t_stocks, t_gold, t_cash, r_low, r_mid, r_high, ...rest } = v;
    for (const k of Object.keys(rest)) if (rest[k] === '' && typeof s[k] === 'number') rest[k] = 0;
    Object.assign(s, rest, { targets: { stocks: +t_stocks || 0, gold: +t_gold || 0, cash: +t_cash || 0 }, returns: { low: +r_low || 0, mid: +r_mid || 0, high: +r_high || 0 } });
    viewKey = null;
    commit('الإعدادات اتحفظت');
  } });
}

/* ===================== الأوامر ===================== */
const ACTIONS = {
  tab: ({ tab: t }) => {
    closeAllSheets();
    if (t === tab) { window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    const ids = TABS.map((x) => x[0]);
    const dir = ids.indexOf(t) > ids.indexOf(tab) ? 'from-left' : 'from-right';
    tab = t; render(dir); window.scrollTo(0, 0);
  },
  month: ({ d }) => {
    const cur = viewKey || curKey();
    viewKey = +d === 0 ? null : C.addMonths(cur, +d);
    if (viewKey === curKey()) viewKey = null;
    render(+d > 0 ? 'from-left' : +d < 0 ? 'from-right' : '');
  },
  closeSheet: () => closeSheet(),
  addIncome: () => incomeForm(),
  addExpense: () => expenseForm(),
  incomeLine: ({ id }) => {
    const key = viewKey || curKey();
    const item = byId(state.incomes, id);
    const v = M.monthView(state, key, today);
    const i = v.incomes.find((x) => x.id === id);
    const tx = v.tx.filter((t) => t.type === 'income' && t.lineId === id);
    lineSheet({ title: item.name, rows: [['المتوقع', money(i.expected)], ['اتقبض', money(i.actual)]], tx,
      primary: ['سجّل مقبوض', () => txForm({ type: 'income', lineId: id, lineName: item.name, amount: Math.max(0, i.expected - i.actual), key })],
      edit: () => { closeSheet(); incomeForm(item); } });
  },
  line: ({ id }) => {
    const key = viewKey || curKey();
    const v = M.monthView(state, key, today);
    const l = v.lines.find((x) => x.id === id);
    const tx = v.tx.filter((t) => t.type !== 'income' && (id === '__other' ? !v.lines.some((x) => x.id === t.lineId && x.id !== '__other') : t.lineId === id));
    const edit = l.kind === 'expense' ? () => { closeSheet(); expenseForm(byId(state.expenses, id)); }
      : ['recurring', 'big', 'card', 'loan'].includes(l.kind) ? () => { closeSheet(); const o = byId(state.obligations, id); obligationForm(o.kind, o); }
        : l.kind === 'invest' ? () => { closeSheet(); settingsForm(); } : null;
    lineSheet({ title: l.name, rows: [['المستحق', money(l.due)], ['اتدفع', money(l.paid)], ['المتبقي', money(l.need)], ['متغطي من الرصيد', money(l.allocated)]], tx,
      primary: id === '__other' ? null : ['سجّل دفعة', () => txForm({ type: l.kind === 'invest' ? 'invest' : 'expense', lineId: id, lineName: l.name, amount: l.need, key })], edit });
  },
  editTx: ({ id }) => { const t = byId(state.transactions, id); txForm({ type: t.type, lineId: t.lineId, lineName: '', tx: t }); },
  addOb: ({ kind }) => obligationForm(kind),
  editOb: ({ id }) => { const o = byId(state.obligations, id); obligationForm(o.kind, o); },
  bigPaid: ({ id }) => {
    const o = byId(state.obligations, id);
    const n = C.nextOccurrence(o, C.addDays(today, -40)) || { date: today };
    openForm({ title: `اتدفع من المتجمع: ${o.name}`, values: { amount: o.amount, date: n.date },
      fields: [{ key: 'amount', label: 'المبلغ اللي اتدفع', type: 'number', required: true }, { key: 'date', label: 'التاريخ', type: 'date', required: true }],
      onSave: (v) => { o.resets = [...(o.resets || []), v]; closeAllSheets(); commit('اتسجّل — المتجمع اتخصم منه'); } });
  },
  addDebt: () => simpleForm(state.debts, 'دين جديد', [{ key: 'name', label: 'الاسم', required: true }, { key: 'amount', label: 'المبلغ المتبقي', type: 'number', required: true }]),
  editDebt: ({ id }) => simpleForm(state.debts, 'تعديل دين', [{ key: 'name', label: 'الاسم', required: true }, { key: 'amount', label: 'المبلغ المتبقي', type: 'number', required: true }], byId(state.debts, id)),
  addGoal: () => ACTIONS.editGoal({}),
  editGoal: ({ id }) => simpleForm(state.goals, id ? 'تعديل هدف' : 'هدف جديد', [{ key: 'name', label: 'الهدف', required: true }, { key: 'target', label: 'المبلغ المطلوب', type: 'number', required: true },
    { key: 'saved', label: 'المتجمع لحد دلوقتي', type: 'number' }, { key: 'date', label: 'التاريخ المستهدف', type: 'date' }], id && byId(state.goals, id)),
  planDone: ({ key, row }) => {
    const s = st();
    if (state.planDone[key]) {
      if (!confirm('تلغي «تم التنفيذ»؟ مبلغ الطوارئ هيتخصم تاني من رصيد الطوارئ.')) return;
      s.emergencyOpening = C.round2((+s.emergencyOpening || 0) - (state.planDone[key].emergency || 0));
      delete state.planDone[key];
    } else {
      const r = JSON.parse(row);
      state.planDone[key] = r;
      s.emergencyOpening = C.round2((+s.emergencyOpening || 0) + (r.emergency || 0));
    }
    commit(state.planDone[key] ? 'تمام ✓ — رصيد الطوارئ اتحدّث' : 'اتلغى');
  },
  addHolding: () => ACTIONS.editHolding({}),
  editHolding: ({ id }) => simpleForm(state.holdings, id ? 'تعديل أصل' : 'أصل جديد', [{ key: 'name', label: 'الأصل', required: true },
    { key: 'cls', label: 'الفئة', type: 'select', options: Object.entries(M.CLASSES) }, { key: 'platform', label: 'المنصة' },
    { key: 'units', label: 'عدد الوحدات', type: 'number' }, { key: 'cost', label: 'التكلفة (المبلغ المستثمر)', type: 'number', required: true },
    { key: 'value', label: 'القيمة الحالية', type: 'number', required: true }], id && byId(state.holdings, id), { cls: 'stocks' }),
  addDeposit: () => ACTIONS.editDeposit({}),
  editDeposit: ({ id }) => simpleForm(state.deposits, id ? 'تعديل وديعة / شهادة' : 'وديعة أو شهادة جديدة', [{ key: 'bank', label: 'البنك', required: true },
    { key: 'name', label: 'النوع', placeholder: 'مثلًا: شهادة 3 سنين' }, { key: 'amount', label: 'المبلغ', type: 'number', required: true },
    { key: 'ratePct', label: 'العائد السنوي ٪', type: 'number', required: true }, { key: 'startDate', label: 'تاريخ البداية', type: 'date' },
    { key: 'months', label: 'المدة بالشهور', type: 'number' }], id && byId(state.deposits, id)),
  addAsset: () => ACTIONS.editAsset({}),
  editAsset: ({ id }) => simpleForm(state.assets, id ? 'تعديل أصل' : 'أصل تاني', [{ key: 'name', label: 'الاسم', required: true },
    { key: 'value', label: 'القيمة التقريبية', type: 'number', required: true }, { key: 'isHome', label: 'ده بيت السكن (ميتحسبش ضمن الأصول المدرّة للدخل)', type: 'check' }], id && byId(state.assets, id)),
  approveAnnual: ({ v }) => { st().approvedAnnual = v === '' ? null : +v; commit(v === '' ? 'رجعنا للتقدير' : 'اتعتمد ✓'); },
  settings: () => { closeAllSheets(); settingsForm(); },
  menu: () => openSheet(`<h3>القائمة</h3><div class="menu">
    <button data-act="settings">⚙️ الإعدادات</button>
    <button data-act="backup">⬆️ تصدير نسخة احتياطية</button>
    <button data-act="restore">⬇️ استيراد نسخة احتياطية</button>
    <a href="./tests/" target="_blank">🧪 اختبارات المعادلات</a>
    <button data-act="wipe" class="danger">🗑️ مسح كل البيانات</button></div>
    <p class="note">${st().lastBackupAt ? 'آخر نسخة: ' + fullDate(st().lastBackupAt) : 'لسه مفيش نسخة احتياطية.'}</p>
    <p class="note" id="offlineStatus">بيتأكد من التشغيل من غير نت…</p>`, { small: true }) && offlineStatus().then((t) => { const el = $('#offlineStatus'); if (el) el.innerHTML = t; }),
  backup: async () => {
    const ok = await S.exportBackup(state, today);
    if (ok) { st().lastBackupAt = today; closeAllSheets(); commit('النسخة جاهزة ✓ احفظها في الملفات أو iCloud'); }
  },
  restore: () => {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = '.json,application/json';
    inp.onchange = async () => {
      try {
        const data = await S.readBackup(inp.files[0]);
        const n = data.transactions.length;
        if (!confirm(`النسخة دي فيها ${n} حركة و${data.obligations.length} التزام. هتستبدل كل البيانات الحالية. أكمّل؟`)) return;
        await S.saveNow(state); // احتياط
        state = data; viewKey = null; closeAllSheets(); await S.saveNow(state); commit('النسخة اترجعت ✓');
      } catch (e) { toast(e.message); }
    };
    inp.click();
  },
  wipe: async () => {
    if (!confirm('هتمسح كل البيانات من الموبايل ده. خد نسخة احتياطية الأول لو محتاجها. متأكد؟')) return;
    if (!confirm('تأكيد أخير: مفيش رجوع.')) return;
    state = M.defaultState();
    st().openingMonth = M.currentKey(state, today); st().trackingStart = st().openingMonth;
    closeAllSheets(); await S.saveNow(state); commit('اتمسح كل حاجة');
  },
  quickAdd: () => quickAdd(),
};

function lineSheet({ title, rows, tx, primary, edit }) {
  const sheet = openSheet(`<h3>${esc(title)}</h3>
    <div class="kv">${rows.map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('')}</div>
    ${primary ? '<button class="btn wide" data-p>' + primary[0] + '</button>' : ''}
    ${tx.length ? `<h4>المسجّل الشهر ده</h4>${tx.map((t) => `<div class="item small" data-act="editTx" data-id="${t.id}"><div class="i-main"><b>${money(t.amount)}</b><small>${dayMonth(t.date)}${t.account ? ' · ' + esc(t.account) : ''}${t.note ? ' · ' + esc(t.note) : ''}</small></div><div class="i-side"><small>تعديل</small></div></div>`).join('')}` : ''}
    ${edit ? '<button class="btn ghost wide" data-e>تعديل البند</button>' : ''}`, { small: true });
  sheet.querySelector('[data-p]')?.addEventListener('click', primary?.[1]);
  sheet.querySelector('[data-e]')?.addEventListener('click', edit);
}

function quickAdd() {
  const key = curKey();
  const sheet = openSheet(`<div class="seg"><button data-t="expense">مصروف</button><button data-t="income">دخل</button></div>
    <input class="amount" inputmode="decimal" placeholder="المبلغ" autocomplete="off">
    <div class="qa-chips"></div>
    <details class="qa-more"><summary>التاريخ والحساب</summary>
      <label class="field"><span>التاريخ</span><input type="date" class="qa-date" value="${today}"></label>
      <label class="field"><span>الحساب</span><select class="qa-acc">${ACCOUNTS.map((a) => `<option ${a === (localStorage.getItem('lastAccount') || ACCOUNTS[0]) ? 'selected' : ''}>${a}</option>`).join('')}</select></label>
      <label class="field"><span>ملاحظة</span><input class="qa-note"></label></details>`, { small: true, focus: '.amount' });
  const draw = () => {
    sheet.querySelectorAll('.seg button').forEach((b) => b.classList.toggle('on', b.dataset.t === qaType));
    const chips = qaType === 'income' ? state.incomes.map((i) => [i.id, i.name])
      : M.dueLines(state, key, today).sort((a, b) => a.order - b.order).map((l) => [l.id, l.name]);
    sheet.querySelector('.qa-chips').innerHTML = chips.length ? chips.map(([id, n]) => `<button data-id="${id}">${esc(n)}</button>`).join('')
      : `<p class="note">مفيش بنود لسه. ضيف ${qaType === 'income' ? 'بنود الدخل' : 'المصروفات'} من تاب الشهر.</p>`;
  };
  draw();
  sheet.querySelector('.seg').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { qaType = b.dataset.t; draw(); } });
  sheet.querySelector('.qa-chips').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-id]');
    if (!b) return;
    const amount = parseNum(sheet.querySelector('.amount').value);
    if (!(amount > 0)) { toast('اكتب المبلغ الأول'); sheet.querySelector('.amount').focus(); return; }
    const lineId = b.dataset.id;
    const account = sheet.querySelector('.qa-acc').value;
    localStorage.setItem('lastAccount', account);
    state.transactions.push({ id: M.uid(), date: sheet.querySelector('.qa-date').value || today, type: qaType === 'income' ? 'income' : lineId === M.INVEST_LINE ? 'invest' : 'expense',
      amount, lineId, account, note: sheet.querySelector('.qa-note').value.trim() });
    closeSheet();
    commit(`اتسجّل ${money(amount)} على ${b.textContent}`);
  });
}

/** حالة التشغيل من غير نت، بكلام مفهوم */
async function offlineStatus() {
  if (window.__swError) return `<span class="bad">التشغيل من غير نت مش شغال: ${esc(window.__swError)}</span>`;
  if (!('serviceWorker' in navigator)) return '<span class="bad">المتصفح ده مش بيدعم التشغيل من غير نت.</span>';
  const reg = await navigator.serviceWorker.getRegistration();
  if (!reg) return '<span class="warn">التشغيل من غير نت لسه متسجّلش. اقفل البرنامج وافتحه تاني وانت متصل.</span>';
  const keys = (await caches.keys()).filter((k) => k.startsWith('khotati-'));
  let n = 0;
  for (const k of keys) n = Math.max(n, (await (await caches.open(k)).keys()).length);
  if (!navigator.serviceWorker.controller || n < 9) return `<span class="warn">بيتحفظ على الجهاز (${int(n)} ملف)… اقفل البرنامج وافتحه تاني وانت متصل.</span>`;
  return `<span class="ok">جاهز يشتغل من غير نت ✓ (${int(n)} ملف محفوظ)</span>`;
}

/* ===================== التحديثات ===================== */
function registerSW() {
  if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
  (window.__swReg || navigator.serviceWorker.register('./sw.js')).then((reg) => {
    if (!reg) return;
    const ask = (w) => {
      if ($('.update')) return;
      const b = document.createElement('div');
      b.className = 'update';
      b.innerHTML = '<span>فيه تحديث جديد للبرنامج. بياناتك مش هتتأثر.</span><button class="btn small">حدّث</button>';
      b.querySelector('button').onclick = async () => { await S.saveNow(state); w.postMessage('skipWaiting'); };
      document.body.append(b);
    };
    if (reg.waiting && navigator.serviceWorker.controller) ask(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w?.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) ask(w); });
    });
    setInterval(() => reg.update().catch(() => {}), 3600 * 1000);
  }).catch(() => {});
  // إعادة التحميل بس لما تحديث يستبدل نسخة قديمة، مش في أول تثبيت
  let reloading = false;
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController && !reloading) { reloading = true; location.reload(); } });
}

init().catch((e) => { document.body.innerHTML = `<p style="padding:20px">حصلت مشكلة في فتح البيانات: ${esc(e.message)}</p>`; console.error(e); });
