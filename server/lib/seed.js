// Demo data: a clothing store, three courier statements, deliberate discrepancies.
const db = require('../db');
const { applyMapping, presetMapping } = require('./mapping');
const { applyOrderMapping, detectOrderMapping } = require('./orderMap');
const { reconcile, round2 } = require('./match');

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const NAMES = ['أحمد سامي', 'منى عبد الرحمن', 'محمد فتحي', 'سارة إبراهيم', 'كريم مصطفى', 'ياسمين حسن', 'عمرو خالد', 'دعاء سيد', 'مصطفى كامل', 'هبة الله رمضان', 'أيمن صابر', 'نور الهدى', 'حسام الدين', 'شيماء علي', 'طارق عبد الله', 'إيمان فؤاد', 'خالد الشريف', 'رنا محمود', 'عبد الرحمن جمال', 'سلمى وليد', 'مروان عادل', 'فاطمة الزهراء', 'زياد هشام', 'مي السيد', 'باسم رمضان', 'دينا طارق', 'يوسف عماد', 'أميرة سعد', 'صلاح الدين', 'ندى أشرف'];
const CITIES = ['القاهرة', 'الجيزة', 'الإسكندرية', 'المنصورة', 'طنطا', 'الزقازيق', 'أسيوط', 'بورسعيد', 'المحلة الكبرى', 'الفيوم', 'المنيا', 'الإسماعيلية'];
const COURIERS = { Bosta: 'بوسطة', Aramex: 'أرامكس', Mylerz: 'مايلرز' };

function pad(n) { return String(n).padStart(2, '0'); }
function dmy(d) { return `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`; }
function ymd(d) { return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; }
function dmyDash(d) { return `${pad(d.getUTCDate())}-${pad(d.getUTCMonth() + 1)}-${d.getUTCFullYear()}`; }
function daysAgo(n) { return new Date(Date.now() - n * 86400000); }

