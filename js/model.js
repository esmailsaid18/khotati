// model.js — بيبني اللي الشاشات محتاجاه من البيانات المحفوظة (state). من غير DOM.
import * as C from './calc.js';

export const INVEST_LINE = '__invest';
export const CLASSES = { stocks: 'أسهم', gold: 'ذهب', cash: 'نقدي' };
export const OB_KINDS = { recurring: 'التزام دوري', big: 'التزام كبير (احتياطي)', card: 'كارت ائتمان', loan: 'قرض / تقسيط' };

export function defaultState() {
  return {
    schemaVersion: 1,
    settings: {
      cycleStartDay: 25,
      openingMonth: null, openingBalance: 0,
      trackingStart: null,
      emergencyTarget: 0, emergencyOpening: 0,
      monthlyInvestment: 0, investDay: 1, investOrder: 100,
      beforePct: 100, afterPct: 0,
      targets: { stocks: 0, gold: 0, cash: 0 },
      rebalancePct: 5, reviewMonths: [],
      cardMinPct: 5,
      depositTaxPct: 0,
      swr: 4, inflation: 0, returns: { low: 0, mid: 0, high: 0 },
      approvedAnnual: null,
      backupDays: 14, lastBackupAt: null,
    },
    incomes: [], expenses: [], obligations: [], transactions: [],
    goals: [], planDone: {}, holdings: [], deposits: [], assets: [], debts: [], history: {},
  };
}

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const sd = (s) => Number(s.settings.cycleStartDay) || 1;
export const currentKey = (s, today) => C.fiscalKey(today, sd(s));

/* ---------- تجميع الحركات حسب الشهر ---------- */
function txByMonth(s) {
  const map = new Map();
  for (const t of s.transactions) {
    const k = C.fiscalKey(t.date, sd(s));
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(t);
  }
  return map;
}
function netFlow(list) {
  let n = 0;
  for (const t of list) n += t.type === 'income' ? +t.amount : -t.amount;
  return C.round2(n);
}

/** المرحّل لبداية الشهر = رصيد البداية + صافي كل الشهور اللي قبله */
export function carryIn(s, key, cache) {
  const open = s.settings.openingMonth;
  if (!open || C.monthsBetween(open, key) < 0) return 0;
  const byM = cache || txByMonth(s);
  let bal = Number(s.settings.openingBalance) || 0;
  for (let k = open; k < key; k = C.addMonths(k, 1)) bal += netFlow(byM.get(k) || []);
  return C.round2(bal);
}

/* ---------- الالتزامات ---------- */
export function bigAccumulated(s, ob) {
  const paid = C.sum(s.transactions.filter((t) => t.lineId === ob.id && t.type === 'expense'), (t) => t.amount);
  const used = C.sum(ob.resets || [], (r) => r.amount);
  return C.round2((Number(ob.accumulatedOpening) || 0) + paid - used);
}

export function cardPayment(s, card) {
  const pct = card.minPct !== '' && card.minPct != null ? Number(card.minPct) : Number(s.settings.cardMinPct);
  const min = C.cardMinPayment(Number(card.balance) || 0, pct);
  const planned = Math.max(min, Number(card.payment) || 0);
  return { min, pct, planned: (Number(card.balance) || 0) > 0 ? Math.min(planned, Number(card.balance)) : 0 };
}

export function obligationInfo(s, ob, today) {
  const key = currentKey(s, today);
  if (ob.kind === 'card') {
    const p = cardPayment(s, ob);
    const months = C.payoffMonths(ob.balance, p.planned, ob.ratePct);
    return { ...p, payoffMonths: months, payoffKey: Number.isFinite(months) && months > 0 ? C.addMonths(key, months - 1) : null,
      util: ob.limit > 0 ? ob.balance / ob.limit : null };
  }
  if (ob.kind === 'loan') return C.loanStatus(ob, today);
  if (ob.kind === 'big') {
    const next = C.nextOccurrence(ob, today);
    const acc = bigAccumulated(s, ob);
    if (!next) return { accumulated: acc, next: null, reserve: C.round2(ob.amount / Math.max(1, ob.everyMonths)) };
    const dueKey = C.fiscalKey(next.date, sd(s));
    const reserve = C.round2(ob.amount / Math.max(1, ob.everyMonths));
    const paidNow = C.sum(s.transactions.filter((t) => t.lineId === ob.id && C.fiscalKey(t.date, sd(s)) === key), (t) => t.amount);
    let m = C.monthsBetween(key, dueKey) + (paidNow >= reserve ? 0 : 1) - 1;
    if (m < 0) m = 0;
    return { ...C.sinkingFund({ amount: +ob.amount, everyMonths: +ob.everyMonths, accumulated: acc, monthsToDue: m }),
      accumulated: acc, next, monthsToDue: m, dueKey };
  }
  const next = C.nextOccurrence(ob, today);
  return { next };
}

