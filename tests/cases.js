// اختبارات المعادلات — كل رقم متوقع هنا محسوب بإيدي أو متقارن بشيت Excel.
// تشتغل في المتصفح (tests/index.html) أو بـ node --test tests/run.test.js
import * as C from '../js/calc.js';
import * as M from '../js/model.js';

export const cases = [];
const test = (name, fn) => cases.push({ name, fn });

function eq(actual, expected, msg = '') {
  const ok = typeof expected === 'number' && typeof actual === 'number'
    ? (Number.isFinite(expected) ? Math.abs(actual - expected) < 0.005 : actual === expected)
    : JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) throw new Error(`${msg} المتوقع ${JSON.stringify(expected)} لكن الناتج ${JSON.stringify(actual)}`);
}
function near(actual, expected, tol, msg = '') {
  if (Math.abs(actual - expected) > tol) throw new Error(`${msg} المتوقع ≈ ${expected} لكن الناتج ${actual}`);
}

/* ---------- الشهر المالي ---------- */
test('الشهر المالي بيتسمّى باسم الشهر اللي بيخلص فيه (بداية 25)', () => {
  eq(C.fiscalKey('2026-10-27', 25), '2026-11');
  eq(C.fiscalKey('2026-11-24', 25), '2026-11');
  eq(C.fiscalKey('2026-11-25', 25), '2026-12');
  eq(C.fiscalKey('2026-12-31', 25), '2027-01', 'آخر السنة يعدّي للسنة الجديدة:');
  eq(C.fiscalKey('2026-12-31', 1), '2026-12', 'لو البداية يوم 1 يبقى الشهر الميلادي:');
});
test('حدود الدورة: نوفمبر = 25 أكتوبر → 24 نوفمبر', () => {
  eq(C.cycleRange('2026-11', 25), { from: '2026-10-25', to: '2026-11-24' });
  eq(C.cycleRange('2027-01', 25), { from: '2026-12-25', to: '2027-01-24' });
  eq(C.cycleRange('2027-02', 1), { from: '2027-02-01', to: '2027-02-28' });
});
test('تاريخ يوم معين جوه الدورة', () => {
  eq(C.dateInCycle('2026-11', 27, 25), '2026-10-27');
  eq(C.dateInCycle('2026-11', 5, 25), '2026-11-05');
});
test('إضافة شهور لتاريخ بتقص اليوم لآخر الشهر', () => {
  eq(C.addMonthsDate('2027-01-31', 1), '2027-02-28');
  eq(C.addMonthsDate('2028-01-31', 1), '2028-02-29', 'سنة كبيسة:');
  eq(C.addMonths('2026-12', 1), '2027-01');
  eq(C.monthsBetween('2026-11', '2027-03'), 4);
});

/* ---------- الالتزامات ---------- */
test('التزام كل 3 شهور (اشتراك النادي 30 ديسمبر)', () => {
  const ob = { startDate: '2026-12-30', everyMonths: 3 };
  eq(C.dueInMonth(ob, '2027-01', 25), { index: 0, date: '2026-12-30' });
  eq(C.dueInMonth(ob, '2027-02', 25), null);
  eq(C.dueInMonth(ob, '2027-04', 25), { index: 1, date: '2027-03-30' });
  eq(C.dueInMonth({ ...ob, count: 2 }, '2027-07', 25), null, 'بعد عدد الأقساط:');
  eq(C.dueInMonth({ ...ob, endDate: '2027-03-01' }, '2027-04', 25), null, 'بعد تاريخ النهاية:');
});
test('عدد الأقساط اللي استحقت لحد تاريخ', () => {
  const ob = { startDate: '2026-01-15', everyMonths: 1, count: 12 };
  eq(C.occurrencesUpTo(ob, '2026-03-15'), 3);
  eq(C.occurrencesUpTo(ob, '2026-03-14'), 2);
  eq(C.occurrencesUpTo(ob, '2030-01-01'), 12);
  eq(C.nextOccurrence(ob, '2026-03-16'), { index: 3, date: '2026-04-15' });
});
test('القرض: المدفوع والمتبقي', () => {
  eq(C.loanStatus({ startDate: '2026-01-15', count: 12, installment: 1000 }, '2026-03-20'),
    { paidCount: 3, remainingCount: 9, remaining: 9000 });
});
test('الحد الأدنى للكارت = الرصيد × النسبة', () => {
  eq(C.cardMinPayment(16137.33, 5), 806.87);
  eq(C.cardMinPayment(-50, 5), 0);
});
test('شهور سداد الكروت = 19 (نفس نتيجة NPER في شيت Excel)', () => {
  eq(C.payoffMonths(180904.99, 13500, 3.68), 19);
  eq(C.payoffMonths(1000, 100, 0), 10, 'من غير فايدة:');
  eq(C.payoffMonths(1000, 30, 3), Infinity, 'القسط مش مغطي الفايدة:');
  eq(C.payoffMonths(0, 100, 3), 0);
});
test('الالتزام الكبير: الاحتياطي الشهري وتنبيه عدم الكفاية', () => {
  const r = C.sinkingFund({ amount: 38000, everyMonths: 3, accumulated: 10000, monthsToDue: 2 });
  eq(r.reserve, 12666.67);
  eq(r.projected, 35333.34);
  eq(r.shortfall, 2666.66);
  eq(r.required, 14000);
  eq(r.enough, false);
  eq(C.sinkingFund({ amount: 12000, everyMonths: 12, accumulated: 0, monthsToDue: 12 }).enough, true);
});

