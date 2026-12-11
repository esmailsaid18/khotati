// calc.js — كل المعادلات هنا، دوال خالصة من غير أي علاقة بالشاشة.
// كل دالة لها اختبار في tests/cases.js

export const round2 = (x) => Math.round((x + Number.EPSILON) * 100) / 100;
export const sum = (arr, f = (x) => x) => arr.reduce((a, x) => a + (Number(f(x)) || 0), 0);
const pad = (n) => String(n).padStart(2, '0');

/* ===================== التواريخ والشهر المالي ===================== */

export function daysInMonth(y, m) { return new Date(Date.UTC(y, m, 0)).getUTCDate(); }
export function ym(y, m) {
  const d = new Date(Date.UTC(y, m - 1, 1));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`;
}
export function parseYM(key) { const [y, m] = key.split('-').map(Number); return { y, m }; }
export function addMonths(key, n) { const { y, m } = parseYM(key); return ym(y, m + n); }
export function monthsBetween(a, b) { const A = parseYM(a), B = parseYM(b); return (B.y - A.y) * 12 + (B.m - A.m); }
export function parseDate(s) { const [y, m, d] = s.split('-').map(Number); return { y, m, d }; }
export function isoDate(y, m, d) {
  const k = parseYM(ym(y, m));
  return `${k.y}-${pad(k.m)}-${pad(Math.min(d, daysInMonth(k.y, k.m)))}`;
}
/** يضيف شهور لتاريخ، واليوم يتقص لآخر الشهر لو مش موجود (31 يناير + شهر = 28 فبراير) */
export function addMonthsDate(dateStr, n) { const { y, m, d } = parseDate(dateStr); return isoDate(y, m + n, d); }
export function daysBetween(a, b) {
  const A = parseDate(a), B = parseDate(b);
  return Math.round((Date.UTC(B.y, B.m - 1, B.d) - Date.UTC(A.y, A.m - 1, A.d)) / 86400000);
}
export function todayISO(now = new Date()) { return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`; }

/**
 * الشهر المالي بيتسمّى باسم الشهر اللي بيخلص فيه.
 * لو بداية الشهر يوم 25: من 25 أكتوبر لـ 24 نوفمبر = "نوفمبر".
 */
export function fiscalKey(dateStr, startDay) {
  const { y, m, d } = parseDate(dateStr);
  if (startDay <= 1) return ym(y, m);
  return d >= startDay ? ym(y, m + 1) : ym(y, m);
}
export function cycleRange(key, startDay) {
  const k = parseYM(key);
  if (startDay <= 1) return { from: isoDate(k.y, k.m, 1), to: isoDate(k.y, k.m, daysInMonth(k.y, k.m)) };
  const p = parseYM(addMonths(key, -1));
  return { from: isoDate(p.y, p.m, startDay), to: isoDate(k.y, k.m, startDay - 1) };
}
/** تاريخ يوم معين (مثلًا يوم 5) جوه دورة شهر مالي */
export function dateInCycle(key, day, startDay) {
  const k = parseYM(key);
  if (startDay <= 1 || day < startDay) return isoDate(k.y, k.m, day);
  const p = parseYM(addMonths(key, -1));
  return isoDate(p.y, p.m, day);
}

/* ===================== الالتزامات ===================== */

/** تاريخ رقم i من تكرار الالتزام (i يبدأ من صفر) */
export function occurrenceDate(ob, i) { return addMonthsDate(ob.startDate, i * Math.max(1, ob.everyMonths || 1)); }

/** هل الالتزام مستحق في الشهر المالي ده؟ يرجّع {index, date} أو null */
export function dueInMonth(ob, key, startDay) {
  if (!ob.startDate) return null;
  const every = Math.max(1, Number(ob.everyMonths) || 1);
  const diff = monthsBetween(fiscalKey(ob.startDate, startDay), key);
  if (diff < 0 || diff % every !== 0) return null;
  const index = diff / every;
  if (ob.count && index >= ob.count) return null;
  const date = occurrenceDate(ob, index);
  if (ob.endDate && date > ob.endDate) return null;
  return { index, date };
}

/** عدد المرات اللي استحقت لحد تاريخ معين (شامل اليوم ده) */
export function occurrencesUpTo(ob, dateStr) {
  if (!ob.startDate || ob.startDate > dateStr) return 0;
  let i = 0;
  while (i < 100000) {
    if (ob.count && i >= ob.count) break;
    const d = occurrenceDate(ob, i);
    if (d > dateStr || (ob.endDate && d > ob.endDate)) break;
    i++;
  }
  return i;
}