/** بنود الشهر المستحقة: مصروفات + التزامات + الادخار */
export function dueLines(s, key, today) {
  const st = sd(s);
  const lines = [];
  for (const e of s.expenses) lines.push({ id: e.id, kind: 'expense', name: e.name, due: +e.amount || 0, day: +e.day || 1, order: +e.order || 0, essential: !!e.essential });
  for (const ob of s.obligations) {
    const order = +ob.order || 0;
    if (ob.kind === 'recurring' || ob.kind === 'loan') {
      const o = ob.kind === 'loan' ? { ...ob, everyMonths: 1 } : ob;
      const hit = C.dueInMonth(o, key, st);
      if (hit) lines.push({ id: ob.id, kind: ob.kind, name: ob.name, due: +(ob.kind === 'loan' ? ob.installment : ob.amount) || 0,
        day: C.parseDate(hit.date).d, order, seq: ob.kind === 'loan' ? [hit.index + 1, +ob.count] : null });
    } else if (ob.kind === 'big') {
      // الاحتياطي بيظهر كل شهر طالما الالتزام لسه ليه استحقاق جاي
      if (ob.startDate && C.nextOccurrence(ob, C.cycleRange(key, st).from))
        lines.push({ id: ob.id, kind: 'big', name: `${ob.name} (احتياطي)`, due: C.round2(ob.amount / Math.max(1, ob.everyMonths)), day: +ob.day || 1, order });
    } else if (ob.kind === 'card') {
      const p = cardPayment(s, ob);
      if (p.planned > 0) lines.push({ id: ob.id, kind: 'card', name: ob.name, due: p.planned, day: +ob.day || 1, order, min: p.min });
    }
  }
  if (+s.settings.monthlyInvestment > 0)
    lines.push({ id: INVEST_LINE, kind: 'invest', name: 'الادخار والاستثمار', due: +s.settings.monthlyInvestment, day: +s.settings.investDay || 1, order: +s.settings.investOrder || 0 });
  return lines;
}

export function monthView(s, key, today) {
  const st = sd(s);
  const cache = txByMonth(s);
  const tx = cache.get(key) || [];
  const cin = carryIn(s, key, cache);
  const incomes = s.incomes.map((i) => {
    const actual = C.round2(C.sum(tx.filter((t) => t.type === 'income' && t.lineId === i.id), (t) => t.amount));
    return { ...i, expected: +i.expected || 0, actual, received: tx.some((t) => t.type === 'income' && t.lineId === i.id), date: C.dateInCycle(key, +i.day || 1, st) };
  });
  const incomeIds = new Set(s.incomes.map((i) => i.id));
  const otherIncome = C.round2(C.sum(tx.filter((t) => t.type === 'income' && !incomeIds.has(t.lineId)), (t) => t.amount));

  let lines = dueLines(s, key, today).map((l) => ({
    ...l, date: C.dateInCycle(key, l.day, st),
    paid: C.round2(C.sum(tx.filter((t) => t.type !== 'income' && t.lineId === l.id), (t) => t.amount)),
  }));
  const lineIds = new Set(lines.map((l) => l.id));
  const orphan = tx.filter((t) => t.type !== 'income' && !lineIds.has(t.lineId));
  if (orphan.length) lines.push({ id: '__other', kind: 'other', name: 'مصروفات تانية', due: 0, day: 31, order: 9999, date: C.cycleRange(key, st).to, paid: C.round2(C.sum(orphan, (t) => t.amount)) });
  lines.sort((a, b) => a.order - b.order || a.day - b.day);

  const actualIncome = C.round2(C.sum(incomes, (i) => i.actual) + otherIncome);
  const outflow = C.round2(C.sum(tx.filter((t) => t.type !== 'income'), (t) => t.amount));
  const available = C.round2(cin + actualIncome);
  // الفلوس اللي لسه في إيدك (بعد كل المدفوع) بتتوزع على المتبقي بترتيب السداد
  const alloc = C.allocate(C.round2(available - outflow), lines.map((l) => ({ ...l })));
  const events = [];
  for (const i of incomes) {
    const amt = i.received ? i.actual : i.expected;
    if (amt) events.push({ date: i.date, amount: amt, label: i.name, kind: 'income', expected: !i.received });
  }
  if (otherIncome) events.push({ date: C.cycleRange(key, st).from, amount: otherIncome, label: 'دخل تاني', kind: 'income' });
  for (const l of lines) {
    const amt = Math.max(l.due, l.paid);
    if (amt) events.push({ date: l.date, amount: -amt, label: l.name, kind: l.kind, done: l.paid >= l.due && l.due > 0 });
  }
  const tl = C.runningBalance(cin, events);
  return {
    key, range: C.cycleRange(key, st), carryIn: cin, incomes, otherIncome, lines: alloc, tx,
    expectedIncome: C.round2(C.sum(incomes, (i) => i.expected)), actualIncome, outflow,
    totalDue: C.round2(C.sum(lines, (l) => l.due)), totalPaid: C.round2(C.sum(lines, (l) => l.paid)),
    available, carryOut: C.round2(cin + actualIncome - outflow), timeline: tl,
  };
}

