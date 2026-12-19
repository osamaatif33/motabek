// Reading courier statements and store exports: CSV (UTF-8 or Windows-1256) and Excel.
const XLSX = require('xlsx');
const iconv = require('iconv-lite');

const AR_DIGITS = { '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4', '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9', '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4', '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9' };

function decodeCsv(buffer) {
  const utf8 = buffer.toString('utf8');
  if (utf8.includes('\uFFFD')) {
    try { return iconv.decode(buffer, 'win1256'); } catch (e) { return utf8; }
  }
  return utf8;
}

function readTable(buffer, filename) {
  const name = String(filename || '').toLowerCase();
  let wb;
  if (name.endsWith('.csv') || name.endsWith('.txt')) {
    wb = XLSX.read(decodeCsv(buffer), { type: 'string', raw: false, cellDates: false });
  } else {
    wb = XLSX.read(buffer, { type: 'buffer', cellDates: false });
  }
  const ws = wb.Sheets[wb.SheetNames[0]];
  let rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: '' });
  rows = rows.filter((r) => r.some((c) => String(c).trim() !== ''));
  if (!rows.length) return { headers: [], rows: [], headerIdx: 0 };
  let headerIdx = 0;
  for (let i = 0; i < Math.min(rows.length, 12); i++) {
    const filled = rows[i].filter((c) => String(c).trim() !== '').length;
    if (filled >= 3) { headerIdx = i; break; }
  }
  const headers = rows[headerIdx].map((h) => String(h).trim());
  const data = rows.slice(headerIdx + 1).map((r) => {
    const o = {};
    headers.forEach((h, i) => { if (h) o[h] = r[i] === undefined ? '' : String(r[i]).trim(); });
    return o;
  }).filter((o) => Object.values(o).some((v) => v !== ''));
  return { headers: headers.filter(Boolean), rows: data, headerIdx };
}

function toNum(v) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return isFinite(v) ? v : null;
  let s = String(v).trim();
  if (!s) return null;
  s = s.replace(/[٠-٩۰-۹]/g, (d) => AR_DIGITS[d] || d);
  let neg = false;
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
  s = s.replace(/[^\d.,\-]/g, '');
  if (!s) return null;
  if (s.includes(',') && s.includes('.')) s = s.replace(/,/g, '');
  else if (s.includes(',') && /,\d{1,2}$/.test(s)) s = s.replace(',', '.');
  else s = s.replace(/,/g, '');
  const n = parseFloat(s);
  if (!isFinite(n)) return null;
  return neg ? -n : n;
}

function toDate(v) {
  if (!v) return null;
  const s = String(v).trim();
  if (!s) return null;
  if (/^\d{5}$/.test(s)) {
    const serial = parseInt(s, 10);
    if (serial > 20000 && serial < 60000) {
      const ms = Date.UTC(1899, 11, 30) + serial * 86400000;
      return new Date(ms).toISOString();
    }
  }
  let m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (m) return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).toISOString();
  m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
  if (m) {
    let d = +m[1], mo = +m[2];
    if (mo > 12 && d <= 12) { const t = d; d = mo; mo = t; }
    return new Date(Date.UTC(+m[3], mo - 1, d)).toISOString();
  }
  const parsed = Date.parse(s);
  return isNaN(parsed) ? null : new Date(parsed).toISOString();
}

const STATE_MAP = [
  ['partial', ['partially delivered', 'partial', 'تسليم جزئي', 'جزئي']],
  ['pickup', ['customer return pickup', 'return pickup', 'استلام مرتجع', 'استلام مرتجع من العميل']],
  ['returned', ['returned to business', 'returned to sender', 'returned', 'return', 'refused', 'rejected', 'مرتجع', 'مرتجع للتاجر', 'مرتجع للراسل', 'ارتجاع', 'رفض', 'رفض الاستلام', 'مرفوض']],
  ['delivered', ['delivered', 'completed', 'تم التسليم', 'تم التوصيل', 'مسلمة', 'تم التحصيل', 'تسليم']],
  ['in_transit', ['out for delivery', 'in transit', 'with courier', 'pending', 'processing', 'قيد التوصيل', 'جاري التوصيل', 'في الطريق', 'قيد التنفيذ', 'معلقة', 'قيد الشحن']],
];

function normState(v) {
  const s = String(v || '').trim().toLowerCase();
  if (!s) return 'unknown';
  for (const [key, list] of STATE_MAP) {
    if (list.some((t) => s === t || s.includes(t))) return key;
  }
  return 'unknown';
}

module.exports = { readTable, toNum, toDate, normState, decodeCsv };