function buildDemo() {
  const r = mulberry32(20261219);
  const orders = [];
  for (let i = 0; i < 84; i++) {
    const orderNo = String(1001 + i);
    const courier = i < 40 ? 'Bosta' : i < 66 ? 'Aramex' : 'Mylerz';
    const total = 250 + Math.floor(r() * 34) * 50;
    const createdDays = 12 + Math.floor(r() * 40);
    const created = daysAgo(createdDays);
    const roll = r();
    let status = roll < 0.68 ? 'delivered' : roll < 0.84 ? 'returned' : roll < 0.95 ? 'shipped' : 'delivered';
    let state = status === 'delivered' ? 'delivered' : status === 'returned' ? 'returned' : 'in_transit';
    const tracking = courier === 'Bosta' ? '7' + String(400000000 + Math.floor(r() * 99999999)) : courier === 'Aramex' ? 'ARX' + String(300000000 + Math.floor(r() * 99999999)) : 'MY' + String(80000000 + Math.floor(r() * 9999999));
    orders.push({
      orderNo, courier, total, created, tracking,
      customer: NAMES[i % NAMES.length],
      phone: '010' + String(10000000 + Math.floor(r() * 89999999)),
      city: CITIES[Math.floor(r() * CITIES.length)],
      status, state,
      paymentMethod: i % 13 === 0 ? 'Paid' : 'COD',
      shipFee: 60,
      codFee: round2(total * 0.01),
      returnFee: 30,
      deliveredDaysAgo: Math.max(1, createdDays - 3),
    });
  }
  const byNo = {};
  orders.forEach((o) => { byNo[o.orderNo] = o; });

  const specials = {
    1007: { collectedDelta: -90 },
    1033: { duplicate: true },
    1038: { deliveredDaysAgo: 21, collected: 0 },
    1044: { state: 'returned', collected: 300 },
    1055: { collectedDelta: -30 },
    1060: { missing: true },
    1072: { collected: 0 },
    1078: { shipFee: 90 },
  };
  for (const [no, sp] of Object.entries(specials)) {
    const o = byNo[no];
    if (!o) continue;
    if (sp.state) { o.state = sp.state; o.status = sp.state === 'returned' ? 'returned' : o.status; }
    if (sp.deliveredDaysAgo) o.deliveredDaysAgo = sp.deliveredDaysAgo;
    if (sp.shipFee) o.shipFee = sp.shipFee;
    if (sp.collected !== undefined) { o.collected = sp.collected; if (o.state !== 'returned') { o.status = 'delivered'; o.state = 'delivered'; } }
    if (sp.collectedDelta) o.collectedDelta = sp.collectedDelta;
    if (sp.missing) { o.missing = true; o.status = 'delivered'; o.state = 'delivered'; }
    if (sp.duplicate) { o.duplicate = true; o.status = 'delivered'; o.state = 'delivered'; }
  }
  const extra = { tracking: 'MY99000001', orderRef: '9999', total: 500, state: 'delivered', customer: 'عميل غير معروف', date: daysAgo(6), shipFee: 60 };

  const ordersHeaders = ['Name', 'Email', 'Financial Status', 'Created at', 'Total', 'Payment Method', 'Shipping Name', 'Shipping Phone', 'Shipping City', 'Tracking Number', 'Fulfillment Status', 'Carrier'];
  const ordersRows = orders.map((o) => [
    '#' + o.orderNo,
    `customer${o.orderNo}@example.com`,
    o.paymentMethod === 'COD' ? 'pending' : 'paid',
    ymd(o.created),
    `${o.total}.00 EGP`,
    o.paymentMethod === 'COD' ? 'Cash on Delivery (COD)' : 'Credit Card',
    o.customer,
    o.phone,
    o.city,
    o.tracking,
    o.status === 'shipped' ? 'in_transit' : o.status === 'delivered' ? 'fulfilled' : o.status,
    COURIERS[o.courier],
  ]);

  const lineFor = (o) => {
    const deliveredAt = o.state === 'in_transit' ? null : daysAgo(o.deliveredDaysAgo || 3);
    let collected = o.state === 'delivered' ? o.total : 0;
    if (o.collected !== undefined) collected = o.collected;
    if (o.collectedDelta) collected = o.total + o.collectedDelta;
    return { deliveredAt, collected, shipFee: o.shipFee, codFee: o.state === 'delivered' ? o.codFee : 0, returnFee: o.state === 'returned' ? o.returnFee : 0 };
  };

  const bostaHeaders = ['Tracking Number', 'Business Reference', 'Type', 'Delivery State', 'Collected Amount', 'Shipping Fees', 'COD Fees', 'Return Fees', 'Delivered At'];
  const bostaRows = [];
  for (const o of orders.filter((x) => x.courier === 'Bosta')) {
    if (o.missing) continue;
    const l = lineFor(o);
    const stateLabel = o.state === 'delivered' ? 'Delivered' : o.state === 'returned' ? 'Returned to business' : 'Out for delivery';
    bostaRows.push([o.tracking, o.orderNo, 'Send', stateLabel, l.collected.toFixed(2), l.shipFee.toFixed(2), l.codFee.toFixed(2), l.returnFee.toFixed(2), l.deliveredAt ? dmy(l.deliveredAt) : '']);
    if (o.duplicate) {
      bostaRows.push([o.tracking, o.orderNo, 'Send', 'Delivered', '0.00', '0.00', '0.00', '0.00', dmy(l.deliveredAt || daysAgo(5))]);
    }
  }

  const aramexHeaders = ['AWB', 'Reference', 'Customer Name', 'Delivery Status', 'Amount Collected', 'Fees', 'Delivery Date'];
  const aramexRows = [];
  for (const o of orders.filter((x) => x.courier === 'Aramex')) {
    if (o.missing) continue;
    const l = lineFor(o);
    const stateLabel = o.state === 'delivered' ? 'Delivered' : o.state === 'returned' ? 'Returned' : 'In Transit';
    aramexRows.push([o.tracking, o.orderNo, o.customer, stateLabel, l.collected.toFixed(2), (l.shipFee + l.codFee).toFixed(2), l.deliveredAt ? ymd(l.deliveredAt) : '']);
  }

  const mylerzHeaders = ['Tracking', 'Order Number', 'COD Amount', 'Shipping Cost', 'Status', 'Payout Date'];
  const mylerzRows = [];
  for (const o of orders.filter((x) => x.courier === 'Mylerz')) {
    if (o.missing) continue;
    const l = lineFor(o);
    const stateLabel = o.state === 'delivered' ? 'تم التسليم' : o.state === 'returned' ? 'مرتجع' : 'قيد التوصيل';
    mylerzRows.push([o.tracking, o.orderNo, l.collected.toFixed(2), l.shipFee.toFixed(2), stateLabel, l.deliveredAt ? dmyDash(l.deliveredAt) : '']);
  }
  mylerzRows.push([extra.tracking, extra.orderRef, extra.total.toFixed(2), extra.shipFee.toFixed(2), 'تم التسليم', dmyDash(extra.date)]);

  return {
    orders: { headers: ordersHeaders, rows: ordersRows },
    statements: [
      { courierKey: 'bosta', courier: 'بوسطة', label: 'كشف بوسطة — الأسبوع الأول من ديسمبر', fileName: 'bosta-statement-december.csv', headers: bostaHeaders, rows: bostaRows },
      { courierKey: 'aramex', courier: 'أرامكس', label: 'كشف أرامكس — ديسمبر', fileName: 'aramex-statement-december.csv', headers: aramexHeaders, rows: aramexRows },
      { courierKey: 'mylerz', courier: 'مايلرز', label: 'كشف مايلرز — ديسمبر', fileName: 'mylerz-statement-december.csv', headers: mylerzHeaders, rows: mylerzRows },
    ],
  };
}