/* ---------- الطوارئ والخطة ---------- */
/** رصيد الطوارئ الحالي (من الإعدادات، وبيزيد تلقائي لما تعلّم شهر في الخطة "تم التنفيذ") */
export function emergencyBalance(s) { return C.round2(+s.settings.emergencyOpening || 0); }
export function classValues(s) {
  const v = { stocks: 0, gold: 0, cash: 0 };
  for (const h of s.holdings) v[h.cls in v ? h.cls : 'stocks'] += +h.value || 0;
  for (const d of s.deposits) v.cash += +d.amount || 0;
  return v;
}
export function planOptions(s, startKey) {
  const st = s.settings;
  return { startKey, monthlyInvestment: +st.monthlyInvestment || 0, emergencyTarget: +st.emergencyTarget || 0,
    emergencyBalance: emergencyBalance(s), beforePct: +st.beforePct, afterPct: +st.afterPct, targets: st.targets, startBalances: classValues(s) };
}

/* ---------- صافي الثروة والحرية ---------- */
export function balanceSheet(s, today) {
  const key = currentKey(s, today);
  const holdings = C.round2(C.sum(s.holdings, (h) => h.value));
  const deposits = C.round2(C.sum(s.deposits, (d) => d.amount));
  const otherInv = C.round2(C.sum(s.assets.filter((a) => !a.isHome), (a) => a.value));
  const home = C.round2(C.sum(s.assets.filter((a) => a.isHome), (a) => a.value));
  const emergency = emergencyBalance(s);
  const reserves = C.round2(C.sum(s.obligations.filter((o) => o.kind === 'big'), (o) => bigAccumulated(s, o)));
  const cash = s.settings.openingMonth ? Math.max(0, monthView(s, key, today).carryOut) : 0;
  const cards = C.round2(C.sum(s.obligations.filter((o) => o.kind === 'card'), (o) => o.balance));
  const loans = C.round2(C.sum(s.obligations.filter((o) => o.kind === 'loan'), (o) => C.loanStatus(o, today).remaining));
  const other = C.round2(C.sum(s.debts, (d) => d.amount));
  const investable = C.round2(holdings + deposits + otherInv);
  const assets = C.round2(investable + home + emergency + reserves + cash);
  const debts = C.round2(cards + loans + other);
  return { holdings, deposits, otherInv, home, emergency, reserves, cash, cards, loans, other, investable, assets, debts, net: C.netWorth(assets, debts) };
}

/** المصروف السنوي: التقدير، والفعلي بعد 3 شهور */
export function annualExpense(s, today) {
  const key = currentKey(s, today);
  const monthlyEst = C.round2(C.sum(s.expenses, (e) => e.amount));
  const living = s.obligations.filter((o) => (o.kind === 'recurring' || o.kind === 'big') && o.living !== false);
  const seasonal = C.round2(C.sum(living, (o) => (o.amount * 12) / Math.max(1, o.everyMonths || 1)));
  const estimate = C.round2(monthlyEst * 12 + seasonal);
  const start = s.settings.trackingStart;
  const done = [];
  if (start) {
    const cache = txByMonth(s);
    const expIds = new Set(s.expenses.map((e) => e.id));
    const obIds = new Set(s.obligations.map((o) => o.id));
    for (let k = start; C.monthsBetween(k, key) > 0; k = C.addMonths(k, 1)) {
      const tx = cache.get(k) || [];
      done.push({ key: k, spend: C.round2(C.sum(tx.filter((t) => t.type === 'expense' && (expIds.has(t.lineId) || !obIds.has(t.lineId))), (t) => t.amount)) });
    }
  }
  const ready = done.length >= 3;
  const avgMonthly = C.round2(C.average(done.map((d) => d.spend)));
  const actual = ready ? C.round2(avgMonthly * 12 + seasonal) : null;
  const approved = s.settings.approvedAnnual != null && s.settings.approvedAnnual !== '' ? +s.settings.approvedAnnual : null;
  return { monthlyEst, seasonal, estimate, months: done, ready, avgMonthly, actual, diff: ready ? C.round2(actual - estimate) : null,
    approved, used: approved ?? estimate, provisional: !ready };
}

