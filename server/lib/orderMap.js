// Mapping for the store's own order export (Shopify / WooCommerce / Salla / generic).
const { toNum, toDate } = require('./parse');

const ORDER_FIELDS = ['orderNo', 'total', 'customer', 'phone', 'status', 'paymentMethod', 'tracking', 'createdAt', 'deliveredAt', 'courier', 'city'];

const ORDER_LABELS = {
  orderNo: 'رقم الأوردر',
  total: 'إجمالي الأوردر',
  customer: 'اسم العميل',
  phone: 'الموبايل',
  status: 'حالة الأوردر',
  paymentMethod: 'طريقة الدفع',
  tracking: 'رقم التتبع',
  createdAt: 'تاريخ الأوردر',
  deliveredAt: 'تاريخ التسليم',
  courier: 'شركة الشحن',
  city: 'المدينة',
};

const ORDER_SYNONYMS = {
  orderNo: ['name', 'order name', 'order number', 'order no', 'order id', 'number', 'id', 'reference', 'رقم الأوردر', 'رقم الاوردر', 'رقم الطلب', 'كود الطلب', 'الطلب', 'رقم الفاتورة'],
  total: ['total', 'order total', 'grand total', 'amount', 'total price', 'price', 'الإجمالي', 'إجمالي الطلب', 'المبلغ', 'القيمة', 'السعر'],
  customer: ['customer', 'customer name', 'shipping name', 'shipping address name', 'billing name', 'full name', 'اسم العميل', 'اسم المستلم', 'العميل'],
  phone: ['phone', 'shipping phone', 'shipping address phone', 'customer phone', 'mobile', 'telephone', 'الهاتف', 'رقم الموبايل', 'تليفون', 'الموبايل'],
  status: ['financial status', 'fulfillment status', 'status', 'order status', 'state', 'حالة الطلب', 'حالة الدفع', 'الحالة'],
  paymentMethod: ['payment method', 'payment', 'gateway', 'payment gateway', 'طريقة الدفع', 'وسيلة الدفع', 'الدفع'],
  tracking: ['tracking number', 'tracking', 'awb', 'tracking no', 'رقم التتبع', 'رقم الشحنة', 'البوليصة'],
  createdAt: ['created at', 'order date', 'date', 'created', 'تاريخ الطلب', 'تاريخ الإنشاء', 'التاريخ'],
  deliveredAt: ['delivered at', 'delivery date', 'delivered', 'تاريخ التسليم', 'تاريخ التوصيل'],
  courier: ['carrier', 'shipping company', 'courier', 'shipping method', 'شركة الشحن', 'الناقل', 'طريقة الشحن'],
  city: ['shipping city', 'shipping address city', 'city', 'governorate', 'المدينة', 'المحافظة'],
};

function normHeader(h) { return String(h || '').toLowerCase().replace(/[_\-.]+/g, ' ').replace(/\s+/g, ' ').trim(); }

function detectOrderMapping(headers) {
  const mapping = {};
  const used = new Set();
  for (const field of ORDER_FIELDS) {
    let best = null, bestScore = 0;
    for (const h of headers) {
      if (used.has(h)) continue;
      const nh = normHeader(h);
      let sc = 0;
      if (field === 'status' && nh === 'fulfillment status') sc = 110;
      for (const syn of ORDER_SYNONYMS[field]) {
        const s = normHeader(syn);
        if (nh === s) sc = Math.max(sc, 100);
        else if (nh.includes(s) || s.includes(nh)) sc = Math.max(sc, 70);
      }
      if (sc > bestScore) { bestScore = sc; best = h; }
    }
    if (best && bestScore >= 60) { mapping[field] = best; used.add(best); }
  }
  return mapping;
}

function normStatus(v) {
  const s = String(v || '').trim().toLowerCase();
  if (/deliver|fulfil|تم التسليم|تم التوصيل|مسلم|complete/.test(s)) return 'delivered';
  if (/return|مرتجع|ارتجاع|refus|رفض/.test(s)) return 'returned';
  if (/ship|out for|transit|شحن|قيد التوصيل|في الطريق/.test(s)) return 'shipped';
  if (/cancel|ملغي|ملغى/.test(s)) return 'cancelled';
  return 'pending';
}

function isCod(v) {
  const s = String(v || '').toLowerCase();
  if (!s.trim()) return true;
  return /cod|cash|عند الاستلام|الاستلام|دفع عند/.test(s);
}

function applyOrderMapping(rows, mapping) {
  return rows.map((row) => {
    const get = (f) => (mapping[f] ? row[mapping[f]] : undefined);
    const rawNo = String(get('orderNo') || '').trim();
    return {
      orderNo: rawNo.replace(/^#+/, '').trim(),
      total: toNum(get('total')) || 0,
      customer: String(get('customer') || '').trim(),
      phone: String(get('phone') || '').trim(),
      status: normStatus(get('status')),
      paymentMethod: isCod(get('paymentMethod')) ? 'COD' : 'Paid',
      tracking: String(get('tracking') || '').trim(),
      createdAt: toDate(get('createdAt')),
      deliveredAt: toDate(get('deliveredAt')),
      courier: String(get('courier') || '').trim(),
      city: String(get('city') || '').trim(),
    };
  }).filter((o) => o.orderNo);
}

module.exports = { ORDER_FIELDS, ORDER_LABELS, detectOrderMapping, applyOrderMapping };