function toObjects(headers, rows) {
  return rows.map((r) => {
    const o = {};
    headers.forEach((h, i) => { o[h] = r[i] === undefined ? '' : String(r[i]); });
    return o;
  });
}

function toCsv(headers, rows) {
  const esc = (v) => {
    const s = String(v === undefined || v === null ? '' : v);
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  return '\uFEFF' + [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');
}

async function seedUser(userId, settings) {
  await db.clearUserData(userId);
  const demo = buildDemo();
  const orderObjects = toObjects(demo.orders.headers, demo.orders.rows);
  const orders = applyOrderMapping(orderObjects, detectOrderMapping(demo.orders.headers)).map((o, i) => {
    const src = demo.orders.rows[i];
    return { ...o, city: src ? src[8] : '', userId };
  });
  const orderDocs = await db.insertMany('orders', orders);

  let matchCount = 0;
  for (const st of demo.statements) {
    const rows = toObjects(st.headers, st.rows);
    const mapping = presetMapping(st.courierKey, st.headers);
    const lines = applyMapping(rows, mapping);
    const statement = await db.insert('statements', {
      userId,
      courier: st.courier,
      courierKey: st.courierKey,
      label: st.label,
      fileName: st.fileName,
      uploadedAt: new Date().toISOString(),
      mapping,
      rowCount: lines.length,
      demo: true,
    });
    await db.insertMany('lines', lines.map((l) => ({ ...l, userId, statementId: statement._id })));
    const matches = reconcile({ userId, statementId: statement._id, courier: st.courier, lines, orders: orderDocs, settings });
    await db.insertMany('matches', matches);
    matchCount += matches.length;
  }
  return { orders: orderDocs.length, statements: demo.statements.length, matches: matchCount };
}

function demoFiles() {
  const demo = buildDemo();
  return {
    'store-orders.csv': toCsv(demo.orders.headers, demo.orders.rows),
    'bosta-statement.csv': toCsv(demo.statements[0].headers, demo.statements[0].rows),
    'aramex-statement.csv': toCsv(demo.statements[1].headers, demo.statements[1].rows),
    'mylerz-statement.csv': toCsv(demo.statements[2].headers, demo.statements[2].rows),
  };
}

module.exports = { seedUser, demoFiles, buildDemo, toCsv };