/** أول استحقاق في التاريخ ده أو بعده، أو null لو الالتزام خلص */
export function nextOccurrence(ob, fromDate) {
  const i = occurrencesUpTo(ob, addDays(fromDate, -1));
  if (ob.count && i >= ob.count) return null;
  const d = occurrenceDate(ob, i);
  if (ob.endDate && d > ob.endDate) return null;
  return { index: i, date: d };
}
export function addDays(dateStr, n) {
  const { y, m, d } = parseDate(dateStr);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/** القرض: المدفوع والمتبقي حسب الجدول لحد النهارده */
export function loanStatus(loan, today) {
  const count = Number(loan.count) || 0;
  const paid = Math.min(count, occurrencesUpTo({ ...loan, everyMonths: 1 }, today));
  const remainingCount = Math.max(0, count - paid);
  return { paidCount: paid, remainingCount, remaining: round2(remainingCount * (Number(loan.installment) || 0)) };
}

/** الحد الأدنى لسداد الكارت = الرصيد × النسبة */
export function cardMinPayment(balance, minPct) { return round2(Math.max(0, balance) * (minPct / 100)); }

/**
 * عدد شهور سداد الكارت بقسط ثابت وفايدة شهرية r:
 * n = −ln(1 − r·B/P) ÷ ln(1 + r)  — ولو القسط مش مغطي الفايدة يرجّع Infinity
 */
export function payoffMonths(balance, payment, monthlyRatePct) {
  const B = Number(balance) || 0, P = Number(payment) || 0, r = (Number(monthlyRatePct) || 0) / 100;
  if (B <= 0) return 0;
  if (P <= 0) return Infinity;
  if (r === 0) return Math.ceil(B / P);
  if (P <= B * r) return Infinity;
  return Math.ceil(-Math.log(1 - (r * B) / P) / Math.log(1 + r) - 1e-9);
}

/**
 * الالتزام الكبير الدوري: احتياطي شهري = المبلغ ÷ عدد الشهور.
 * المتوقع في الميعاد = المتجمع + الاحتياطي × الشهور الباقية.
 */
export function sinkingFund({ amount, everyMonths, accumulated, monthsToDue }) {
  const reserve = round2(amount / Math.max(1, everyMonths));
  const m = Math.max(0, monthsToDue);
  const projected = round2(accumulated + reserve * m);
  const shortfall = round2(Math.max(0, amount - projected));
  const required = round2(Math.max(0, amount - accumulated) / Math.max(1, m));
  return { reserve, projected, shortfall, required, enough: shortfall <= 0 };
}

/* ===================== الشهر الحالي ===================== */

/** توزيع الفلوس المتاحة على البنود بترتيب السداد (اللي قبل ياخد الأول) */
export function allocate(available, dues) {
  let left = Math.max(0, round2(available));
  return dues.map((d) => {
    const need = Math.max(0, round2(d.due - (d.paid || 0)));
    const a = Math.min(need, left);
    left = round2(left - a);
    return { ...d, need, allocated: round2(a), uncovered: round2(need - a) };
  });
}

/**
 * حركة الشهر بالأيام مع الرصيد بعد كل حركة.
 * الدخل في نفس اليوم بيتحسب قبل الصرف.
 */
export function runningBalance(opening, events) {
  const sorted = [...events].sort((a, b) => (a.date === b.date ? b.amount - a.amount : a.date < b.date ? -1 : 1));
  let bal = round2(opening);
  let firstNegative = null;
  const rows = sorted.map((e) => {
    bal = round2(bal + e.amount);
    if (bal < 0 && !firstNegative) firstNegative = e.date;
    return { ...e, balance: bal };
  });
  return { rows, closing: bal, firstNegative, min: rows.reduce((m, r) => Math.min(m, r.balance), round2(opening)) };
}

/* ===================== الخطة والطوارئ ===================== */

/**
 * خطة شهر بشهر بدون عوائد.
 * قبل اكتمال الطوارئ: نسبة beforePct من المبلغ للطوارئ، والباقي للاستثمار بالنسب المستهدفة.
 * بعد الاكتمال: نسبة afterPct للطوارئ (عادة صفر).
 */
export function buildPlan({ startKey, months, monthlyInvestment, emergencyTarget, emergencyBalance,
  beforePct, afterPct, targets, startBalances }) {
  const rows = [];
  let em = Number(emergencyBalance) || 0;
  const bal = { stocks: 0, gold: 0, cash: 0, ...(startBalances || {}) };
  const tSum = (targets.stocks || 0) + (targets.gold || 0) + (targets.cash || 0);
  for (let i = 0; i < months; i++) {
    const before = em < emergencyTarget;
    const pct = (before ? beforePct : afterPct) / 100;
    let toEm = round2(monthlyInvestment * pct);
    if (before) toEm = Math.min(toEm, round2(emergencyTarget - em));
    const rest = round2(monthlyInvestment - toEm);
    const part = {};
    for (const c of ['stocks', 'gold', 'cash']) part[c] = tSum > 0 ? round2(rest * (targets[c] || 0) / tSum) : 0;
    if (tSum <= 0) part.cash = rest;
    em = round2(em + toEm);
    for (const c of ['stocks', 'gold', 'cash']) bal[c] = round2(bal[c] + part[c]);
    rows.push({ key: addMonths(startKey, i), phase: before ? 'before' : 'after', emergency: toEm, ...part,
      emergencyBalance: em, balances: { ...bal }, invested: round2(bal.stocks + bal.gold + bal.cash) });
  }
  return rows;
}

/** الشهر المتوقع لاكتمال الطوارئ (null لو مش هيكمل خلال 50 سنة) */
export function emergencyCompletion(opts) {
  if ((opts.emergencyBalance || 0) >= opts.emergencyTarget) return opts.startKey ? addMonths(opts.startKey, -1) : null;
  const rows = buildPlan({ ...opts, months: 600 });
  const r = rows.find((x) => x.emergencyBalance >= opts.emergencyTarget);
  return r ? r.key : null;
}

/** المطلوب في الشهر لهدف = (المبلغ − المتجمع) ÷ الشهور الباقية */
export function goalMonthly(target, saved, monthsLeft) {
  const gap = Math.max(0, target - saved);
  if (gap === 0) return 0;
  return round2(gap / Math.max(1, monthsLeft));
}

/* ===================== الاستثمار ===================== */

export function holdingPL(cost, value) {
  const pl = round2((value || 0) - (cost || 0));
  return { pl, pct: cost > 0 ? value / cost - 1 : null };
}

/** التوزيع الحالي مقابل المستهدف، وتنبيه لو أي فئة بعدت أكتر من الحد */
export function allocationCheck(values, targets, thresholdPct) {
  const total = (values.stocks || 0) + (values.gold || 0) + (values.cash || 0);
  const out = {};
  let needs = false;
  for (const c of ['stocks', 'gold', 'cash']) {
    const cur = total > 0 ? ((values[c] || 0) / total) * 100 : 0;
    const dev = cur - (targets[c] || 0);
    const off = total > 0 && Math.abs(dev) > thresholdPct;
    if (off) needs = true;
    out[c] = { value: values[c] || 0, pct: cur, target: targets[c] || 0, dev, off };
  }
  return { total, classes: out, needsRebalance: needs };
}

/** عائد الوديعة/الشهادة الشهري = المبلغ × العائد السنوي ÷ 12 × (1 − الضريبة) */
export function depositMonthlyYield(amount, ratePct, taxPct = 0) {
  return round2((amount * (ratePct / 100)) / 12 * (1 - taxPct / 100));
}

/* ===================== الحرية المالية ===================== */

/** العائد الحقيقي = (1 + العائد) ÷ (1 + التضخم) − 1 */
export function realReturn(nominal, inflation) { return (1 + nominal) / (1 + inflation) - 1; }
/** رقم الحرية = المصروف السنوي ÷ نسبة السحب الآمن */
export function freedomNumber(annualExpense, swr) { return swr > 0 ? annualExpense / swr : Infinity; }
export function monthlyRate(annual) { return Math.pow(1 + annual, 1 / 12) - 1; }
export function netWorth(assets, debts) { return round2(assets - debts); }
/** نسبة التغطية = الدخل السنوي من الاستثمارات ÷ المصروف السنوي */
export function coverage(investmentIncome, annualExpense) { return annualExpense > 0 ? investmentIncome / annualExpense : 0; }
/** معدل الادخار = (الدخل − المصروف) ÷ الدخل */
export function savingsRate(income, spending) { return income > 0 ? (income - spending) / income : 0; }

/**
 * عدد الشهور للوصول لمبلغ مستهدف بعائد حقيقي سنوي ومساهمة شهرية.
 * contrib ممكن يبقى رقم أو دالة (رقم الشهر) → المساهمة.
 * كل شهر: الرصيد = الرصيد × (1 + العائد الشهري) + المساهمة
 */
export function monthsToTarget(start, contrib, annualReal, target, cap = 1200) {
  if (start >= target) return 0;
  const rm = monthlyRate(annualReal);
  const f = typeof contrib === 'function' ? contrib : () => contrib;
  let bal = start;
  for (let i = 1; i <= cap; i++) {
    bal = bal * (1 + rm) + f(i - 1);
    if (bal >= target) return i;
  }
  return null;
}

/** متوسط المصروف الشهري من الشهور الفعلية */
export function average(values) { return values.length ? sum(values) / values.length : 0; }