export function freedom(s, today, whatIf = {}) {
  const st = s.settings;
  const bs = balanceSheet(s, today);
  const ae = annualExpense(s, today);
  const swr = (+st.swr || 0) / 100;
  const extraExp = +whatIf.expense || 0;
  const annual = ae.used + extraExp * 12;
  const fn = C.freedomNumber(annual, swr);
  const key = currentKey(s, today);
  const plan = C.buildPlan({ ...planOptions(s, key), months: 600 });
  const extra = (+whatIf.savings || 0) + (+whatIf.income || 0) - extraExp;
  const contrib = (i) => { const r = plan[Math.min(i, plan.length - 1)]; return r.stocks + r.gold + r.cash + extra; };
  const infl = (+st.inflation || 0) / 100;
  const scen = {};
  for (const k of ['low', 'mid', 'high']) {
    const real = C.realReturn((+st.returns[k] || 0) / 100, infl);
    const m = Number.isFinite(fn) ? C.monthsToTarget(bs.investable, contrib, real, fn) : null;
    scen[k] = { nominal: +st.returns[k] || 0, real, months: m, key: m != null ? C.addMonths(key, m) : null };
  }
  const income = C.round2(bs.investable * swr);
  return { bs, ae, annual, swr, fn, scen, cover: C.coverage(income, annual), passiveIncome: income, contrib0: contrib(0) };
}

/** المراجعة الشهرية: المخطط مقابل الفعلي */
export function review(s, today) {
  const key = currentKey(s, today);
  const start = s.settings.trackingStart || s.settings.openingMonth;
  if (!start) return { rows: [], cum: 0 };
  const rows = [];
  let cum = 0;
  for (let k = start; C.monthsBetween(k, key) >= 0; k = C.addMonths(k, 1)) {
    const v = monthView(s, k, today);
    const invest = C.round2(C.sum(v.tx.filter((t) => t.type === 'invest'), (t) => t.amount));
    const spend = C.round2(v.outflow - invest);
    const plannedSave = C.round2(v.expectedIncome - (v.totalDue - (+s.settings.monthlyInvestment || 0)));
    const actualSave = C.round2(v.actualIncome - spend);
    const final = k !== key;
    if (final) cum = C.round2(cum + actualSave - plannedSave);
    rows.push({ key: k, plannedIncome: v.expectedIncome, actualIncome: v.actualIncome, plannedSpend: C.round2(v.totalDue - (+s.settings.monthlyInvestment || 0)),
      actualSpend: spend, plannedSave, actualSave, invest, final, rate: C.savingsRate(v.actualIncome, spend) });
  }
  return { rows, cum };
}

/** الالتزامات اللي جاية خلال عدد أيام */
export function upcoming(s, today, days = 30) {
  const out = [];
  const limit = C.addDays(today, days);
  for (const ob of s.obligations) {
    let date = null, amount = 0;
    if (ob.kind === 'card') {
      if (!(+ob.balance > 0)) continue;
      const t = C.parseDate(today);
      date = C.isoDate(t.y, t.m, +ob.day || 1);
      if (date < today) date = C.isoDate(t.y, t.m + 1, +ob.day || 1);
      amount = cardPayment(s, ob).planned;
    } else {
      const n = C.nextOccurrence(ob.kind === 'loan' ? { ...ob, everyMonths: 1 } : ob, today);
      if (!n) continue;
      date = n.date; amount = ob.kind === 'loan' ? +ob.installment : +ob.amount;
    }
    if (date <= limit) out.push({ id: ob.id, name: ob.name, kind: ob.kind, date, amount, days: C.daysBetween(today, date) });
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : 1));
}

/** تسجيل لقطة صافي الثروة للشهر الحالي (بترجع true لو اتغيرت) */
export function snapshot(s, today) {
  const key = currentKey(s, today);
  const bs = balanceSheet(s, today);
  const snap = { assets: bs.assets, debts: bs.debts, net: bs.net, investable: bs.investable };
  const old = s.history[key];
  if (old && old.assets === snap.assets && old.debts === snap.debts && old.investable === snap.investable) return false;
  s.history[key] = snap;
  return true;
}