/* ---------- الشهر الحالي ---------- */
test('التوزيع بترتيب السداد', () => {
  const r = C.allocate(1000, [{ due: 600 }, { due: 300 }, { due: 400 }]);
  eq(r.map((x) => x.allocated), [600, 300, 100]);
  eq(r.map((x) => x.uncovered), [0, 0, 300]);
  eq(C.allocate(500, [{ due: 600, paid: 600 }, { due: 400 }]).map((x) => x.allocated), [0, 400], 'المدفوع مش بياخد تاني:');
});
test('الرصيد بعد كل حركة وتنبيه النزول تحت الصفر', () => {
  const r = C.runningBalance(500, [
    { date: '2026-12-01', amount: -800 }, { date: '2026-12-01', amount: 1000 }, { date: '2026-12-05', amount: -900 }]);
  eq(r.rows.map((x) => x.balance), [1500, 700, -200], 'الدخل في نفس اليوم الأول:');
  eq(r.firstNegative, '2026-12-05');
  eq(r.closing, -200);
});
test('الشهر: المرحّل والتوزيع والحركة', () => {
  const s = M.defaultState();
  Object.assign(s.settings, { cycleStartDay: 25, openingMonth: '2026-12', openingBalance: 1000 });
  s.incomes = [{ id: 'i1', name: 'مرتب', expected: 10000, day: 25 }];
  s.expenses = [{ id: 'e1', name: 'أكل', amount: 3000, day: 1, order: 2 }, { id: 'e2', name: 'إيجار', amount: 5000, day: 26, order: 1 }];
  s.transactions = [
    { id: 't1', date: '2026-11-25', type: 'income', amount: 10000, lineId: 'i1' },
    { id: 't2', date: '2026-11-26', type: 'expense', amount: 5000, lineId: 'e2' },
    { id: 't3', date: '2026-12-03', type: 'expense', amount: 1000, lineId: 'e1' }];
  const v = M.monthView(s, '2026-12', '2026-12-05');
  eq(v.carryIn, 1000);
  eq(v.actualIncome, 10000);
  eq(v.outflow, 6000);
  eq(v.carryOut, 5000);
  eq(v.lines.map((l) => l.id), ['e2', 'e1'], 'الترتيب:');
  eq(v.lines.map((l) => l.allocated), [0, 2000]);
  eq(v.timeline.closing, 3000);
  eq(M.carryIn(s, '2027-01'), 5000, 'الباقي بيترحّل:');
});

/* ---------- الخطة ---------- */
const planOpts = { startKey: '2027-01', monthlyInvestment: 1000, emergencyTarget: 2500, emergencyBalance: 0,
  beforePct: 80, afterPct: 0, targets: { stocks: 60, gold: 30, cash: 10 }, startBalances: {} };
test('الخطة شهر بشهر: الطوارئ الأول وبعدين الاستثمار', () => {
  const rows = C.buildPlan({ ...planOpts, months: 5 });
  eq(rows.map((r) => r.emergency), [800, 800, 800, 100, 0]);
  eq(rows[0].stocks, 120); eq(rows[0].gold, 60); eq(rows[0].cash, 20);
  eq(rows[3].stocks, 540, 'شهر الاكتمال الباقي يروح استثمار:');
  eq(rows[3].balances.stocks, 900);
  eq(rows[3].invested, 1500);
  eq(rows[4].phase, 'after');
  eq(rows[4].invested, 2500);
});
test('شهر اكتمال الطوارئ المتوقع', () => {
  eq(C.emergencyCompletion(planOpts), '2027-04');
  eq(C.emergencyCompletion({ ...planOpts, monthlyInvestment: 0 }), null);
});
test('المطلوب شهريًا لهدف', () => {
  eq(C.goalMonthly(100000, 40000, 12), 5000);
  eq(C.goalMonthly(100, 200, 5), 0);
});

