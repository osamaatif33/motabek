// Matching engine: store orders vs courier statement lines.
const { cleanRef, cleanTracking } = require('./mapping');

const ISSUE_LABELS = {
  paid_ok: 'مطابق',
  short: 'ناقص',
  not_collected: 'اتسلّم والفلوس مش متحصلة',
  returned_with_cash: 'مرتجع والفلوس لسه محجوزة',
  over: 'المبلغ زيادة',
  unknown_order: 'شحنة في الكشف مش عندنا',
  in_transit: 'لسه مع شركة الشحن',
  returned_ok: 'مرتجع ومسوّى',
  duplicate: 'سطر مكرر في الكشف',
  missing_in_statement: 'شحنة مش في الكشف',
};

const CLAIMABLE = new Set(['short', 'not_collected', 'returned_with_cash', 'missing_in_statement']);

function round2(n) { return Math.round((Number(n) + Number.EPSILON) * 100) / 100; }

function daysBetween(iso) {
  if (!iso) return null;
  const then = new Date(iso).getTime();
  if (isNaN(then)) return null;
  return Math.floor((Date.now() - then) / 86400000);
}

function reconcile({ userId, statementId, courier, lines, orders, settings }) {
  const s = settings || {};
  const byOrder = new Map();
  const byTracking = new Map();
  for (const o of orders) {
    const k = cleanRef(o.orderNo);
    if (k) byOrder.set(k, o);
    const t = cleanTracking(o.tracking);
    if (t) byTracking.set(t, o);
  }
  const seen = new Map();
  const out = [];
  for (const line of lines) {
    let order = null;
    if (line.orderKey && byOrder.has(line.orderKey)) order = byOrder.get(line.orderKey);
    else if (line.trackingKey && byTracking.has(line.trackingKey)) order = byTracking.get(line.trackingKey);

    const key = line.trackingKey || line.orderKey;
    const dup = key && seen.has(key);
    if (key) seen.set(key, true);

    const expected = order ? round2(order.total) : null;
    const net = line.net === null ? null : round2(line.net);
    const diff = expected !== null && line.collected !== null ? round2(expected - line.collected) : null;
    const deliveredAt = line.deliveredAt || (order && order.deliveredAt) || null;
    const daysLate = daysBetween(deliveredAt);

    let issue = 'paid_ok';
    if (dup) issue = 'duplicate';
    else if (!order) issue = 'unknown_order';
    else if (line.state === 'returned' || line.state === 'pickup') {
      issue = net !== null && net > 0.5 ? 'returned_with_cash' : 'returned_ok';
    } else if (line.state === 'in_transit' || line.state === 'unknown') {
      issue = 'in_transit';
    } else {
      const collected = line.collected;
      if (collected === null || collected <= 0) issue = 'not_collected';
      else if (diff !== null && diff > 1) issue = 'short';
      else if (diff !== null && diff < -1) issue = 'over';
      else issue = 'paid_ok';
    }

    let amount = 0;
    if (issue === 'short') amount = diff;
    else if (issue === 'not_collected') amount = expected || 0;
    else if (issue === 'returned_with_cash') amount = net || line.collected || 0;
    else if (issue === 'duplicate') amount = net || 0;

    const agreedShip = Number(s.agreedShippingFee || 0);
    const feeHigh = agreedShip > 0 && line.shipFee > agreedShip + 0.5 && line.state !== 'returned' && line.state !== 'pickup';
    const feeDelta = feeHigh ? round2(line.shipFee - agreedShip) : 0;

    out.push({
      userId,
      statementId,
      courier,
      orderNo: order ? order.orderNo : (line.orderRef || ''),
      tracking: line.tracking,
      customer: (order && order.customer) || line.customer || '',
      phone: (order && order.phone) || line.phone || '',
      expected,
      collected: line.collected,
      fees: line.fees,
      net,
      diff,
      issue,
      issueLabel: ISSUE_LABELS[issue],
      claimable: CLAIMABLE.has(issue),
      amount: round2(amount || 0),
      feeHigh,
      feeDelta,
      state: line.state,
      stateRaw: line.stateRaw,
      deliveredAt,
      daysLate,
      late: daysLate !== null && daysLate > Number(s.lateDays || 7) && ['short', 'not_collected', 'returned_with_cash'].includes(issue),
      rowNo: line.rowNo,
    });
  }
  return out;
}

// Orders that should be on a statement but are not on any of them.
function missingInStatement({ userId, orders, matches, settings }) {
  const seenOrders = new Set(matches.map((m) => cleanRef(m.orderNo)));
  const out = [];
  for (const o of orders) {
    const key = cleanRef(o.orderNo);
    if (!key || seenOrders.has(key)) continue;
    if (o.paymentMethod !== 'COD') continue;
    const status = String(o.status || '').toLowerCase();
    if (!['delivered', 'shipped', 'out_for_delivery'].includes(status)) continue;
    const age = daysBetween(o.deliveredAt || o.shippedAt || o.createdAt);
    out.push({
      userId,
      statementId: null,
      courier: o.courier || '—',
      orderNo: o.orderNo,
      tracking: o.tracking || '',
      customer: o.customer || '',
      phone: o.phone || '',
      expected: round2(o.total),
      collected: null,
      fees: 0,
      net: 0,
      diff: round2(o.total),
      issue: 'missing_in_statement',
      issueLabel: ISSUE_LABELS.missing_in_statement,
      claimable: true,
      amount: round2(o.total),
      feeHigh: false,
      feeDelta: 0,
      state: status,
      stateRaw: o.status,
      deliveredAt: o.deliveredAt || o.shippedAt || null,
      daysLate: age,
      late: age !== null && age > Number((settings && settings.lateDays) || 7),
      rowNo: null,
    });
  }
  return out;
}

function summarize(matches) {
  const t = {
    count: matches.length,
    expected: 0,
    collected: 0,
    net: 0,
    diffTotal: 0,
    claimable: 0,
    byIssue: {},
    byCourier: {},
  };
  for (const m of matches) {
    t.expected += m.expected || 0;
    t.collected += m.collected || 0;
    t.net += m.net || 0;
    if (m.claimable) { t.diffTotal += m.amount || 0; t.claimable += 1; }
    t.byIssue[m.issue] = (t.byIssue[m.issue] || 0) + 1;
    if (!t.byCourier[m.courier]) t.byCourier[m.courier] = { count: 0, claim: 0, issues: 0 };
    t.byCourier[m.courier].count += 1;
    t.byCourier[m.courier].claim += m.amount || 0;
    if (m.claimable) t.byCourier[m.courier].issues += 1;
  }
  t.expected = round2(t.expected);
  t.collected = round2(t.collected);
  t.net = round2(t.net);
  t.diffTotal = round2(t.diffTotal);
  Object.values(t.byCourier).forEach((c) => { c.claim = round2(c.claim); });
  return t;
}

module.exports = { reconcile, missingInStatement, summarize, ISSUE_LABELS, CLAIMABLE, round2, daysBetween };
