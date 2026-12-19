const express = require('express');
const multer = require('multer');
const db = require('../db');
const { readTable } = require('../lib/parse');
const { detectMapping, detectCourier, presetMapping, applyMapping, PRESETS } = require('../lib/mapping');
const { detectOrderMapping, applyOrderMapping } = require('../lib/orderMap');
const { reconcile, summarize } = require('../lib/match');

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 20 * 1024 * 1024 } });

router.get('/couriers', (req, res) => {
  res.json({ couriers: Object.entries(PRESETS).map(([key, p]) => ({ key, label: p.label })) });
});

// Step 1: read the file, show the columns and a suggested mapping.
router.post('/import/preview', upload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'ارفع ملف الأول' });
  const table = readTable(req.file.buffer, req.file.originalname);
  if (!table.headers.length) return res.status(400).json({ error: 'الملف فاضي أو مش مقروء' });
  const kind = req.body.kind === 'orders' ? 'orders' : 'statement';
  const courierKey = kind === 'statement' ? (req.body.courierKey || detectCourier(table.headers)) : null;
  const mapping = kind === 'orders'
    ? detectOrderMapping(table.headers)
    : (courierKey && courierKey !== 'generic' ? presetMapping(courierKey, table.headers) : detectMapping(table.headers));
  res.json({
    kind,
    fileName: req.file.originalname,
    headers: table.headers,
    sample: table.rows.slice(0, 5),
    rowCount: table.rows.length,
    courierKey,
    mapping,
    courierOptions: Object.entries(PRESETS).map(([key, p]) => ({ key, label: p.label })),
  });
});

router.post('/import/orders', upload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'ارفع ملف الأول' });
  const table = readTable(req.file.buffer, req.file.originalname);
  const mapping = req.body.mapping ? JSON.parse(req.body.mapping) : detectOrderMapping(table.headers);
  const orders = applyOrderMapping(table.rows, mapping);
  if (!orders.length) return res.status(400).json({ error: 'مفيش أوردرات في الملف — راجع الأعمدة' });
  const userId = req.user._id;
  const numbers = orders.map((o) => o.orderNo);
  const existing = await db.find('orders', { userId });
  const toDelete = existing.filter((o) => numbers.includes(o.orderNo)).map((o) => o._id);
  for (const id of toDelete) await db.remove('orders', { _id: id });
  const docs = await db.insertMany('orders', orders.map((o) => ({ ...o, userId, source: req.file.originalname })));
  const cod = docs.filter((o) => o.paymentMethod === 'COD');
  res.json({
    ok: true,
    imported: docs.length,
    cod: cod.length,
    codTotal: Math.round(cod.reduce((s, o) => s + o.total, 0) * 100) / 100,
    replaced: toDelete.length,
    mapping,
  });
});

router.post('/import/statement', upload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'ارفع كشف شركة الشحن' });
  const table = readTable(req.file.buffer, req.file.originalname);
  const userId = req.user._id;
  const courierKey = req.body.courierKey || detectCourier(table.headers);
  const mapping = req.body.mapping ? JSON.parse(req.body.mapping) : presetMapping(courierKey, table.headers);
  const lines = applyMapping(table.rows, mapping);
  if (!lines.length) return res.status(400).json({ error: 'مفيش سطور اتقرأت — راجع ربط الأعمدة' });
  if (!mapping.tracking && !mapping.orderRef) return res.status(400).json({ error: 'لازم تحدد عمود رقم التتبع أو مرجع الأوردر' });

  const already = await db.findOne('statements', { userId, fileName: req.file.originalname, rowCount: lines.length });
  if (already) {
    return res.status(409).json({ error: 'الكشف ده مرفوع قبل كده — امسحه من الكشوف الأول لو عايز ترفعه تاني' });
  }
  const courierLabel = (PRESETS[courierKey] && PRESETS[courierKey].label) || req.body.courierName || 'شركة الشحن';
  const statement = await db.insert('statements', {
    userId,
    courier: courierLabel,
    courierKey,
    label: String(req.body.label || '').trim() || `${courierLabel} — ${new Date().toLocaleDateString('ar-EG')}`,
    fileName: req.file.originalname,
    uploadedAt: new Date().toISOString(),
    mapping,
    rowCount: lines.length,
    rawFileStored: false,
  });
  await db.insertMany('lines', lines.map((l) => ({ ...l, userId, statementId: statement._id })));

  const orders = await db.find('orders', { userId });
  const matches = reconcile({ userId, statementId: statement._id, courier: statement.courier, lines, orders, settings: req.user.settings });
  await db.insertMany('matches', matches);
  const summary = summarize(matches);
  res.json({
    ok: true,
    statementId: statement._id,
    courier: statement.courier,
    rowCount: lines.length,
    matched: matches.filter((m) => m.issue !== 'unknown_order').length,
    summary,
  });
});

module.exports = router;
