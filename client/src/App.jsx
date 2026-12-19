import { useEffect, useState } from 'react';
import { api, apiBlob, downloadBlob, getToken, setToken, money, dateAr } from './api';

const STATEMENT_FIELDS = [
  ['tracking', 'رقم التتبع / البوليصة'],
  ['orderRef', 'مرجع الأوردر عند التاجر'],
  ['state', 'حالة الشحنة'],
  ['collected', 'المبلغ المحصل (COD)'],
  ['net', 'المبلغ الصافي المحول'],
  ['shipFee', 'رسوم الشحن'],
  ['codFee', 'رسوم التحصيل'],
  ['returnFee', 'رسوم المرتجع'],
  ['otherFee', 'رسوم أخرى / خصومات'],
  ['deliveredAt', 'تاريخ التسليم'],
  ['customer', 'اسم العميل'],
  ['phone', 'رقم الموبايل'],
];

const ORDER_FIELDS = [
  ['orderNo', 'رقم الأوردر'],
  ['total', 'إجمالي الأوردر'],
  ['customer', 'اسم العميل'],
  ['phone', 'الموبايل'],
  ['status', 'حالة الأوردر'],
  ['paymentMethod', 'طريقة الدفع'],
  ['tracking', 'رقم التتبع'],
  ['createdAt', 'تاريخ الأوردر'],
  ['courier', 'شركة الشحن'],
  ['city', 'المدينة'],
];

const ISSUE_TONE = {
  not_collected: 'red',
  short: 'red',
  returned_with_cash: 'amber',
  missing_in_statement: 'red',
  unknown_order: 'violet',
  duplicate: 'amber',
  in_transit: 'slate',
  paid_ok: 'green',
  returned_ok: 'slate',
  over: 'amber',
};

function Badge({ issue, label }) {
  return <span className={`badge badge-${ISSUE_TONE[issue] || 'slate'}`}>{label}</span>;
}

function App() {
  const [user, setUser] = useState(null);
  const [booting, setBooting] = useState(Boolean(getToken()));
  const [tab, setTab] = useState('dashboard');
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    if (!getToken()) return;
    api('/auth/me')
      .then((d) => setUser(d.user))
      .catch(() => setToken(''))
      .finally(() => setBooting(false));
  }, []);

  if (booting) return <div className="boot">لحظة…</div>;
  if (!user) return <Login onAuth={(u, token) => { setToken(token); setUser(u); }} />;

  const tabs = [
    ['dashboard', 'لوحة المتابعة'],
    ['import', 'استيراد الكشوف'],
    ['diffs', 'الفروقات'],
    ['claims', 'المطالبات'],
    ['settings', 'الإعدادات'],
  ];

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="logo">مطابق</span>
          <span className="tagline">مطابقة تحصيل الدفع عند الاستلام</span>
        </div>
        <div className="topbar-actions">
          <span className="store">{user.storeName}</span>
          <button className="btn ghost sm" onClick={() => { setToken(''); setUser(null); }}>خروج</button>
        </div>
      </header>
      <nav className="tabs">
        {tabs.map(([key, label]) => (
          <button key={key} className={`tab ${tab === key ? 'active' : ''}`} onClick={() => setTab(key)}>{label}</button>
        ))}
      </nav>
      <main className="content">
        {tab === 'dashboard' && <Dashboard key={refreshKey} onGo={setTab} />}
        {tab === 'import' && <ImportPage onDone={() => { setRefreshKey((k) => k + 1); setTab('dashboard'); }} />}
        {tab === 'diffs' && <Diffs />}
        {tab === 'claims' && <Claims />}
        {tab === 'settings' && <Settings user={user} onUser={(u) => setUser(u)} />}
      </main>
      <footer className="footer">
        بياناتك ملكك: مفيش تخزين لأرقام كروت، والملفات الخام بتتشال بعد المطابقة — قانون حماية البيانات ١٥١/٢٠٢٠.
      </footer>
    </div>
  );
}

