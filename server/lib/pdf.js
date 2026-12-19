// Claim PDF: Arabic text is drawn with Skia (proper shaping) and the pages are embedded in a PDF.
const path = require('path');
const fs = require('fs');
const PDFDocument = require('pdfkit');
const { createCanvas, GlobalFonts } = require('@napi-rs/canvas');

const FONT_DIR = path.join(__dirname, '..', 'fonts');
GlobalFonts.registerFromPath(path.join(FONT_DIR, 'Amiri-Regular.ttf'), 'ClaimRegular');
GlobalFonts.registerFromPath(path.join(FONT_DIR, 'Amiri-Bold.ttf'), 'ClaimBold');

const W = 1240;
const H = 1754;
const MARGIN = 80;
const RIGHT = W - MARGIN;

const COLUMNS = [
  { key: 'orderNo', label: 'رقم الأوردر', w: 110 },
  { key: 'tracking', label: 'رقم التتبع', w: 150 },
  { key: 'customer', label: 'العميل', w: 130 },
  { key: 'expected', label: 'المفروض', w: 95 },
  { key: 'collected', label: 'المتحصل', w: 95 },
  { key: 'amount', label: 'المطالبة', w: 105 },
  { key: 'reason', label: 'السبب', w: 260 },
];

function money(n) {
  if (n === null || n === undefined) return '—';
  return Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fitText(ctx, text, maxWidth) {
  let t = String(text || '');
  if (ctx.measureText(t).width <= maxWidth) return t;
  while (t.length > 1 && ctx.measureText(t + '…').width > maxWidth) t = t.slice(0, -1);
  return t + '…';
}

function newPage() {
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);
  ctx.direction = 'rtl';
  ctx.textBaseline = 'alphabetic';
  return { canvas, ctx };
}

function drawHeader(ctx, meta) {
  ctx.fillStyle = '#0f766e';
  ctx.fillRect(0, 0, W, 12);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#0f172a';
  ctx.font = '38px ClaimBold';
  ctx.fillText('مطالبة تحصيل الدفع عند الاستلام', RIGHT, 110);
  ctx.font = '24px ClaimRegular';
  ctx.fillStyle = '#475569';
  ctx.fillText(`المتجر: ${meta.storeName}`, RIGHT, 160);
  ctx.fillText(`شركة الشحن: ${meta.courier}`, RIGHT, 198);
  ctx.textAlign = 'left';
  ctx.fillText(`تاريخ الإصدار: ${meta.date}`, MARGIN, 160);
  ctx.fillText(`المرجع: ${meta.ref}`, MARGIN, 198);
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(MARGIN, 225, W - MARGIN * 2, 2);
}

function drawSummary(ctx, meta, y) {
  ctx.fillStyle = '#f0fdfa';
  ctx.fillRect(MARGIN, y, W - MARGIN * 2, 130);
  ctx.strokeStyle = '#99f6e4';
  ctx.lineWidth = 2;
  ctx.strokeRect(MARGIN, y, W - MARGIN * 2, 130);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#0f766e';
  ctx.font = '26px ClaimBold';
  ctx.fillText(`إجمالي المطالبة: ${money(meta.total)} ج.م`, RIGHT - 30, y + 55);
  ctx.font = '22px ClaimRegular';
  ctx.fillStyle = '#134e4a';
  ctx.fillText(`عدد الشحنات: ${meta.count}`, RIGHT - 30, y + 100);
  ctx.textAlign = 'left';
  ctx.fillText(`كشوف المطابقة: ${meta.period}`, MARGIN + 30, y + 55);
  ctx.fillText(`شحنات اتسلّمت ومتحصّلتش: ${meta.notCollected}`, MARGIN + 30, y + 100);
  return y + 170;
}

function drawTableHead(ctx, y) {
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(MARGIN, y, W - MARGIN * 2, 52);
  ctx.fillStyle = '#ffffff';
  ctx.font = '20px ClaimBold';
  ctx.textAlign = 'right';
  let x = RIGHT - 16;
  for (const c of COLUMNS) {
    ctx.fillText(c.label, x, y + 34);
    x -= c.w;
  }
  return y + 52;
}