/* ---------- الاستثمار ---------- */
test('الربح والخسارة (صندوق بلتون من الشيت: −5.78%)', () => {
  const r = C.holdingPL(3393.17, 3197.04);
  eq(r.pl, -196.13);
  near(r.pct, -0.0578014, 1e-6);
});
test('التوزيع مقابل المستهدف وتنبيه إعادة التوازن', () => {
  const r = C.allocationCheck({ stocks: 7000, gold: 2000, cash: 1000 }, { stocks: 60, gold: 30, cash: 10 }, 5);
  eq(r.classes.stocks.pct, 70); eq(r.classes.gold.dev, -10);
  eq(r.needsRebalance, true);
  eq(C.allocationCheck({ stocks: 7000, gold: 2000, cash: 1000 }, { stocks: 60, gold: 30, cash: 10 }, 15).needsRebalance, false);
});
test('عائد الشهادة الشهري (من الشيت: 739.58)', () => {
  eq(C.depositMonthlyYield(50000, 17.75), 739.58);
  eq(C.depositMonthlyYield(50000, 17.75, 20), 591.67);
});

/* ---------- الحرية المالية ---------- */
test('العائد الحقيقي = (1 + 20%) ÷ (1 + 15%) − 1 = 4.35%', () => near(C.realReturn(0.20, 0.15), 0.0434783, 1e-6));
test('رقم الحرية = 360,000 ÷ 4% = 9,000,000', () => eq(C.freedomNumber(360000, 0.04), 9000000));
test('صافي الثروة (من الشيت: −88,412.09)', () => eq(C.netWorth(98441 + 12051.9, 198904.99), -88412.09));
test('نسبة التغطية ومعدل الادخار', () => {
  eq(C.coverage(90000, 360000), 0.25);
  eq(C.savingsRate(50000, 40000), 0.2);
});
test('عدد الشهور للوصول', () => {
  eq(C.monthsToTarget(0, 1000, 0, 12000), 12);
  eq(C.monthsToTarget(0, 100, 0.12, 1000), 10, 'بعائد 12% سنوي:');
  eq(C.monthsToTarget(5000, 0, 0, 1000), 0);
  eq(C.monthsToTarget(0, 0, 0, 100), null, 'مستحيل يوصل:');
});
test('المصروف السنوي: التقدير، وبعد 3 شهور المتوسط الفعلي', () => {
  const s = M.defaultState();
  s.expenses = [{ id: 'e1', name: 'أكل', amount: 8000, day: 1 }];
  s.obligations = [{ id: 'o1', kind: 'recurring', name: 'نادي', amount: 38000, everyMonths: 3, startDate: '2026-12-30' }];
  let a = M.annualExpense(s, '2027-04-10');
  eq(a.estimate, 248000);
  eq(a.provisional, true);
  s.settings.trackingStart = '2027-01';
  s.transactions = [
    { id: 'a', date: '2027-01-10', type: 'expense', amount: 6000, lineId: 'e1' },
    { id: 'b', date: '2027-02-10', type: 'expense', amount: 7000, lineId: 'e1' },
    { id: 'c', date: '2027-03-10', type: 'expense', amount: 8000, lineId: 'e1' },
    { id: 'd', date: '2027-03-11', type: 'expense', amount: 38000, lineId: 'o1' }];
  a = M.annualExpense(s, '2027-04-10');
  eq(a.months.length, 3);
  eq(a.provisional, false);
  eq(a.avgMonthly, 7000, 'سداد الالتزامات مش بيدخل في المتوسط:');
  eq(a.actual, 236000);
  eq(a.diff, -12000);
  eq(a.used, 248000, 'لحد ما تعتمده بيفضل التقدير:');
});
test('الالتزام الكبير جوه البرنامج: المتجمع والتنبيه', () => {
  const s = M.defaultState();
  const ob = { id: 'b1', kind: 'big', name: 'تأمين', amount: 12000, everyMonths: 12, startDate: '2027-06-10', accumulatedOpening: 3000 };
  s.obligations = [ob];
  const info = M.obligationInfo(s, ob, '2026-12-01');
  eq(info.monthsToDue, 6);
  eq(info.projected, 9000);
  eq(info.shortfall, 3000);
  eq(info.required, 1500);
});
