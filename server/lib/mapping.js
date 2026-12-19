// Column mapping: presets for known couriers, synonym auto-detection, manual override.
const { toNum, toDate, normState } = require('./parse');

const FIELDS = ['tracking', 'orderRef', 'state', 'collected', 'net', 'shipFee', 'codFee', 'returnFee', 'otherFee', 'deliveredAt', 'customer', 'phone'];

const LABELS = {
  tracking: 'رقم التتبع / البوليصة',
  orderRef: 'مرجع الأوردر عند التاجر',
  state: 'حالة الشحنة',
  collected: 'المبلغ المحصل (COD)',
  net: 'المبلغ الصافي المحول',
  shipFee: 'رسوم الشحن',
  codFee: 'رسوم التحصيل',
  returnFee: 'رسوم المرتجع',
  otherFee: 'رسوم أخرى / خصومات',
  deliveredAt: 'تاريخ التسليم',
  customer: 'اسم العميل',
  phone: 'رقم الموبايل',
};

const SYNONYMS = {
  tracking: ['tracking number', 'tracking no', 'tracking', 'awb', 'waybill', 'way bill', 'airway bill', 'barcode', 'shipment number', 'shipment id', 'رقم التتبع', 'رقم الشحنة', 'البوليصة', 'رقم البوليصة', 'باركود', 'رقم الباركود'],
  orderRef: ['business reference', 'reference', 'ref', 'order number', 'order no', 'order id', 'order reference', 'merchant reference', 'merchant order', 'invoice number', 'رقم الأوردر', 'رقم الاوردر', 'رقم الطلب', 'مرجع الطلب', 'كود الطلب', 'رقم الفاتورة', 'المرجع'],
  state: ['delivery state', 'delivery status', 'status', 'state', 'shipment state', 'order status', 'حالة الشحنة', 'الحالة', 'حالة التسليم', 'حالة الطلب', 'الوضع'],
  collected: ['collected amount', 'amount collected', 'cash collected', 'cod amount', 'cod', 'collect amount', 'collected', 'المبلغ المحصل', 'المبلغ المحصل عليه', 'مبلغ التحصيل', 'الدفعة عند الاستلام', 'مبلغ الدفع عند الاستلام', 'المحصل'],
  net: ['net amount', 'net', 'payout', 'amount transferred', 'transferred amount', 'remitted', 'net remitted', 'الصافي', 'المبلغ الصافي', 'صافي التحويل', 'المبلغ المحول', 'المحول'],
  shipFee: ['shipping fees', 'shipping fee', 'shipping cost', 'delivery fees', 'delivery fee', 'freight', 'رسوم الشحن', 'مصاريف الشحن', 'تكلفة الشحن', 'سعر الشحن', 'الشحن'],
  codFee: ['cod fees', 'cod fee', 'cod commission', 'collection fee', 'عمولة التحصيل', 'رسوم التحصيل', 'عمولة الدفع عند الاستلام', 'رسوم الدفع عند الاستلام'],
  returnFee: ['return fees', 'return fee', 'return charges', 'return cost', 'رسوم المرتجع', 'مصاريف المرتجع', 'رسوم الإرجاع', 'مصاريف الارجاع'],
  otherFee: ['other fees', 'other fee', 'deductions', 'adjustments', 'خصومات', 'رسوم أخرى', 'استقطاعات'],
  deliveredAt: ['delivered at', 'delivery date', 'delivery time', 'delivered date', 'collection date', 'payout date', 'تاريخ التسليم', 'تاريخ التوصيل', 'تاريخ التحصيل', 'تاريخ التحويل'],
  customer: ['customer name', 'receiver name', 'consignee', 'customer', 'client name', 'اسم العميل', 'اسم المستلم', 'العميل'],
  phone: ['phone', 'mobile', 'receiver phone', 'customer phone', 'mobile number', 'الهاتف', 'رقم الموبايل', 'رقم الهاتف', 'الموبايل', 'تليفون'],
};

const PRESETS = {
  bosta: { label: 'بوسطة', mapping: { tracking: 'Tracking Number', orderRef: 'Business Reference', state: 'Delivery State', collected: 'Collected Amount', shipFee: 'Shipping Fees', codFee: 'COD Fees', returnFee: 'Return Fees', deliveredAt: 'Delivered At' } },
  aramex: { label: 'أرامكس', mapping: { tracking: 'AWB', orderRef: 'Reference', state: 'Delivery Status', collected: 'Amount Collected', otherFee: 'Fees', deliveredAt: 'Delivery Date', customer: 'Customer Name' } },
  mylerz: { label: 'مايلرز', mapping: { tracking: 'Tracking', orderRef: 'Order Number', collected: 'COD Amount', shipFee: 'Shipping Cost', state: 'Status', deliveredAt: 'Payout Date' } },
  shipblu: { label: 'شيب بلو', mapping: { tracking: 'Tracking Number', orderRef: 'Merchant Order ID', collected: 'COD Collected', shipFee: 'Shipping Fees', state: 'Status', deliveredAt: 'Delivery Date' } },
  jt: { label: 'J&T', mapping: { tracking: 'Waybill No', orderRef: 'Order No', collected: 'COD Amount', shipFee: 'Freight', state: 'Status', deliveredAt: 'Sign Time' } },
};