function drawRow(ctx, row, y, index) {
  const h = 54;
  if (index % 2 === 0) {
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(MARGIN, y, W - MARGIN * 2, h);
  }
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(MARGIN, y + h);
  ctx.lineTo(W - MARGIN, y + h);
  ctx.stroke();

  ctx.font = '18px ClaimRegular';
  ctx.textAlign = 'right';
  let x = RIGHT - 16;
  const values = {
    orderNo: row.orderNo,
    tracking: row.tracking,
    customer: row.customer,
    expected: money(row.expected),
    collected: money(row.collected),
    amount: money(row.amount),
    reason: row.reason,
  };
  for (const c of COLUMNS) {
    if (c.key === 'amount') {
      ctx.fillStyle = '#b91c1c';
      ctx.font = '19px ClaimBold';
    } else {
      ctx.fillStyle = '#0f172a';
      ctx.font = '18px ClaimRegular';
    }
    ctx.fillText(fitText(ctx, values[c.key], c.w - 20), x, y + 36);
    x -= c.w;
  }
  return y + h;
}

function drawFooter(ctx, page, pages, meta) {
  ctx.fillStyle = '#94a3b8';
  ctx.font = '16px ClaimRegular';
  ctx.textAlign = 'right';
  ctx.fillText(`تم إنشاؤه بواسطة مطابق — ${meta.date}`, RIGHT, H - 60);
  ctx.textAlign = 'left';
  ctx.fillText(`صفحة ${page} من ${pages}`, MARGIN, H - 60);
}

function drawNotes(ctx, y, meta) {
  ctx.textAlign = 'right';
  ctx.fillStyle = '#0f172a';
  ctx.font = '24px ClaimBold';
  ctx.fillText('ملاحظات وإقرار', RIGHT, y);
  ctx.font = '19px ClaimRegular';
  ctx.fillStyle = '#334155';
  const lines = [
    '1) المبالغ محسوبة من كشف شركة الشحن ومن تصدير الأوردرات المرفوع للمنصة.',
    '2) الشحنات اللي لسه مع شركة الشحن مش داخلة في المطالبة، وبتتسوّى في الكشف الجاي.',
    '3) في حالة وجود اعتراض، برجاء الرد على المطالبة خلال ٧ أيام من تاريخ الإصدار.',
  ];
  lines.forEach((l, i) => ctx.fillText(l, RIGHT, y + 45 + i * 34));
  ctx.strokeStyle = '#cbd5e1';
  ctx.beginPath();
  ctx.moveTo(RIGHT, y + 200);
  ctx.lineTo(RIGHT - 320, y + 200);
  ctx.stroke();
  ctx.fillStyle = '#64748b';
  ctx.font = '18px ClaimRegular';
  ctx.fillText('توقيع المتجر', RIGHT, y + 232);
  return y + 260;
}

function buildClaimPdf(meta, rows) {
  const pages = [];
  let page = newPage();
  let { ctx } = page;
  drawHeader(ctx, meta);
  let y = drawSummary(ctx, meta, 260);
  y = drawTableHead(ctx, y);
  const bottom = H - 200;
  rows.forEach((row, i) => {
    if (y + 54 > bottom) {
      pages.push(page);
      page = newPage();
      ctx = page.ctx;
      y = 100;
      ctx.textAlign = 'right';
      ctx.font = '20px ClaimBold';
      ctx.fillStyle = '#0f172a';
      ctx.fillText(`مطالبة ${meta.courier} — تابع`, RIGHT, 70);
      y = drawTableHead(ctx, 100);
    }
    y = drawRow(ctx, row, y, i);
  });
  if (y + 330 > bottom) {
    pages.push(page);
    page = newPage();
    ctx = page.ctx;
    drawNotes(ctx, 110, meta);
  } else {
    drawNotes(ctx, y + 40, meta);
  }
  pages.push(page);
  pages.forEach((p, i) => drawFooter(p.ctx, i + 1, pages.length, meta));

  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({ size: 'A4', margin: 0, autoFirstPage: false });
      const chunks = [];
      doc.on('data', (c) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);
      for (const p of pages) {
        doc.addPage({ size: 'A4', margin: 0 });
        doc.image(p.canvas.toBuffer('image/png'), 0, 0, { width: 595.28, height: 841.89 });
      }
      doc.end();
    } catch (e) {
      reject(e);
    }
  });
}

module.exports = { buildClaimPdf };
