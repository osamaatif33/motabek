const express = require('express');
const db = require('../db');
const { missingInStatement, summarize, round2 } = require('../lib/match');
const { buildClaimPdf } = require('../lib/pdf');
const { toCsv } = require('../lib/seed');

const router = express.Router();

async function loadAll(user) {
  const [statements, rawMatches, orders] = await Promise.all([
    db.find('statements', { userId: user._id }),
    db.find('matches', { userId: user._id }),
    db.find('orders', { userId: user._id }),
  ]);
  const missing = missingInStatement({ userId: user._id, orders, matches: rawMatches, settings: user.settings || {} });
  const matches = [...rawMatches, ...missing];
  return { statements, matches, orders };
}

function fmtDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`;
}

function buildKpis(matches, statements) {
  const t = summarize(matches);
  const notCollected = matches.filter((m) => m.issue === 'not_collected');
  const late = matches.filter((m) => m.late);
  const missing = matches.filter((m) => m.issue === 'missing_in_statement');
  const unknown = matches.filter((m) => m.issue === 'unknown_order');
  const short = matches.filter((m) => m.issue === 'short');
  const feeHigh = matches.filter((m) => m.feeHigh);
  return {
    expected: t.expected,
    collected: t.collected,
    net: t.net,
    claimTotal: t.diffTotal,
    claimCount: t.claimable,
    lines: t.count,
    statements: statements.length,
    notCollected: { count: notCollected.length, amount: round2(notCollected.reduce((s, m) => s + (m.amount || 0), 0)) },
    short: { count: short.length, amount: round2(short.reduce((s, m) => s + (m.amount || 0), 0)) },
    late: { count: late.length, amount: round2(late.reduce((s, m) => s + (m.amount || 0), 0)) },
    missing: { count: missing.length, amount: round2(missing.reduce((s, m) => s + (m.amount || 0), 0)) },
    unknown: { count: unknown.length, amount: round2(unknown.reduce((s, m) => s + (m.collected || 0), 0)) },
    feeHigh: { count: feeHigh.length, amount: round2(feeHigh.reduce((s, m) => s + (m.feeDelta || 0), 0)) },
    byIssue: t.byIssue,
  };
}

function courierStats(matches) {
  const map = new Map();
  for (const m of matches) {
    const key = m.courier || '—';
    if (!map.has(key)) map.set(key, { courier: key, lines: 0, claim: 0, issues: 0, collected: 0 });
    const c = map.get(key);
    c.lines += 1;
    c.collected += m.collected || 0;
    if (m.claimable) { c.claim += m.amount || 0; c.issues += 1; }
  }
  return [...map.values()].map((c) => ({ ...c, collected: round2(c.collected), claim: round2(c.claim) })).sort((a, b) => b.claim - a.claim);
}

router.get('/dashboard', async (req, res) => {
  const { statements, matches, orders } = await loadAll(req.user);
  const kpis = buildKpis(matches, statements);
  const diffs = matches
    .filter((m) => m.issue !== 'paid_ok' && m.issue !== 'in_transit' && m.issue !== 'returned_ok')
    .sort((a, b) => (b.amount || 0) - (a.amount || 0));
  res.json({
    store: { name: req.user.storeName, settings: req.user.settings || {} },
    kpis,
    couriers: courierStats(matches),
    statements: statements.map((s) => ({ id: s._id, courier: s.courier, label: s.label, fileName: s.fileName, uploadedAt: s.uploadedAt, rowCount: s.rowCount })),
    orders: orders.length,
    diffs: diffs.slice(0, 12),
    diffCount: diffs.length,
  });
});

router.get('/diffs', async (req, res) => {
  const { matches } = await loadAll(req.user);
  const { courier, issue, q } = req.query;
  let list = matches.filter((m) => m.issue !== 'paid_ok' && m.issue !== 'returned_ok');
  if (courier) list = list.filter((m) => m.courier === courier);
  if (issue) list = list.filter((m) => m.issue === issue);
  if (q) {
    const needle = String(q).toLowerCase();
    list = list.filter((m) => [m.orderNo, m.tracking, m.customer, m.phone].join(' ').toLowerCase().includes(needle));
  }
  list.sort((a, b) => (b.amount || 0) - (a.amount || 0));
  res.json({ count: list.length, total: round2(list.reduce((s, m) => s + (m.amount || 0), 0)), diffs: list });
});

router.get('/export/diffs.csv', async (req, res) => {
  const { matches } = await loadAll(req.user);
  const list = matches.filter((m) => m.claimable).sort((a, b) => (b.amount || 0) - (a.amount || 0));
  const headers = ['شركة الشحن', 'رقم الأوردر', 'رقم التتبع', 'العميل', 'المفروض', 'المتحصل', 'المطالبة', 'السبب', 'تاريخ التسليم', 'أيام التأخير'];
  const rows = list.map((m) => [m.courier, m.orderNo, m.tracking, m.customer, m.expected ?? '', m.collected ?? '', m.amount, m.issueLabel, fmtDate(m.deliveredAt), m.daysLate ?? '']);
  const csv = toCsv(headers, rows);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="motabek-differences.csv"');
  res.send(csv);
});

router.get('/claims/pdf', async (req, res) => {
  const { matches, statements } = await loadAll(req.user);
  const courier = req.query.courier ? String(req.query.courier) : null;
  const list = matches
    .filter((m) => m.claimable && (!courier || m.courier === courier))
    .sort((a, b) => (b.amount || 0) - (a.amount || 0));
  if (!list.length) return res.status(400).json({ error: 'مفيش فروقات تستاهل مطالبة للفلتر ده' });
  const total = round2(list.reduce((s, m) => s + (m.amount || 0), 0));
  const labels = statements
    .filter((s) => !courier || s.courier === courier)
    .map((s) => s.label)
    .slice(0, 3)
    .join(' + ');
  const meta = {
    storeName: req.user.storeName,
    courier: courier || 'كل شركات الشحن',
    date: fmtDate(new Date().toISOString()),
    ref: 'CLM-' + String(Date.now()).slice(-6),
    period: labels || 'كل الكشوف',
    total,
    count: list.length,
    notCollected: list.filter((m) => m.issue === 'not_collected' || m.issue === 'missing_in_statement').length,
  };
  const rows = list.map((m) => ({
    orderNo: m.orderNo,
    tracking: m.tracking,
    customer: m.customer,
    expected: m.expected,
    collected: m.collected,
    amount: m.amount,
    reason: m.issueLabel + (m.daysLate && m.daysLate > 7 ? ` · ${m.daysLate} يوم` : ''),
  }));
  const pdf = await buildClaimPdf(meta, rows);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="motabek-claim-${encodeURIComponent(meta.ref)}.pdf"`);
  res.send(pdf);
});

router.get('/statements', async (req, res) => {
  const statements = await db.find('statements', { userId: req.user._id });
  res.json({ statements });
});

router.delete('/statements/:id', async (req, res) => {
  const statement = await db.findOne('statements', { _id: req.params.id, userId: req.user._id });
  if (!statement) return res.status(404).json({ error: 'الكشف مش موجود' });
  await db.remove('matches', { statementId: statement._id, userId: req.user._id });
  await db.remove('lines', { statementId: statement._id, userId: req.user._id });
  await db.remove('statements', { _id: statement._id, userId: req.user._id });
  res.json({ ok: true });
});

module.exports = router;
