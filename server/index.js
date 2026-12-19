require('dotenv').config();
const path = require('path');
const express = require('express');
const cors = require('cors');
const db = require('./db');
const { router: authRouter, auth } = require('./routes/auth');
const importsRouter = require('./routes/imports');
const reconRouter = require('./routes/recon');
const { demoFiles } = require('./lib/seed');

(async () => {
  const mode = await db.init();
  const app = express();
  app.set('trust proxy', 1);
  app.use(cors());
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (req, res) => res.json({ ok: true, storage: mode, time: new Date().toISOString() }));
  app.get('/api/demo-files/:name', (req, res) => {
    const files = demoFiles();
    const name = String(req.params.name);
    if (!files[name]) return res.status(404).json({ error: 'الملف مش موجود' });
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
    res.send(files[name]);
  });

  app.use('/api/auth', authRouter);
  app.use('/api', auth, importsRouter);
  app.use('/api', auth, reconRouter);

  const dist = path.join(__dirname, '..', 'client', 'dist');
  app.use(express.static(dist));
  app.use((req, res, next) => {
    if (req.method === 'GET' && !req.path.startsWith('/api')) return res.sendFile(path.join(dist, 'index.html'));
    next();
  });

  app.use((err, req, res, next) => {
    console.error(err);
    if (res.headersSent) return next(err);
    res.status(500).json({ error: err.message || 'حصل خطأ غير متوقع' });
  });

  const port = process.env.PORT || 4000;
  app.listen(port, () => console.log(`Motabek listening on ${port} (storage: ${mode})`));
})();