function normHeader(h) {
  return String(h || '').toLowerCase().replace(/[_\-.]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function scoreHeader(header, field) {
  const h = normHeader(header);
  if (!h) return 0;
  let best = 0;
  for (const syn of SYNONYMS[field]) {
    const s = normHeader(syn);
    if (h === s) best = Math.max(best, 100);
    else if (h.includes(s) || s.includes(h)) best = Math.max(best, 70);
    else {
      const words = s.split(' ').filter((w) => w.length > 2);
      const hit = words.filter((w) => h.includes(w)).length;
      if (words.length && hit === words.length) best = Math.max(best, 50);
    }
  }
  return best;
}

function detectCourier(headers) {
  const hs = headers.map(normHeader);
  const has = (name) => hs.includes(normHeader(name));
  if (has('Business Reference') || has('Delivery State')) return 'bosta';
  if (has('AWB') || has('Amount Collected')) return 'aramex';
  if (has('COD Amount') || has('Payout Date')) return 'mylerz';
  if (has('Merchant Order ID') || has('COD Collected')) return 'shipblu';
  return 'generic';
}

function detectMapping(headers, reserved) {
  const mapping = {};
  const used = new Set(reserved || []);
  for (const field of FIELDS) {
    let best = null, bestScore = 0;
    for (const h of headers) {
      if (used.has(h)) continue;
      const sc = scoreHeader(h, field);
      if (sc > bestScore) { bestScore = sc; best = h; }
    }
    if (best && bestScore >= 50) { mapping[field] = best; used.add(best); }
  }
  return mapping;
}

function presetMapping(courier, headers) {
  const preset = PRESETS[courier];
  if (!preset) return detectMapping(headers);
  const byNorm = {};
  headers.forEach((h) => { byNorm[normHeader(h)] = h; });
  const mapping = {};
  for (const [field, header] of Object.entries(preset.mapping)) {
    const actual = byNorm[normHeader(header)];
    if (actual) mapping[field] = actual;
  }
  const auto = detectMapping(headers, Object.values(mapping));
  for (const field of FIELDS) {
    if (!mapping[field] && auto[field]) mapping[field] = auto[field];
  }
  return mapping;
}

function cleanRef(v) {
  return String(v || '').trim().replace(/^#+/, '').replace(/\s+/g, '').replace(/\.0+$/, '').toLowerCase();
}

function cleanTracking(v) {
  return String(v || '').replace(/[^0-9a-zA-Z]/g, '').toLowerCase();
}

function applyMapping(rows, mapping) {
  return rows.map((row, i) => {
    const get = (f) => (mapping[f] ? row[mapping[f]] : undefined);
    const shipFee = toNum(get('shipFee')) || 0;
    const codFee = toNum(get('codFee')) || 0;
    const returnFee = toNum(get('returnFee')) || 0;
    const otherFee = toNum(get('otherFee')) || 0;
    const fees = shipFee + codFee + returnFee + otherFee;
    let collected = toNum(get('collected'));
    const net = toNum(get('net'));
    if (collected === null && net !== null) collected = net + fees;
    return {
      rowNo: i + 2,
      tracking: String(get('tracking') || '').trim(),
      trackingKey: cleanTracking(get('tracking')),
      orderRef: String(get('orderRef') || '').trim(),
      orderKey: cleanRef(get('orderRef')),
      stateRaw: String(get('state') || '').trim(),
      state: normState(get('state')),
      collected: collected === null ? null : collected,
      net: net === null ? (collected === null ? null : collected - fees) : net,
      fees,
      shipFee,
      codFee,
      returnFee,
      otherFee,
      deliveredAt: toDate(get('deliveredAt')),
      customer: String(get('customer') || '').trim(),
      phone: String(get('phone') || '').trim(),
    };
  }).filter((l) => l.trackingKey || l.orderKey);
}

module.exports = { FIELDS, LABELS, PRESETS, SYNONYMS, detectMapping, detectCourier, presetMapping, applyMapping, cleanRef, cleanTracking };