function Login({ onAuth }) {
  const [mode, setMode] = useState('login');
  const [form, setForm] = useState({ email: '', password: '', storeName: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const path = mode === 'login' ? '/auth/login' : '/auth/register';
      const d = await api(path, { method: 'POST', body: form });
      onAuth(d.user, d.token);
    } catch (err) { setError(err.message); }
    setBusy(false);
  };

  const demo = async () => {
    setBusy(true); setError('');
    try {
      const d = await api('/auth/demo', { method: 'POST' });
      onAuth(d.user, d.token);
    } catch (err) { setError(err.message); }
    setBusy(false);
  };

  return (
    <div className="login-wrap">
      <div className="login-hero">
        <h1>فلوس التحصيل اللي بتضيع بين المتجر وشركة الشحن</h1>
        <p>ارفع كشف شركة الشحن وتصدير أوردرات المتجر، ومطابق يطلعلك كل شحنة اتسلّمت وفلوسها متحصّلتش، وكل فرق مبلغ، ومطالبة PDF جاهزة تبعتها للشركة.</p>
        <ul>
          <li>بوسطة، أرامكس، مايلرز، شيب بلو، J&amp;T وأي صيغة تانية بربط أعمدة يدوي</li>
          <li>مطابقة برقم التتبع أو مرجع الأوردر</li>
          <li>فروقات، متأخرات، شحنات مش في الكشف، ومرتجعات محجوزة</li>
        </ul>
      </div>
      <div className="login-card">
        <div className="seg">
          <button className={mode === 'login' ? 'on' : ''} onClick={() => setMode('login')}>دخول</button>
          <button className={mode === 'register' ? 'on' : ''} onClick={() => setMode('register')}>حساب جديد</button>
        </div>
        <form onSubmit={submit}>
          {mode === 'register' && (
            <label>اسم المتجر
              <input value={form.storeName} onChange={(e) => setForm({ ...form, storeName: e.target.value })} placeholder="متجر نور للأزياء" required />
            </label>
          )}
          <label>الإيميل
            <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="you@store.com" required />
          </label>
          <label>كلمة السر
            <input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="٦ حروف على الأقل" required />
          </label>
          {error && <div className="error">{error}</div>}
          <button className="btn primary block" disabled={busy}>{busy ? 'لحظة…' : mode === 'login' ? 'دخول' : 'إنشاء الحساب'}</button>
        </form>
        <div className="divider">أو</div>
        <button className="btn outline block" onClick={demo} disabled={busy}>دخول بحساب تجريبي جاهز (٨٤ أوردر و٣ كشوف)</button>
        <p className="hint">حساب الديمو فيه بيانات متجر ملابس جاهزة عشان تشوف الفلو كامل في ثانية.</p>
      </div>
    </div>
  );
}

function Kpi({ title, value, sub, tone = 'teal' }) {
  return (
    <div className={`kpi kpi-${tone}`}>
      <div className="kpi-title">{title}</div>
      <div className="kpi-value">{value}</div>
      {sub && <div className="kpi-sub">{sub}</div>}
    </div>
  );
}

