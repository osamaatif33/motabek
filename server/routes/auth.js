const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../db');
const { seedUser } = require('../lib/seed');

const router = express.Router();
const SECRET = process.env.JWT_SECRET || 'motabek-demo-secret-change-me';
const DEFAULT_SETTINGS = { agreedShippingFee: 60, agreedReturnFee: 30, codFeePercent: 1, lateDays: 7 };
const DEMO_EMAIL = 'demo@motabek.app';
const DEMO_PASSWORD = 'demo1234';

function sign(user) {
  return jwt.sign({ sub: user._id }, SECRET, { expiresIn: '30d' });
}

async function auth(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) return res.status(401).json({ error: 'محتاج تسجيل دخول' });
    const payload = jwt.verify(token, SECRET);
    const user = await db.findOne('users', { _id: payload.sub });
    if (!user) return res.status(401).json({ error: 'الحساب مش موجود' });
    req.user = user;
    next();
  } catch (e) {
    return res.status(401).json({ error: 'الجلسة انتهت، سجّل دخول تاني' });
  }
}

function publicUser(u) {
  return { id: u._id, email: u.email, storeName: u.storeName, settings: u.settings || DEFAULT_SETTINGS, createdAt: u.createdAt };
}

router.post('/register', async (req, res) => {
  const { email, password, storeName } = req.body || {};
  if (!email || !password || String(password).length < 6) return res.status(400).json({ error: 'اكتب إيميل وكلمة سر ٦ حروف على الأقل' });
  const existing = await db.findOne('users', { email: String(email).toLowerCase().trim() });
  if (existing) return res.status(400).json({ error: 'الإيميل ده مسجل قبل كده' });
  const user = await db.insert('users', {
    email: String(email).toLowerCase().trim(),
    passwordHash: await bcrypt.hash(String(password), 10),
    storeName: String(storeName || 'متجري').trim(),
    settings: { ...DEFAULT_SETTINGS },
    createdAt: new Date().toISOString(),
  });
  res.json({ token: sign(user), user: publicUser(user) });
});

router.post('/login', async (req, res) => {
  const { email, password } = req.body || {};
  const user = await db.findOne('users', { email: String(email || '').toLowerCase().trim() });
  if (!user || !(await bcrypt.compare(String(password || ''), user.passwordHash))) {
    return res.status(400).json({ error: 'الإيميل أو كلمة السر غلط' });
  }
  res.json({ token: sign(user), user: publicUser(user) });
});

// Demo account: created and seeded on first use.
router.post('/demo', async (req, res) => {
  let user = await db.findOne('users', { email: DEMO_EMAIL });
  if (!user) {
    user = await db.insert('users', {
      email: DEMO_EMAIL,
      passwordHash: await bcrypt.hash(DEMO_PASSWORD, 10),
      storeName: 'متجر نور للأزياء',
      settings: { ...DEFAULT_SETTINGS },
      createdAt: new Date().toISOString(),
      demo: true,
    });
  }
  const orders = await db.find('orders', { userId: user._id });
  if (!orders.length) await seedUser(user._id, user.settings || DEFAULT_SETTINGS);
  res.json({ token: sign(user), user: publicUser(user) });
});

router.post('/demo/seed', auth, async (req, res) => {
  const result = await seedUser(req.user._id, req.user.settings || DEFAULT_SETTINGS);
  res.json({ ok: true, ...result });
});

router.get('/me', auth, async (req, res) => {
  res.json({ user: publicUser(req.user) });
});

router.patch('/settings', auth, async (req, res) => {
  const allowed = ['agreedShippingFee', 'agreedReturnFee', 'codFeePercent', 'lateDays'];
  const next = { ...(req.user.settings || DEFAULT_SETTINGS) };
  for (const k of allowed) {
    if (req.body && req.body[k] !== undefined && req.body[k] !== '') next[k] = Number(req.body[k]);
  }
  await db.update('users', { _id: req.user._id }, { settings: next });
  res.json({ settings: next });
});

router.delete('/data', auth, async (req, res) => {
  await db.clearUserData(req.user._id);
  res.json({ ok: true });
});

module.exports = { router, auth, publicUser, DEFAULT_SETTINGS };
