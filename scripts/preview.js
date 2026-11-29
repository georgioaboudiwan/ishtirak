// Runs the Ishtirak web app with made-up data so every owner screen can be screenshotted.
// Usage: node harness.js <outdir> [theme light|dark] [lang ar|en]
const { chromium } = require('playwright');
const fs = require('fs');
const OUT = process.argv[2] || 'shots';
const THEME = process.argv[3] || 'dark';
const LANG = process.argv[4] || 'ar';
const BASE = 'http://localhost:8099/';
const REF = 'cpqtthvtljbhawhjllbz';
fs.mkdirSync(OUT, { recursive: true });

const BIZ = '3fa85f64-5717-4562-b3fc-2c963f66afa6';
const BIZ2 = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const UID = '11111111-2222-4333-8444-555555555555';
const M = '2026-11-01';

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: THEME });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  let fx = null;

  await page.route(/supabase\.co/, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const p = url.pathname;
    const wantsObj = (req.headers()['accept'] || '').includes('vnd.pgrst.object');
    const send = (v, status) => route.fulfill({ status: status || 200, contentType: 'application/json', body: JSON.stringify(v) });
    if (!fx) return send([]);
    if (p.startsWith('/auth/v1/user')) return send(fx.user);
    if (p.startsWith('/auth/')) return send({});
    if (p.startsWith('/storage/')) return send({ error: 'not found' }, 404);
    if (p.startsWith('/realtime')) return route.abort();
    const name = p.replace('/rest/v1/', '');
    const rpc = {
      'rpc/app_context': { business: fx.biz, businesses: [fx.biz, fx.biz2], subscriptions: [], roles: [], admin: false },
      'rpc/owner_home': fx.home,
      'rpc/owner_overview': fx.overview,
      'rpc/my_collector_roles': [],
    };
    if (name in rpc) return send(rpc[name]);
    if (name.startsWith('rpc/')) return send(null);
    const tables = {
      subscribers: fx.home.people, bills: fx.bills, business_keys: [fx.keyRow], tariffs: [fx.home.tariff],
      expenses: fx.expenses, payment_claims: fx.home.pay_claims, notices: [], collectors: [], readings: fx.readings,
      official_prices: fx.official, sub_requests: [], handovers: [], payments: [],
    };
    let rows = tables[name] || [];
    const month = url.searchParams.get('month');
    if (name === 'bills' && month && month.startsWith('eq.')) rows = rows.filter((b) => b.month === month.slice(3));
    if (name === 'bills' && url.searchParams.get('status') === 'neq.paid') rows = rows.filter((b) => b.status !== 'paid');
    if (name === 'tariffs' && month && month.startsWith('lt.')) rows = [];
    if (wantsObj) return rows.length ? send(rows[0]) : send({ code: 'PGRST116', message: 'no rows' }, 406);
    return send(rows);
  });

  await page.goto(BASE);
  await page.waitForTimeout(600);
  fx = await page.evaluate(async ({ BIZ, BIZ2, UID, M }) => {
    const V = window.Vault;
    const bk = V.genKey();
    const pair = await V.genPair();
    const salt = V.genSalt();
    const keyRow = { business_id: BIZ, salt, wrapped_pw: await V.wrap('password123', salt, bk), wrapped_rc: await V.wrap('RECOVERYCODE12345678', salt, bk), wpriv: await V.enc(bk, { priv: pair.priv }) };
    const biz = { id: BIZ, owner_id: UID, name: 'مولّد الحمرا', phone: '03 123 456', area: 'الحمرا، بيروت', lbp_rate: 89500, join_code: 'ABCD2345', pub: pair.pub, reminder_days: 7, band: 'low', capacity_amps: 250, oil_days: 15, pay_whish: '03 123 456', pay_omt: null, cycle_day: 1, prorate: false, created_at: '2026-01-01T00:00:00Z' };
    const biz2 = Object.assign({}, biz, { id: BIZ2, name: 'مولّد الجمّيزة', area: 'الجمّيزة', capacity_amps: 180 });
    const names = [['أحمد خليل', '03 111 222', 10, 'metered', 182, 'unpaid'], ['ريم حداد', '70 333 444', 5, 'metered', 96, 'paid'], ['جورج عبود', '71 555 666', 15, 'metered', 260, 'partial'],
      ['سارة منصور', '76 777 888', 5, 'flat', 0, 'unpaid'], ['محمد شمس', '03 999 000', 10, 'metered', 141, 'paid'], ['لينا فارس', '81 123 123', 20, 'metered', 330, 'unpaid'],
      ['إيلي نصّار', '03 456 789', 5, 'flat', 0, 'paid'], ['فاطمة يونس', '70 987 654', 10, 'metered', 155, 'unpaid']];
    const people = []; const bills = []; const readings = [];
    let i = 0;
    for (const [name, phone, amps, type, kwh, status] of names) {
      i++;
      const sk = V.genKey();
      const id = `aaaaaaaa-0000-4000-8000-00000000000${i}`;
      people.push({ id, business_id: BIZ, amps, billing_type: type, initial_reading: 1000 * i, active: true, invite_code: `INV${i}`, created_at: '2026-02-01T00:00:00Z',
        enc: await V.enc(sk, { name, phone, meter: `M-${100 + i}` }), wk: await V.enc(bk, { k: sk }), jk: null, oenc: null, status: 'active', accepted_at: '2026-02-02T00:00:00Z', devices: 1, cut_at: null,
        cycle_day: null, start_date: null, end_date: null });
      const price = 0.62; const fee = 0.8; const flat = 9;
      const amount = type === 'metered' ? Math.round((kwh * price + amps * fee) * 100) / 100 : amps * flat;
      const paid = status === 'paid' ? amount : status === 'partial' ? 60 : 0;
      bills.push({ id: `bbbbbbbb-0000-4000-8000-00000000000${i}`, business_id: BIZ, subscriber_id: id, month: M, billing_type: type, amps, prev_reading: type === 'metered' ? 1000 * i : null,
        curr_reading: type === 'metered' ? 1000 * i + kwh : null, kwh: type === 'metered' ? kwh : null, kwh_price: type === 'metered' ? price : null, fixed_fee: type === 'metered' ? amps * fee : flat,
        amount, paid_amount: paid, status, created_at: '2026-11-27T10:00:00Z', last_reminded_at: null, extra: 0, period_start: M, period_end: '2026-11-30', days: 30, full_days: 30,
        payments: paid ? [{ id: `pay${i}`, bill_id: `bbbbbbbb-0000-4000-8000-00000000000${i}`, amount: paid, method: i % 2 ? 'cash' : 'whish', note: null, paid_at: '2026-11-28T09:00:00Z', collector_id: null, lbp_amount: null, lbp_rate: null }] : [] });
      if (type === 'metered' && i !== 8) readings.push({ subscriber_id: id, month: M, value: 1000 * i + kwh });
    }
    bills[0].month = M;
    const old = Object.assign({}, bills[5], { id: 'bbbbbbbb-0000-4000-8000-000000000099', month: '2026-10-01', amount: 48.5, paid_amount: 0, status: 'unpaid', payments: [] });
    bills.push(old);
    const tariff = { id: 'tttt', business_id: BIZ, month: M, kwh_price: 0.62, fixed_fee_per_amp: 0.8, flat_amp_price: 9, official_kwh_lbp: 50382 };
    const home = {
      people, tariff, readings: readings.map((r) => ({ subscriber_id: r.subscriber_id })), bills: bills.filter((b) => b.month === M), open: bills.filter((b) => b.status !== 'paid'), collectors: [],
      pay_claims: [{ id: 'c1', business_id: BIZ, subscriber_id: people[0].id, bill_id: bills[0].id, method: 'whish', amount: 25, ref: null, status: 'pending', created_at: '2026-11-28T12:00:00Z', bills: bills[0] }],
      read_claims: [], requests: [],
      upkeep: { last_oil: '2026-11-10', diesel: [{ day: '2026-11-05', liters: 400 }, { day: '2026-11-18', liters: 380 }] },
      notice: null };
    const overview = [
      { id: BIZ, name: biz.name, area: biz.area, capacity_amps: 250, subs: 8, amps: 80, billed: 1012.4, collected: 486.2, bills: 8, open_total: 574.7, open_count: 5, costs: 310, liters: 780, kwh: 1164, claims: 1, requests: 0 },
      { id: BIZ2, name: biz2.name, area: biz2.area, capacity_amps: 180, subs: 46, amps: 205, billed: 3820, collected: 3105, bills: 46, open_total: 940, open_count: 9, costs: 1640, liters: 2100, kwh: 5900, claims: 0, requests: 2 }];
    const expenses = [{ id: 'e1', business_id: BIZ, day: '2026-11-05', kind: 'diesel', amount: 180, liters: 400, note: null }, { id: 'e2', business_id: BIZ, day: '2026-11-18', kind: 'diesel', amount: 130, liters: 380, note: null }];
    const official = [{ month: M, band: 'low', kwh_lbp: 50382, source: '' }, { month: M, band: 'high', kwh_lbp: 55420, source: '' }, { month: '2026-10-01', band: 'low', kwh_lbp: 52622, source: '' }, { month: '2026-10-01', band: 'high', kwh_lbp: 57884, source: '' }];
    const user = { id: UID, email: 'owner@example.com', is_anonymous: false, aud: 'authenticated', role: 'authenticated' };
    const b64u = (o) => btoa(JSON.stringify(o)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
    const jwt = `${b64u({ alg: 'HS256', typ: 'JWT' })}.${b64u({ sub: UID, exp: 4102444800, role: 'authenticated', is_anonymous: false })}.sig`;
    localStorage.setItem('sb-cpqtthvtljbhawhjllbz-auth-token', JSON.stringify({ access_token: jwt, refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: 4102444800, user }));
    localStorage.setItem(`bk:${BIZ}`, bk);
    localStorage.setItem(`bkr:${BIZ}`, JSON.stringify(keyRow));
    localStorage.setItem('lastMode', 'owner');
    return { biz, biz2, keyRow, home, bills, readings, overview, expenses, official, user };
  }, { BIZ, BIZ2, UID, M });
  await page.evaluate(({ LANG, THEME }) => { localStorage.setItem('lang', LANG); localStorage.setItem('theme', THEME); }, { LANG, THEME });
  await page.clock.install({ time: new Date('2026-11-29T10:00:00+02:00') });
  await page.reload();
  await page.waitForTimeout(2500);

  const shot = async (name) => { await page.waitForTimeout(700); await page.screenshot({ path: `${OUT}/${name}.png` }); };
  const goRoute = async (r) => { await page.evaluate((r) => { history.pushState({ r }, ''); dispatchEvent(new PopStateEvent('popstate', { state: { r } })); }, r); await page.waitForTimeout(1200); };
  await shot('01-home');
  await page.screenshot({ path: `${OUT}/01-home-full.png`, fullPage: true });
  for (const r of ['people', 'bills', 'more', 'costs', 'sites', 'reports']) { await goRoute(r); await shot(`02-${r}`); }
  await goRoute('bills');
  const item = page.locator('.item[role=button]').first();
  if (await item.count()) { await item.click(); await shot('03-bill-sheet'); await page.keyboard.press('Escape'); await page.evaluate(() => document.querySelectorAll('.sheet-wrap').forEach((x) => x.remove())); }
  await goRoute('more');
  const row = page.getByText(LANG === 'ar' ? 'مطابقة دفعات' : 'Match Whish', { exact: false }).first();
  if (await row.count()) { await row.click(); await page.waitForTimeout(400);
    await page.fill('textarea[name=msgs]', 'You have received $25.00 from Ahmad (+961 3 111 222). Note: ISH-XXXXXX\n\nOMT: تم استلام 4,340,750 ل.ل. من 81123123');
    await page.getByText(LANG === 'ar' ? 'ابحث عن الفواتير' : 'Find bills').click(); await shot('04-match'); }
  console.log('errors:', JSON.stringify(errs));
  await browser.close();
})();