function Dashboard({ onGo }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => { api('/dashboard').then(setData).catch((e) => setError(e.message)); }, []);

  if (error) return <div className="error">{error}</div>;
  if (!data) return <div className="muted">بجيب البيانات…</div>;

  const k = data.kpis;
  const maxClaim = Math.max(1, ...data.couriers.map((c) => c.claim));

  return (
    <div className="stack">
      <div className="kpis">
        <Kpi title="إجمالي المطالبة" value={`${money(k.claimTotal)} ج.م`} sub={`${k.claimCount} شحنة تستاهل مطالبة`} tone="red" />
        <Kpi title="اتسلّم والفلوس مش متحصلة" value={`${money(k.notCollected.amount)} ج.م`} sub={`${k.notCollected.count} شحنة`} tone="amber" />
        <Kpi title="شحنات مش في الكشف" value={`${money(k.missing.amount)} ج.م`} sub={`${k.missing.count} شحنة المفروض تكون في الكشف`} tone="violet" />
        <Kpi title="متأخر أكتر من ٧ أيام" value={`${money(k.late.amount)} ج.م`} sub={`${k.late.count} شحنة`} tone="slate" />
        <Kpi title="إجمالي المحصّل" value={`${money(k.collected)} ج.م`} sub={`من ${k.lines} سطر في الكشوف`} />
        <Kpi title="فروقات أسعار الشحن" value={`${money(k.feeHigh.amount)} ج.م`} sub={`${k.feeHigh.count} شحنة أعلى من سعرك المتفق`} tone="amber" />
        <Kpi title="شحنات في الكشف مش عندنا" value={`${money(k.unknown.amount)} ج.م`} sub={`${k.unknown.count} سطر مش مربوط بأوردر`} tone="violet" />
      </div>

      <div className="grid2">
        <section className="card">
          <div className="card-head">
            <h2>أكتر شركة شحن فيها فروق</h2>
            <button className="btn ghost sm" onClick={() => onGo('claims')}>المطالبات</button>
          </div>
          {data.couriers.length === 0 && <div className="muted">لسه مفيش كشوف مرفوعة.</div>}
          <div className="bars">
            {data.couriers.map((c) => (
              <div className="bar-row" key={c.courier}>
                <span className="bar-name">{c.courier}</span>
                <div className="bar-track"><div className="bar-fill" style={{ width: `${Math.max(4, (c.claim / maxClaim) * 100)}%` }} /></div>
                <span className="bar-value">{money(c.claim)} ج.م · {c.issues} شحنة</span>
              </div>
            ))}
          </div>
        </section>

        <section className="card">
          <div className="card-head">
            <h2>الكشوف المرفوعة</h2>
            <button className="btn ghost sm" onClick={() => onGo('import')}>+ استيراد</button>
          </div>
          <table className="mini">
            <thead><tr><th>الكشف</th><th>السطور</th><th>التاريخ</th></tr></thead>
            <tbody>
              {data.statements.map((s) => (
                <tr key={s.id}>
                  <td>{s.label}</td>
                  <td>{s.rowCount}</td>
                  <td>{dateAr(s.uploadedAt)}</td>
                </tr>
              ))}
              {data.statements.length === 0 && <tr><td colSpan="3" className="muted">مفيش كشوف لسه</td></tr>}
            </tbody>
          </table>
          <div className="muted small">{data.orders} أوردر في المتجر</div>
        </section>
      </div>

      <section className="card">
        <div className="card-head">
          <h2>أكبر الفروقات</h2>
          <button className="btn ghost sm" onClick={() => onGo('diffs')}>كل الفروقات ({data.diffCount})</button>
        </div>
        <DiffsTable diffs={data.diffs} />
      </section>
    </div>
  );
}

function DiffsTable({ diffs }) {
  if (!diffs || diffs.length === 0) return <div className="muted">مفيش فروقات — كل حاجة مطابقة.</div>;
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>الأوردر</th><th>العميل</th><th>شركة الشحن</th><th>المفروض</th><th>المتحصل</th><th>الفرق</th><th>السبب</th><th>التسليم</th>
          </tr>
        </thead>
        <tbody>
          {diffs.map((d, i) => (
            <tr key={`${d.orderNo}-${d.rowNo || i}-${i}`}>
              <td className="mono">{d.orderNo}{d.tracking ? <div className="tiny muted">{d.tracking}</div> : null}</td>
              <td>{d.customer || '—'}</td>
              <td>{d.courier}</td>
              <td className="num">{money(d.expected)}</td>
              <td className="num">{d.collected === null ? '—' : money(d.collected)}</td>
              <td className="num strong">{d.amount ? money(d.amount) : '—'}</td>
              <td><Badge issue={d.issue} label={d.issueLabel} />{d.late && <div className="tiny red-text">متأخر {d.daysLate} يوم</div>}</td>
              <td className="tiny">{dateAr(d.deliveredAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function MappingEditor({ fields, headers, mapping, setMapping }) {
  return (
    <div className="mapping">
      {fields.map(([key, label]) => (
        <label key={key} className={mapping[key] ? 'mapped' : ''}>
          <span>{label}</span>
          <select value={mapping[key] || ''} onChange={(e) => setMapping({ ...mapping, [key]: e.target.value || undefined })}>
            <option value="">— مش موجود —</option>
            {headers.map((h) => <option key={h} value={h}>{h}</option>)}
          </select>
        </label>
      ))}
    </div>
  );
}

function SampleTable({ headers, sample }) {
  return (
    <div className="table-wrap sample">
      <table>
        <thead><tr>{headers.map((h) => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>
          {sample.map((row, i) => (
            <tr key={i}>{headers.map((h, j) => <td key={h} className="tiny">{row[j]}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ImportPage({ onDone }) {
  return (
    <div className="stack">
      <div className="notice">
        <strong>إزاي بتشتغل؟</strong> ارفع تصدير أوردرات المتجر (Excel أو CSV)، وبعده كشف كل شركة شحن لما يجيلك. المطابقة بتحصل أوتوماتيك على رقم التتبع أو مرجع الأوردر.
      </div>
      <div className="grid2">
        <OrdersCard onDone={onDone} />
        <StatementCard onDone={onDone} />
      </div>
      <div className="card">
        <h2>ملفات ديمو للتجربة</h2>
        <p className="muted small">نزّل الملفات دي وجرب ترفعها بنفسك، أو استخدم بيانات الحساب التجريبي الجاهزة.</p>
        <div className="row wrap">
          {[
            ['store-orders.csv', 'تصدير أوردرات المتجر'],
            ['bosta-statement.csv', 'كشف بوسطة'],
            ['aramex-statement.csv', 'كشف أرامكس'],
            ['mylerz-statement.csv', 'كشف مايلرز'],
          ].map(([file, label]) => (
            <a key={file} className="btn outline sm" href={`/api/demo-files/${file}`}>{label} (CSV)</a>
          ))}
        </div>
      </div>
    </div>
  );
}

function OrdersCard({ onDone }) {
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [mapping, setMapping] = useState({});
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  const onFile = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    setFile(f); setBusy(true); setError(''); setResult(null); setPreview(null);
    const fd = new FormData();
    fd.append('file', f);
    fd.append('kind', 'orders');
    try {
      const p = await api('/import/preview', { method: 'POST', body: fd, isForm: true });
      setPreview(p); setMapping(p.mapping || {}); setBusy(false);
    } catch (err) { setBusy(false); setError(err.message); }
  };

  const confirm = async () => {
    if (!file) return;
    setBusy(true); setError('');
    const fd = new FormData();
    fd.append('file', file);
    fd.append('mapping', JSON.stringify(mapping));
    try {
      const res = await api('/import/orders', { method: 'POST', body: fd, isForm: true });
      setResult(res); setPreview(null); setBusy(false);
    } catch (err) { setBusy(false); setError(err.message); }
  };

  return (
    <section className="card">
      <div className="card-head"><h2>١) تصدير أوردرات المتجر</h2></div>
      <p className="muted small">من شوبيفاي أو ووكومرس أو أي منصة: الأوردر، الإجمالي، طريقة الدفع، ورقم التتبع لو موجود.</p>
      <label className="file-drop">
        <input type="file" accept=".csv,.xlsx,.xls" onChange={onFile} hidden />
        <span className="btn outline sm">اختار ملف CSV أو Excel</span>
        <span className="muted small">{file ? file.name : 'مفيش ملف مختار'}</span>
      </label>
      {busy && <div className="muted small">بقرأ الملف…</div>}
      {error && <div className="error">{error}</div>}
      {result && (
        <div className="success">
          اتضاف {result.imported} أوردر، منهم {result.cod} أوردر دفع عند الاستلام بإجمالي {money(result.codTotal)} ج.م.
          <div className="small"><button className="link" onClick={onDone}>روح للوحة المتابعة</button></div>
        </div>
      )}
      {preview && (
        <div className="stack-sm">
          <div className="row space">
            <strong>{preview.fileName}</strong>
            <span className="muted small">{preview.rowCount} سطر</span>
          </div>
          <MappingEditor fields={ORDER_FIELDS} headers={preview.headers} mapping={mapping} setMapping={setMapping} />
          <SampleTable headers={preview.headers} sample={preview.sample} />
          <div className="row">
            <button className="btn primary" onClick={confirm} disabled={busy}>تأكيد الاستيراد</button>
            <button className="btn ghost" onClick={() => setPreview(null)}>إلغاء</button>
          </div>
        </div>
      )}
    </section>
  );
}

function StatementCard({ onDone }) {
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [mapping, setMapping] = useState({});
  const [courierKey, setCourierKey] = useState('');
  const [label, setLabel] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  const onFile = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    setFile(f); setBusy(true); setError(''); setResult(null); setPreview(null);
    const fd = new FormData();
    fd.append('file', f);
    fd.append('kind', 'statement');
    try {
      const p = await api('/import/preview', { method: 'POST', body: fd, isForm: true });
      setPreview(p); setMapping(p.mapping || {}); setCourierKey(p.courierKey || 'generic'); setBusy(false);
    } catch (err) { setBusy(false); setError(err.message); }
  };

  const confirm = async () => {
    if (!file) return;
    setBusy(true); setError('');
    const fd = new FormData();
    fd.append('file', file);
    fd.append('mapping', JSON.stringify(mapping));
    fd.append('courierKey', courierKey || 'generic');
    fd.append('label', label);
    try {
      const res = await api('/import/statement', { method: 'POST', body: fd, isForm: true });
      setResult(res); setPreview(null); setBusy(false);
    } catch (err) { setBusy(false); setError(err.message); }
  };

  return (
    <section className="card">
      <div className="card-head"><h2>٢) كشف شركة الشحن</h2></div>
      <p className="muted small">نزّل كشف التحصيل من لوحة شركة الشحن (Excel أو CSV). لو الأعمدة مختلفة، اربطها بنفسك في الخطوة اللي بعد الرفع.</p>
      <label className="file-drop">
        <input type="file" accept=".csv,.xlsx,.xls" onChange={onFile} hidden />
        <span className="btn outline sm">اختار ملف الكشف</span>
        <span className="muted small">{file ? file.name : 'مفيش ملف مختار'}</span>
      </label>
      {busy && <div className="muted small">بقرأ الملف…</div>}
      {error && <div className="error">{error}</div>}
      {result && (
        <div className="success">
          <div>تمت مطابقة {result.rowCount} سطر من كشف {result.courier}.</div>
          <div className="small">فروقات: {money(result.summary.diffTotal)} ج.م في {result.summary.claimable} شحنة · <button className="link" onClick={onDone}>روح للوحة المتابعة</button></div>
        </div>
      )}
      {preview && (
        <div className="stack-sm">
          <div className="row space">
            <strong>{preview.fileName}</strong>
            <span className="muted small">{preview.rowCount} سطر</span>
          </div>
          <div className="row wrap">
            <label className="inline">شركة الشحن
              <select value={courierKey || ''} onChange={(e) => setCourierKey(e.target.value)}>
                <option value="generic">صيغة تانية (ربط يدوي)</option>
                {preview.courierOptions.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
              </select>
            </label>
            <label className="inline">اسم الكشف (اختياري)
              <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="كشف ديسمبر — الأسبوع الأول" />
            </label>
          </div>
          <MappingEditor fields={STATEMENT_FIELDS} headers={preview.headers} mapping={mapping} setMapping={setMapping} />
          <div className="muted tiny">لازم تحدد على الأقل رقم التتبع أو مرجع الأوردر + عمود المبلغ المحصل. لو الكشف بيحط الصافي بس، اختار عموده في «المبلغ الصافي» وسيب «المحصل» فاضي.</div>
          <SampleTable headers={preview.headers} sample={preview.sample} />
          <div className="row">
            <button className="btn primary" onClick={confirm} disabled={busy}>تأكيد ومطابقة</button>
            <button className="btn ghost" onClick={() => setPreview(null)}>إلغاء</button>
          </div>
        </div>
      )}
    </section>
  );
}

function Diffs() {
  const [data, setData] = useState(null);
  const [courier, setCourier] = useState('');
  const [issue, setIssue] = useState('');
  const [q, setQ] = useState('');
  const [error, setError] = useState('');

  const load = () => {
    const params = new URLSearchParams();
    if (courier) params.set('courier', courier);
    if (issue) params.set('issue', issue);
    if (q) params.set('q', q);
    api(`/diffs?${params.toString()}`).then(setData).catch((e) => setError(e.message));
  };
  useEffect(load, [courier, issue]);

  const exportCsv = async () => {
    try {
      const blob = await apiBlob('/export/diffs.csv');
      downloadBlob(blob, 'motabek-differences.csv');
    } catch (e) { setError(e.message); }
  };

  return (
    <div className="stack">
      <section className="card">
        <div className="card-head">
          <h2>الفروقات</h2>
          <button className="btn outline sm" onClick={exportCsv}>تصدير CSV</button>
        </div>
        <div className="row wrap filters">
          <input placeholder="دوّر برقم الأوردر أو التتبع أو العميل" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && load()} />
          <select value={courier} onChange={(e) => setCourier(e.target.value)}>
            <option value="">كل شركات الشحن</option>
            {['بوسطة', 'أرامكس', 'مايلرز', 'شيب بلو', 'J&T'].map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <select value={issue} onChange={(e) => setIssue(e.target.value)}>
            <option value="">كل الأسباب</option>
            <option value="not_collected">اتسلّم والفلوس مش متحصلة</option>
            <option value="short">ناقص</option>
            <option value="returned_with_cash">مرتجع والفلوس محجوزة</option>
            <option value="missing_in_statement">مش في الكشف</option>
            <option value="unknown_order">شحنة مش عندنا</option>
            <option value="duplicate">سطر مكرر</option>
            <option value="in_transit">لسه مع الشحن</option>
          </select>
          <button className="btn primary sm" onClick={load}>بحث</button>
        </div>
        {error && <div className="error">{error}</div>}
        {data && <div className="muted small">{data.count} شحنة · إجمالي المطالبة {money(data.total)} ج.م</div>}
        {data && <DiffsTable diffs={data.diffs} />}
      </section>
    </div>
  );
}

function Claims() {
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  useEffect(() => { api('/dashboard').then(setData).catch((e) => setError(e.message)); }, []);

  const download = async (courier) => {
    setBusy(courier || 'all'); setError('');
    try {
      const qs = courier ? `?courier=${encodeURIComponent(courier)}` : '';
      const blob = await apiBlob(`/claims/pdf${qs}`);
      downloadBlob(blob, `motabek-claim-${courier || 'all'}.pdf`);
    } catch (e) { setError(e.message); }
    setBusy('');
  };

  if (!data) return <div className="muted">بجيب البيانات…</div>;
  const total = data.kpis.claimTotal;

  return (
    <div className="stack">
      <div className="notice">
        المطالبة بتتولد PDF فيها كل شحنة فيها فرق، بالمبلغ والسبب، وإجمالي المطالبة — جاهزة تبعتها لشركة الشحن.
      </div>
      {error && <div className="error">{error}</div>}
      <div className="grid2">
        <section className="card claim-card">
          <h2>مطالبة شاملة</h2>
          <div className="big-number">{money(total)} ج.م</div>
          <div className="muted small">{data.kpis.claimCount} شحنة من كل الشركات</div>
          <button className="btn primary" onClick={() => download('')} disabled={busy === 'all' || total === 0}>
            {busy === 'all' ? 'بجهز الملف…' : 'حمّل PDF شامل'}
          </button>
        </section>
        {data.couriers.map((c) => (
          <section className="card claim-card" key={c.courier}>
            <h2>{c.courier}</h2>
            <div className="big-number">{money(c.claim)} ج.م</div>
            <div className="muted small">{c.issues} شحنة فيها فرق من {c.lines} سطر</div>
            <button className="btn outline" onClick={() => download(c.courier)} disabled={busy === c.courier || c.claim === 0}>
              {busy === c.courier ? 'بجهز الملف…' : `حمّل مطالبة ${c.courier}`}
            </button>
          </section>
        ))}
      </div>
    </div>
  );
}

function Settings({ user, onUser }) {
  const [settings, setSettings] = useState(user.settings || {});
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true); setError(''); setMsg('');
    try {
      const d = await api('/auth/settings', { method: 'PATCH', body: settings });
      setSettings(d.settings);
      onUser({ ...user, settings: d.settings });
      setMsg('اتحفظت الإعدادات');
    } catch (e) { setError(e.message); }
    setBusy(false);
  };

  const wipe = async () => {
    if (!window.confirm('متأكد؟ كل الكشوف والأوردرات هتتشال من الحساب.')) return;
    setBusy(true); setError(''); setMsg('');
    try {
      await api('/auth/data', { method: 'DELETE' });
      setMsg('اتشالت كل البيانات');
    } catch (e) { setError(e.message); }
    setBusy(false);
  };

  const seed = async () => {
    setBusy(true); setError(''); setMsg('');
    try {
      await api('/auth/demo/seed', { method: 'POST' });
      setMsg('اتحمّلت بيانات الديمو — روح للوحة المتابعة');
    } catch (e) { setError(e.message); }
    setBusy(false);
  };

  return (
    <div className="stack">
      <section className="card">
        <h2>إعدادات الأسعار المتفق عليها</h2>
        <p className="muted small">بنقارنها برسوم كشف الشحن عشان نطلع فروق الأسعار.</p>
        <div className="row wrap">
          <label className="inline">سعر الشحن المتفق (ج.م)
            <input type="number" value={settings.agreedShippingFee ?? ''} onChange={(e) => setSettings({ ...settings, agreedShippingFee: e.target.value })} />
          </label>
          <label className="inline">سعر المرتجع (ج.م)
            <input type="number" value={settings.agreedReturnFee ?? ''} onChange={(e) => setSettings({ ...settings, agreedReturnFee: e.target.value })} />
          </label>
          <label className="inline">عمولة التحصيل %
            <input type="number" value={settings.codFeePercent ?? ''} onChange={(e) => setSettings({ ...settings, codFeePercent: e.target.value })} />
          </label>
          <label className="inline">تعريف «متأخر» بعد كام يوم
            <input type="number" value={settings.lateDays ?? ''} onChange={(e) => setSettings({ ...settings, lateDays: e.target.value })} />
          </label>
        </div>
        <div className="row">
          <button className="btn primary" onClick={save} disabled={busy}>حفظ</button>
          <button className="btn ghost" onClick={seed} disabled={busy}>تحميل بيانات ديمو</button>
        </div>
        {msg && <div className="success">{msg}</div>}
        {error && <div className="error">{error}</div>}
      </section>

      <section className="card">
        <h2>الخصوصية والبيانات</h2>
        <ul className="list">
          <li>مفيش أي تخزين لأرقام كروت أو بيانات دفع — النظام بيتعامل مع مبالغ التحصيل بس.</li>
          <li>الملف الخام (Excel/CSV) بيتقرأ في الذاكرة وبيتشال بعد المطابقة؛ بنحفظ سطور الكشف اللي اتطابقت بس.</li>
          <li>كل بياناتك في مساحة حسابك لوحدك، وتقدر تمسحها في أي وقت من هنا.</li>
          <li>متوافق مع قانون حماية البيانات الشخصية المصري ١٥١/٢٠٢٠: أقل قدر من البيانات، ومسح عند الطلب.</li>
        </ul>
        <button className="btn danger" onClick={wipe} disabled={busy}>امسح كل بياناتي</button>
      </section>
    </div>
  );
}

export default App;
