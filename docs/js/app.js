(() => {
  'use strict';

  const cfg = window.APP_CONFIG;
  const V = window.Vault;
  const isNative = !!(window.Capacitor && typeof window.Capacitor.isNativePlatform === 'function' && window.Capacitor.isNativePlatform());
  const plugins = (window.Capacitor && window.Capacitor.Plugins) || {};
  let dataVer = 0;
  const READ_RPC = /\/rpc\/(my_subscriptions|my_collector_roles|collector_subscribers|join_preview|am_i_admin|log_event|owner_home|app_context|my_home|collector_home)$/;
  const trackedFetch = (input, init) => {
    const method = ((init && init.method) || (input && input.method) || 'GET').toUpperCase();
    const url = String(typeof input === 'string' ? input : input.url).split('?')[0];
    const write = method !== 'GET' && method !== 'HEAD' && url.includes('/rest/v1/') && !READ_RPC.test(url);
    if (write) dataVer++;
    const res = fetch(input, init);
    return write ? res.finally(() => { dataVer++; }) : res;
  };
  const sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey, {
    global: { fetch: trackedFetch },
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, flowType: 'implicit' }
  });

  const $app = document.getElementById('app');
  const $dock = document.getElementById('dock');
  const $side = document.getElementById('side-nav');
  const $toast = document.getElementById('toast');
  const $langs = document.querySelectorAll('.lang-toggle');

  const store = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch {} },
    del(k) { try { localStorage.removeItem(k); } catch {} }
  };

  const state = {
    lang: store.get('lang') === 'en' ? 'en' : 'ar',
    user: null, pw: null, business: null, bk: null, priv: null,
    subs: [], mode: null, route: 'home', month: currentMonth(),
    invite: null, join: null, people: [],
    cinvite: null, roles: [], role: null, ownBusiness: null, ownBusinesses: [], collectors: [], openBills: [], sent: {}, billFilter: null
  };

  let holdBoot = false;
  let lastUid;

  parseEntryHash();

  function parseEntryHash() {
    const hash = location.hash || '';
    let m = hash.match(/^#\/i\/([A-Z0-9]{24})\.([A-Za-z0-9_-]{43})$/);
    if (m) { state.invite = { token: m[1], sk: m[2] }; return; }
    m = hash.match(/^#\/c\/([A-Z0-9]{24})\.([A-Za-z0-9_-]{43})$/);
    if (m) { state.cinvite = { token: m[1], ck: m[2] }; return; }
    m = hash.match(/^#\/b\/([A-Z0-9]{8})$/);
    if (m) { state.join = m[1]; return; }
    m = hash.match(/^#\/m\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/);
    if (m) { state.scanId = m[1]; history.replaceState(null, '', location.pathname + location.search); return; }
    if (hash.includes('error=')) history.replaceState(null, '', location.pathname + location.search);
  }

  function currentMonth() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }

  function shiftMonth(m, by) {
    const [y, mo] = m.split('-').map(Number);
    const d = new Date(y, mo - 1 + by, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }

  function t(key, vars) {
    let s = (window.I18N[state.lang] && window.I18N[state.lang][key]) || window.I18N.en[key] || key;
    if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
    return s;
  }

  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    if (props) {
      for (const [k, v] of Object.entries(props)) {
        if (v === null || v === undefined || v === false) continue;
        if (k === 'class') el.className = v;
        else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
        else if (k === 'value') el.value = v;
        else if (k === 'checked') el.checked = !!v;
        else el.setAttribute(k, v === true ? '' : String(v));
      }
    }
    for (const kid of kids.flat(3)) {
      if (kid === null || kid === undefined || kid === false) continue;
      el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
    }
    return el;
  }

  const ICONS = {
    home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
    people: 'M15.5 8a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0zM4.5 20a7.5 7.5 0 0 1 15 0',
    bills: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6',
    more: 'M4 7h16M4 12h16M4 17h16',
    bell: 'M6 9a6 6 0 1 1 12 0c0 6 2 7 2 7H4s2-1 2-7zM10 20a2 2 0 0 0 4 0',
    bolt: 'M13 2 4 14h7l-1 8 9-12h-7z',
    tag: 'M3 12V4h8l10 10-8 8zM7.5 8h.01',
    check: 'M5 12.5 10 17l9-10',
    send: 'M21 3 10 14M21 3l-7 18-4-7-7-4z',
    phone: 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z',
    copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
    chat: 'M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z',
    lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
    globe: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18',
    plus: 'M12 5v14M5 12h14',
    camera: 'M4 8h3l2-3h6l2 3h3v11H4zM12 17a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z',
    text: 'M4 7V5h11v2M9.5 5v14M7 19h5M14 12v-1.5h7V12M17.5 10.5V19M16 19h3',
    hash: 'M5 9h14M5 15h14M10 4 8 20M16 4l-2 16',
    mic: 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21',
    wrench: 'M14.5 3.5a5 5 0 0 0-4.6 6.8L3.5 16.7V20.5h3.8l6.4-6.4a5 5 0 0 0 6.8-4.6l-3 1.5-2.6-2.6 1.5-3z',
    power: 'M12 3v8M6.8 6.5a7 7 0 1 0 10.4 0',
    cash: 'M3 7h18v10H3zM12 14.8a2.8 2.8 0 1 0 0-5.6 2.8 2.8 0 0 0 0 5.6zM6.5 10v4M17.5 10v4',
    gauge: 'M4 17a8 8 0 1 1 16 0M12 17l4.5-5.5',
    sun: 'M12 16.5a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zM12 2.5v2M12 19.5v2M4.6 4.6 6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4',
    moon: 'M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z',
    back: 'M15 5 8 12l7 7',
    fwd: 'M9 5l7 7-7 7',
    qr: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2.5v2.5H14zM17.5 17.5H20V20h-2.5zM14 20h2M20 14v2',
    grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
    wallet: 'M4 7h15a1 1 0 0 1 1 1v11H4zM4 7V6a2 2 0 0 1 2-2h10v3M16 13.5h.01',
    calendar: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4'
  };

  function icon(name, cls) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('class', `ic ${cls || ''}`);
    svg.setAttribute('aria-hidden', 'true');
    const p = document.createElementNS(ns, 'path');
    p.setAttribute('d', ICONS[name]);
    svg.append(p);
    return svg;
  }

  const $fab = document.getElementById('fab-slot');

  function sep() { return state.lang === 'ar' ? '، ' : ', '; }

  function render(...nodes) {
    const list = nodes.flat(3).filter((n) => n !== null && n !== undefined && n !== false);
    const fabs = list.filter((n) => n instanceof Element && n.classList.contains('fab'));
    const same = $app.dataset.route === (state.route || '') && !!$app.querySelector('.view:not(.loading)');
    const keep = $app.scrollTop;
    document.body.classList.remove('boot');
    const loading = list.some((n) => n instanceof Element && n.classList.contains('skeleton'));
    $app.replaceChildren(h('div', { class: `view${same ? ' still' : ''}${loading ? ' loading' : ''}` }, list.filter((n) => !fabs.includes(n))));
    $fab.replaceChildren(...fabs);
    $app.dataset.route = state.route || '';
    if (same) $app.scrollTop = keep; else { $app.scrollTop = 0; window.scrollTo(0, 0); }
    countUp();
  }

  function countUp() {
    $app.querySelectorAll('[data-to]').forEach((el) => { el.textContent = money(Number(el.dataset.to) || 0); });
  }


  let toastTimer;
  function toast(msg, kind, action) {
    $toast.replaceChildren(...[h('span', null, msg), action ? h('button', { type: 'button', class: 'toast-act', onclick: () => { $toast.hidden = true; action.fn(); } }, action.label) : null].filter(Boolean));
    $toast.className = `toast ${kind || ''}`;
    $toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { $toast.hidden = true; }, action ? 6500 : 3800);
    if (kind === 'good' && navigator.vibrate) navigator.vibrate(12);
  }

  function errMsg(e) {
    const m = (e && (e.message || e.error_description)) || '';
    if (!navigator.onLine) return t('offline');
    if (m.includes('overpayment')) return t('overpayment');
    if (m.includes('tariff_missing')) return t('tariffMissing');
    if (m.includes('invalid_code')) return t('invalidCode');
    if (m.includes('already_joined')) return t('alreadyJoined');
    if (/expired|invalid.*(otp|token)|token.*invalid/i.test(m)) return t('badCode');
    if (/invalid login/i.test(m)) return t('badLogin');
    if (/email not confirmed/i.test(m)) return t('notConfirmed');
    if (/rate limit|too many/i.test(m)) return t('rateLimit');
    if (/sending .*email|smtp/i.test(m)) return t('emailFail');
    if (/already registered|user already/i.test(m)) return t('emailTaken');
    if (/password/i.test(m)) return t('pwHint');
    return t('error');
  }

  function fail(e) { console.error(e); const m = errMsg(e); if (m === t('error')) logError(e, 'fail'); toast(m, 'bad'); }

  function money(n) { const v = Number(n || 0); return `${v < -0.004 ? '-' : ''}$${Math.abs(v).toFixed(2)}`; }
  function lbp(n, rate) { return Math.round(Number(n || 0) * Number(rate || 0)).toLocaleString('en-US'); }
  function monthDate(m) { return `${m}-01`; }
  function loc() { return state.lang === 'ar' ? 'ar-LB-u-nu-latn' : 'en-GB'; }

  function monthLabel(d) {
    const [y, mo] = String(d).slice(0, 7).split('-').map(Number);
    return new Date(y, mo - 1, 1).toLocaleDateString(loc(), { month: 'long', year: 'numeric' });
  }
  function dateLabel(d) { return new Date(d).toLocaleDateString(loc(), { day: 'numeric', month: 'short' }); }
  function num(v) { const n = Number(String(v).replace(',', '.')); return Number.isFinite(n) ? n : NaN; }
  function clean(v, max) { return String(v || '').trim().slice(0, max); }
  function digits(v) { return String(v || '').replace(/\D/g, ''); }
  function ltr(v) { return v ? `\u2066${v}\u2069` : v; }
  function validPhone(v) { const d = digits(v); return d.length >= 7 && d.length <= 15; }

  function intlPhone(phone) {
    let d = digits(phone);
    if (d.startsWith('00')) d = d.slice(2);
    if (d.startsWith('0')) d = d.slice(1);
    if (d && d.length <= 8) d = `961${d}`;
    return d;
  }

  function waLink(phone, text) {
    const d = intlPhone(phone);
    return `${d ? `https://wa.me/${d}` : 'https://wa.me/'}?text=${encodeURIComponent(text)}`;
  }

  function smsLink(phone, text) { return `sms:+${intlPhone(phone)}?&body=${encodeURIComponent(text)}`; }
  function isPhone() { return isIOS() || /Android/i.test(navigator.userAgent); }
  function clickLink(url) {
    const a = h('a', { href: url, rel: 'noopener' });
    document.body.append(a); a.click(); a.remove();
  }
  function openExternal(url) {
    const wa = url.match(/^https:\/\/wa\.me\/(\d*)\?text=(.*)$/);
    if (wa && (isNative || isPhone())) {
      const app = `whatsapp://send?${wa[1] ? `phone=${wa[1]}&` : ''}text=${wa[2]}`;
      let left = false;
      const away = () => { left = true; };
      document.addEventListener('visibilitychange', away, { once: true });
      window.addEventListener('pagehide', away, { once: true });
      clickLink(app);
      setTimeout(() => {
        document.removeEventListener('visibilitychange', away);
        window.removeEventListener('pagehide', away);
        if (!left && document.visibilityState === 'visible') toast(t('waMissing'), 'warn');
      }, 2500);
      return;
    }
    if (isNative || url.startsWith('sms:')) return clickLink(url);
    window.open(url, '_blank', 'noopener,noreferrer');
  }
  function sendTo(p, text, viaSms) {
    openExternal(viaSms ? smsLink(p.info.phone, text) : waLink(p.info.phone, text));
  }
  function sendButtons(p, text, done) {
    const sms = !!p.sms;
    return [
      h('button', { type: 'button', class: `btn ${sms ? 'sms' : 'wa'} block`, onclick: () => { sendTo(p, text, sms); if (done) done(); } }, icon(sms ? 'send' : 'chat'), sms ? t('openSms') : t('openWhatsApp')),
      h('button', { type: 'button', class: 'link small center-link', onclick: () => { sendTo(p, text, !sms); if (done) done(); } }, sms ? t('useWhatsApp') : t('useSms'))
    ];
  }
  function appUrl() { return isNative || !/^https?:$/.test(location.protocol) ? cfg.publicUrl : `${location.origin}${location.pathname}`; }

  const memo = new Map();
  const homeFresh = {};
  async function cached(key, fn, ttl) {
    const hit = memo.get(key);
    if (hit && hit.ver === dataVer && Date.now() - hit.at < (ttl || 30000)) return hit.val;
    const entry = { ver: dataVer, at: Date.now(), val: fn() };
    memo.set(key, entry);
    try {
      const v = await entry.val;
      entry.done = true; entry.res = v;
      return v;
    } catch (e) { if (memo.get(key) === entry) memo.delete(key); throw e; }
  }
  function peek(key) { const hit = memo.get(key); return hit && hit.done && hit.ver === dataVer ? hit : null; }
  function seed(key, val, at) { memo.set(key, { ver: dataVer, at, val: Promise.resolve(val), done: true, res: val }); }
  function inviteUrl(p) { return `${appUrl()}#/i/${p.invite_code}.${p.sk}`; }
  function joinUrl() { return `${appUrl()}#/b/${state.business.join_code}`; }

  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); toast(t('copied'), 'good'); }
    catch { toast(text); }
  }

  async function shareText(text) {
    if (isNative && plugins.Share) { try { await plugins.Share.share({ text }); } catch {} return; }
    if (navigator.share) { try { await navigator.share({ text }); } catch {} return; }
    openExternal(waLink('', text));
  }

  function busy(btn, on) { if (btn) { btn.disabled = on; btn.classList.toggle('loading', on); } }

  function field(label, control, hint) {
    return h('label', { class: 'field' }, h('span', null, label), control, hint ? h('small', null, hint) : null);
  }

  function input(name, props) { return h('input', Object.assign({ name, autocomplete: 'off' }, props || {})); }

  function formData(form) {
    const o = {};
    for (const el of form.elements) {
      if (!el.name) continue;
      if (el.type === 'radio') { if (el.checked) o[el.name] = el.value; } else o[el.name] = el.type === 'checkbox' ? el.checked : el.value;
    }
    return o;
  }

  function segmented(name, options, value) {
    return h('div', { class: 'seg' }, options.map(([val, label]) => h('label', null,
      h('input', { type: 'radio', name, value: val, checked: val === value }), h('span', null, label))));
  }

  function sheet(title, body) {
    const close = () => { wrap.classList.remove('open'); setTimeout(() => wrap.remove(), 240); };
    const wrap = h('div', { class: 'sheet-wrap', onclick: (e) => { if (e.target === wrap) close(); } },
      h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true' },
        h('div', { class: 'grab' }),
        h('div', { class: 'sheet-head' }, h('h3', null, title),
          h('button', { class: 'icon-btn', type: 'button', onclick: close, 'aria-label': t('close') }, '✕')),
        body));
    document.body.append(wrap);
    swipeToClose(wrap.firstChild, close);
    requestAnimationFrame(() => wrap.classList.add('open'));
    return close;
  }

  function swipeToClose(el, close) {
    let y0 = null; let t0 = 0; let dy = 0; let dragging = false; let fromHead = false;
    const reset = () => { y0 = null; dragging = false; dy = 0; };
    el.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1 || window.innerWidth >= 900) return;
      y0 = e.touches[0].clientY; t0 = Date.now(); dy = 0; dragging = false;
      fromHead = !!e.target.closest('.grab, .sheet-head');
    }, { passive: true });
    el.addEventListener('touchmove', (e) => {
      if (y0 === null) return;
      const d = e.touches[0].clientY - y0;
      if (!dragging) {
        if (d > 6 && (el.scrollTop <= 0 || fromHead)) {
          dragging = true;
          el.style.transition = 'none';
          if (document.activeElement && el.contains(document.activeElement)) document.activeElement.blur();
        } else if (Math.abs(d) > 6) { y0 = null; return; } else return;
      }
      dy = Math.max(0, d);
      el.style.transform = `translateY(${dy}px)`;
      if (e.cancelable) e.preventDefault();
    }, { passive: false });
    const end = () => {
      if (!dragging) { reset(); return; }
      const fast = dy / Math.max(1, Date.now() - t0) > 0.5;
      el.style.transition = '';
      el.style.transform = '';
      if (dy > 110 || (fast && dy > 40)) close();
      reset();
    };
    el.addEventListener('touchend', end);
    el.addEventListener('touchcancel', end);
  }

  function closeSheets() {
    const open = document.querySelectorAll('.sheet-wrap');
    open.forEach((w) => w.remove());
    return open.length > 0;
  }

  function confirmBox(msg, yesLabel, tone) {
    return new Promise((resolve) => {
      let close;
      const yes = h('button', { class: `btn ${tone || 'danger'}`, type: 'button', onclick: () => { close(); resolve(true); } }, yesLabel || t('delete'));
      const no = h('button', { class: 'btn ghost', type: 'button', onclick: () => { close(); resolve(false); } }, t('cancel'));
      close = sheet(t('sure'), h('div', { class: 'stack' }, h('p', null, msg), h('div', { class: 'grid2' }, no, yes)));
    });
  }

  function monthSwitch(onChange) {
    const step = (by) => () => { state.month = shiftMonth(state.month, by); onChange(); };
    return h('div', { class: 'month' },
      h('button', { type: 'button', class: 'icon-btn flip', onclick: step(-1), 'aria-label': t('prevMonth') }, icon('back')),
      h('strong', null, monthLabel(monthDate(state.month))),
      h('button', { type: 'button', class: 'icon-btn flip', onclick: step(1), 'aria-label': t('nextMonth') }, icon('fwd')));
  }

  function head(title, right, back) {
    return h('div', { class: 'head' },
      back ? h('button', { type: 'button', class: 'icon-btn flip', onclick: () => go(back), 'aria-label': t('back') }, icon('back')) : null,
      h('h1', null, title), h('div', { class: 'head-right' }, right || null));
  }

  function avatar(name) {
    const s = String(name || '?').trim() || '?';
    let hue = 0;
    for (let i = 0; i < s.length; i++) hue = (hue * 31 + s.charCodeAt(i)) % 360;
    const el = h('span', { class: 'avatar' }, s.slice(0, 1).toUpperCase());
    el.style.setProperty('--hue', String(hue));
    return el;
  }

  function empty(text, action) { return h('div', { class: 'empty' }, h('p', null, text), action || null); }

  function applyLang() {
    document.documentElement.lang = state.lang;
    document.documentElement.dir = state.lang === 'ar' ? 'rtl' : 'ltr';
    $langs.forEach((b) => { b.textContent = state.lang === 'ar' ? 'English' : 'العربية'; });
    document.querySelectorAll('.brand-name').forEach((b) => { b.textContent = t('app'); });
    document.title = t('app');
    applyDisplayPrefs();
  }

  function switchLang() {
    state.lang = state.lang === 'ar' ? 'en' : 'ar';
    store.set('lang', state.lang);
    route();
    refreshPush();
  }

  $langs.forEach((b) => b.addEventListener('click', switchLang));

  const ownerTabs = [['home', 'tabToday', 'home'], ['bills', 'tabBilling', 'bills'], ['fab'], ['people', 'tabPeople', 'people'], ['costs', 'tabMoney', 'cash']];
  const subTabs = [['mybills', 'tabBills', 'bills'], ['subnotices', 'tabNotices', 'bell'], ['more', 'tabMore', 'more']];
  const canCollect = () => state.mode === 'owner' || !!(state.role && state.role.can_collect !== false);
  const canRead = () => state.mode === 'owner' || !!(state.role && state.role.can_read);
  function collectorTabs() {
    return [canCollect() ? ['collect', 'tabCollect', 'bills'] : null, canRead() ? ['readings', 'tabReadings', 'camera'] : null, canCollect() ? ['today', 'tabToday', 'check'] : null, ['more', 'tabMore', 'more']].filter(Boolean);
  }
  function activeTab() {
    if (state.mode === 'collector') return state.route === 'round' ? 'collect' : state.route;
    return parents[state.route] || state.route;
  }
  const parents = { readings: 'home', notices: 'more', invite: 'more', collectors: 'more', reports: 'more', round: 'bills', late: 'home', logs: 'more', sites: 'more', admin: 'more' };
  const PAY = 'id, bill_id, amount, method, note, paid_at, collector_id, lbp_amount, lbp_rate';

  const $lens = h('span', { class: 'lens', 'aria-hidden': 'true' });
  let navList = [];

  function drawNav(show) {
    const list = show === false || !state.user ? null : state.mode === 'owner' && state.bk ? ownerTabs : state.mode === 'collector' ? collectorTabs() : state.mode === 'subscriber' ? subTabs : null;
    document.body.classList.toggle('has-nav', !!list);
    const hasFab = !!list && list.some((x) => x[0] === 'fab');
    document.body.classList.toggle('nav-fab', hasFab);
    navList = list || [];
    if (!list) { $dock.replaceChildren(); $side.replaceChildren(); return; }
    const active = activeTab();
    const btn = ([r, k, ic]) => (r === 'fab'
      ? h('button', { type: 'button', class: 'tab fab', onclick: quickAdd, 'aria-label': t('qkTitle') }, icon('plus'))
      : h('button', { type: 'button', class: active === r ? 'tab on' : 'tab', onclick: () => go(r), 'aria-current': active === r ? 'page' : null }, icon(ic), h('span', null, t(k))));
    const tabsOnly = list.filter((x) => x[0] !== 'fab');
    $dock.style.setProperty('--n', String(list.length));
    $dock.replaceChildren(...(hasFab ? [] : [$lens]), ...list.map(btn));
    $side.replaceChildren(...tabsOnly.map(btn));
    if (hasFab) return;
    const idx = list.findIndex(([r]) => r === active);
    requestAnimationFrame(() => {
      $lens.style.opacity = idx < 0 ? '0' : '1';
      if (idx >= 0) $lens.style.transform = `translateX(${(state.lang === 'ar' ? -idx : idx) * 100}%)`;
    });
  }

  function quickAdd() {
    const close = sheet(t('qkTitle'), h('div', { class: 'stack' },
      h('div', { class: 'qa-grid' },
        qaCard('cash', t('qkPay'), t('qkPaySub'), () => { close(); go('round'); }, true),
        qaCard('camera', t('qkRead'), t('qkReadSub'), () => { close(); go('readings'); }),
        qaCard('plus', t('qkAdd'), t('qkAddSub'), () => { close(); personForm(null, () => route()); }),
        qaCard('wrench', t('qkExp'), t('qkExpSub'), () => { close(); go('costs'); })),
      h('div', { class: 'card flush' },
        qaRow('qr', t('qrScan'), () => { close(); scanAndOpen(); }),
        qaRow('power', t('qkNotice'), () => { close(); go('notices'); }),
        qaRow('check', t('matchTitle'), () => { close(); matchSheet(); }))));
  }

  function qaCard(ic, title, sub, onclick, pri) {
    return h('button', { type: 'button', class: `qa-big ${pri ? 'pri' : ''}`, onclick },
      icon(ic), h('span', { class: 'qa-bt' }, h('strong', null, title), h('small', null, sub)));
  }

  function qaRow(ic, title, onclick) {
    return h('button', { type: 'button', class: 'item', onclick },
      h('span', { class: 'row-ic' }, icon(ic)), h('span', { class: 'grow' }, h('strong', null, title)),
      h('span', { class: 'chev flip' }, icon('fwd')));
  }

  let drag = null;
  let dragEnd = 0;

  function dragStop() {
    $dock.classList.remove('dragging');
    $dock.querySelectorAll('.tab').forEach((el) => el.classList.remove('over'));
    drag = null;
  }

  function dragIndex(d) {
    const near = Math.round(d.pos / d.w);
    return state.lang === 'ar' ? d.n - 1 - near : near;
  }

  $dock.addEventListener('pointerdown', (e) => {
    if (!navList.length || window.innerWidth >= 900 || document.body.classList.contains('nav-fab') || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const r = $dock.getBoundingClientRect();
    drag = { id: e.pointerId, x0: e.clientX, left: r.left + 6, w: (r.width - 12) / navList.length, n: navList.length, moved: false, pos: 0 };
  });

  $dock.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.moved && Math.abs(e.clientX - drag.x0) < 8) return;
    if (!drag.moved) {
      drag.moved = true;
      try { $dock.setPointerCapture(e.pointerId); } catch {}
      $dock.classList.add('dragging');
    }
    const max = (drag.n - 1) * drag.w;
    drag.pos = Math.max(0, Math.min(max, e.clientX - drag.left - drag.w / 2));
    $lens.style.transform = `translateX(${state.lang === 'ar' ? drag.pos - max : drag.pos}px)`;
    const idx = dragIndex(drag);
    $dock.querySelectorAll('.tab').forEach((el, i) => el.classList.toggle('over', i === idx));
  });

  function dragDone(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag;
    dragStop();
    if (!d.moved) return;
    dragEnd = Date.now();
    const target = navList[dragIndex(d)];
    if (e.type === 'pointerup' && target && target[0] !== activeTab()) {
      if (navigator.vibrate) navigator.vibrate(8);
      go(target[0]);
    } else drawNav();
  }

  $dock.addEventListener('pointerup', dragDone);
  $dock.addEventListener('pointercancel', dragDone);
  $dock.addEventListener('click', (e) => { if (Date.now() - dragEnd < 400) { e.stopPropagation(); e.preventDefault(); } }, true);

  function defaultRoute() { return state.mode === 'owner' ? 'home' : state.mode === 'collector' ? (canCollect() ? 'collect' : 'readings') : 'mybills'; }

  function go(r) {
    if (r !== state.route) history.pushState({ r }, '');
    state.route = r;
    route();
  }

  window.addEventListener('hashchange', () => {
    if (!/^#\/m\//.test(location.hash)) return;
    parseEntryHash();
    if (state.scanId) route();
  });

  window.addEventListener('popstate', (e) => {
    if (closeSheets()) { history.pushState({ r: state.route }, ''); return; }
    state.route = (e.state && e.state.r) || defaultRoute();
    route();
  });

  async function route() {
    applyLang();
    if (stopVoice) stopVoice();
    try {
      if (!state.user) { drawNav(false); return viewWelcome(); }
      if (state.cinvite) { drawNav(false); return await handleCollectorInvite(); }
      if (state.invite) { drawNav(false); return await handleInvite(); }
      if (state.join) { drawNav(false); return await viewJoin(state.join); }
      if (!state.mode) { drawNav(false); return state.user.is_anonymous ? viewEnterCode() : viewCreateBusiness(); }
      applyMode();
      if (state.mode === 'owner' && !state.bk) { drawNav(false); if (!(await ensureKeys())) return; }
      const views = state.mode === 'owner'
        ? { home: viewHome, people: viewPeople, bills: viewBills, more: viewMore, readings: viewReadings, notices: viewNotices, invite: viewInviteAll, collectors: viewCollectors, reports: viewReports, round: viewRound, late: viewLate, costs: viewCosts, logs: viewLogs, sites: viewSites, admin: viewAdmin }
        : state.mode === 'collector'
          ? Object.assign({ more: viewMore, logs: viewLogs, admin: viewAdmin }, canCollect() ? { collect: viewCollect, today: viewToday, round: viewRound } : {}, canRead() ? { readings: viewReadings } : {})
          : { mybills: viewMyBills, subnotices: viewSubNotices, more: viewMore, logs: viewLogs, admin: viewAdmin };
      if (!views[state.route]) state.route = defaultRoute();
      drawNav();
      if (!navigator.onLine && state.route !== 'readings') return viewOffline();
      if ($app.dataset.route !== state.route || !$app.querySelector('.head')) render(head(pageTitle(state.route)), h('div', { class: 'skeleton' }), h('div', { class: 'skeleton short' }));
      await views[state.route]();
      if (state.scanId && (state.mode === 'owner' || state.mode === 'collector')) { const id = state.scanId; state.scanId = null; openScanned(id); }
    } catch (e) {
      if (isNetErr(e) && state.user && state.mode) return viewOffline();
      fail(e);
    }
  }

  function pageTitle(r) {
    const name = state.business ? state.business.name : t('app');
    const titles = {
      home: name, collect: name, people: t('tabPeople'), bills: t('tabBills'), mybills: t('tabBills'), more: t('tabMore'),
      readings: t('stepReadings'), notices: t('tabNotices'), subnotices: t('tabNotices'), invite: t('inviteAll'), collectors: t('collectors'),
      reports: t('reports'), round: t('round'), late: t('lateTitle'), costs: t('costsTitle'), sites: t('sitesTitle'), logs: t('appLogs'), admin: t('adminTitle'), today: t('tabToday')
    };
    return titles[r] || t('app');
  }

  function viewOffline() {
    render(head(t('app')),
      h('div', { class: 'card stack center-card' },
        h('h2', null, t('offline')), h('p', { class: 'muted' }, t('offlineBody')),
        state.mode === 'owner' && state.route !== 'readings' ? h('button', { type: 'button', class: 'btn primary block', onclick: () => go('readings') }, t('stepReadings')) : null,
        h('button', { type: 'button', class: 'btn ghost block', onclick: () => route() }, t('retry'))));
  }

  async function loadContext() {
    const uid = state.user.id;
    let biz; let subs; let roles;
    try {
      if (!navigator.onLine) throw new Error('Failed to fetch');
      const ctx = await sb.rpc('app_context');
      if (ctx.error) throw ctx.error;
      const list = ctx.data.businesses || (ctx.data.business ? [ctx.data.business] : []);
      const pick = store.get(`obiz:${uid}`);
      state.ownBusinesses = list;
      biz = { data: list.find((x) => x.id === pick) || list[0] || null };
      subs = { data: ctx.data.subscriptions || [] };
      roles = { data: ctx.data.roles || [] };
      state.isAdmin = ctx.data.admin === true;
      if (biz.data) store.set(`ctx:${uid}`, JSON.stringify(biz.data));
    } catch (e) {
      const cached = isNetErr(e) ? store.get(`ctx:${uid}`) : null;
      if (!cached) throw e;
      biz = { data: JSON.parse(cached) }; subs = { data: [] }; roles = { data: [] };
      if (!state.ownBusinesses.some((x) => x.id === biz.data.id)) state.ownBusinesses = [biz.data];
    }
    state.ownBusiness = biz.data;
    state.subs = subs.data || [];
    for (const s of state.subs) {
      s.sk = store.get(`sk:${s.id}`);
      s.info = (await V.dec(s.sk, s.enc)) || {};
    }
    state.roles = [];
    for (const r of roles.data || []) {
      const bk = ((await V.dec(store.get(`ck:${r.id}`), r.wbk)) || {}).k;
      if (!bk) continue;
      r.bk = bk;
      r.name = ((await V.dec(bk, r.name_enc)) || {}).name || '';
      state.roles.push(r);
    }
    if (store.get('push') && store.get('push') !== uid) refreshPush();
    const ok = { owner: !!state.ownBusiness, collector: state.roles.length > 0, subscriber: state.subs.length > 0 };
    if (!state.mode || !ok[state.mode]) {
      state.mode = ok.owner ? 'owner' : ok.collector ? 'collector' : ok.subscriber ? 'subscriber' : null;
      state.route = defaultRoute();
    }
    applyMode();
  }

  function applyMode() {
    if (state.mode) store.set('lastMode', state.mode);
    if (state.mode === 'collector' && state.roles.length) {
      state.role = state.roles[0];
      state.business = state.role.business;
      state.bk = state.role.bk;
      state.priv = null;
      return;
    }
    if (state.role) { state.bk = null; state.role = null; }
    state.business = state.ownBusiness;
  }

  function setOwnBiz(data) {
    const i = state.ownBusinesses.findIndex((x) => x.id === data.id);
    if (i >= 0) state.ownBusinesses[i] = data; else state.ownBusinesses.push(data);
    if (!state.ownBusiness || state.ownBusiness.id === data.id) state.ownBusiness = data;
    if (state.business && state.business.id === data.id) state.business = data;
    if (state.ownBusiness && state.ownBusiness.id === data.id) store.set(`ctx:${state.user.id}`, JSON.stringify(data));
  }

  function switchBusiness(b, r) {
    if (!b) return;
    store.set(`obiz:${state.user.id}`, b.id);
    store.set(`ctx:${state.user.id}`, JSON.stringify(b));
    Object.assign(state, { ownBusiness: b, business: b, mode: 'owner', bk: null, priv: null, people: [], collectors: [], openBills: [], payClaims: [], readClaims: [], sent: {} });
    go(r || 'home');
  }

  function isNetErr(e) {
    return !navigator.onLine || /failed to fetch|networkerror|load failed|fetch/i.test((e && e.message) || '');
  }

  function hero(sub) {
    return h('section', { class: 'welcome' },
      h('div', { class: 'logo' }, icon('bolt')),
      h('h1', null, t('app')), sub ? h('p', { class: 'muted' }, sub) : null);
  }

  function viewWelcome() {
    render(hero(t('tagline')),
      h('button', { type: 'button', class: 'choice', onclick: () => viewEnterCode() },
        h('span', { class: 'choice-ic' }, icon('home')),
        h('span', null, h('strong', null, t('iSubscribe')), h('small', null, t('iSubscribeSub')))),
      h('button', { type: 'button', class: 'choice', onclick: () => viewAuth('signin') },
        h('span', { class: 'choice-ic' }, icon('bolt')),
        h('span', null, h('strong', null, t('iOwn')), h('small', null, t('iOwnSub')))),
      h('p', { class: 'secure-note' }, icon('lock'), t('secureNote')));
  }

  function viewEnterCode() {
    const code = input('code', { required: true, maxlength: 200, autocapitalize: 'characters', class: 'code-input', placeholder: 'ABCD2345' });
    const btn = h('button', { type: 'submit', class: 'btn primary block' }, t('continue'));
    const back = state.user && state.subs.length
      ? h('button', { type: 'button', class: 'link', onclick: () => { state.mode = 'subscriber'; route(); } }, t('back'))
      : state.user && state.ownBusiness
        ? h('button', { type: 'button', class: 'link', onclick: () => { state.mode = 'owner'; route(); } }, t('back'))
        : state.user
          ? h('button', { type: 'button', class: 'link', onclick: signOut }, t('signOut'))
          : h('button', { type: 'button', class: 'link', onclick: viewWelcome }, t('back'));
    drawNav(false);
    render(hero(),
      h('form', { class: 'card stack', novalidate: true, onsubmit: async (e) => {
        e.preventDefault();
        const raw = code.value.trim();
        const link = raw.match(/#\/i\/([A-Z0-9]{24})\.([A-Za-z0-9_-]{43})/);
        const joinLink = raw.match(/#\/b\/([A-Z0-9]{8})/);
        const colLink = raw.match(/#\/c\/([A-Z0-9]{24})\.([A-Za-z0-9_-]{43})/);
        const plain = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
        if (colLink) state.cinvite = { token: colLink[1], ck: colLink[2] };
        else if (link) state.invite = { token: link[1], sk: link[2] };
        else if (joinLink) state.join = joinLink[1];
        else if (plain.length === 8) state.join = plain;
        else return toast(t('invalidCode'), 'bad');
        busy(btn, true);
        try { await ensureSession(); await route(); }
        catch (err) { state.invite = null; state.join = null; state.cinvite = null; fail(err); }
        finally { busy(btn, false); }
      } },
        h('h2', null, t('enterCode')), h('p', { class: 'muted' }, t('enterCodeHint')),
        code, btn),
      back);
  }

  async function ensureSession() {
    if (state.user) return;
    holdBoot = true;
    try {
      const { data, error } = await sb.auth.signInAnonymously();
      if (error) throw error;
      state.user = data.user;
      lastUid = state.user.id;
      await loadContext();
    } finally { holdBoot = false; }
  }

  function personFields(info, forOwner) {
    return [
      field(forOwner ? t('subName') : t('yourName'), input('name', { required: true, maxlength: 80, value: info.name || '', autocomplete: forOwner ? 'off' : 'name' }), forOwner ? t('subNameHint') : null),
      field(t('phone'), input('phone', { type: 'tel', required: true, maxlength: 20, inputmode: 'tel', value: info.phone || '', placeholder: '03 123 456', autocomplete: forOwner ? 'off' : 'tel' }), forOwner ? t('phoneHintOwner') : t('phoneHint')),
      h('div', { class: 'grid2' },
        field(t('building'), input('building', { maxlength: 80, value: info.building || '' })),
        field(t('floor'), input('floor', { maxlength: 20, value: info.floor || '' })))
    ];
  }

  function readPerson(d, base) {
    if (!clean(d.name, 80)) { toast(t('nameRequired'), 'bad'); return null; }
    if (!validPhone(d.phone)) { toast(t('phoneRequired'), 'bad'); return null; }
    return Object.assign({}, base || {}, {
      name: clean(d.name, 80), phone: clean(d.phone, 20), building: clean(d.building, 80), floor: clean(d.floor, 20)
    });
  }

  async function handleCollectorInvite() {
    const inv = state.cinvite;
    state.cinvite = null;
    const { data, error } = await sb.rpc('open_collector_invite', { p_token: inv.token });
    if (error) { fail(error); return route(); }
    store.set(`ck:${data}`, inv.ck);
    state.mode = 'collector'; state.route = 'collect';
    await loadContext();
    route();
  }

  async function handleInvite() {
    const inv = state.invite;
    const { data, error } = await sb.rpc('open_invite', { p_token: inv.token });
    if (error) { state.invite = null; fail(error); return route(); }
    store.set(`sk:${data.id}`, inv.sk);
    if (data.state === 'linked') {
      state.invite = null; state.mode = 'subscriber'; state.route = 'mybills';
      await loadContext();
      return route();
    }
    const info = (await V.dec(inv.sk, data.enc)) || {};
    const btn = h('button', { type: 'submit', class: 'btn primary block' }, t('acceptContinue'));
    render(hero(),
      h('form', { class: 'card stack', novalidate: true, onsubmit: async (e) => {
        e.preventDefault();
        const next = readPerson(formData(e.target), info);
        if (!next) return;
        busy(btn, true);
        try {
          const res = await sb.rpc('accept_invite', { p_token: inv.token, p_enc: await V.enc(inv.sk, next) });
          if (res.error) throw res.error;
          state.invite = null; state.mode = 'subscriber'; state.route = 'mybills';
          await loadContext();
          toast(t('welcomeIn'), 'good');
          route();
        } catch (err) { fail(err); } finally { busy(btn, false); }
      } },
        h('h2', null, t('invitedBy', { biz: data.business.name })),
        h('p', { class: 'muted' }, t('confirmDetails')),
        personFields(info), btn));
  }

  async function viewJoin(code) {
    const { data, error } = await sb.rpc('join_preview', { p_code: code });
    if (error || !data || !data.pub) { state.join = null; toast(t('invalidCode'), 'bad'); return route(); }
    const btn = h('button', { type: 'submit', class: 'btn primary block' }, t('sendRequest'));
    render(hero(),
      h('form', { class: 'card stack', novalidate: true, onsubmit: async (e) => {
        e.preventDefault();
        const info = readPerson(formData(e.target));
        if (!info) return;
        busy(btn, true);
        try {
          const sk = V.genKey();
          const res = await sb.rpc('request_join', { p_code: code, p_enc: await V.enc(sk, info), p_jk: await V.seal(data.pub, { k: sk }) });
          if (res.error) throw res.error;
          store.set(`sk:${res.data}`, sk);
          state.join = null; state.mode = 'subscriber'; state.route = 'mybills';
          await loadContext();
          route();
        } catch (err) {
          fail(err);
          if (/already_joined/.test(err.message || '')) { state.join = null; route(); }
        } finally { busy(btn, false); }
      } },
        h('h2', null, t('joinBiz', { biz: data.name })),
        h('p', { class: 'muted' }, t('joinHint')),
        personFields({}), btn),
      h('button', { type: 'button', class: 'link', onclick: () => { state.join = null; route(); } }, t('cancel')));
  }

  function viewAuth(mode) {
    const isUp = mode === 'signup';
    const isReset = mode === 'reset';
    const email = input('email', { type: 'email', required: true, autocomplete: 'email', inputmode: 'email' });
    const pw = isReset ? null : input('password', { type: 'password', required: true, minlength: 10, autocomplete: isUp ? 'new-password' : 'current-password' });
    const btn = h('button', { type: 'submit', class: 'btn primary block' }, isReset ? t('sendCode') : isUp ? t('signUp') : t('signIn'));
    render(hero(t('ownerArea')),
      h('form', { class: 'card stack', novalidate: true, onsubmit: async (e) => {
        e.preventDefault();
        const em = clean(email.value, 254).toLowerCase();
        if (!email.checkValidity()) return toast(t('emailInvalid'), 'bad');
        if (pw && pw.value.length < 10) return toast(t('pwHint'), 'bad');
        busy(btn, true);
        try {
          if (isReset) {
            const { error } = await sb.auth.resetPasswordForEmail(em, { redirectTo: appUrl() });
            if (error) throw error;
            toast(t('codeSent'), 'good');
            viewVerify(em, 'recovery');
          } else if (isUp) {
            state.pw = pw.value;
            const { data, error } = await sb.auth.signUp({ email: em, password: pw.value, options: { emailRedirectTo: appUrl() } });
            if (error) throw error;
            if (!data.session) { toast(t('codeSent'), 'good'); viewVerify(em, 'signup'); }
          } else {
            state.pw = pw.value;
            const { error } = await sb.auth.signInWithPassword({ email: em, password: pw.value });
            if (error && /email not confirmed/i.test(error.message || '')) {
              await sb.auth.resend({ type: 'signup', email: em });
              toast(t('codeSent'), 'good');
              return viewVerify(em, 'signup');
            }
            if (error) throw error;
          }
        } catch (err) { fail(err); } finally { busy(btn, false); }
      } },
        h('h2', null, isReset ? t('forgot') : isUp ? t('signUp') : t('signIn')),
        field(t('email'), email),
        pw ? field(t('password'), pw, isUp ? t('pwHint') : null) : null,
        btn,
        h('div', { class: 'row between' },
          h('button', { type: 'button', class: 'link', onclick: () => viewAuth(isUp || isReset ? 'signin' : 'signup') }, isUp || isReset ? t('haveAccount') : t('noAccount')),
          !isUp && !isReset ? h('button', { type: 'button', class: 'link', onclick: () => viewAuth('reset') }, t('forgot')) : null)),
      h('button', { type: 'button', class: 'link', onclick: viewWelcome }, t('back')));
  }

  function viewVerify(em, kind) {
    const isRec = kind === 'recovery';
    const code = input('code', { required: true, maxlength: 10, inputmode: 'numeric', autocomplete: 'one-time-code', class: 'code-input' });
    const pw = isRec ? input('password', { type: 'password', required: true, minlength: 10, autocomplete: 'new-password' }) : null;
    const btn = h('button', { type: 'submit', class: 'btn primary block' }, isRec ? t('save') : t('verify'));
    const resend = h('button', { type: 'button', class: 'link', onclick: async () => {
      busy(resend, true);
      try {
        const { error } = isRec ? await sb.auth.resetPasswordForEmail(em, { redirectTo: appUrl() }) : await sb.auth.resend({ type: 'signup', email: em });
        if (error) throw error;
        toast(t('codeSent'), 'good');
      } catch (err) { fail(err); } finally { busy(resend, false); }
    } }, t('resendCode'));
    render(hero(),
      h('form', { class: 'card stack', novalidate: true, onsubmit: async (e) => {
        e.preventDefault();
        const c = digits(code.value);
        if (c.length < 6) return toast(t('badCode'), 'bad');
        if (pw && pw.value.length < 10) return toast(t('pwHint'), 'bad');
        busy(btn, true);
        try {
          if (isRec) { holdBoot = true; state.pw = pw.value; }
          const { error } = await sb.auth.verifyOtp({ email: em, token: c, type: isRec ? 'recovery' : 'email' });
          if (error) throw error;
          if (isRec) {
            const { error: upErr } = await sb.auth.updateUser({ password: pw.value });
            if (upErr) throw upErr;
            toast(t('passwordUpdated'), 'good');
            await boot(true);
          }
        } catch (err) { fail(err); } finally { holdBoot = false; busy(btn, false); }
      } },
        h('h2', null, isRec ? t('newPassword') : t('verifyEmail')),
        h('p', { class: 'muted' }, t('codeHint', { email: em })),
        field(t('code'), code),
        pw ? field(t('newPassword'), pw, t('pwHint')) : null,
        btn,
        h('div', { class: 'row between' }, resend, h('button', { type: 'button', class: 'link', onclick: () => viewAuth('signin') }, t('back')))));
  }

  function addBusinessSheet() {
    const cur = state.ownBusiness || {};
    const save = h('button', { type: 'submit', class: 'btn primary block' }, t('create'));
    const close = sheet(t('addSite'), h('form', { class: 'stack', novalidate: true, onsubmit: async (e) => {
      e.preventDefault();
      const d = formData(e.target);
      const rate = num(d.lbp_rate);
      if (!clean(d.name, 120)) return toast(t('nameRequired'), 'bad');
      if (state.ownBusinesses.some((x) => x.name.trim().toLowerCase() === clean(d.name, 120).toLowerCase())) return toast(t('siteNameTaken'), 'bad');
      if (!validPhone(d.phone)) return toast(t('phoneRequired'), 'bad');
      if (!(rate > 0)) return toast(t('required'), 'bad');
      busy(save, true);
      try {
        const row = { name: clean(d.name, 120), phone: clean(d.phone, 30), area: clean(d.area, 120) || null, lbp_rate: rate };
        if (cur.band) row.band = cur.band;
        const { data, error } = await sb.from('businesses').insert(row).select().single();
        if (error) {
          if (/too_many_requests/.test(error.message || '')) return toast(t('siteLimit'), 'bad');
          throw error;
        }
        state.ownBusinesses.push(data);
        close(); toast(t('siteAdded', { name: data.name }), 'good');
        switchBusiness(data);
      } catch (err) { fail(err); } finally { busy(save, false); }
    } },
      h('p', { class: 'muted' }, t('addSiteBody')),
      field(t('businessName'), input('name', { required: true, maxlength: 120, placeholder: t('siteNameHint') })),
      field(t('phone'), input('phone', { type: 'tel', required: true, maxlength: 30, inputmode: 'tel', value: cur.phone || '' })),
      field(t('area'), input('area', { maxlength: 120 })),
      field(t('lbpRate'), input('lbp_rate', { type: 'number', step: '1', min: '1', value: cur.lbp_rate || '89500', inputmode: 'decimal' })),
      save));
  }

  async function viewSites() {
    const m = monthDate(state.month);
    const again = () => viewSites().catch(fail);
    const { data, error } = await sb.rpc('owner_overview', { p_month: m });
    if (error) throw error;
    const rows = data || [];
    const sum = (f) => rows.reduce((a, x) => a + Number(x[f] || 0), 0);
    const collected = sum('collected'); const costs = sum('costs'); const billed = sum('billed');
    const stat = (label, value, cls) => h('div', { class: 'item static' }, h('div', { class: 'grow' }, h('span', null, label)), h('strong', { class: `amount ${cls || ''}` }, value));
    const pct = (a, b) => (b > 0 ? `${Math.round((a / b) * 100)}%` : '—');
    const card = (x) => {
      const here = state.ownBusiness && x.id === state.ownBusiness.id;
      const profit = Number(x.collected) - Number(x.costs);
      const cap = Number(x.capacity_amps) || 0;
      const todo = Number(x.claims) + Number(x.requests);
      return h('section', { class: 'card flush' },
        h('h3', { class: 'card-title' }, x.name, here ? h('span', { class: 'badge' }, t('siteHere')) : todo ? h('span', { class: 'badge' }, todo) : null),
        x.area ? h('p', { class: 'muted small pad' }, x.area) : null,
        stat(t('siteSubs'), `${t('subsN', { n: x.subs })} · ${ltr(cap ? `${x.amps}/${cap} A` : `${x.amps} A`)}`, cap && Number(x.amps) > cap ? 'bad' : ''),
        stat(t('collectedOfBilled'), ltr(`${money(x.collected)} / ${money(x.billed)} · ${pct(Number(x.collected), Number(x.billed))}`), 'ok'),
        Number(x.open_total) > 0 ? stat(t('siteUnpaid', { n: x.open_count }), money(x.open_total), 'bad') : null,
        stat(t('costsTotal'), money(x.costs)),
        Number(x.liters) > 0 && Number(x.kwh) > 0 ? stat(t('kwhPerLiter'), (Number(x.kwh) / Number(x.liters)).toFixed(1)) : null,
        stat(t('profitShort'), money(profit), profit >= 0 ? 'ok' : 'bad'),
        todo ? h('p', { class: 'warn-text small pad' }, t('siteTodo', { c: x.claims, r: x.requests })) : null,
        h('div', { class: 'pad' }, here
          ? h('button', { type: 'button', class: 'btn ghost block', onclick: () => go('home') }, t('siteOpen'))
          : h('button', { type: 'button', class: 'btn primary block', onclick: () => switchBusiness(state.ownBusinesses.find((b) => b.id === x.id) || x) }, t('siteSwitch'))));
    };
    render(head(t('sitesTitle'), monthSwitch(again), 'more'),
      h('div', { class: 'cols' },
        h('div', { class: 'stack' },
          rows.length > 1 ? h('section', { class: `hero-card ${collected - costs >= 0 ? 'clear' : ''}` },
            h('small', null, t('sitesProfit', { n: rows.length })),
            h('div', { class: 'hero-num' }, money(collected - costs)),
            h('div', { class: 'row between' }, h('span', null, t('collectedOfBilled')), h('strong', { class: 'amount' }, ltr(`${money(collected)} / ${money(billed)}`)))) : null,
          rows.length > 1 ? h('section', { class: 'card flush' },
            stat(t('costsTotal'), money(costs), costs > 0 ? 'bad' : ''),
            stat(t('siteUnpaidAll'), money(sum('open_total')), sum('open_total') > 0 ? 'bad' : ''),
            stat(t('siteSubs'), `${t('subsN', { n: sum('subs') })} · ${ltr(`${sum('amps')} A`)}`)) : null,
          h('button', { type: 'button', class: 'btn primary block', onclick: addBusinessSheet }, icon('plus'), t('addSite')),
          rows.length < 2 ? h('p', { class: 'muted small' }, t('sitesOneHint')) : null),
        h('div', { class: 'stack' }, rows.map(card))));
  }

  function viewCreateBusiness() {
    const btn = h('button', { type: 'submit', class: 'btn primary block' }, t('create'));
    render(hero(),
      h('form', { class: 'card stack', novalidate: true, onsubmit: async (e) => {
        e.preventDefault();
        const d = formData(e.target);
        const rate = num(d.lbp_rate);
        if (!clean(d.name, 120)) return toast(t('nameRequired'), 'bad');
        if (!validPhone(d.phone)) return toast(t('phoneRequired'), 'bad');
        if (!(rate > 0)) return toast(t('required'), 'bad');
        busy(btn, true);
        try {
          const { error } = await sb.from('businesses').insert({ name: clean(d.name, 120), phone: clean(d.phone, 30), area: clean(d.area, 120) || null, lbp_rate: rate });
          if (error) throw error;
          state.mode = 'owner'; state.route = 'home';
          await loadContext();
          route();
        } catch (err) { fail(err); } finally { busy(btn, false); }
      } },
        h('h2', null, t('setupBiz')),
        field(t('businessName'), input('name', { required: true, maxlength: 120 })),
        field(t('phone'), input('phone', { type: 'tel', required: true, maxlength: 30, inputmode: 'tel', placeholder: '03 123 456' })),
        field(t('area'), input('area', { maxlength: 120 })),
        field(t('lbpRate'), input('lbp_rate', { type: 'number', step: '1', min: '1', value: '89500', inputmode: 'decimal' })),
        btn),
      h('button', { type: 'button', class: 'link', onclick: signOut }, t('signOut')));
  }

  async function ensureKeys() {
    const biz = state.business;
    const cached = store.get(`bk:${biz.id}`);
    const rowCache = store.get(`bkr:${biz.id}`);
    if (cached && rowCache) {
      let saved = null;
      try { saved = JSON.parse(rowCache); } catch {}
      if (saved && (await adoptKey(saved, cached))) {
        if (navigator.onLine) verifyKeys(biz, cached);
        return true;
      }
    }
    if (cached && !navigator.onLine) { state.bk = cached; return true; }
    const { data: row, error } = await sb.from('business_keys').select('*').eq('business_id', biz.id).maybeSingle();
    if (error) {
      if (cached && isNetErr(error)) { state.bk = cached; return true; }
      throw error;
    }
    if (row) store.set(`bkr:${biz.id}`, JSON.stringify(row));
    if (!row) {
      if (!state.pw) { viewUnlock('setup'); return false; }
      await setupKeys(state.pw);
      return false;
    }
    if (cached && (await adoptKey(row, cached))) {
      if (state.pw && !(await V.unwrap(state.pw, row.salt, row.wrapped_pw))) await rewrapPw(row, cached, state.pw);
      return true;
    }
    if (state.pw) {
      const bk = await V.unwrap(state.pw, row.salt, row.wrapped_pw);
      if (bk && (await adoptKey(row, bk))) return true;
      viewUnlock('rc', row);
      return false;
    }
    viewUnlock('pw', row);
    return false;
  }

  async function verifyKeys(biz, bk) {
    try {
      const { data: row, error } = await sb.from('business_keys').select('*').eq('business_id', biz.id).maybeSingle();
      if (error || !row) return;
      store.set(`bkr:${biz.id}`, JSON.stringify(row));
      if (!(await adoptKey(row, bk))) {
        store.del(`bk:${biz.id}`);
        state.bk = null;
        route();
        return;
      }
      if (state.pw && !(await V.unwrap(state.pw, row.salt, row.wrapped_pw))) await rewrapPw(row, bk, state.pw);
    } catch (e) { console.error(e); }
  }

  async function adoptKey(row, bk) {
    const p = await V.dec(bk, row.wpriv);
    if (!p || !p.priv) return false;
    store.set(`bk:${state.business.id}`, bk);
    state.bk = bk; state.priv = p.priv;
    return true;
  }

  async function rewrapPw(row, bk, pw) {
    const { error } = await sb.from('business_keys')
      .update({ wrapped_pw: await V.wrap(pw, row.salt, bk), updated_at: new Date().toISOString() })
      .eq('business_id', row.business_id);
    if (error) throw error;
  }

  async function setupKeys(pw) {
    const biz = state.business;
    const bk = V.genKey();
    const pair = await V.genPair();
    const salt = V.genSalt();
    const rc = V.code(20);
    const keyRow = {
      business_id: biz.id, salt, wrapped_pw: await V.wrap(pw, salt, bk), wrapped_rc: await V.wrap(rc, salt, bk), wpriv: await V.enc(bk, { priv: pair.priv })
    };
    const ins = await sb.from('business_keys').insert(keyRow);
    if (ins.error) throw ins.error;
    store.set(`bkr:${biz.id}`, JSON.stringify(keyRow));
    const up = await sb.from('businesses').update({ pub: pair.pub }).eq('id', biz.id);
    if (up.error) throw up.error;
    biz.pub = pair.pub;
    store.set(`bk:${biz.id}`, bk);
    state.bk = bk; state.priv = pair.priv;
    viewRecoveryCode(rc);
  }

  function fmtRc(rc) { return rc.match(/.{1,4}/g).join('-'); }

  function viewRecoveryCode(rc) {
    const ok = input('ok', { type: 'checkbox' });
    render(hero(),
      h('div', { class: 'card stack' },
        h('h2', null, t('rcTitle')), h('p', { class: 'muted' }, t('rcBody')),
        h('div', { class: 'rc mono' }, fmtRc(rc)),
        h('button', { type: 'button', class: 'btn ghost block', onclick: () => copyText(fmtRc(rc)) }, icon('copy'), t('copy')),
        h('label', { class: 'check' }, ok, t('rcSaved')),
        h('button', { type: 'button', class: 'btn primary block', onclick: () => {
          if (!ok.checked) return toast(t('rcConfirm'), 'bad');
          route();
        } }, t('continue'))));
  }

  function viewUnlock(mode, row) {
    const pw = input('password', { type: 'password', required: true, minlength: 10, autocomplete: 'current-password' });
    const rc = mode === 'rc' ? input('rc', { required: true, maxlength: 30, autocapitalize: 'characters', class: 'code-input small' }) : null;
    const btn = h('button', { type: 'submit', class: 'btn primary block' }, t('unlock'));
    render(hero(),
      h('form', { class: 'card stack', novalidate: true, onsubmit: async (e) => {
        e.preventDefault();
        if (pw.value.length < 10) return toast(t('pwHint'), 'bad');
        busy(btn, true);
        try {
          if (mode === 'pw') {
            const bk = await V.unwrap(pw.value, row.salt, row.wrapped_pw);
            if (!bk || !(await adoptKey(row, bk))) return toast(t('wrongPassword'), 'bad');
            state.pw = pw.value;
            return route();
          }
          const check = await sb.auth.signInWithPassword({ email: state.user.email, password: pw.value });
          if (check.error) return toast(t('wrongPassword'), 'bad');
          state.pw = pw.value;
          if (mode === 'setup') return await setupKeys(pw.value);
          const code = rc.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
          const bk = await V.unwrap(code, row.salt, row.wrapped_rc);
          if (!bk || !(await adoptKey(row, bk))) return toast(t('wrongRc'), 'bad');
          await rewrapPw(row, bk, pw.value);
          route();
        } catch (err) { fail(err); } finally { busy(btn, false); }
      } },
        h('h2', null, mode === 'setup' ? t('secureTitle') : t('unlockTitle')),
        h('p', { class: 'muted' }, mode === 'rc' ? t('unlockRcBody') : mode === 'setup' ? t('secureBody') : t('unlockBody')),
        rc ? field(t('rcLabel'), rc) : null,
        field(t('password'), pw),
        btn,
        mode === 'pw' ? h('button', { type: 'button', class: 'link', onclick: () => viewUnlock('rc', row) }, t('useRc')) : null),
      h('button', { type: 'button', class: 'link', onclick: signOut }, t('signOut')));
  }

  function collectorData() {
    const biz = state.business;
    return cached(`chome:${biz.id}`, async () => {
      const { data, error } = await sb.rpc('collector_home', { p_business: biz.id });
      if (error) throw error;
      const people = await decryptPeople(data.people || []);
      people.sort((a, b) => a.title.localeCompare(b.title));
      const at = Date.now();
      seed(`people:collector:${biz.id}`, people, at);
      seed(`open:${biz.id}`, data.open || [], at);
      return true;
    });
  }

  async function loadPeople() {
    if (state.mode === 'collector' && canCollect()) await collectorData();
    state.people = await cached(`people:${state.mode}:${state.business.id}`, fetchPeople);
    return state.people;
  }

  async function fetchPeople() {
    const res = state.mode === 'collector'
      ? await sb.rpc('collector_subscribers', { p_business: state.business.id })
      : await sb.from('subscribers').select('*').eq('business_id', state.business.id).order('created_at');
    if (res.error) throw res.error;
    return decryptPeople(res.data || []);
  }

  async function decryptPeople(data) {
    await Promise.all(data.map(async (p) => {
      if (p.status === 'pending') {
        const o = await V.open(state.priv, p.jk);
        p.sk = o && o.k;
      } else p.sk = ((await V.dec(state.bk, p.wk)) || {}).k;
      const [info, lab] = await Promise.all([V.dec(p.sk, p.enc), V.dec(state.bk, p.oenc)]);
      p.info = info || {};
      p.label = (lab || {}).label || '';
      p.sms = !!(lab || {}).sms;
      p.title = p.label || p.info.name || '—';
    }));
    data.sort((a, b) => a.title.localeCompare(b.title));
    return data;
  }

  async function loadOpenBills() {
    if (state.mode === 'collector') await collectorData();
    state.openBills = await cached(`open:${state.business.id}`, async () => {
      const { data, error } = await sb.from('bills').select(`*, payments(${PAY})`).eq('business_id', state.business.id).neq('status', 'paid');
      if (error) throw error;
      return data;
    });
    state.sent = sentMap();
    return state.openBills;
  }

  function owed(b) { return Math.round((Number(b.amount) - Number(b.paid_amount)) * 100) / 100; }

  function debtBefore(subId, month) {
    return state.openBills.filter((b) => b.subscriber_id === subId && b.month < month).reduce((a, b) => a + owed(b), 0);
  }

  function debtTotal(subId) {
    return state.openBills.filter((b) => b.subscriber_id === subId).reduce((a, b) => a + owed(b), 0);
  }

  async function loadCollectors() {
    if (state.mode !== 'owner') return state.collectors;
    state.collectors = await cached(`collectors:${state.business.id}`, fetchCollectors);
    return state.collectors;
  }

  async function fetchCollectors() {
    const { data, error } = await sb.from('collectors').select('*').eq('business_id', state.business.id).order('created_at');
    if (error) throw error;
    return decryptCollectors(data);
  }

  async function decryptCollectors(data) {
    await Promise.all(data.map(async (c) => {
      const [info, wck] = await Promise.all([V.dec(state.bk, c.name_enc), V.dec(state.bk, c.wck)]);
      c.name = (info || {}).name || '—';
      c.phone = (info || {}).phone || '';
      c.ck = (wck || {}).k;
    }));
    return data;
  }

  function collectorName(id) {
    if (!id) return '';
    if (state.mode === 'collector') return state.role && state.role.id === id ? state.role.name : t('collector');
    const c = state.collectors.find((x) => x.id === id);
    return c ? c.name : t('collector');
  }

  function sentMap() {
    try { return JSON.parse(store.get(`sent:${state.business.id}`) || '{}'); } catch { return {}; }
  }

  function markSent(id) {
    const m = sentMap();
    m[id] = Date.now();
    const keys = Object.keys(m);
    if (keys.length > 3000) keys.sort((a, b) => m[a] - m[b]).slice(0, keys.length - 3000).forEach((k) => delete m[k]);
    store.set(`sent:${state.business.id}`, JSON.stringify(m));
    state.sent = m;
  }

  function personName(id) {
    const p = state.people.find((x) => x.id === id);
    return p ? p.title : '—';
  }

  function typeLabel(v) { return v === 'metered' ? t('metered') : t('flat'); }

  function billDetail(b) {
    const part = b.days && b.full_days && Number(b.days) < Number(b.full_days) ? ` × ${b.days}/${b.full_days}` : '';
    return ltr(b.billing_type === 'metered'
      ? `${Number(b.kwh)} kWh × ${money(b.kwh_price)} + ${money(b.fixed_fee)}`
      : `${b.amps}A × ${money(b.fixed_fee)}${part}`);
  }

  // Shown only when the bill does not simply cover the whole calendar month.
  function periodNote(b) {
    if (!b || !b.period_start || !b.period_end) return '';
    const partial = b.days && b.full_days && Number(b.days) < Number(b.full_days);
    const plain = String(b.period_start).slice(8, 10) === '01' && String(b.period_end).slice(0, 7) === String(b.period_start).slice(0, 7) && !partial;
    if (plain) return '';
    const range = `${dateLabel(b.period_start)} – ${dateLabel(b.period_end)}`;
    return partial ? `${range} (${t('daysOf', { d: b.days, n: b.full_days })})` : range;
  }


  function billMessage(b, p) {
    const biz = state.business;
    const old = debtBefore(b.subscriber_id, b.month);
    return [
      t('billMsg', {
        biz: biz.name, month: periodNote(b) ? `${monthLabel(b.month)} (${periodNote(b)})` : monthLabel(b.month), name: p.info.name || '', detail: billDetail(b), total: money(b.amount),
        lbp: lbp(b.amount, biz.lbp_rate), paid: money(b.paid_amount), rem: money(owed(b))
      }),
      old > 0 ? t('billMsgOld', { old: money(old), all: money(old + owed(b)) }) : '',
      owed(b) > 0 && (biz.pay_whish || biz.pay_omt) ? t('billMsgPay', {
        nums: [biz.pay_whish ? `Whish ${ltr(biz.pay_whish)}` : null, biz.pay_omt ? `OMT ${ltr(biz.pay_omt)}` : null].filter(Boolean).join(' / '),
        code: payCode(b.id) }) : '',
      p.sk && p.invite_code ? inviteUrl(p) : ''
    ].filter(Boolean).join('\n');
  }

  async function payBill(b, amount, method, note, lbpAmount) {
    const row = { bill_id: b.id, amount, method };
    if (note) row.note = await V.enc(state.bk, { t: note });
    if (lbpAmount) { row.lbp_amount = lbpAmount; row.lbp_rate = state.business.lbp_rate; }
    const { data, error } = await sb.from('payments').insert(row).select(PAY).single();
    if (error) throw error;
    return data;
  }

  function lbpText(v) { return `${Number(v).toLocaleString('en-US')} ${t('lbpUnit')}`; }

  function payText(pay) {
    if (pay.text) return pay.text;
    return `${money(pay.amount)}${pay.lbp_amount ? ` (${lbpText(pay.lbp_amount)})` : ''}`;
  }

  function billRow(b, after) {
    const rem = owed(b);
    const name = personName(b.subscriber_id);
    const old = debtBefore(b.subscriber_id, b.month);
    const showMonth = state.mode === 'collector' || b.month !== monthDate(state.month);
    const quick = rem > 0 ? h('button', { type: 'button', class: 'btn paid-btn', onclick: async (e) => {
      e.stopPropagation();
      busy(quick, true);
      try { const pay = await payBill(b, rem, 'cash'); paymentToast(t('markedPaid', { name }), [pay], after); after(); }
      catch (err) { fail(err); busy(quick, false); }
    } }, t('markPaid')) : h('span', { class: 'pill paid' }, t('paid'));
    return h('div', { class: 'item', role: 'button', tabindex: '0', onclick: () => billSheet(b, after).catch(fail) },
      avatar(name),
      h('div', { class: 'grow' }, h('strong', null, name),
        h('small', { class: 'muted' }, showMonth ? `${monthLabel(b.month)}${sep()}` : '',
          rem > 0 && Number(b.paid_amount) > 0 ? t('remainingOf', { rem: ltr(money(rem)), total: ltr(money(b.amount)) }) : billDetail(b)),
        old > 0 ? h('small', { class: 'bad' }, t('plusOld', { amt: ltr(money(old)) })) : null,
        rem > 0 && state.sent[b.id] ? h('small', { class: 'ok' }, `✓ ${t('sentMark')}`) : null),
      h('div', { class: 'end-col' }, h('strong', { class: 'amount' }, money(rem > 0 ? rem : b.amount)), quick));
  }

  async function billSheet(b, after) {
    const biz = state.business;
    const p = state.people.find((x) => x.id === b.subscriber_id);
    const rem = owed(b);
    const old = debtBefore(b.subscriber_id, b.month);
    const rate = Number(biz.lbp_rate);
    const fullLbp = Math.round(rem * rate);
    const usdIn = input('usd', { type: 'number', step: '0.01', min: '0', value: rem > 0 ? rem.toFixed(2) : '', inputmode: 'decimal', placeholder: '0' });
    const lbpIn = input('lbp', { type: 'number', step: '1000', min: '0', value: '', inputmode: 'numeric', placeholder: '0' });
    const calc = h('div', { class: 'pay-calc' });
    const split = () => {
      const u = Math.max(0, Math.round(num(usdIn.value || 0) * 100) / 100);
      const l = Math.max(0, Math.round(num(lbpIn.value || 0)));
      const uPart = Math.min(u, rem);
      const left = Math.round((rem - uPart) * 100) / 100;
      const leftLbp = Math.round(left * rate);
      const tol = rate * 0.005;
      let lPart = 0; let lUsd = 0;
      if (l > 0 && left > 0 && rate > 0) {
        if (l >= leftLbp - tol) { lPart = Math.min(l, leftLbp); lUsd = left; } else { lPart = l; lUsd = Math.round((l / rate) * 100) / 100; }
      }
      const given = u + (rate > 0 ? l / rate : 0);
      const change = Math.max(0, Math.round((given - uPart - lUsd) * 100) / 100);
      return { u, l, uPart, lPart, lUsd, change, still: Math.max(0, Math.round((rem - uPart - lUsd) * 100) / 100) };
    };
    const drawCalc = () => {
      const x = split();
      const rows = [];
      if (x.change > 0.004) rows.push(h('div', { class: 'row between change' }, h('span', null, t('changeBack')), h('strong', null, `${money(x.change)} ${t('orWord')} ${lbpText(Math.round((x.change * rate) / 1000) * 1000)}`)));
      else if (x.uPart + x.lUsd > 0 && x.still > 0.004) rows.push(h('div', { class: 'row between' }, h('span', null, t('stillOwedAfter')), h('strong', { class: 'bad' }, money(x.still))));
      else if (x.uPart + x.lUsd > 0) rows.push(h('div', { class: 'row between' }, h('span', null, t('coversBill')), h('strong', { class: 'ok' }, '✓')));
      calc.replaceChildren(...rows);
      markChips();
    };
    usdIn.addEventListener('input', drawCalc);
    lbpIn.addEventListener('input', drawCalc);
    const usdChip = h('button', { type: 'button', class: 'chip', 'aria-pressed': 'false', onclick: () => { usdIn.value = rem.toFixed(2); lbpIn.value = ''; drawCalc(); } }, icon('check'), t('allUsd'));
    const lbpChip = rate > 0 ? h('button', { type: 'button', class: 'chip', 'aria-pressed': 'false', onclick: () => { usdIn.value = ''; lbpIn.value = String(fullLbp); drawCalc(); } }, icon('check'), t('allLbp', { v: lbpText(fullLbp) })) : null;
    const quick = h('div', { class: 'chips pay-chips' }, usdChip, lbpChip);
    const markChips = () => {
      const u = num(usdIn.value || 0); const l = num(lbpIn.value || 0);
      const onU = Math.abs(u - rem) < 0.005 && !l;
      const onL = !!lbpChip && Math.abs(l - fullLbp) < 1 && !u;
      usdChip.classList.toggle('on', onU); usdChip.setAttribute('aria-pressed', String(onU));
      if (lbpChip) { lbpChip.classList.toggle('on', onL); lbpChip.setAttribute('aria-pressed', String(onL)); }
    };
    drawCalc();
    const note = input('note', { maxlength: 120 });
    const save = h('button', { type: 'submit', class: 'btn primary block' }, t('recordPayment'));
    let close = () => {};
    const pays = [];
    for (const pay of b.payments || []) {
      const n = pay.note ? ((await V.dec(state.bk, pay.note)) || {}).t : '';
      const who = collectorName(pay.collector_id);
      const canUndo = state.mode !== 'collector' || pay.collector_id === state.role.id;
      pays.push(h('div', { class: 'pay' },
        h('span', null, [payText(pay), t(pay.method), dateLabel(pay.paid_at), who, n].filter(Boolean).join(sep())),
        h('div', { class: 'row' },
          h('button', { type: 'button', class: 'link', onclick: () => receiptSheet(b, pay, p, rem) }, t('receipt')),
          canUndo ? h('button', { type: 'button', class: 'link bad', onclick: () => { close(); removePayment(pay, after); } }, t('undo')) : null)));
    }
    const form = rem > 0 ? h('form', { class: 'stack', novalidate: true, onsubmit: async (e) => {
      e.preventDefault();
      const d = formData(e.target);
      const x = split();
      if (!(x.uPart + x.lUsd > 0)) return toast(t('required'), 'bad');
      busy(save, true);
      try {
        const method = d.method || 'cash';
        const n = clean(note.value, 120);
        const made = [];
        if (x.uPart > 0) made.push(await payBill(b, x.uPart, method, n));
        if (x.lUsd > 0) made.push(await payBill(b, x.lUsd, method, made.length ? '' : n, x.lPart));
        const paidNow = Math.round((x.uPart + x.lUsd) * 100) / 100;
        const shown = Object.assign({}, made[0], {
          amount: paidNow,
          text: [x.uPart > 0 ? money(x.uPart) : null, x.lPart > 0 ? lbpText(x.lPart) : null].filter(Boolean).join(' + '),
          change: x.change > 0.004 ? `${money(x.change)} ${t('orWord')} ${lbpText(Math.round((x.change * rate) / 1000) * 1000)}` : null
        });
        close(); paymentToast(t('paymentSaved'), made, after); after();
        receiptSheet(b, shown, p, rem - paidNow);
      } catch (err) { fail(err); } finally { busy(save, false); }
    } },
      quick,
      h('div', { class: 'grid2' }, field(t('paidUsd'), usdIn), field(t('paidLbp'), lbpIn)),
      calc,
      segmented('method', [['cash', t('cash')], ['whish', 'Whish'], ['omt', 'OMT'], ['other', t('other')]], 'cash'),
      field(t('note'), note), save) : null;
    const line = (label, value, cls) => h('div', { class: 'row between' }, h('span', null, label), h('strong', { class: cls || '' }, value));
    const photoSlot = h('div', { class: 'photo-slot' });
    close = sheet(p ? p.title : t('bill'), h('div', { class: 'stack' },
      h('div', { class: 'summary' },
        h('small', { class: 'muted' }, [monthLabel(b.month), periodNote(b)].filter(Boolean).join(sep())), h('div', null, billDetail(b)),
        h('div', { class: 'row between' }, h('span', null, t('total')), h('strong', null, ltr(money(b.amount)), `${sep()}${lbp(b.amount, rate)} ${t('lbpUnit')}`)),
        line(t('remaining'), money(rem), `amount ${rem > 0 ? 'bad' : 'ok'}`),
        old > 0 ? line(t('oldUnpaid'), money(old), 'amount bad') : null,
        old > 0 ? line(t('totalOwed'), money(old + rem), 'amount') : null),
      pays.length ? h('div', { class: 'stack tight' }, h('small', { class: 'muted' }, t('payments')), pays) : null,
      form,
      photoSlot,
      p && p.info.phone ? sendButtons(p, billMessage(b, p), () => markSent(b.id)) : null));
    if (b.billing_type === 'metered' && p && p.sk && state.mode === 'owner') {
      sb.from('readings').select('photo').eq('subscriber_id', b.subscriber_id).eq('month', b.month).maybeSingle().then(({ data }) => {
        if (data && data.photo) photoSlot.replaceChildren(h('button', { type: 'button', class: 'btn ghost block', onclick: () => showPhoto(p.sk, biz.id, p.id, b.month, p.title) }, icon('camera'), t('meterPhoto')));
      });
    }
  }

  function receiptNo(pay) { return String(pay.id).replace(/-/g, '').slice(0, 8).toUpperCase(); }

  async function receiptDoc(b, pay, p, remAfter) {
    try { await Promise.all(['400', '500', '700'].map((w) => document.fonts.load(`${w} 20px "IBM Plex Sans Arabic"`))); } catch {}
    const biz = state.business;
    const rate = Number(pay.lbp_rate || biz.lbp_rate) || 0;
    const rtl = state.lang === 'ar';
    const info = (p && p.info) || {};
    const metered = b.billing_type === 'metered';
    const old = debtBefore(b.subscriber_id, b.month);
    const rem = Math.max(0, Math.round(remAfter * 100) / 100);
    const W = 820; const pad = 48; const inner = W - pad * 2;
    const font = (wt, px) => `${wt} ${px}px "IBM Plex Sans Arabic", "Segoe UI", Tahoma, sans-serif`;
    const lbpStr = (v) => `${Math.round(v).toLocaleString('en-US')} ${t('lbpUnit')}`;
    const infoRows = [
      [t('customer'), info.name || (p && p.title) || '—'],
      info.building || info.floor ? [t('building'), [info.building, info.floor ? `${t('floor')} ${info.floor}` : ''].filter(Boolean).join(' · ')] : null,
      info.phone ? [t('phone'), info.phone] : null,
      [t('subscription'), `${b.amps} ${t('amps')} · ${typeLabel(b.billing_type)}`],
      info.meter ? [t('meterNumber'), info.meter] : null,
      [t('forMonth'), monthLabel(b.month)]
    ].filter(Boolean);
    const has = (v) => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));
    const calc = metered ? [
      has(b.prev_reading) ? [t('rcPrev'), String(Number(b.prev_reading))] : null,
      has(b.curr_reading) ? [t('rcCurr'), String(Number(b.curr_reading))] : null,
      [t('rcUse'), `${Number(b.kwh)} kWh`],
      [t('rcKwhCost', { p: money(b.kwh_price) }), money(Number(b.kwh) * Number(b.kwh_price))],
      [t('rcFixed', { n: b.amps }), money(b.fixed_fee)]
    ] : [[t('rcFlat', { n: b.amps, p: money(Number(b.fixed_fee) / Math.max(1, Number(b.amps))) }), money(b.fixed_fee)]];
    if (Number(b.extra) > 0) calc.push([t('rcExtra'), money(b.extra)]);
    const rows = calc.filter(Boolean);
    const totals = [
      [t('rcBillTotal'), money(b.amount), rate ? lbpStr(Number(b.amount) * rate) : ''],
      old > 0 ? [t('oldUnpaid'), money(old), ''] : null,
      [t('amountPaid'), payText(pay), ''],
      pay.change ? [t('changeGiven'), pay.change, ''] : null,
      [t('remaining'), money(rem + old), rate && rem + old > 0 ? lbpStr((rem + old) * rate) : '']
    ].filter(Boolean);
    const H = 300 + infoRows.length * 44 + 70 + rows.length * 46 + 30 + totals.length * 54 + 210;
    const k = 2;
    const c = document.createElement('canvas');
    c.width = W * k; c.height = H * k;
    const g = c.getContext('2d');
    g.scale(k, k);
    g.direction = rtl ? 'rtl' : 'ltr';
    const S = rtl ? W - pad : pad; const E = rtl ? pad : W - pad;
    const txt = (s, x, y, wt, px, color, align) => {
      let v = String(s);
      const arabic = /[\u0600-\u06FF]/.test(v);
      g.direction = arabic && rtl ? 'rtl' : 'ltr';
      if (arabic) v = v.replace(/[$+#№]?\d[\d\s.,:/$]*\d|\$?\d/g, (m) => `\u2066${m}\u2069`);
      g.font = font(wt, px); g.fillStyle = color; g.textAlign = align; g.fillText(v, x, y);
      g.direction = rtl ? 'rtl' : 'ltr';
    };
    const start = rtl ? 'right' : 'left'; const end = rtl ? 'left' : 'right';
    g.fillStyle = '#fffdf8'; g.fillRect(0, 0, W, H);
    g.strokeStyle = '#1b2430'; g.lineWidth = 3; g.strokeRect(14, 14, W - 28, H - 28);
    g.lineWidth = 1; g.strokeRect(22, 22, W - 44, H - 44);
    const lx = rtl ? W - pad - 56 : pad;
    g.fillStyle = '#ffb21a'; g.beginPath(); g.roundRect(lx, 44, 56, 56, 14); g.fill();
    g.fillStyle = '#1b1300'; g.beginPath();
    const bx = lx + 28; const by = 72;
    g.moveTo(bx + 4, by - 20); g.lineTo(bx - 12, by + 3); g.lineTo(bx - 1, by + 3); g.lineTo(bx - 4, by + 20); g.lineTo(bx + 12, by - 3); g.lineTo(bx + 1, by - 3); g.closePath(); g.fill();
    const hx = rtl ? W - pad - 72 : pad + 72;
    txt(biz.name, hx, 70, 700, 30, '#111820', start);
    txt([biz.phone, biz.area].filter(Boolean).join('  ·  '), hx, 100, 400, 17, '#5d6877', start);
    txt(t('receiptTitle'), E, 66, 700, 24, '#111820', end);
    txt(`№ ${receiptNo(pay)}`, E, 96, 500, 17, '#5d6877', end);
    let y = 128;
    g.fillStyle = '#1b2430'; g.fillRect(pad, y, inner, 3);
    y += 26;
    txt(`${t('date')}: ${new Date(pay.paid_at).toLocaleString(loc(), { dateStyle: 'medium', timeStyle: 'short' })}`, S, y + 10, 500, 17, '#333d4a', start);
    const who = collectorName(pay.collector_id);
    txt(`${t('method')}: ${t(pay.method)}${who ? `  ·  ${t('collectedBy')}: ${who}` : ''}`, E, y + 10, 500, 17, '#333d4a', end);
    y += 36;
    g.strokeStyle = '#c9d1db'; g.lineWidth = 1;
    g.strokeRect(pad, y, inner, infoRows.length * 44 + 16);
    y += 8;
    for (const [kk, vv] of infoRows) {
      txt(kk, S - (rtl ? 18 : -18), y + 30, 500, 17, '#5d6877', start);
      txt(vv, rtl ? pad + 18 : W - pad - 18, y + 30, 700, 19, '#111820', end);
      y += 44;
    }
    y += 34;
    txt(t('rcDetails'), S, y, 700, 18, '#111820', start);
    y += 14;
    g.fillStyle = '#f1ede3'; g.fillRect(pad, y, inner, rows.length * 46 + 8);
    y += 4;
    for (const [kk, vv] of rows) {
      txt(kk, S - (rtl ? 18 : -18), y + 30, 500, 18, '#333d4a', start);
      txt(vv, rtl ? pad + 18 : W - pad - 18, y + 30, 700, 19, '#111820', end);
      g.strokeStyle = '#ddd5c4'; g.beginPath(); g.moveTo(pad + 12, y + 46); g.lineTo(W - pad - 12, y + 46); g.stroke();
      y += 46;
    }
    y += 30;
    for (const [kk, vv, sub] of totals) {
      const last = kk === t('remaining');
      if (last) { g.fillStyle = rem + old > 0 ? '#fdecec' : '#e7f7ee'; g.fillRect(pad, y - 4, inner, 54); }
      txt(kk, S - (rtl ? 18 : -18), y + 30, last ? 700 : 500, last ? 21 : 19, '#111820', start);
      txt(vv, rtl ? pad + 18 : W - pad - 18, y + (sub ? 24 : 30), 700, last ? 23 : 20, last ? (rem + old > 0 ? '#c62828' : '#137a43') : '#111820', end);
      if (sub) txt(sub, rtl ? pad + 18 : W - pad - 18, y + 46, 400, 14, '#5d6877', end);
      y += 54;
    }
    const full = rem + old <= 0.004;
    const sx = rtl ? pad + 120 : W - pad - 120; const sy = y + 90;
    g.save(); g.translate(sx, sy); g.rotate(-0.22);
    g.strokeStyle = full ? '#1a8a4a' : '#c77700'; g.fillStyle = g.strokeStyle; g.globalAlpha = 0.85;
    g.lineWidth = 4; g.beginPath(); g.ellipse(0, 0, 100, 56, 0, 0, Math.PI * 2); g.stroke();
    g.lineWidth = 1.5; g.beginPath(); g.ellipse(0, 0, 90, 47, 0, 0, Math.PI * 2); g.stroke();
    g.textAlign = 'center'; g.font = font(700, 30); g.fillText(full ? t('rcPaidStamp') : t('rcPartStamp'), 0, 4);
    g.font = font(600, 14); g.fillText(new Date(pay.paid_at).toLocaleDateString('en-GB'), 0, 30);
    g.restore();
    const gx = rtl ? W - pad : pad;
    g.strokeStyle = '#1b2430'; g.lineWidth = 1; g.beginPath(); g.moveTo(rtl ? gx - 260 : gx, y + 120); g.lineTo(rtl ? gx : gx + 260, y + 120); g.stroke();
    txt(t('rcSignature'), S, y + 146, 500, 16, '#5d6877', start);
    if (rate) txt(t('rcRate', { r: Math.round(rate).toLocaleString('en-US') }), S, y + 62, 400, 15, '#5d6877', start);
    txt(t('rcThanks'), W / 2, H - 52, 700, 18, '#111820', 'center');
    txt(t('receiptFooter'), W / 2, H - 30, 400, 13, '#8a95a3', 'center');
    const blob = await new Promise((resolve) => c.toBlob(resolve, 'image/jpeg', 0.92));
    return { jpeg: new Uint8Array(await blob.arrayBuffer()), w: c.width, h: c.height, blob };
  }

  function receiptSheet(b, pay, p, remAfter) {
    const biz = state.business;
    const name = p ? p.info.name || p.title : '';
    const who = collectorName(pay.collector_id);
    const when = new Date(pay.paid_at).toLocaleString(loc(), { dateStyle: 'medium', timeStyle: 'short' });
    const lines = [
      [t('date'), when], [t('customer'), name], [t('forMonth'), monthLabel(b.month)],
      [t('amountPaid'), payText(pay)], pay.change ? [t('changeGiven'), pay.change] : null, [t('method'), t(pay.method)],
      who ? [t('collectedBy'), who] : null,
      [t('remaining'), money(Math.max(remAfter, 0))]
    ].filter(Boolean);
    const title = `${t('receipt')} #${receiptNo(pay)}`;
    const text = [biz.name, title, ...lines.map(([k, v]) => `${k}: ${v}`)].join('\n');
    const file = `receipt-${receiptNo(pay)}`;
    const preview = h('div', { class: 'receipt-paper' }, h('div', { class: 'skeleton photo' }));
    const docP = receiptDoc(b, pay, p, remAfter);
    docP.then((d) => {
      const url = URL.createObjectURL(d.blob);
      const img = h('img', { src: url, alt: title });
      preview.replaceChildren(img);
    }).catch((e) => { logError(e, 'receiptDoc'); preview.replaceChildren(h('p', { class: 'muted' }, t('error'))); });
    const withDoc = (fn) => async (e) => { const btn = e.currentTarget; busy(btn, true); try { await fn(await docP); } catch (err) { fail(err); } finally { busy(btn, false); } };
    sheet(t('receipt'), h('div', { class: 'stack' },
      preview,
      h('button', { type: 'button', class: 'btn primary block', onclick: withDoc((d) => shareFile(`${file}.jpg`, d.jpeg, 'image/jpeg')) }, icon('send'), t('rcSendImage')),
      h('div', { class: 'actions three' },
        h('button', { type: 'button', class: 'act', onclick: withDoc((d) => shareFile(`${file}.pdf`, makePdf(d.jpeg, d.w, d.h), 'application/pdf')) }, icon('bills'), h('span', null, 'PDF')),
        p && p.info.phone ? h('button', { type: 'button', class: `act ${p.sms ? '' : 'wa'}`, onclick: () => sendTo(p, text, !!p.sms) }, icon(p.sms ? 'send' : 'chat'), h('span', null, p.sms ? 'SMS' : t('rcText'))) : null,
        h('button', { type: 'button', class: 'act', onclick: withDoc((d) => printImage(d.blob)) }, icon('copy'), h('span', null, t('print'))))));
  }

  function printImage(blob) {
    const url = URL.createObjectURL(blob);
    const frame = h('iframe', { class: 'print-frame', title: t('print') });
    document.body.append(frame);
    const doc = frame.contentDocument;
    doc.open();
    doc.write('<!doctype html><html><head><style>@page{margin:10mm}body{margin:0}img{width:100%}</style></head><body></body></html>');
    doc.close();
    const img = doc.createElement('img');
    img.onload = () => { frame.contentWindow.focus(); frame.contentWindow.print(); setTimeout(() => { frame.remove(); URL.revokeObjectURL(url); }, 2000); };
    img.src = url;
    doc.body.append(img);
  }

  function sendQueue(bills) {
    const person = (b) => state.people.find((x) => x.id === b.subscriber_id);
    let queue = bills.filter((b) => { const p = person(b); return p && p.info.phone && owed(b) > 0; });
    const fresh = queue.filter((b) => !state.sent[b.id]);
    if (fresh.length) queue = fresh;
    let i = 0;
    const body = h('div', { class: 'stack' });
    const close = sheet(t('sendBills'), body);
    const draw = () => {
      if (i >= queue.length) {
        body.replaceChildren(h('div', { class: 'empty' }, h('p', null, t('allSent', { n: queue.length })),
          h('button', { type: 'button', class: 'btn primary', onclick: () => { close(); route(); } }, t('close'))));
        return;
      }
      const b = queue[i];
      const p = person(b);
      const bar = h('div', { class: 'bar dark' }, h('i'));
      bar.firstChild.style.width = `${Math.round((i / queue.length) * 100)}%`;
      body.replaceChildren(
        h('small', { class: 'muted' }, t('sendProgress', { i: i + 1, n: queue.length })), bar,
        h('div', { class: 'summary' }, h('strong', null, p.title),
          h('span', null, `${monthLabel(b.month)}${sep()}`, ltr(money(owed(b) + debtBefore(b.subscriber_id, b.month)))),
          h('span', { class: 'muted' }, ltr(p.info.phone))),
        ...sendButtons(p, billMessage(b, p), () => { markSent(b.id); i++; draw(); }),
        h('button', { type: 'button', class: 'btn ghost block', onclick: () => { i++; draw(); } }, t('skip')));
    };
    draw();
  }

  function homeKeys(biz, m) { return [`people:owner:${biz.id}`, `home:${m}:${biz.id}`, `open:${biz.id}`, `collectors:${biz.id}`]; }

  const homeRaw = {};
  function homeData(biz, m, ttl) {
    return cached(`home:${m}:${biz.id}`, async () => {
      const { data, error } = await sb.rpc('owner_home', { p_business: biz.id, p_month: m });
      if (error) throw error;
      homeRaw[`${biz.id}:${m}`] = JSON.stringify(data);
      const [people, collectors] = await Promise.all([decryptPeople(data.people || []), decryptCollectors(data.collectors || [])]);
      people.sort((a, b) => a.title.localeCompare(b.title));
      const at = Date.now();
      seed(`people:owner:${biz.id}`, people, at);
      seed(`open:${biz.id}`, data.open || [], at);
      seed(`collectors:${biz.id}`, collectors, at);
      return { tariff: data.tariff, readings: data.readings || [], bills: data.bills || [], payClaims: data.pay_claims || [], readClaims: data.read_claims || [], requests: data.requests || [], upkeep: data.upkeep || null, notice: data.notice || null };
    }, ttl || 120000);
  }

  async function fetchHome(biz, m) {
    await syncDrafts();
    const hd = await homeData(biz, m);
    const [people] = await Promise.all([loadPeople(), loadOpenBills(), loadCollectors()]);
    homeFresh[`${biz.id}:${m}`] = Date.now();
    saveSnapshot(biz, m);
    return [people, hd];
  }

  async function refreshHome(biz, m) {
    const before = homeRaw[`${biz.id}:${m}`];
    for (const k of [...memo.keys()]) if (k.endsWith(`:${biz.id}`)) memo.delete(k);
    try { await fetchHome(biz, m); } catch (e) { if (!isNetErr(e)) logError(e, 'refreshHome'); return; }
    if (before && before === homeRaw[`${biz.id}:${m}`]) return;
    const typing = document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
    if (state.route === 'home' && state.business && state.business.id === biz.id && monthDate(state.month) === m && !document.querySelector('.sheet-wrap') && !typing) viewHome(true).catch(fail);
  }

  async function saveSnapshot(biz, m) {
    try {
      if (!state.bk || state.mode !== 'owner') return;
      const [pk, hk, ok, ck] = homeKeys(biz, m).map(peek);
      if (!pk || !hk || !ok || !ck) return;
      store.set(`snap:${biz.id}`, await V.enc(state.bk, { m, at: Date.now(), people: pk.res, home: hk.res, open: ok.res, collectors: ck.res }));
    } catch {}
  }

  async function loadSnapshot(biz) {
    try {
      const snap = await V.dec(state.bk, store.get(`snap:${biz.id}`));
      if (!snap || snap.m !== monthDate(state.month) || Date.now() - snap.at > 7 * 86400000) return false;
      const keys = homeKeys(biz, snap.m);
      [snap.people, snap.home, snap.open, snap.collectors].forEach((v, i) => seed(keys[i], v, snap.at));
      return true;
    } catch { return false; }
  }

  async function viewHome(fresh) {
    const biz = state.business;
    const m = monthDate(state.month);
    const hits = homeKeys(biz, m).map(peek);
    let people; let hd;
    if (fresh !== true && hits.every(Boolean)) {
      people = state.people = hits[0].res;
      hd = hits[1].res;
      state.openBills = hits[2].res;
      state.collectors = hits[3].res;
      state.sent = sentMap();
      if (Date.now() - (homeFresh[`${biz.id}:${m}`] || 0) > 8000) { homeFresh[`${biz.id}:${m}`] = Date.now(); setTimeout(() => refreshHome(biz, m), 0); }
    } else if (fresh === true) {
      hd = await homeData(biz, m);
      [people] = await Promise.all([loadPeople(), loadOpenBills(), loadCollectors()]);
    } else {
      [people, hd] = await fetchHome(biz, m);
    }
    for (const c of hd.payClaims) {
      const p = people.find((x) => x.id === c.subscriber_id);
      c.refText = c.ref && p && p.sk ? ((await V.dec(p.sk, c.ref)) || {}).t || '' : '';
    }
    state.payClaims = hd.payClaims;
    state.readClaims = hd.readClaims;
    const tariff = { data: hd.tariff }; const readings = { data: hd.readings }; const bills = { data: hd.bills };
    const oldBills = state.openBills.filter((b) => b.month < m).sort((a, b) => owed(b) - owed(a));
    const oldTotal = oldBills.reduce((a, b) => a + owed(b), 0);
    const oldSubs = new Set(oldBills.map((b) => b.subscriber_id)).size;
    const waiting = draftCount();
    const billable = people.filter((p) => p.active && p.status !== 'pending');
    const metered = billable.filter((p) => p.billing_type === 'metered');
    const pending = people.filter((p) => p.status === 'pending');
    const readIds = new Set(readings.data.map((r) => r.subscriber_id));
    const readCount = metered.filter((p) => readIds.has(p.id)).length;
    const billed = bills.data.reduce((a, b) => a + Number(b.amount), 0);
    const paid = bills.data.reduce((a, b) => a + Number(b.paid_amount), 0);
    const unpaid = bills.data.filter((b) => Number(b.paid_amount) < Number(b.amount)).sort((a, b) => (b.amount - b.paid_amount) - (a.amount - a.paid_amount));
    const late = lateRows();
    const missingPeople = metered.filter((p) => !readIds.has(p.id));
    const bldCount = {};
    for (const p of missingPeople) { const k = p.info.building || ''; bldCount[k] = (bldCount[k] || 0) + 1; }
    const missingBuilding = Object.keys(bldCount).sort((a, b) => bldCount[b] - bldCount[a])[0] || '';
    const unsent = unpaid.filter((b) => !state.sent[b.id] && people.some((p) => p.id === b.subscriber_id && p.info.phone));
    const rate = Number(biz.lbp_rate);
    const official = tariff.data && tariff.data.official_kwh_lbp ? Number(tariff.data.official_kwh_lbp) : 0;
    const aboveOfficial = official > 0 && rate > 0 && Number(tariff.data.kwh_price) * rate > official * 1.005;
    const reqs = hd.requests || [];
    const outages = reqs.filter((r) => r.kind === 'no_power' && r.reply !== 'onit').length;
    const otherReqs = reqs.filter((r) => r.kind !== 'no_power').length;
    const upkeep = upkeepRows(hd.upkeep, biz);
    const load = loadInfo();

    const genBtn = h('button', { type: 'button', class: 'btn primary small', onclick: (e) => { e.stopPropagation(); if (!tariff.data) return tariffSheet(null, viewHome); makeBills(genBtn, viewHome); } }, bills.data.length ? t('updateBills') : t('createBills'));
    const again = () => viewHome();
    const noticeKind = hd.notice && hd.notice.kind && Date.now() - new Date(hd.notice.created_at).getTime() < 12 * 3600000 ? hd.notice.kind : null;
    const unpaidPeople = new Set(unpaid.map((b) => b.subscriber_id)).size;
    const readingsDone = !metered.length || readCount === metered.length;
    const lateOpen = late.filter((x) => !x.p.cut_at).length;

    if (!people.length) {
      render(head(biz.name, null), h('p', { class: 'page-sub' }, t('pgHomeStart')),
        h('section', { class: 'card stack start-card' },
          h('div', { class: 'start-ic' }, icon('people')),
          h('h2', null, t('startTitle')), h('p', { class: 'muted' }, t('startBody')),
          h('button', { type: 'button', class: 'btn primary block', onclick: () => personForm(null, () => go('people')) }, icon('plus'), t('addSubscriber')),
          h('div', { class: 'grid2' },
            h('button', { type: 'button', class: 'btn ghost', onclick: importSheet }, t('importTitle')),
            h('button', { type: 'button', class: 'btn ghost', onclick: () => go('invite') }, icon('send'), t('inviteAllShortBtn')))),
        h('span', { hidden: true }, genBtn));
      return;
    }

    const steps = [
      { done: !!tariff.data, ic: 'tag', title: t('cyPrices'),
        sub: tariff.data ? `${t('priceSet', { kwh: money(tariff.data.kwh_price), amp: money(tariff.data.fixed_fee_per_amp) })}${aboveOfficial ? ` · ${t('aboveOfficial')}` : ''}` : t('stPricesTodo'),
        btn: t('acPrices'), open: () => tariffSheet(tariff.data, viewHome), warn: aboveOfficial },
      { done: readingsDone, ic: 'camera', title: t('cyReadings'),
        sub: metered.length ? (readingsDone ? t('stReadDone', { n: metered.length }) : t('stReadTodo', { n: missingPeople.length, total: metered.length }) + (missingBuilding ? ` · ${t('todayStartAt', { b: missingBuilding })}` : '')) : t('noMeteredShort'),
        btn: t('acReadings'), open: () => go('readings') },
      { done: bills.data.length > 0 && !unsent.length, ic: 'bills', title: t('cyBills'),
        sub: !bills.data.length ? t('stBillsTodo') : unsent.length ? t('stSendTodo', { n: unsent.length }) : t('stBillsDone', { n: bills.data.length }),
        btn: !bills.data.length ? t('acBills') : t('acSend'), wa: bills.data.length > 0,
        open: () => (!bills.data.length ? (tariff.data ? makeBills(genBtn, viewHome) : tariffSheet(null, viewHome)) : unsent.length ? sendQueue(unsent) : go('bills')) },
      { done: bills.data.length > 0 && !unpaid.length, ic: 'cash', title: t('cyCollect'),
        sub: !bills.data.length ? t('stCollectWait') : unpaid.length ? t('mnLeft', { amt: ltr(money(billed - paid)), n: unpaidPeople }) : t('allPaid'),
        btn: t('acCollect'), open: () => go('round') }
    ];
    const cur = steps.findIndex((x) => !x.done);
    const stepRow = (x, i) => {
      const now = i === cur;
      return h('div', { class: `mstep ${x.done ? 'done' : ''} ${now ? 'now' : ''} ${x.warn ? 'warn' : ''}` },
        h('button', { type: 'button', class: 'mstep-row', onclick: x.open, 'aria-label': `${i + 1}. ${x.title}` },
          h('span', { class: 'mstep-n' }, x.done ? icon('check') : String(i + 1)),
          h('span', { class: 'mstep-txt' }, h('strong', null, x.title), h('small', null, x.sub)),
          now ? null : h('span', { class: 'chev flip' }, icon('fwd'))),
        now ? h('button', { type: 'button', class: `btn block mstep-btn ${x.wa ? 'wa' : 'primary'} action-btn`, onclick: x.open }, icon(x.wa ? 'chat' : x.ic), x.btn) : null);
    };

    const alerts = [
      outageCards(reqs, again),
      requestCards(reqs, again),
      state.payClaims.length ? h('section', { class: 'card flush', id: 'claims-card' },
        h('h3', { class: 'card-title' }, t('claimsTitle'), h('span', { class: 'badge' }, state.payClaims.length)),
        state.payClaims.map((c) => payClaimRow(c, again)),
        h('div', { class: 'pad' }, h('button', { type: 'button', class: 'btn ghost block', onclick: matchSheet }, icon('check'), t('matchTitle')))) : null,
      state.readClaims.length ? h('section', { class: 'card flush', id: 'rclaims-card' },
        h('h3', { class: 'card-title' }, t('readClaimsTitle'), h('span', { class: 'badge' }, state.readClaims.length)),
        state.readClaims.map((c) => readClaimRow(c, again))) : null,
      pending.length ? h('section', { class: 'card flush' },
        h('h3', { class: 'card-title' }, t('requests'), h('span', { class: 'badge' }, pending.length)),
        pending.map((p) => h('div', { class: 'item', role: 'button', tabindex: '0', onclick: () => requestSheet(p, again) },
          avatar(p.info.name), h('div', { class: 'grow' }, h('strong', null, p.info.name || '—'),
            h('small', { class: 'muted' }, [ltr(p.info.phone), p.info.building].filter(Boolean).join(sep()))),
          h('span', { class: 'pill partial' }, t('review'))))) : null,
      lateOpen ? alertRow('bell', 'warn', t('todayLate', { n: lateOpen }), t('acLateSub'), () => go('late')) : null,
      oldTotal > 0 ? alertRow('cash', 'bad', t('mnOld', { n: oldSubs }), money(oldTotal), () => { state.billFilter = 'old'; go('bills'); }) : null,
      ...upkeep.map((u) => alertRow('wrench', 'warn', u.title, u.sub, () => (u.kind === 'oil' ? oilSheet(again) : go('costs')))),
      load.cap && load.pct >= 0.9 ? alertRow('gauge', load.pct > 1 ? 'bad' : 'warn', load.pct > 1 ? t('loadOver') : t('loadNear'), t('loadLine', { used: load.used, cap: load.cap }), () => go('people')) : null
    ].filter(Boolean);

    const genState = noticeKind === 'off' ? 'off' : noticeKind === 'maint' ? 'maint' : 'on';

    const paidCount = bills.data.filter((b) => Number(b.paid_amount) >= Number(b.amount) - 0.004).length;
    const partialCount = bills.data.filter((b) => Number(b.paid_amount) > 0.004 && Number(b.paid_amount) < Number(b.amount) - 0.004).length;
    const unpaidCount = Math.max(0, bills.data.length - paidCount - partialCount);
    const pct = billed > 0 ? Math.round((paid / billed) * 100) : 0;
    const dieselWarn = upkeep.find((u) => u.kind === 'diesel');
    const stepNow = cur >= 0 ? steps[cur] : null;
    const tileBtn = (onclick, dot, label, value, sub) => h('button', { type: 'button', class: 'card tile-btn', onclick },
      h('span', { class: 'tb-lb' }, h('i', { class: 'tb-dot', style: `background:${dot}` }), label),
      h('strong', { class: 'amount tb-v' }, value),
      h('small', { class: 'muted tb-s' }, sub));
    render(
      head(biz.name, [h('button', { type: 'button', class: 'icon-btn', 'aria-label': t('tabMore'), onclick: () => go('more') }, icon('more')), monthSwitch(viewHome)]),
      h('button', { type: 'button', class: 'wallet home-money', onclick: () => { state.billFilter = 'unpaid'; go('bills'); } },
        h('span', { class: 'hm-top' }, h('span', { class: 'wallet-label' }, t('mnCollected')),
          bills.data.length ? h('span', { class: 'amount hm-pct' }, `${pct}%`) : null),
        h('span', { class: 'hm-row' }, h('strong', { class: 'wallet-total amount' }, money(paid)),
          bills.data.length ? h('span', { class: 'wallet-sub' }, t('mnOf', { total: ltr(money(billed)) })) : null),
        bills.data.length ? h('span', { class: 'hm-split', role: 'img', 'aria-label': `${paidCount}/${partialCount}/${unpaidCount}` },
          paidCount ? h('i', { style: `flex:${paidCount};background:var(--good)` }) : null,
          partialCount ? h('i', { style: `flex:${partialCount};background:var(--amber)` }) : null,
          unpaidCount ? h('i', { class: 'seg-rest', style: `flex:${unpaidCount}` }) : null)
          : h('span', { class: 'wallet-sub' }, t('stBillsTodo')),
        bills.data.length ? h('span', { class: 'hm-legend wallet-sub' },
          h('span', null, h('b', { class: 'amount' }, String(paidCount)), ' ', t('coPaidShort')),
          partialCount ? h('span', null, h('b', { class: 'amount' }, String(partialCount)), ' ', t('coPartialShort')) : null,
          h('span', null, h('b', { class: 'amount' }, String(unpaidCount)), ' ', t('coUnpaidShort'))) : null),
      h('div', { class: 'home-tiles' },
        tileBtn(() => { state.billFilter = 'unpaid'; go('bills'); }, 'var(--bad)', t('coLeft'), money(billed - paid), t('coPeople', { n: unpaidPeople })),
        tileBtn(() => go('readings'), 'var(--amber)', t('cyReadings'), metered.length ? `${readCount}/${metered.length}` : '—', readingsDone ? t('stReadAllDone') : t('tileReadLeft', { n: missingPeople.length })),
        tileBtn(() => powerSheet(hd.notice, again), genState === 'off' ? 'var(--bad)' : genState === 'maint' ? 'var(--warn)' : 'var(--good)', t('pwTitle'), genState === 'off' ? t('genOff') : genState === 'maint' ? t('genMaint') : (load.cap ? `${Math.round(load.pct * 100)}%` : t('genOn')), load.cap ? ltr(`${load.used} / ${load.cap} A`) : t('genTapToPost')),
        tileBtn(() => go('costs'), dieselWarn ? 'var(--warn)' : 'var(--good)', t('tileUpkeep'), dieselWarn ? dieselWarn.title : t('tileCostsProfit'), dieselWarn ? dieselWarn.sub : t('tileCostsSub'))),
      stepNow ? h('button', { type: 'button', class: 'card next-step', onclick: stepNow.open },
        h('span', { class: 'row-ic amber' }, icon(stepNow.ic)),
        h('span', { class: 'grow ns-tx' }, h('small', { class: 'ns-k' }, t('nextStepN', { i: cur + 1, n: steps.length })), h('strong', null, stepNow.title), h('small', { class: 'muted' }, stepNow.sub)),
        h('span', { class: 'amount ns-go' }, stepNow.btn))
        : h('div', { class: 'card done-row' }, h('span', { class: 'row-ic ok' }, icon('check')), h('strong', null, t('todayDoneSub'))),
      alerts.length ? h('div', { class: 'sec-row' }, h('h3', { class: 'section-title' }, t('needsYou')), h('span', { class: 'badge' }, alerts.length)) : null,
      alerts.length ? h('div', { class: 'stack' }, alerts) : null,
      h('span', { hidden: true }, genBtn));
  }

  function alertRow(ic, tone, title, sub, onclick) {
    return h('button', { type: 'button', class: 'alert-row', onclick },
      h('span', { class: `row-ic ${tone}` }, icon(ic)),
      h('div', { class: 'grow' }, h('strong', null, title), sub ? h('small', null, sub) : null),
      h('span', { class: 'chev flip' }, icon('fwd')));
  }

  document.addEventListener('pointerdown', (e) => {
    const hit = e.target.closest && e.target.closest('.btn, .tab');
    if (hit && navigator.vibrate) { try { navigator.vibrate(6); } catch {} }
  }, { passive: true });

  function progressBar(pct) {
    const fill = h('i');
    fill.style.width = `${Math.round(Math.min(1, Math.max(0, pct)) * 100)}%`;
    return h('div', { class: 'wallet-bar', role: 'img', 'aria-label': `${Math.round(pct * 100)}%` }, fill);
  }

  function walletCard(label, value, sub, tone, extra) {
    return h('div', { class: `wallet ${tone || ''}` },
      h('span', { class: 'wallet-label' }, label),
      h('strong', { class: 'wallet-total amount' }, money(value)),
      sub ? h('span', { class: 'wallet-sub' }, sub) : null,
      extra || null);
  }


  function tile(label, ic, onclick, sub, cls, badge, vis) {
    return h('button', { type: 'button', class: `tile ${cls || ''}`, onclick },
      h('span', { class: 'tile-top' }, h('span', { class: 'tile-ic' }, icon(ic)), vis || (badge ? h('span', { class: 'badge' }, badge) : null)),
      h('strong', null, label), sub ? h('small', null, sub) : null);
  }

  async function makeBills(btn, after) {
    busy(btn, true);
    try {
      const { data, error } = await sb.rpc('generate_bills', { p_business: state.business.id, p_month: monthDate(state.month) });
      if (error) throw error;
      const notes = [t('generated', { n: data.created + data.updated })];
      if (data.missing_reading) notes.push(t('missingReadings', { n: data.missing_reading }));
      if (data.invalid_reading) notes.push(t('invalidReadings', { n: data.invalid_reading }));
      if (data.outside_period) notes.push(t('outsidePeriod', { n: data.outside_period }));
      toast(notes.join(sep()), data.missing_reading || data.invalid_reading ? 'warn' : 'good');
      after();
    } catch (err) {
      if (/tariff_missing/.test((err && err.message) || '')) toast(t('tariffMissing'), 'warn'); else fail(err);
    } finally { busy(btn, false); }
  }

  function powerSheet(last, after) {
    let close = () => {};
    const done = () => { close(); after(); };
    close = sheet(t('pwTitle'), h('div', { class: 'stack' }, powerCard(last && last.kind ? last : null, done, true)));
  }

  function tariffSheet(current, after) {
    const biz = state.business;
    const m = monthDate(state.month);
    const save = h('button', { type: 'submit', class: 'btn primary block' }, t('save'));
    (async () => {
      let seed = current;
      if (!seed) {
        const last = await sb.from('tariffs').select('*').eq('business_id', biz.id).lt('month', m).order('month', { ascending: false }).limit(1).maybeSingle();
        seed = last.data;
      }
      const offRes = await sb.from('official_prices').select('month, band, kwh_lbp, source').lte('month', m).order('month', { ascending: false }).limit(6);
      const offRows = offRes.data || [];
      const offMap = new Map(offRows.filter((o) => o.month === m).map((o) => [o.band, o]));
      const latestOf = (bd) => offRows.find((o) => o.band === bd && o.month < m);
      const rate = Number(biz.lbp_rate) || 0;
      const band = segmented('band', [['low', t('bandLow')], ['high', t('bandHigh')]], biz.band || 'low');
      // A period like 15 Oct – 14 Nov uses October's price for 17 days and November's for 14.
      const cd = Number(biz.cycle_day) || 1;
      const prevM = monthDate(shiftMonth(state.month, -1));
      const blendOf = (bd) => {
        if (cd === 1) return null;
        const a = offRows.find((o) => o.band === bd && o.month === prevM);
        const b = offRows.find((o) => o.band === bd && o.month === m);
        if (!a || !b) return null;
        const [y, mo] = prevM.split('-').map(Number);
        const dp = new Date(y, mo, 0).getDate() - cd + 1; const dc = cd - 1;
        return { value: Math.round((Number(a.kwh_lbp) * dp + Number(b.kwh_lbp) * dc) / (dp + dc)), a, b, dp, dc };
      };
      const blendNote = h('small', { class: 'muted' });
      const showBlend = (bd) => {
        const x = blendOf(bd);
        blendNote.textContent = x ? t('officialBlend', { a: monthLabel(x.a.month), dp: x.dp, va: Math.round(x.a.kwh_lbp).toLocaleString('en-US'), b: monthLabel(x.b.month), dc: x.dc, vb: Math.round(x.b.kwh_lbp).toLocaleString('en-US') }) : '';
        blendNote.hidden = !x;
        return x;
      };
      const firstBlend = blendOf(biz.band || 'low');
      const officialVal = current && current.official_kwh_lbp ? current.official_kwh_lbp : firstBlend ? firstBlend.value : offMap.has(biz.band || 'low') ? offMap.get(biz.band || 'low').kwh_lbp : '';
      const official = input('official_kwh_lbp', { type: 'number', step: '1', min: '0', inputmode: 'numeric', value: officialVal });
      const kwhInput = input('kwh_price', { type: 'number', step: '0.0001', min: '0', inputmode: 'decimal', value: seed ? seed.kwh_price : '' });
      const offNote = h('small', { class: 'muted' });
      const check = () => {
        const o = num(official.value); const k = num(kwhInput.value);
        if (!(o > 0) || !(rate > 0)) { offNote.textContent = rate > 0 ? t('officialHint') : t('officialNoRate'); offNote.className = 'muted'; return; }
        const usd = o / rate;
        const above = k > usd * 1.005;
        offNote.textContent = `${t('officialUsd', { usd: `$${usd.toFixed(3)}`, rate: rate.toLocaleString('en-US') })}${above ? `${sep()}${t('aboveOfficialBy', { pct: Math.round((k / usd - 1) * 100) })}` : ''}`;
        offNote.className = above ? 'bad' : 'ok';
      };
      const lastSlot = h('div', { class: 'official-last' });
      const showLast = () => {
        const v = band.querySelector('input:checked').value;
        const last = !offMap.has(v) && latestOf(v);
        lastSlot.replaceChildren(...(last ? [h('small', { class: 'muted' }, t('officialNotYet')), h('button', { type: 'button', class: 'chip', onclick: () => { official.value = Math.round(last.kwh_lbp); check(); } }, t('officialUseLast', { month: monthLabel(last.month), v: Math.round(last.kwh_lbp).toLocaleString('en-US') }))] : []));
      };
      band.addEventListener('change', () => {
        const v = band.querySelector('input:checked').value;
        const x = showBlend(v);
        if (x) { official.value = x.value; check(); } else if (offMap.has(v)) { official.value = offMap.get(v).kwh_lbp; check(); }
        showLast();
      });
      showLast();
      showBlend(biz.band || 'low');
      official.addEventListener('input', check);
      kwhInput.addEventListener('input', check);
      check();
      const close = sheet(`${t('stepPrice')}${sep()}${monthLabel(m)}`, h('form', { class: 'stack', novalidate: true, onsubmit: async (e) => {
        e.preventDefault();
        const d = formData(e.target);
        const row = { kwh_price: num(d.kwh_price || 0), fixed_fee_per_amp: num(d.fixed_fee_per_amp || 0), flat_amp_price: num(d.flat_amp_price || 0) };
        if (Object.values(row).some((v) => !(v >= 0))) return toast(t('required'), 'bad');
        row.official_kwh_lbp = num(d.official_kwh_lbp) > 0 ? Math.round(num(d.official_kwh_lbp)) : null;
        busy(save, true);
        try {
          if (d.band && d.band !== (biz.band || 'low')) {
            const b2 = await sb.from('businesses').update({ band: d.band }).eq('id', biz.id);
            if (b2.error) throw b2.error;
            biz.band = d.band;
          }
          const res = current
            ? await sb.from('tariffs').update(row).eq('id', current.id)
            : await sb.from('tariffs').insert(Object.assign({ business_id: biz.id, month: m }, row));
          if (res.error) throw res.error;
          close(); toast(t('saved'), 'good'); after();
        } catch (err) { fail(err); } finally { busy(save, false); }
      } },
        h('h4', null, t('officialTitle')),
        field(t('area'), band),
        field(t('officialKwh'), official),
        lastSlot,
        blendNote,
        offNote,
        h('h4', null, t('meteredSubs')),
        h('div', { class: 'grid2' },
          field(t('kwhPrice'), kwhInput),
          field(t('fixedFee'), input('fixed_fee_per_amp', { type: 'number', step: '0.01', min: '0', inputmode: 'decimal', value: seed ? seed.fixed_fee_per_amp : '' }))),
        h('h4', null, t('flatSubs')),
        field(t('flatAmp'), input('flat_amp_price', { type: 'number', step: '0.01', min: '0', inputmode: 'decimal', value: seed ? seed.flat_amp_price : '' })),
        h('p', { class: 'muted small' }, t('tariffHint')), save));
    })().catch(fail);
  }

  function subscriptionFields(base, info) {
    const type = segmented('billing_type', [['metered', t('metered')], ['flat', t('flat')]], base.billing_type);
    const meterRow = h('div', { class: 'grid2' },
      field(t('meterNumber'), input('meter', { maxlength: 40, value: info.meter || '' })),
      field(t('initialReading'), input('initial_reading', { type: 'number', step: '0.01', min: '0', value: base.initial_reading, inputmode: 'decimal' })));
    const sync = () => { meterRow.hidden = type.querySelector('input:checked').value !== 'metered'; };
    type.addEventListener('change', sync);
    sync();
    const amps = input('amps', { type: 'number', min: '1', max: '200', step: '1', value: base.amps, inputmode: 'numeric' });
    return [
      field(t('privateName'), input('label', { maxlength: 80, value: base.label || '' }), t('privateNameHint')),
      field(t('amps'), amps),
      h('div', { class: 'chips' }, [5, 10, 15, 20, 30].map((a) => h('button', { type: 'button', class: 'chip', onclick: () => { amps.value = a; } }, `${a}A`))),
      field(t('billingType'), type),
      meterRow,
      h('label', { class: 'check' }, input('sms', { type: 'checkbox', checked: !!base.sms }), h('span', null, t('smsPref')))
    ];
  }

  function periodFields(base) {
    const biz = state.business;
    const day = Number(biz.cycle_day) || 1;
    const own = h('select', { name: 'cycle_day', class: 'bld-select' },
      h('option', { value: '' }, t('sameAsGen', { d: day })),
      Array.from({ length: 28 }, (_, i) => h('option', { value: String(i + 1), selected: Number(base.cycle_day) === i + 1 }, t('dayN', { d: i + 1 }))));
    const open = !!(base.cycle_day || base.start_date || base.end_date);
    return h('details', { class: 'period-box', open },
      h('summary', null, t('periodSub')),
      h('div', { class: 'stack tight' },
        field(t('ownCycle'), own, t('ownCycleHint')),
        h('div', { class: 'grid2' },
          field(t('startDate'), input('start_date', { type: 'date', value: base.start_date || '' })),
          field(t('endDate'), input('end_date', { type: 'date', value: base.end_date || '' }))),
        h('small', { class: 'muted' }, biz.prorate ? t('periodDatesHintDays') : t('periodDatesHintFull'))));
  }

  function readPeriod(d, leaving) {
    const cd = d.cycle_day ? parseInt(d.cycle_day, 10) : null;
    const start = d.start_date || null;
    let end = d.end_date || null;
    if (leaving && !end && state.business.prorate) end = new Date().toISOString().slice(0, 10);
    if (cd !== null && !(cd >= 1 && cd <= 28)) { toast(t('required'), 'bad'); return null; }
    if (start && end && end < start) { toast(t('endBeforeStart'), 'bad'); return null; }
    return { cycle_day: cd, start_date: start, end_date: end };
  }

  function periodSheet() {
    const biz = state.business;
    const day = h('select', { name: 'cycle_day', class: 'bld-select' },
      Array.from({ length: 28 }, (_, i) => h('option', { value: String(i + 1), selected: (Number(biz.cycle_day) || 1) === i + 1 }, i === 0 ? t('dayOne') : t('dayN', { d: i + 1 }))));
    const mode = segmented('prorate', [['full', t('prorateFull')], ['days', t('prorateDays')]], biz.prorate ? 'days' : 'full');
    const example = h('p', { class: 'muted small' });
    const show = () => {
      const d = Number(day.value) || 1;
      const m = monthDate(state.month);
      const [y, mo] = m.split('-').map(Number);
      const s0 = d === 1 ? new Date(Date.UTC(y, mo - 1, 1)) : new Date(Date.UTC(y, mo - 2, d));
      const e0 = d === 1 ? new Date(Date.UTC(y, mo, 0)) : new Date(Date.UTC(y, mo - 1, d - 1));
      example.textContent = t('periodExample', { month: monthLabel(m), from: dateLabel(s0.toISOString().slice(0, 10)), to: dateLabel(e0.toISOString().slice(0, 10)) });
    };
    day.addEventListener('change', show);
    show();
    const save = h('button', { type: 'submit', class: 'btn primary block' }, t('save'));
    const close = sheet(t('periodTitle'), h('form', { class: 'stack', novalidate: true, onsubmit: async (e) => {
      e.preventDefault();
      const d = formData(e.target);
      const cd = parseInt(d.cycle_day, 10);
      if (!(cd >= 1 && cd <= 28)) return toast(t('required'), 'bad');
      if (cd !== (Number(biz.cycle_day) || 1) && !(await confirmBox(t('periodChangeConfirm'), t('save')))) return;
      busy(save, true);
      try {
        const { data, error } = await sb.from('businesses').update({ cycle_day: cd, prorate: d.prorate === 'days' }).eq('id', biz.id).select().single();
        if (error) throw error;
        setOwnBiz(data); close(); toast(t('saved'), 'good'); viewMore();
      } catch (err) { fail(err); } finally { busy(save, false); }
    } },
      field(t('periodStart'), day),
      example,
      field(t('prorateLabel'), mode),
      h('small', { class: 'muted' }, t('prorateHint')),
      h('small', { class: 'muted' }, t('periodPerSubHint')),
      save));
  }

  function periodLabel(biz) {
    const d = Number(biz.cycle_day) || 1;
    return [d === 1 ? t('dayOne') : t('dayN', { d }), biz.prorate ? t('prorateDays') : t('prorateFull')].join(sep());
  }

  async function ownerNote(s) {
    if (!s.label && !s.sms) return null;
    return V.enc(state.bk, s.sms ? { label: s.label || '', sms: true } : { label: s.label });
  }

  function readSubscription(d) {
    const a = parseInt(d.amps, 10);
    const metered = d.billing_type !== 'flat';
    const init = metered ? num(d.initial_reading || 0) : 0;
    if (!(a >= 1 && a <= 200) || !(init >= 0)) { toast(t('required'), 'bad'); return null; }
    return { amps: a, metered, init, meter: metered ? clean(d.meter, 40) : '', label: clean(d.label, 80), sms: !!d.sms };
  }

  function requestSheet(p, after) {
    const ok = h('button', { type: 'submit', class: 'btn primary' }, t('accept'));
    const no = h('button', { type: 'button', class: 'btn danger ghost', onclick: async () => {
      const { error } = await sb.from('subscribers').delete().eq('id', p.id);
      if (error) return fail(error);
      close(); after();
    } }, t('reject'));
    const close = sheet(t('joinRequest'), h('form', { class: 'stack', novalidate: true, onsubmit: async (e) => {
      e.preventDefault();
      if (!p.sk) return toast(t('error'), 'bad');
      const s = readSubscription(formData(e.target));
      if (!s) return;
      busy(ok, true);
      try {
        const up = await sb.rpc('approve_request', {
          p_sub: p.id, p_wk: await V.enc(state.bk, { k: p.sk }), p_oenc: await ownerNote(s),
          p_amps: s.amps, p_type: s.metered ? 'metered' : 'flat', p_initial: s.init
        });
        if (up.error) throw up.error;
        if (s.meter) {
          const res = await sb.from('subscribers').update({ enc: await V.enc(p.sk, Object.assign({}, p.info, { meter: s.meter })) }).eq('id', p.id);
          if (res.error) throw res.error;
        }
        close(); toast(t('accepted'), 'good'); after();
      } catch (err) { fail(err); } finally { busy(ok, false); }
    } },
      h('div', { class: 'summary' }, h('strong', null, p.info.name || '—'),
        h('span', null, [ltr(p.info.phone), p.info.building, p.info.floor && `${t('floor')} ${p.info.floor}`].filter(Boolean).join(sep()))),
      subscriptionFields({ billing_type: 'metered', amps: 5, initial_reading: 0, label: '' }, {}),
      h('div', { class: 'grid2' }, no, ok)));
  }

  async function viewPeople(filter) {
    const [people] = await Promise.all([loadPeople(), loadOpenBills()]);
    const q = (filter || '').toLowerCase();
    const chip = state.peopleChip || 'all';
    const bld = state.peopleBuilding || '';
    const tests = {
      all: () => true, owes: (p) => debtTotal(p.id) > 0, metered: (p) => p.billing_type === 'metered', flat: (p) => p.billing_type === 'flat',
      cut: (p) => !!p.cut_at, unlinked: (p) => p.status !== 'active'
    };
    const base = people.filter((p) => p.status !== 'pending');
    const buildings = [...new Set(base.map((p) => p.info.building).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    const list = base.filter((p) => tests[chip](p) && (!bld || p.info.building === bld) && (!q || [p.title, p.info.name, p.info.phone, digits(p.info.phone), p.info.building, p.info.meter].some((v) => (v || '').toLowerCase().includes(q))));
    const setChip = (c) => { state.peopleChip = c; viewPeople(filter).catch(fail); };
    const setBld = (b) => { state.peopleBuilding = b === bld ? '' : b; viewPeople(filter).catch(fail); };
    const chipKeys = ['all', 'owes', 'metered', 'flat', 'unlinked'].concat(base.some((p) => p.cut_at) ? ['cut'] : []);
    const search = input('q', { type: 'search', placeholder: t('search'), value: filter || '', class: 'search' });
    let tmr;
    search.addEventListener('input', () => { clearTimeout(tmr); tmr = setTimeout(() => viewPeople(search.value).then(() => {
      const s = $app.querySelector('input[name=q]'); if (s) { s.focus(); s.setSelectionRange(s.value.length, s.value.length); }
    }).catch(fail), 250); });
    const again = () => viewPeople();
    const rowOf = (p) => h('div', { class: `item ${p.active ? '' : 'dim'}`, role: 'button', tabindex: '0', onclick: () => personSheet(p) },
      h('span', { class: 'av-wrap' }, avatar(p.title), h('i', { class: `pdot ${p.cut_at ? 'cut' : debtTotal(p.id) > 0 ? 'bad' : 'ok'}` })),
      h('div', { class: 'grow' }, h('strong', null, p.title),
        h('small', { class: 'muted' }, [p.info.floor ? t('floorN', { n: p.info.floor }) : null, `${p.amps}A`, typeLabel(p.billing_type)].filter(Boolean).join(sep()))),
      h('div', { class: 'end-col' }, p.cut_at ? h('span', { class: 'state bad' }, t('cutState'))
        : debtTotal(p.id) > 0 ? h('strong', { class: 'amount bad' }, money(debtTotal(p.id)))
        : h('span', { class: `state ${p.status === 'active' ? 'ok' : ''}` }, p.status === 'active' ? t('linked') : t('notLinked'))));
    const groups = {};
    for (const p of list) { const k = p.info.building || t('noBuilding'); (groups[k] = groups[k] || []).push(p); }
    const groupKeys = Object.keys(groups).sort((a, b) => a.localeCompare(b));
    const useGroups = !bld && chip === 'all' && groupKeys.length > 1;
    render(
      head(`${t('tabPeople')} (${people.filter((p) => p.status !== 'pending').length})`,
        [h('button', { type: 'button', class: 'icon-btn scan-btn', 'aria-label': t('qrScan'), onclick: scanAndOpen }, icon('qr')),
          h('button', { type: 'button', class: 'btn primary small add-btn', onclick: () => personForm(null, again) }, icon('plus'), t('add'))]),
      h('p', { class: 'page-sub' }, t('pgPeople')),
      h('div', { class: 'grid2 add-more' },
        h('button', { type: 'button', class: 'btn ghost', onclick: importSheet }, icon('bills'), t('importTitle')),
        h('button', { type: 'button', class: 'btn ghost', onclick: () => go('invite') }, icon('send'), t('inviteAllShortBtn'))),
      people.length ? search : null,
      base.length ? (() => {
        const l = loadInfo();
        if (!l.cap) return null;
        const bar = h('span', { class: 'bar' }, h('i'));
        bar.firstChild.style.width = `${Math.round(Math.min(1, l.pct) * 100)}%`;
        return h('div', { class: `load-line ${l.pct > 1 ? 'bad' : l.pct >= 0.9 ? 'warn' : ''}` }, icon('gauge'), h('span', { class: 'grow' }, t('loadLine', { used: l.used, cap: l.cap }), bar));
      })() : null,
      base.length ? h('div', { class: 'chips' }, chipKeys.map((c) => h('button', { type: 'button', class: c === chip ? 'chip on' : 'chip', onclick: () => setChip(c) }, `${t(`pf_${c}`)} ${base.filter(tests[c]).length}`))) : null,
      buildings.length > 1 ? (() => {
        const sel = h('select', { class: 'bld-select', 'aria-label': t('building') }, h('option', { value: '' }, t('allBuildings')), buildings.map((b) => h('option', { value: b, selected: b === bld ? '' : null }, b)));
        sel.addEventListener('change', () => setBld(sel.value));
        return sel;
      })() : null,
      list.length ? (useGroups
        ? h('div', { class: 'stack' }, groupKeys.map((k) => h('section', { class: 'stack tight' },
            h('div', { class: 'sec-row' }, h('h3', { class: 'section-title' }, k),
              h('small', { class: 'muted' }, [t('subsN', { n: groups[k].length }), groups[k].reduce((a, pp) => a + debtTotal(pp.id), 0) > 0 ? t('owes', { amt: ltr(money(groups[k].reduce((a, pp) => a + debtTotal(pp.id), 0))) }) : null].filter(Boolean).join(sep()))),
            h('div', { class: 'card flush grid-list' }, groups[k].map(rowOf)))))
        : h('div', { class: 'card flush grid-list' }, list.map(rowOf)))
        : empty(people.length ? t('noResults') : t('noPeople'), h('button', { type: 'button', class: 'btn primary', onclick: () => personForm(null, again) }, icon('plus'), t('addSubscriber'))));
  }

  function linkButtons(p) {
    const msg = t('linkMsg', { biz: state.business.name, name: p.info.name || '', url: inviteUrl(p) });
    return h('div', { class: 'actions' },
      h('button', { type: 'button', class: 'act wa', onclick: () => openExternal(waLink(p.info.phone, msg)) }, icon('chat'), h('span', null, 'WhatsApp')),
      h('a', { class: 'act', href: smsLink(p.info.phone, msg) }, icon('send'), h('span', null, 'SMS')),
      h('button', { type: 'button', class: 'act', onclick: () => copyText(inviteUrl(p)) }, icon('copy'), h('span', null, t('copyLink'))),
      h('a', { class: 'act', href: `tel:+${intlPhone(p.info.phone)}` }, icon('phone'), h('span', null, t('call'))));
  }

  async function personSheet(p) {
    const biz = state.business;
    const owedTotal = debtTotal(p.id);
    const mine = (state.openBills || []).filter((b) => b.subscriber_id === p.id && owed(b) > 0).sort((a, b) => a.month.localeCompare(b.month));
    const oldest = mine[0];
    let close = () => {};
    const body = h('div', { class: 'stack' },
      h('div', { class: 'prof-head' }, avatar(p.title),
        h('div', { class: 'grow' }, h('strong', { class: 'prof-name' }, p.title),
          h('small', { class: 'muted' }, [p.info.building, p.info.floor ? t('floorN', { n: p.info.floor }) : null, `${p.amps}A`, typeLabel(p.billing_type)].filter(Boolean).join(sep())))),
      h('div', { class: 'prof-owed card' },
        h('div', { class: 'row between' }, h('span', { class: 'muted' }, owedTotal > 0 ? t('totalOwed') : t('appStatus')),
          h('strong', { class: `amount ${owedTotal > 0 ? 'bad' : 'ok'}` }, owedTotal > 0 ? money(owedTotal) : (p.status === 'active' ? t('linked') : t('notLinked')))),
        h('div', { class: 'grid2' },
          h('button', { type: 'button', class: 'btn primary', onclick: () => { close(); go('round'); } }, icon('cash'), t('recordPayment')),
          oldest ? h('button', { type: 'button', class: 'btn ghost', onclick: () => sendTo(p, billMessage(oldest, p), !!p.sms) }, icon(p.sms ? 'send' : 'chat'), t('remind')) : null)),
      h('div', { class: 'actions' },
        p.info.phone ? h('a', { class: 'act', href: `tel:+${intlPhone(p.info.phone)}` }, icon('phone'), h('span', null, t('call'))) : null,
        p.info.phone ? h('button', { type: 'button', class: 'act wa', onclick: () => openExternal(waLink(p.info.phone, '')) }, icon('chat'), h('span', null, 'WhatsApp')) : null,
        h('button', { type: 'button', class: 'act', onclick: () => { close(); personForm(p, () => viewPeople()); } }, icon('tag'), h('span', null, t('edit'))),
        h('button', { type: 'button', class: 'act', onclick: () => meterSheet(p).catch(fail) }, icon('gauge'), h('span', null, t('usage')))),
      h('h4', { class: 'prof-h4' }, t('profLog')),
      h('div', { class: 'card flush', id: 'prof-hist' }, h('div', { class: 'skeleton' })),
      h('details', { class: 'prof-more' }, h('summary', null, t('manage')),
        h('div', { class: 'grid2' },
          h('button', { type: 'button', class: 'btn ghost', onclick: () => { close(); statementSheet(p); } }, icon('bills'), t('statement')),
          h('button', { type: 'button', class: 'btn ghost', onclick: () => qrSheet(p).catch(fail) }, icon('qr'), t('qrCode'))),
        h('div', { class: 'grid2' },
          h('button', { type: 'button', class: 'btn ghost', onclick: async () => {
            if (!(await confirmBox(t('resetConfirm'), t('resetAccess')))) return;
            const { error } = await sb.rpc('reset_subscriber_access', { p_sub: p.id });
            if (error) return fail(error);
            close(); toast(t('resetDone'), 'good'); viewPeople();
          } }, t('resetAccess')),
          h('button', { type: 'button', class: 'btn danger ghost', onclick: async () => {
            if (!(await confirmBox(t('deletePerson', { name: p.title })))) return;
            try {
              const dir = `${biz.id}/${p.id}`;
              const ls = await sb.storage.from('meters').list(dir, { limit: 1000 });
              if (ls.data && ls.data.length) await sb.storage.from('meters').remove(ls.data.map((f) => `${dir}/${f.name}`));
            } catch (e) { console.warn(e); }
            const { error } = await sb.from('subscribers').delete().eq('id', p.id);
            if (error) return fail(error);
            close(); viewPeople();
          } }, t('delete')))));
    close = sheet(p.title, body);
    try {
      const { data, error } = await sb.from('bills').select(`*, payments(${PAY})`).eq('subscriber_id', p.id).order('month', { ascending: false }).limit(12);
      if (error) throw error;
      const hist = document.getElementById('prof-hist');
      const items = [];
      for (const b of data) {
        const rem = owed(b);
        items.push(h('div', { class: 'item static' },
          h('span', { class: `pdot ${rem > 0.004 ? 'bad' : 'ok'} dot-static` }),
          h('div', { class: 'grow' }, h('strong', null, monthLabel(b.month)), h('small', { class: 'muted' }, billDetail(b))),
          h('strong', { class: `amount ${rem > 0.004 ? 'bad' : 'ok'}` }, money(b.amount))));
        for (const x of (b.payments || []).slice().sort((a, c) => a.paid_at.localeCompare(c.paid_at))) {
          items.push(h('div', { class: 'item static sub-row' },
            h('span', { class: 'pdot ok dot-static' }),
            h('div', { class: 'grow' }, h('small', { class: 'muted' }, `${t(x.method)}${sep()}${dateLabel(x.paid_at)}`)),
            h('strong', { class: 'amount ok' }, `-${money(x.amount)}`)));
        }
      }
      if (hist) hist.replaceChildren(...(items.length ? items : [empty(t('noSubscriptionBills'))]));
    } catch (e) { const hist = document.getElementById('prof-hist'); if (hist) hist.replaceChildren(h('p', { class: 'muted' }, errMsg(e))); }
  }

  function personForm(p, after) {
    const isNew = !p;
    const info = p ? p.info : {};
    const base = p || { billing_type: 'metered', amps: 5, initial_reading: 0, active: true, label: '' };
    const save = h('button', { type: 'submit', class: 'btn primary block' }, isNew ? t('saveAndSend') : t('save'));
    const form = h('form', { class: 'stack', novalidate: true, onsubmit: async (e) => {
      e.preventDefault();
      const d = formData(form);
      const next = readPerson(d, info);
      if (!next) return;
      const s = readSubscription(d);
      if (!s) return;
      next.meter = s.meter;
      const extra = s.amps - (isNew ? 0 : Number(p.amps) || 0);
      const l = loadInfo(extra > 0 ? extra : 0);
      if (extra > 0 && l.cap && l.used > l.cap && !(await confirmBox(t('loadConfirm', { used: l.used, cap: l.cap }), t('addAnyway')))) return;
      busy(save, true);
      try {
        const sk = isNew ? V.genKey() : p.sk;
        const row = {
          enc: await V.enc(sk, next), oenc: await ownerNote(s),
          amps: s.amps, billing_type: s.metered ? 'metered' : 'flat', initial_reading: s.init, active: isNew ? true : !!d.active
        };
        const per = readPeriod(d, !isNew && base.active && !d.active);
        if (!per) return;
        Object.assign(row, per);
        if (isNew) {
          const res = await sb.from('subscribers').insert(Object.assign({ business_id: state.business.id, wk: await V.enc(state.bk, { k: sk }) }, row)).select().single();
          if (res.error) throw res.error;
          close();
          await after();
          sendLinkSheet(Object.assign(res.data, { sk, info: next, label: s.label, title: s.label || next.name }));
        } else {
          const res = await sb.from('subscribers').update(row).eq('id', p.id);
          if (res.error) throw res.error;
          close(); toast(t('saved'), 'good'); after();
        }
      } catch (err) { fail(err); } finally { busy(save, false); }
    } },
      personFields(info, true),
      subscriptionFields(base, info),
      !isNew ? h('label', { class: 'check' }, input('active', { type: 'checkbox', checked: base.active }), t('activeSub')) : null,
      periodFields(base),
      save);
    const close = sheet(isNew ? t('addSubscriber') : t('editSubscriber'), form);
  }

  function sendLinkSheet(p) {
    const close = sheet(t('sendLinkTitle'), h('div', { class: 'stack' },
      h('p', { class: 'muted' }, t('sendLinkBody', { name: p.info.name })),
      linkButtons(p),
      h('button', { type: 'button', class: 'btn ghost block', onclick: () => close() }, t('later'))));
  }

  function draftKey(month) { return `rd:${state.business.id}:${month}`; }

  function getDrafts(month) {
    try { return JSON.parse(store.get(draftKey(month)) || '{}'); } catch { return {}; }
  }

  function setDrafts(month, d) {
    if (Object.keys(d).length) store.set(draftKey(month), JSON.stringify(d)); else store.del(draftKey(month));
  }

  function draftMonths() {
    const pre = `rd:${state.business.id}:`;
    const out = [];
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith(pre)) out.push(k.slice(pre.length));
      }
    } catch {}
    return out;
  }

  function draftCount() { return draftMonths().reduce((a, m) => a + Object.keys(getDrafts(m)).length, 0); }

  async function readingsSource(ids, m) {
    if (state.mode !== 'owner') {
      const { data, error } = await sb.rpc('reader_readings', { p_business: state.business.id, p_month: m });
      if (error) throw error;
      const keep = new Set(ids);
      return { data: (data.rows || []).filter((r) => keep.has(r.subscriber_id)).sort((a, b) => b.month.localeCompare(a.month)), billed: new Set(data.billed || []) };
    }
    if (!ids.length) return { data: [], billed: new Set() };
    const rd = await sb.from('readings').select('id, subscriber_id, month, value, photo, read_by').in('subscriber_id', ids).lte('month', m).order('month', { ascending: false });
    if (rd.error) throw rd.error;
    return { data: rd.data, billed: new Set() };
  }

  function roleText(c) {
    return [c.can_collect !== false ? t('roleCollect') : null, c.can_read ? t('roleRead') : null].filter(Boolean).join(sep());
  }

  function memberName(id) {
    const c = (state.collectors || []).find((x) => x.id === id);
    return c ? c.name : t('teamMember');
  }

  async function pushReadings(month, values) {
    const ids = Object.keys(values);
    if (state.mode !== 'owner') {
      const photos = pendingPhotos(month);
      if (!ids.length && !photos.length) return 0;
      const { data, error } = await sb.rpc('save_readings', { p_business: state.business.id, p_month: month, p_values: values, p_photos: photos });
      if (error) throw error;
      store.del(photoKey(month));
      if (data.locked && data.locked.length) toast(t('lockedSome', { n: data.locked.length }), 'warn');
      return data.saved || 0;
    }
    if (!ids.length) return 0;
    const ex = await sb.from('readings').select('id, subscriber_id, value').eq('month', month).in('subscriber_id', ids);
    if (ex.error) throw ex.error;
    const have = new Map(ex.data.map((r) => [r.subscriber_id, r]));
    const photos = state.business ? pendingPhotos(month) : [];
    const inserts = [];
    let n = 0;
    for (const id of ids) {
      const c = have.get(id);
      if (c && Number(c.value) === values[id] && !photos.includes(id)) continue;
      const extra = photos.includes(id) ? { photo: true } : {};
      if (c) {
        const { error } = await sb.from('readings').update(Object.assign({ value: values[id] }, extra)).eq('id', c.id);
        if (error) throw error;
      } else inserts.push(Object.assign({ subscriber_id: id, month, value: values[id] }, extra));
      n++;
    }
    if (inserts.length) {
      const { error } = await sb.from('readings').insert(inserts);
      if (error) throw error;
    }
    if (photos.length) {
      const left = photos.filter((id) => !(id in values));
      if (left.length) store.set(photoKey(month), JSON.stringify(left)); else store.del(photoKey(month));
    }
    return n;
  }

  let syncing = false;
  async function syncDrafts() {
    if (syncing || state.mode !== 'owner' || !state.business || !navigator.onLine) return 0;
    syncing = true;
    let n = 0;
    try {
      for (const month of draftMonths()) {
        const vals = {};
        for (const [id, v] of Object.entries(getDrafts(month))) { const x = num(v); if (x >= 0) vals[id] = x; }
        try {
          n += await pushReadings(month, vals);
          store.del(draftKey(month));
        } catch (e) {
          if (isNetErr(e)) break;
          console.error(e);
          store.del(draftKey(month));
          toast(t('draftsFailed'), 'bad');
        }
      }
      if (n) toast(t('draftsSent', { n }), 'good');
    } finally { syncing = false; }
    return n;
  }

  async function viewReadings() {
    const m = monthDate(state.month);
    const cacheKey = `rdc:${state.business.id}:${m}`;
    let rows; let offline = false;
    try {
      if (!navigator.onLine) throw new Error('Failed to fetch');
      const people = (await loadPeople()).filter((p) => p.active && p.status !== 'pending' && p.billing_type === 'metered');
      people.sort(byPlace);
      const ids = people.map((p) => p.id);
      const rd = await readingsSource(ids, m);
      const cur = new Map(); const hist = new Map();
      for (const r of rd.data) {
        if (r.month === m) cur.set(r.subscriber_id, r);
        else {
          if (!hist.has(r.subscriber_id)) hist.set(r.subscriber_id, []);
          hist.get(r.subscriber_id).push(Number(r.value));
        }
      }
      rows = people.map((s) => {
        const hs = hist.get(s.id) || [];
        const prevVal = hs.length ? hs[0] : Number(s.initial_reading);
        const before = hs.length > 1 ? hs[1] : hs.length ? Number(s.initial_reading) : null;
        return {
        id: s.id, title: s.title, building: s.info.building || '', sub: [s.info.floor && `${t('floor')} ${s.info.floor}`, s.info.meter && `#${s.info.meter}`].filter(Boolean).join(sep()),
        prev: prevVal,
        use: before !== null && prevVal > before ? Math.round((prevVal - before) * 10) / 10 : null,
        cur: cur.has(s.id) ? Number(cur.get(s.id).value) : null,
        rid: cur.has(s.id) ? cur.get(s.id).id : null,
        photo: cur.has(s.id) ? !!cur.get(s.id).photo : false,
        by: cur.has(s.id) ? cur.get(s.id).read_by || null : null,
        locked: state.mode !== 'owner' && rd.billed.has(s.id)
        };
      });
      store.set(cacheKey, await V.enc(state.bk, rows));
    } catch (e) {
      const cached = isNetErr(e) ? await V.dec(state.bk, store.get(cacheKey)) : null;
      if (!cached) throw e;
      rows = cached; offline = true;
    }
    const drafts = getDrafts(m);
    const inputs = [];
    let claims = new Map();
    if (!offline && state.mode === 'owner') {
      const rc = await sb.from('reading_claims').select('subscriber_id, value, status').eq('business_id', state.business.id).eq('month', m).eq('status', 'pending');
      if (!rc.error) claims = new Map(rc.data.map((c) => [c.subscriber_id, Number(c.value)]));
    }
    const unusual = (r, v) => r.use !== null && r.use > 0 && v - r.prev > Math.max(r.use * 3, r.use + 200);
    const items = rows.map((r) => {
      const start = drafts[r.id] !== undefined ? drafts[r.id] : r.cur !== null ? r.cur : '';
      const inp = input(`r_${r.id}`, { type: 'number', step: '0.01', min: '0', inputmode: 'decimal', enterkeyhint: 'next', value: start, placeholder: String(r.prev), class: 'reading-input' });
      if (r.locked) inp.disabled = true;
      const diff = h('small', { class: 'muted' });
      const upd = () => {
        const v = num(inp.value);
        const odd = inp.value !== '' && v >= r.prev && unusual(r, v);
        diff.textContent = inp.value === '' ? `${t('prev')}: ${r.prev}` : v < r.prev ? t('lowerThanPrev') : odd ? t('muchHigher', { n: (v - r.prev).toFixed(0), usual: r.use }) : `+${(v - r.prev).toFixed(1)} ${t('kwh')}`;
        diff.className = inp.value !== '' && (v < r.prev || odd) ? 'bad' : 'muted';
        row.classList.toggle('odd', inp.value !== '' && (v < r.prev || odd));
      };
      inp.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        const i = inputs.findIndex((x) => x.inp === inp);
        const nextInp = inputs[i + 1];
        if (nextInp) { nextInp.inp.focus(); nextInp.inp.scrollIntoView({ block: 'center', behavior: 'smooth' }); } else inp.blur();
      });
      inp.addEventListener('input', () => {
        upd();
        if (inp.value === '' || (r.cur !== null && num(inp.value) === r.cur)) delete drafts[r.id]; else drafts[r.id] = inp.value;
        setDrafts(m, drafts);
      });
      const row = h('div', { class: 'item static' });
      upd();
      inputs.push({ r, inp, row });
      const hasPhoto = r.photo || pendingPhotos(m).includes(r.id);
      const cam = offline || r.locked ? null : h('button', { type: 'button', class: `cam ${hasPhoto ? 'has' : ''}`, 'aria-label': t('scanTitle'), title: t('scanTitle') }, icon('camera'));
      if (cam) cam.addEventListener('click', () => scanReading(r, m, cam, inp));
      const claimed = claims.get(r.id);
      const useClaim = claimed !== undefined && inp.value === '' ? h('button', { type: 'button', class: 'link small', onclick: () => {
        inp.value = String(claimed); inp.dispatchEvent(new Event('input')); useClaim.remove();
      } }, t('useSent', { v: claimed })) : null;
      row.append(avatar(r.title),
        h('div', { class: 'grow' }, h('strong', null, r.title), r.sub ? h('small', { class: 'muted' }, r.sub) : null,
          r.locked ? h('small', { class: 'muted' }, `🔒 ${t('lockedBilled')}`) : r.by && state.mode === 'owner' ? h('small', { class: 'by-line' }, t('readBy', { name: memberName(r.by) })) : null, useClaim),
        cam,
        h('div', { class: 'reading' }, inp, diff));
      return row;
    });
    const grouped = [];
    let lastB = null;
    let box = null;
    rows.forEach((r, i) => {
      if (r.building !== lastB || !box) {
        const inB = rows.filter((x) => x.building === r.building);
        const done = inB.filter((x) => x.cur !== null || drafts[x.id] !== undefined).length;
        grouped.push(h('h3', { class: 'group-title' }, r.building || t('noBuilding'), h('span', { class: `badge ${done === inB.length ? 'ok' : ''}` }, `${done}/${inB.length}`)));
        box = h('div', { class: 'card flush grid-list' });
        grouped.push(box);
        lastB = r.building;
      }
      box.append(items[i]);
    });
    const save = h('button', { type: 'button', class: 'btn primary block sticky', onclick: async () => {
      const vals = {};
      for (const { r, inp } of inputs) {
        if (inp.value === '' || r.locked) continue;
        const v = num(inp.value);
        if (!(v >= 0) || (r.cur !== null && r.cur === v)) continue;
        vals[r.id] = v;
      }
      const odd = inputs.filter(({ r, inp }) => inp.value !== '' && (num(inp.value) < r.prev || unusual(r, num(inp.value)))).length;
      if (odd && !(await confirmBox(t('unusualConfirm', { n: odd }), t('saveAnyway')))) return;
      if (!navigator.onLine) return toast(t('savedOffline', { n: Object.keys(vals).length }), 'warn');
      busy(save, true);
      try {
        const n = await pushReadings(m, vals);
        setDrafts(m, {});
        toast(t('readingsSaved', { n }), 'good');
        if (state.mode === 'owner') go('home'); else viewReadings().catch(fail);
      } catch (err) {
        if (isNetErr(err)) toast(t('savedOffline', { n: Object.keys(vals).length }), 'warn'); else fail(err);
      } finally { busy(save, false); }
    } }, t('saveReadings'));
    const voice = voiceControl(inputs);
    if (state.mode === 'owner') await loadCollectors();
    render(head(t('stepReadings'), [h('button', { type: 'button', class: 'icon-btn scan-btn', 'aria-label': t('qrScan'), onclick: scanAndOpen }, icon('qr')), monthSwitch(viewReadings)], state.mode === 'owner' ? 'home' : null),
      offline ? h('p', { class: 'notice-bar' }, t('offlineList')) : null,
      items.length && !offline ? h('p', { class: 'muted small' }, t('scanTip')) : null,
      voice ? voice.btn : null,
      voice ? voice.bar : null,
      items.length ? h('div', { class: 'readings-list' }, grouped) : empty(t('noMetered')),
      items.length ? save : null);
  }

  async function viewBills(status, query) {
    status = status || state.billFilter || 'all';
    state.billFilter = null;
    const q = (query || '').toLowerCase();
    const biz = state.business;
    const m = monthDate(state.month);
    const hd = await homeData(biz, m, 20000);
    await Promise.all([loadPeople(), loadOpenBills(), loadCollectors()]);
    const data = hd.bills;
    const oldBills = state.openBills.filter((b) => b.month < m);
    const again = () => viewBills(status, query).catch(fail);
    const meteredB = state.people.filter((pp) => pp.active && pp.status !== 'pending' && pp.billing_type === 'metered');
    const readIdsB = new Set((hd.readings || []).map((r) => r.subscriber_id));
    const readingsDoneB = !meteredB.length || meteredB.filter((pp) => readIdsB.has(pp.id)).length === meteredB.length;
    const anyUnpaidB = data.some((b) => owed(b) > 0);
    const order = { unpaid: 0, partial: 1, paid: 2 };
    const matches = (b) => {
      if (!q) return true;
      const p = state.people.find((x) => x.id === b.subscriber_id);
      return !!p && [p.title, p.info.name, p.info.phone, digits(p.info.phone), p.info.building, p.info.meter].some((v) => (v || '').toLowerCase().includes(q));
    };
    const byName = (a, b) => personName(a.subscriber_id).localeCompare(personName(b.subscriber_id));
    const list = (status === 'old'
      ? oldBills.slice().sort((a, b) => byName(a, b) || a.month.localeCompare(b.month))
      : data.filter((b) => status === 'all' || b.status === status).sort((a, b) => order[a.status] - order[b.status] || byName(a, b))).filter(matches);
    const search = input('q', { type: 'search', placeholder: t('searchBills'), value: query || '', class: 'search' });
    let tmr;
    search.addEventListener('input', () => { clearTimeout(tmr); tmr = setTimeout(() => viewBills(status, search.value).then(() => {
      const el = $app.querySelector('input[name=q]'); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
    }).catch(fail), 250); });
    const count = (s) => (s === 'old' ? oldBills.length : data.filter((b) => s === 'all' || b.status === s).length);
    const toSend = list.filter((b) => owed(b) > 0);
    const upd = h('button', { type: 'button', class: `btn upd-bills ${data.length ? 'ghost small' : 'primary block'}` }, data.length ? t('updateBills') : t('createBills'));
    upd.addEventListener('click', () => makeBills(upd, again));
    const lateN = state.mode === 'owner' ? lateRows().filter((x) => !x.p.cut_at).length : 0;
    render(head(t('tabBills'), monthSwitch(again)),
      (() => {
        const unsentB = data.filter((b) => owed(b) > 0 && state.people.some((pp) => pp.id === b.subscriber_id && pp.info.phone) && !state.sent[b.id]);
        const bs = [
          { l: t('cyPrices'), done: !!hd.tariff, open: () => tariffSheet(hd.tariff, again) },
          { l: t('cyReadings'), done: readingsDoneB, open: () => go('readings') },
          { l: t('cyBills'), done: data.length > 0, open: () => (hd.tariff ? makeBills(upd, again) : tariffSheet(null, again)) },
          { l: t('sendBills'), done: data.length > 0 && !unsentB.length, open: () => (unsentB.length ? sendQueue(unsentB) : null) },
          { l: t('cyCollect'), done: data.length > 0 && !anyUnpaidB, open: () => go('round') }
        ];
        const cur = bs.findIndex((x) => !x.done);
        return h('div', { class: 'bsteps' }, bs.map((x, i) => h('button', { type: 'button', class: `bstep ${x.done ? 'done' : i === cur ? 'now' : ''}`, onclick: x.open },
          h('span', { class: 'bstep-n' }, x.done ? icon('check') : String(i + 1)), h('span', { class: 'bstep-l' }, x.l))));
      })(),
      h('p', { class: 'page-sub' }, t('pgBills')),
      state.openBills.some((b) => owed(b) > 0) ? h('div', { class: 'grid2 big-actions' },
        h('button', { type: 'button', class: 'btn primary', onclick: () => go('round') }, icon('cash'), t('acCollect')),
        toSend.length ? h('button', { type: 'button', class: 'btn wa', onclick: () => sendQueue(toSend) }, icon('chat'), t('sendAllShort', { n: toSend.length })) : null) : null,
      data.length || oldBills.length ? search : null,
      data.length || oldBills.length ? h('div', { class: 'chips' }, ['all', 'unpaid', 'partial', 'paid', 'old'].map((f) => h('button', {
        type: 'button', class: `${f === status ? 'chip on' : 'chip'}${f === 'old' && oldBills.length ? ' alert' : ''}`, onclick: () => viewBills(f, query).catch(fail)
      }, `${f === 'old' ? t('oldUnpaid') : t(f)} ${count(f)}`)),
        lateN ? h('button', { type: 'button', class: 'chip alert', onclick: () => go('late') }, `${t('tlLate')} ${lateN}`) : null) : null,
      list.length ? h('div', { class: 'card flush grid-list' }, list.map((b) => billRow(b, again)))
        : empty(data.length || status === 'old' ? t('noResults') : t('noBillsCreate'), null),
      upd);
  }

  function collectorUrl(c) { return `${appUrl()}#/c/${c.invite_code}.${c.ck}`; }

  function collectorLinkButtons(c) {
    const msg = t('collectorMsg', { biz: state.business.name, name: c.name, url: collectorUrl(c) });
    return h('div', { class: 'actions three' },
      h('button', { type: 'button', class: 'act wa', onclick: () => (c.phone ? openExternal(waLink(c.phone, msg)) : shareText(msg)) }, icon('chat'), h('span', null, 'WhatsApp')),
      c.phone ? h('a', { class: 'act', href: smsLink(c.phone, msg) }, icon('send'), h('span', null, 'SMS')) : null,
      h('button', { type: 'button', class: 'act', onclick: () => copyText(collectorUrl(c)) }, icon('copy'), h('span', null, t('copyLink'))));
  }

  function startOfToday() {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d.toISOString();
  }

  async function viewCollectors() {
    const biz = state.business;
    const [list, pays, cash] = await Promise.all([
      loadCollectors(),
      sb.from('payments').select('amount, collector_id, bills!inner(business_id)').eq('bills.business_id', biz.id).gte('paid_at', startOfToday()),
      sb.rpc('collector_cash', { p_business: biz.id })
    ]);
    if (pays.error) throw pays.error;
    if (cash.error) throw cash.error;
    const today = (id) => pays.data.filter((x) => x.collector_id === id).reduce((a, x) => a + Number(x.amount), 0);
    const held = new Map((cash.data.list || []).map((x) => [x.collector_id, x]));
    const holding = (cash.data.list || []).filter((x) => Number(x.usd) > 0 || Number(x.lbp) > 0);
    const cashText = (x) => [Number(x.usd) > 0 ? money(x.usd) : null, Number(x.lbp) > 0 ? lbpText(x.lbp) : null].filter(Boolean).join(' + ');
    const receive = (c, x) => {
      const btn = h('button', { type: 'button', class: 'btn primary small' }, icon('check'), t('cashGot'));
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        busy(btn, true);
        try {
          const { data, error } = await sb.from('handovers').insert({ business_id: biz.id, collector_id: c.id, usd: Number(x.usd), lbp: Number(x.lbp), until: cash.data.at }).select('id').single();
          if (error) throw error;
          toast(t('cashGotDone', { name: c.name, amt: cashText(x) }), 'good', { label: t('undoAction'), fn: async () => {
            const r = await sb.from('handovers').delete().eq('id', data.id);
            if (r.error) return fail(r.error);
            viewCollectors().catch(fail);
          } });
          viewCollectors().catch(fail);
        } catch (err) { fail(err); busy(btn, false); }
      });
      return btn;
    };
    render(head(t('collectors'), h('button', { type: 'button', class: 'btn primary small', onclick: collectorForm }, icon('plus'), t('add')), 'more'),
      h('p', { class: 'muted' }, t('collectorsBody')),
      holding.length ? h('section', { class: 'hero-card' }, h('small', null, t('cashHeld')),
        h('div', { class: 'hero-num' }, money(holding.reduce((a, x) => a + Number(x.total), 0))),
        h('div', { class: 'row between' }, h('span', null, t('cashHeldSub', { n: holding.length })))) : null,
      list.length ? h('div', { class: 'card flush' }, list.map((c) => {
        const x = held.get(c.id);
        const has = x && (Number(x.usd) > 0 || Number(x.lbp) > 0);
        return h('div', { class: `item ${c.active ? '' : 'dim'}`, role: 'button', tabindex: '0', onclick: () => collectorSheet(c) },
          avatar(c.name),
          h('div', { class: 'grow' }, h('strong', null, c.name),
            h('small', { class: 'muted' }, [roleText(c), Number(c.salary) > 0 ? t('salaryPer', { amt: money(c.salary) }) : null].filter(Boolean).join(sep())),
            c.phone ? h('small', { class: 'muted' }, ltr(c.phone)) : null,
            h('span', { class: `state ${c.active && c.devices > 0 ? 'ok' : ''}` }, !c.active ? t('collectorOff') : c.devices > 0 ? t('linked') : t('notLinked')),
            has ? h('small', { class: 'warn-text' }, t('cashWith', { amt: cashText(x), n: x.n })) : null),
          c.can_collect !== false || has ? h('div', { class: 'end-col' }, h('strong', { class: 'amount' }, money(today(c.id))), h('small', { class: 'muted' }, t('tabToday')), has ? receive(c, x) : null) : null);
      }))
        : empty(t('noCollectors'), h('button', { type: 'button', class: 'btn primary', onclick: collectorForm }, icon('plus'), t('addCollector'))));
  }

  function rolePicker(start, onChange) {
    const val = { collect: start.can_collect !== false, read: !!start.can_read };
    const box = h('div', { class: 'stack tight role-pick' });
    const draw = () => {
      const opt = (k, ic, title, sub) => h('button', { type: 'button', class: `choice ${val[k] ? 'on' : ''}`, 'aria-pressed': String(val[k]), 'data-role': k, onclick: async () => {
        const next = Object.assign({}, val, { [k]: !val[k] });
        if (!next.collect && !next.read) return toast(t('pickRole'), 'bad');
        if (onChange && !(await onChange(next))) return;
        Object.assign(val, next); draw();
      } },
        h('span', { class: 'choice-ic' }, icon(ic)),
        h('span', { class: 'grow' }, h('strong', null, title), h('small', { class: 'muted' }, sub)),
        h('span', { class: 'choice-check' }, val[k] ? icon('check') : null));
      box.replaceChildren(h('strong', null, t('rolesTitle')),
        opt('collect', 'cash', t('roleCollect'), t('roleCollectSub')),
        opt('read', 'camera', t('roleRead'), t('roleReadSub')));
    };
    draw();
    return { el: box, get: () => ({ can_collect: val.collect, can_read: val.read }) };
  }

  function salaryValue(v) {
    if (v === '' || v === null || v === undefined) return null;
    const n = Math.round(num(v) * 100) / 100;
    return n > 0 ? n : null;
  }

  function collectorForm() {
    const save = h('button', { type: 'submit', class: 'btn primary block' }, t('saveAndSend'));
    const roles = rolePicker({ can_collect: true, can_read: false });
    const close = sheet(t('addCollector'), h('form', { class: 'stack', novalidate: true, onsubmit: async (e) => {
      e.preventDefault();
      const d = formData(e.target);
      const name = clean(d.name, 80);
      if (!name) return toast(t('nameRequired'), 'bad');
      if (d.phone && !validPhone(d.phone)) return toast(t('phoneRequired'), 'bad');
      busy(save, true);
      try {
        const ck = V.genKey();
        const res = await sb.from('collectors').insert(Object.assign({
          business_id: state.business.id, name_enc: await V.enc(state.bk, { name, phone: clean(d.phone, 20) }),
          wbk: await V.enc(ck, { k: state.bk }), wck: await V.enc(state.bk, { k: ck }), salary: salaryValue(d.salary)
        }, roles.get())).select().single();
        if (res.error) throw res.error;
        close();
        await viewCollectors();
        const c = Object.assign(res.data, { name, phone: clean(d.phone, 20), ck });
        sheet(t('sendLinkTitle'), h('div', { class: 'stack' }, h('p', { class: 'muted' }, t('collectorLinkBody', { name })), collectorLinkButtons(c)));
      } catch (err) { fail(err); } finally { busy(save, false); }
    } },
      field(t('collectorNameLabel'), input('name', { required: true, maxlength: 80 })),
      field(t('phone'), input('phone', { type: 'tel', maxlength: 20, inputmode: 'tel', placeholder: '03 123 456' })),
      roles.el,
      field(t('salaryMonthly'), input('salary', { type: 'number', step: '0.01', min: '0', inputmode: 'decimal', placeholder: t('optional') })),
      h('p', { class: 'muted small' }, t('collectorsBody')),
      save));
  }

  function collectorSheet(c) {
    const roles = rolePicker(c, async (next) => {
      const { error } = await sb.from('collectors').update({ can_collect: next.collect, can_read: next.read }).eq('id', c.id);
      if (error) { fail(error); return false; }
      c.can_collect = next.collect; c.can_read = next.read;
      toast(t('saved'), 'good');
      viewCollectors().catch(fail);
      return true;
    });
    const sal = input('salary', { type: 'number', step: '0.01', min: '0', inputmode: 'decimal', value: c.salary ? Number(c.salary) : '', placeholder: t('optional') });
    const salSave = h('button', { type: 'button', class: 'btn ghost' }, t('save'));
    salSave.addEventListener('click', async () => {
      busy(salSave, true);
      const { error } = await sb.from('collectors').update({ salary: salaryValue(sal.value) }).eq('id', c.id);
      busy(salSave, false);
      if (error) return fail(error);
      c.salary = salaryValue(sal.value);
      toast(t('saved'), 'good');
      viewCollectors().catch(fail);
    });
    const close = sheet(c.name, h('div', { class: 'stack' },
      roles.el,
      field(t('salaryMonthly'), h('div', { class: 'row read-row' }, sal, salSave)),
      h('small', { class: 'muted' }, t('collectorLinkBody', { name: c.name })),
      collectorLinkButtons(c),
      h('button', { type: 'button', class: 'btn ghost block', onclick: async () => {
        const { error } = await sb.from('collectors').update({ active: !c.active }).eq('id', c.id);
        if (error) return fail(error);
        close(); viewCollectors();
      } }, c.active ? t('stopCollector') : t('allowCollector')),
      h('div', { class: 'grid2' },
        h('button', { type: 'button', class: 'btn ghost', onclick: async () => {
          if (!(await confirmBox(t('resetConfirm'), t('resetAccess')))) return;
          const { error } = await sb.rpc('reset_collector_access', { p_collector: c.id });
          if (error) return fail(error);
          close(); toast(t('resetDone'), 'good'); viewCollectors();
        } }, t('resetAccess')),
        h('button', { type: 'button', class: 'btn danger ghost', onclick: async () => {
          if (!(await confirmBox(t('deleteCollector', { name: c.name })))) return;
          const { error } = await sb.from('collectors').delete().eq('id', c.id);
          if (error) return fail(error);
          close(); viewCollectors();
        } }, t('delete')))));
  }

  async function viewCollect(filter) {
    await Promise.all([loadPeople(), loadOpenBills()]);
    const q = (filter || '').toLowerCase();
    const person = (b) => state.people.find((x) => x.id === b.subscriber_id) || { title: '', info: {} };
    const list = state.openBills.filter((b) => {
      const p = person(b);
      return !q || [p.title, p.info.name, p.info.phone, p.info.building].some((v) => (v || '').toLowerCase().includes(q));
    }).sort((a, b) => (person(a).info.building || '').localeCompare(person(b).info.building || '') || person(a).title.localeCompare(person(b).title) || a.month.localeCompare(b.month));
    const total = state.openBills.reduce((a, b) => a + owed(b), 0);
    const search = input('q', { type: 'search', placeholder: t('search'), value: filter || '', class: 'search' });
    let tmr;
    search.addEventListener('input', () => { clearTimeout(tmr); tmr = setTimeout(() => viewCollect(search.value).then(() => {
      const s = $app.querySelector('input[name=q]'); if (s) { s.focus(); s.setSelectionRange(s.value.length, s.value.length); }
    }).catch(fail), 250); });
    const again = () => viewCollect(filter).catch(fail);
    render(head(state.business.name, [h('button', { type: 'button', class: 'icon-btn scan-btn', 'aria-label': t('qrScan'), onclick: scanAndOpen }, icon('qr')), h('button', { type: 'button', class: 'icon-btn', onclick: again, 'aria-label': t('refresh') }, '↻')]),
      h('section', { class: 'hero-card' }, h('small', null, t('toCollect')), h('div', { class: 'hero-num' }, money(total)),
        h('div', { class: 'row between' }, h('span', null, t('unpaidCount', { n: state.openBills.length })), h('span', null, state.role.name))),
      state.openBills.length ? h('button', { type: 'button', class: 'btn primary block action-btn', onclick: () => go('round') }, icon('people'), t('roundStart')) : null,
      search,
      list.length ? h('div', { class: 'card flush grid-list' }, list.map((b) => billRow(b, again))) : empty(q ? t('noResults') : t('allPaid')));
  }

  async function viewToday() {
    const [, res, cash] = await Promise.all([
      loadPeople(),
      sb.from('payments').select(`${PAY}, bills(subscriber_id, month)`).eq('collector_id', state.role.id).gte('paid_at', startOfToday()).order('paid_at', { ascending: false }),
      sb.rpc('collector_cash', { p_business: state.business.id })
    ]);
    if (res.error) throw res.error;
    const mineCash = !cash.error && cash.data && (cash.data.list || [])[0];
    const pays = res.data;
    const total = pays.reduce((a, x) => a + Number(x.amount), 0);
    const usd = pays.filter((x) => !x.lbp_amount).reduce((a, x) => a + Number(x.amount), 0);
    const lbpSum = pays.reduce((a, x) => a + Number(x.lbp_amount || 0), 0);
    render(head(t('tabToday'), h('button', { type: 'button', class: 'icon-btn', onclick: () => viewToday().catch(fail), 'aria-label': t('refresh') }, '↻')),
      h('section', { class: 'hero-card clear' }, h('small', null, t('collectedToday')), h('div', { class: 'hero-num' }, money(total)),
        h('div', { class: 'row between' }, h('span', null, t('usdReceived')), h('strong', { class: 'amount' }, money(usd))),
        h('div', { class: 'row between' }, h('span', null, t('lbpReceived')), h('strong', { class: 'amount' }, lbpText(lbpSum)))),
      mineCash && (Number(mineCash.usd) > 0 || Number(mineCash.lbp) > 0) ? h('section', { class: 'card stack tight handover' },
        h('small', { class: 'muted' }, t('cashToGive')),
        h('strong', { class: 'amount big' }, [Number(mineCash.usd) > 0 ? money(mineCash.usd) : null, Number(mineCash.lbp) > 0 ? lbpText(mineCash.lbp) : null].filter(Boolean).join(' + ')),
        h('small', { class: 'muted' }, mineCash.since ? t('cashSince', { d: `${dateLabel(mineCash.since)} ${timeLabel(mineCash.since)}`, n: mineCash.n }) : t('cashSinceStart', { n: mineCash.n }))) : null,
      pays.length ? h('div', { class: 'card flush' }, pays.map((x) => h('div', { class: 'item static' },
        avatar(personName(x.bills && x.bills.subscriber_id)),
        h('div', { class: 'grow' }, h('strong', null, personName(x.bills && x.bills.subscriber_id)),
          h('small', { class: 'muted' }, [x.bills ? monthLabel(x.bills.month) : '', t(x.method), new Date(x.paid_at).toLocaleTimeString(loc(), { hour: '2-digit', minute: '2-digit' })].filter(Boolean).join(sep()))),
        h('div', { class: 'end-col' }, h('strong', { class: 'amount' }, payText(x)),
          h('button', { type: 'button', class: 'link bad', onclick: () => removePayment(x, () => viewToday().catch(fail)) }, t('undo'))))))
        : empty(t('nothingToday')));
  }

  function csvCell(v) {
    let s = v === null || v === undefined ? '' : String(v);
    if (/^[=+\-@\t\r]/.test(s) && Number.isNaN(Number(s))) s = `'${s}`;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }

  async function downloadCsv(name, rows) {
    const text = `﻿${rows.map((r) => r.map(csvCell).join(',')).join('\r\n')}`;
    if (isNative && plugins.Filesystem && plugins.Share) {
      try {
        const res = await plugins.Filesystem.writeFile({ path: name, data: text, directory: 'CACHE', encoding: 'utf8' });
        await plugins.Share.share({ title: name, url: res.uri });
      } catch (e) { if (!/cancel/i.test((e && e.message) || '')) fail(e); }
      return;
    }
    const file = new File([text], name, { type: 'text/csv' });
    if (navigator.canShare && navigator.canShare({ files: [file] }) && window.matchMedia('(pointer: coarse)').matches) {
      try { await navigator.share({ files: [file] }); } catch {}
      return;
    }
    const url = URL.createObjectURL(file);
    const a = h('a', { href: url, download: name });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  async function viewReports() {
    const biz = state.business;
    const m = monthDate(state.month);
    const [people, res] = await Promise.all([
      loadPeople(),
      sb.from('bills').select(`*, payments(${PAY})`).eq('business_id', biz.id).eq('month', m),
      loadOpenBills(),
      loadCollectors()
    ]);
    if (res.error) throw res.error;
    const bills = res.data;
    const pays = bills.flatMap((b) => (b.payments || []).map((x) => Object.assign({ bill: b }, x)));
    const sum = (list, f) => list.reduce((a, x) => a + Number(f(x) || 0), 0);
    const billed = sum(bills, (b) => b.amount);
    const collected = sum(bills, (b) => b.paid_amount);
    const oldTotal = sum(state.openBills.filter((b) => b.month < m), owed);
    const person = (id) => people.find((x) => x.id === id) || { title: '—', info: {}, label: '' };
    const stat = (label, value, cls) => h('div', { class: 'item static' }, h('div', { class: 'grow' }, h('span', null, label)), h('strong', { class: `amount ${cls || ''}` }, value));
    const methods = ['cash', 'whish', 'omt', 'other'].map((k) => [t(k), sum(pays.filter((x) => x.method === k), (x) => x.amount)]).filter(([, v]) => v > 0);
    const whoIds = [...new Set(pays.map((x) => x.collector_id || ''))];
    const who = whoIds.map((id) => [id ? collectorName(id) : t('me'), sum(pays.filter((x) => (x.collector_id || '') === id), (x) => x.amount)]);
    const exportBills = () => downloadCsv(`ishtirak-bills-${state.month}.csv`, [
      [t('subName'), t('privateNameShort'), t('phone'), t('building'), t('floor'), t('meterNumber'), t('amps'), t('billingType'), t('prev'), t('currentReading'), 'kWh', t('total'), t('paid'), t('remaining'), t('status'), t('oldUnpaid')]
    ].concat(bills.map((b) => {
      const p = person(b.subscriber_id);
      return [p.info.name, p.label, p.info.phone, p.info.building, p.info.floor, p.info.meter, b.amps, typeLabel(b.billing_type), b.prev_reading, b.curr_reading, b.kwh, b.amount, b.paid_amount, owed(b), t(b.status), debtBefore(b.subscriber_id, b.month) || ''];
    })));
    const exportPays = async () => {
      const rows = [[t('date'), t('subName'), t('forMonth'), t('amount'), t('amountLbp'), t('method'), t('collectedBy'), t('note')]];
      for (const x of pays.sort((a, b) => a.paid_at.localeCompare(b.paid_at))) {
        const n = x.note ? ((await V.dec(state.bk, x.note)) || {}).t : '';
        rows.push([x.paid_at.slice(0, 16).replace('T', ' '), person(x.bill.subscriber_id).title, state.month, x.amount, x.lbp_amount || '', t(x.method), x.collector_id ? collectorName(x.collector_id) : t('me'), n || '']);
      }
      return downloadCsv(`ishtirak-payments-${state.month}.csv`, rows);
    };
    render(head(t('reports'), monthSwitch(() => viewReports().catch(fail)), 'more'),
      h('div', { class: 'cols' },
        h('div', { class: 'stack' },
          h('section', { class: 'card flush' }, h('h3', { class: 'card-title' }, t('summary')),
            stat(t('billedTotal'), money(billed)), stat(t('collectedTotal'), money(collected), 'ok'),
            stat(t('unpaidTotal'), money(billed - collected), billed - collected > 0 ? 'bad' : ''),
            stat(t('oldUnpaid'), money(oldTotal), oldTotal > 0 ? 'bad' : ''),
            stat(t('billsCount'), String(bills.length)), stat(t('kwhTotal'), String(Math.round(sum(bills, (b) => b.kwh))))),
          h('button', { type: 'button', class: 'btn ghost block', onclick: exportBills }, icon('bills'), t('exportBills')),
          h('button', { type: 'button', class: 'btn ghost block', onclick: () => exportPays().catch(fail) }, icon('bills'), t('exportPayments')),
          h('button', { type: 'button', class: 'btn primary block', onclick: (e) => { const btn = e.currentTarget; busy(btn, true); reportPdf(bills, pays, methods, who, oldTotal).catch(fail).finally(() => busy(btn, false)); } }, icon('bills'), t('reportPdf')),
          h('button', { type: 'button', class: 'btn ghost block', onclick: () => go('costs') }, icon('tag'), t('costsTitle'))),
        h('div', { class: 'stack' },
          h('section', { class: 'card flush' }, h('h3', { class: 'card-title' }, t('byMethod')),
            methods.length ? methods.map(([k, v]) => stat(k, money(v))) : h('p', { class: 'muted pad' }, t('noPaymentsYet'))),
          h('section', { class: 'card flush' }, h('h3', { class: 'card-title' }, t('byCollector')),
            who.length ? who.map(([k, v]) => stat(k, money(v))) : h('p', { class: 'muted pad' }, t('noPaymentsYet'))))));
  }

  async function reportPdf(bills, pays, methods, who, oldTotal) {
    const biz = state.business;
    const m = monthDate(state.month);
    const next = monthDate(shiftMonth(state.month, 1));
    const ex = await sb.from('expenses').select('kind, amount, liters').eq('business_id', biz.id).gte('day', m).lt('day', next);
    if (ex.error) throw ex.error;
    const sum = (list, f) => list.reduce((a, x) => a + Number(f(x) || 0), 0);
    const billed = sum(bills, (b) => b.amount);
    const collected = sum(bills, (b) => b.paid_amount);
    const costs = sum(ex.data, (x) => x.amount);
    const paidCount = bills.filter((b) => Number(b.paid_amount) >= Number(b.amount)).length;
    const lines = [
      [t('billsCount'), `${bills.length}${sep()}${t('rpPaidOf', { n: paidCount })}`],
      [t('billedTotal'), money(billed)],
      [t('collectedTotal'), `${money(collected)} (${billed > 0 ? Math.round((collected / billed) * 100) : 0}%)`],
      [t('unpaidTotal'), money(billed - collected)],
      [t('oldUnpaid'), money(oldTotal)],
      [t('kwhTotal'), String(Math.round(sum(bills, (b) => b.kwh)))],
      [t('costsTotal'), money(costs)],
      ...COST_KINDS.map((k) => [`   ${t(`cost_${k}`)}`, sum(ex.data.filter((x) => x.kind === k), (x) => x.amount)]).filter(([, v]) => v > 0).map(([k, v]) => [k, money(v)]),
      [t('profitMonth'), money(collected - costs)],
      ...methods.map(([k, v]) => [`${t('byMethod')}: ${k}`, money(v)]),
      ...who.map(([k, v]) => [`${t('byCollector')}: ${k}`, money(v)])
    ].map(([k, v]) => [k.trim(), v]);
    const img = await receiptImage(biz.name, `${t('monthlyReport')}${sep()}${monthLabel(m)}`, lines);
    await shareFile(`ishtirak-report-${state.month}.pdf`, makePdf(img.jpeg, img.w, img.h), 'application/pdf');
  }

  function viewInviteAll() {
    const biz = state.business;
    const msg = () => t('joinMsg', { biz: biz.name, url: joinUrl(), code: biz.join_code });
    render(head(t('inviteAll'), null, 'more'),
      h('div', { class: 'card stack' },
        h('p', { class: 'muted' }, t('inviteAllBody')),
        h('div', { class: 'rc mono' }, biz.join_code),
        h('div', { class: 'actions two' },
          h('button', { type: 'button', class: 'act wa', onclick: () => shareText(msg()) }, icon('send'), h('span', null, t('share'))),
          h('button', { type: 'button', class: 'act', onclick: () => copyText(msg()) }, icon('copy'), h('span', null, t('copy')))),
        h('button', { type: 'button', class: 'link', onclick: async () => {
          if (!(await confirmBox(t('newCodeConfirm'), t('newCode')))) return;
          const { data, error } = await sb.rpc('rotate_join_code', { p_business: biz.id });
          if (error) return fail(error);
          biz.join_code = data; viewInviteAll();
        } }, t('newCode'))));
  }

  async function viewNotices() {
    const biz = state.business;
    const { data, error } = await sb.from('notices').select('*').eq('business_id', biz.id).order('created_at', { ascending: false }).limit(50);
    if (error) throw error;
    const btn = h('button', { type: 'submit', class: 'btn primary block' }, t('postNotice'));
    const last = data.find((n) => n.kind);
    render(head(t('tabNotices'), null, 'more'),
      powerCard(last && Date.now() - new Date(last.created_at).getTime() < 2 * 86400000 ? last : null, () => viewNotices()),
      h('form', { class: 'card stack', novalidate: true, onsubmit: async (e) => {
        e.preventDefault();
        const d = formData(e.target);
        if (!clean(d.title, 120)) return toast(t('required'), 'bad');
        busy(btn, true);
        try {
          const res = await sb.from('notices').insert({ business_id: biz.id, title: clean(d.title, 120), body: clean(d.body, 1000) || null });
          if (res.error) throw res.error;
          viewNotices();
        } catch (err) { fail(err); } finally { busy(btn, false); }
      } },
        field(t('title'), input('title', { required: true, maxlength: 120, placeholder: t('noticeExample') })),
        field(t('message'), h('textarea', { name: 'body', maxlength: 1000, rows: 3 })),
        btn),
      noticeList(data, true));
  }

  function noticeList(data, canDelete) {
    if (!data.length) return empty(t('noNotices'));
    const bizName = (id) => { const s = state.subs.find((x) => x.business_id === id); return s ? s.business.name : ''; };
    return h('div', { class: 'stack' }, data.map((n) => h('article', { class: 'card stack tight' },
      h('div', { class: 'row between' }, h('strong', null, n.kind ? powerText(n.kind, n.meta) : n.title), h('small', { class: 'muted' }, `${dateLabel(n.created_at)} ${timeLabel(n.created_at)}`)),
      n.body ? h('p', { class: 'pre' }, n.body) : null,
      !canDelete ? h('small', { class: 'muted' }, bizName(n.business_id)) : null,
      canDelete ? h('button', { type: 'button', class: 'link bad', onclick: async () => {
        const { error } = await sb.from('notices').delete().eq('id', n.id);
        if (error) return fail(error);
        viewNotices();
      } }, t('delete')) : null)));
  }

  async function viewMyBills() {
    const active = state.subs.filter((s) => s.status === 'active');
    const waiting = state.subs.filter((s) => s.status === 'pending');
    const ids = active.map((s) => s.id);
    let mh = { bills: [], photos: [], pay_claims: [], read_claims: [], requests: [], notices: [] };
    if (ids.length) {
      const { data, error } = await sb.rpc('my_home');
      if (error) throw error;
      mh = data;
    }
    const res = { data: mh.bills || [] }; const ph = { data: mh.photos || [] };
    const pc = { data: mh.pay_claims || [] }; const rc = { data: mh.read_claims || [] };
    const photos = new Set((ph.data || []).map((r) => `${r.subscriber_id}:${r.month}`));
    const claimOf = new Map((pc.data || []).map((c) => [c.bill_id, c]));
    const readOf = new Map((rc.data || []).map((c) => [c.subscriber_id, c]));
    const again = () => viewMyBills().catch(fail);
    render(head(t('tabBills'), h('button', { type: 'button', class: 'icon-btn', onclick: refresh, 'aria-label': t('refresh') }, '↻')),
      active.length ? pushCard(t('pushAskSub')) : null,
      waiting.map((s) => h('section', { class: 'card stack center-card' },
        h('div', { class: 'logo small' }, icon('bolt')),
        h('h2', null, t('waitingTitle')), h('p', { class: 'muted' }, t('waitingBody', { biz: s.business.name })))),
      active.map((s) => {
        const biz = s.business;
        const mine = res.data.filter((b) => b.subscriber_id === s.id);
        const due = mine.reduce((a, b) => a + Number(b.amount) - Number(b.paid_amount), 0);
        const latest = mine.length ? mine[0].month : '';
        const oldDue = mine.filter((b) => b.month < latest).reduce((a, b) => a + Number(b.amount) - Number(b.paid_amount), 0);
        const notice = (mh.notices || []).find((n) => n.business_id === s.business_id);
        const reqs = (mh.requests || []).filter((r) => r.subscriber_id === s.id);
        const lastRead = mine.find((b) => b.billing_type === 'metered' && b.curr_reading !== null);
        const hint = lastRead ? { prev: Number(lastRead.curr_reading), use: Number(lastRead.kwh) || 0 } : null;
        return h('div', { class: 'cols' },
          notice ? h('section', { class: `power-banner ${notice.kind || 'info'}` }, h('span', { class: 'row-ic' }, icon(notice.kind === 'on' ? 'bolt' : notice.kind === 'maint' ? 'wrench' : notice.kind === 'off' ? 'power' : 'bell')),
            h('div', { class: 'grow' }, h('strong', null, notice.kind ? powerText(notice.kind, notice.meta) : notice.title),
              h('small', null, [biz.name, `${dateLabel(notice.created_at)} ${timeLabel(notice.created_at)}`, notice.kind ? null : notice.body].filter(Boolean).join(sep())))) : null,
          h('section', { class: `bill-hero ${due > 0 ? '' : 'clear'}` },
            h('small', { class: 'bh-biz' }, biz.name),
            (() => {
              const open = mine.filter((b) => Number(b.amount) > Number(b.paid_amount));
              const tot = open.reduce((a, b) => a + Number(b.amount), 0);
              const got = open.reduce((a, b) => a + Number(b.paid_amount), 0);
              return walletCard(due > 0 ? t('youOwe') : t('nothingDue'), due, due > 0 ? `≈ ${ltr(lbp(due, biz.lbp_rate))} ${t('lbpUnit')}` : '', due > 0 ? 'bad' : 'clear');
            })(),
            oldDue > 0 ? h('div', { class: 'old-row' }, h('span', null, t('includesOld', { amt: ltr(money(oldDue)) }))) : null,
            s.cut_at ? h('div', { class: 'old-row' }, h('strong', null, t('youAreCut'))) : null,
            (() => {
              const open = mine.filter((b) => Number(b.amount) > Number(b.paid_amount));
              const b0 = open[open.length - 1];
              if (!b0) return null;
              if (claimOf.has(b0.id)) return h('div', { class: 'old-row' }, h('span', null, t('claimWaitingShort')));
              return h('button', { type: 'button', class: 'btn primary block', onclick: () => claimSheet(s, b0, again) }, icon('cash'), t('iPaid'));
            })(),
            s.billing_type === 'metered' ? (() => {
              const rcl = readOf.get(s.id);
              if (rcl && rcl.status === 'pending') return h('div', { class: 'old-row' }, h('span', null, t('readingWaiting', { v: Number(rcl.value) })));
              if (rcl && rcl.status === 'accepted') return h('div', { class: 'old-row' }, h('span', null, t('readingAccepted', { v: Number(rcl.value) })));
              return null;
            })() : null,
            subRequestLines(reqs)),
          h('div', { class: 'tiles three' },
            s.billing_type === 'metered' && !(readOf.get(s.id) && ['pending', 'accepted'].includes(readOf.get(s.id).status)) ? tile(t('tlSendReading'), 'camera', () => readingSheet(s, again, hint), t('tlSendReadingSub')) : null,
            tile(t('tlProblem'), 'power', () => subRequestSheet(s, again), t('tlProblemSub'), 'alert'),
            biz.phone ? h('a', { class: 'tile', href: `tel:+${intlPhone(biz.phone)}` }, h('span', { class: 'tile-ic' }, icon('phone')), h('strong', null, t('tlCall')), h('small', { dir: 'ltr' }, biz.phone)) : null),
          usageChart(mine),
          h('section', { class: 'card flush' },
            h('h3', { class: 'card-title' }, t('history')),
            mine.length ? mine.map((b) => h('details', { class: 'item col' },
              h('summary', { class: 'row between' }, h('span', null, monthLabel(b.month)),
                h('span', { class: 'row' }, h('strong', { class: 'amount' }, money(b.amount)), h('span', { class: `pill ${b.status}` }, t(b.status)))),
              h('div', { class: 'stack tight detail' },
                b.billing_type === 'metered' ? h('small', null, t('readingLine', { prev: Number(b.prev_reading), curr: Number(b.curr_reading) })) : null,
                periodNote(b) ? h('small', { class: 'muted' }, periodNote(b)) : null,
                h('small', null, billDetail(b)),
                h('small', { class: 'muted' }, `≈ ${lbp(b.amount, biz.lbp_rate)} ${t('lbpUnit')}`),
                (b.payments || []).map((p) => h('small', { class: 'ok' }, `✓ ${payText(p)}${sep()}${t(p.method)}${sep()}${dateLabel(p.paid_at)}`)),
                photos.has(`${s.id}:${b.month}`) && s.sk ? h('button', { type: 'button', class: 'btn ghost small', onclick: () => showPhoto(s.sk, s.business_id, s.id, b.month, biz.name) }, icon('camera'), t('meterPhoto')) : null,
                claimOf.has(b.id) ? h('small', { class: 'warn-text' }, t('claimWaiting', { amt: money(claimOf.get(b.id).amount), m: claimOf.get(b.id).method === 'omt' ? 'OMT' : claimOf.get(b.id).method === 'whish' ? 'Whish' : t('other') }))
                  : Number(b.amount) > Number(b.paid_amount) ? h('button', { type: 'button', class: 'btn ghost small', onclick: () => claimSheet(s, b, again) }, icon('check'), t('iPaid')) : null)))
              : h('p', { class: 'muted pad' }, t('noSubscriptionBills'))));
      }));
  }

  async function refresh() {
    memo.clear();
    try { await loadContext(); await route(); } catch (e) { fail(e); }
  }

  async function viewSubNotices() {
    const bizIds = [...new Set(state.subs.filter((s) => s.status === 'active').map((s) => s.business_id))];
    const res = bizIds.length ? await sb.from('notices').select('*').in('business_id', bizIds).order('created_at', { ascending: false }).limit(50) : { data: [] };
    if (res.error) throw res.error;
    render(head(t('tabNotices')), noticeList(res.data, false));
  }

  function myInfoSheet(s) {
    if (!s.sk) return toast(t('openLinkAgain'), 'bad');
    const save = h('button', { type: 'submit', class: 'btn primary block' }, t('save'));
    const close = sheet(t('myDetails'), h('form', { class: 'stack', novalidate: true, onsubmit: async (e) => {
      e.preventDefault();
      const next = readPerson(formData(e.target), s.info);
      if (!next) return;
      busy(save, true);
      try {
        const { error } = await sb.rpc('update_my_info', { p_sub: s.id, p_enc: await V.enc(s.sk, next) });
        if (error) throw error;
        s.info = next;
        close(); toast(t('saved'), 'good'); viewMore();
      } catch (err) { fail(err); } finally { busy(save, false); }
    } }, personFields(s.info), save));
  }

  const nativePush = () => isNative && cfg.nativePush && !!plugins.PushNotifications;
  function isIOS() { return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); }
  function standalone() { try { return matchMedia('(display-mode: standalone)').matches || navigator.standalone === true; } catch { return false; } }
  function webPushOk() { return !isNative && !!cfg.vapidKey && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && window.isSecureContext && /^https?:$/.test(location.protocol); }
  function pushStatus() {
    if (nativePush()) return store.get('push') ? 'on' : 'off';
    if (!webPushOk()) return isIOS() && !isNative && !standalone() ? 'install' : 'none';
    if (Notification.permission === 'denied') return 'denied';
    return Notification.permission === 'granted' && store.get('push') ? 'on' : 'off';
  }
  function vapidBytes() {
    const s = cfg.vapidKey.replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(s + '='.repeat((4 - (s.length % 4)) % 4));
    return Uint8Array.from(bin, (c) => c.charCodeAt(0));
  }
  async function savePush(kind, endpoint, p256dh, auth) {
    const { error } = await sb.rpc('save_push', { p_kind: kind, p_endpoint: endpoint, p_p256dh: p256dh || null, p_auth: auth || null, p_lang: state.lang });
    if (error) throw error;
    store.set('push', state.user.id);
  }
  async function enablePush() {
    if (nativePush()) {
      const P = plugins.PushNotifications;
      const perm = await P.requestPermissions();
      if (perm.receive !== 'granted') { toast(t('pushDenied'), 'bad'); return false; }
      await new Promise((resolve, reject) => {
        P.addListener('registration', (tok) => savePush('fcm', tok.value).then(resolve, reject));
        P.addListener('registrationError', reject);
        P.register();
      });
      return true;
    }
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') { toast(t('pushDenied'), 'bad'); return false; }
    const reg = await navigator.serviceWorker.ready;
    let s = await reg.pushManager.getSubscription();
    if (!s) s = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: vapidBytes() });
    const j = s.toJSON();
    await savePush('web', j.endpoint, j.keys.p256dh, j.keys.auth);
    return true;
  }
  async function disablePush() {
    store.del('push');
    if (nativePush()) { try { await plugins.PushNotifications.unregister(); } catch {} return; }
    const reg = await navigator.serviceWorker.ready;
    const s = await reg.pushManager.getSubscription();
    if (s) { await sb.rpc('drop_push', { p_endpoint: s.endpoint }); await s.unsubscribe(); }
  }
  async function refreshPush() {
    try {
      if (!state.user || !webPushOk() || Notification.permission !== 'granted' || !store.get('push')) return;
      const reg = await navigator.serviceWorker.ready;
      const s = await reg.pushManager.getSubscription();
      if (!s) { store.del('push'); return; }
      const j = s.toJSON();
      await savePush('web', j.endpoint, j.keys.p256dh, j.keys.auth);
    } catch (e) { console.warn(e); }
  }
  function pushLabel() {
    const s = pushStatus();
    return s === 'on' ? t('pushOn') : s === 'denied' ? t('pushBlocked') : s === 'install' ? t('pushInstall') : t('pushOff');
  }
  async function togglePush(after) {
    const s = pushStatus();
    if (s === 'install') return sheet(t('notifications'), h('div', { class: 'stack' }, h('p', null, t('pushInstallBody'))));
    if (s === 'denied') return sheet(t('notifications'), h('div', { class: 'stack' }, h('p', null, t('pushBlockedBody'))));
    try {
      if (s === 'on') { await disablePush(); toast(t('pushOffDone')); } else if (await enablePush()) toast(t('pushOnDone'), 'good');
    } catch (e) { fail(e); }
    if (after) after();
  }
  function pushCard(text) {
    const s = pushStatus();
    if ((s !== 'off' && s !== 'install') || store.get(`pushAsk:${state.mode}`)) return null;
    const card = h('section', { class: 'card push-card' },
      h('span', { class: 'row-ic' }, icon('bell')),
      h('div', { class: 'grow' }, h('strong', null, t('pushAskTitle')), h('small', { class: 'muted' }, s === 'install' ? t('pushInstallBody') : text)),
      h('div', { class: 'push-btns' },
        s === 'off' ? h('button', { type: 'button', class: 'btn primary small', onclick: async () => {
          try { if (await enablePush()) { toast(t('pushOnDone'), 'good'); card.remove(); } } catch (e) { fail(e); }
        } }, t('turnOn')) : null,
        h('button', { type: 'button', class: 'link', onclick: () => { store.set(`pushAsk:${state.mode}`, '1'); card.remove(); } }, t('notNow'))));
    return card;
  }

  function reminderLabel(days) { return Number(days) > 0 ? t('remindEvery', { n: days }) : t('remindOff'); }
  function reminderSheet() {
    const biz = state.business;
    const days = [0, 3, 5, 7, 10, 14, 30];
    const cur = Number(biz.reminder_days ?? 7);
    const seg = h('div', { class: 'chips wrap' }, days.map((d) => h('label', { class: 'chip-radio' },
      h('input', { type: 'radio', name: 'reminder_days', value: String(d), checked: d === cur }), h('span', null, d ? t('daysN', { n: d }) : t('off')))));
    const save = h('button', { type: 'submit', class: 'btn primary block' }, t('save'));
    const close = sheet(t('reminders'), h('form', { class: 'stack', novalidate: true, onsubmit: async (e) => {
      e.preventDefault();
      const v = Number(formData(e.target).reminder_days || 0);
      busy(save, true);
      try {
        const { data, error } = await sb.from('businesses').update({ reminder_days: v }).eq('id', biz.id).select().single();
        if (error) throw error;
        setOwnBiz(data); close(); toast(t('saved'), 'good'); viewMore();
      } catch (err) { fail(err); } finally { busy(save, false); }
    } }, h('p', { class: 'muted' }, t('remindersBody')), seg, h('small', { class: 'muted' }, t('remindersHint')), save));
  }

  function photoPath(bizId, subId, month) { return `${bizId}/${subId}/${String(month).slice(0, 7)}.bin`; }
  function photoKey(month) { return `ph:${state.business.id}:${month}`; }
  function pendingPhotos(month) { try { return JSON.parse(store.get(photoKey(month)) || '[]'); } catch { return []; } }

  async function shrinkPhoto(file) {
    let src;
    try { src = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch {
      src = await new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
        img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('image')); };
        img.src = url;
      });
    }
    const w0 = src.width; const h0 = src.height;
    const k = Math.min(1, 1280 / Math.max(w0, h0));
    const c = document.createElement('canvas');
    c.width = Math.round(w0 * k); c.height = Math.round(h0 * k);
    c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
    const blob = await new Promise((resolve) => c.toBlob(resolve, 'image/jpeg', 0.72));
    if (!blob) throw new Error('image');
    return new Uint8Array(await blob.arrayBuffer());
  }

  function pickPhoto() {
    return new Promise((resolve) => {
      const inp = h('input', { type: 'file', accept: 'image/*', capture: 'environment', class: 'hidden-file' });
      inp.addEventListener('change', () => { resolve(inp.files && inp.files[0]); inp.remove(); });
      document.body.append(inp);
      inp.click();
    });
  }

  async function scanReading(row, month, btn, inp) {
    const res = await scanMeter(row.title, { prev: row.prev, use: row.use });
    if (!res) return;
    if (res.value !== null && res.value !== undefined) {
      inp.value = String(res.value);
      inp.dispatchEvent(new Event('input'));
      inp.classList.add('scanned');
      toast(res.plausible ? t('scanGot', { v: res.value }) : t('scanCheck', { v: res.value }), res.plausible ? 'good' : 'warn');
    } else {
      toast(t('scanFailed'), 'warn');
      inp.focus();
    }
    if (res.file) await uploadMeterPhoto(row, month, btn, res.file, true);
  }

  async function uploadMeterPhoto(row, month, btn, given, quiet) {
    const p = state.people.find((x) => x.id === row.id);
    if (!p || !p.sk) return toast(t('error'), 'bad');
    if (!navigator.onLine) return quiet ? null : toast(t('photoOnline'), 'warn');
    const file = given || await pickPhoto();
    if (!file) return;
    busy(btn, true);
    try {
      const data = await V.encBytes(p.sk, await shrinkPhoto(file));
      const up = await sb.storage.from('meters').upload(photoPath(state.business.id, p.id, month), data, { upsert: true, contentType: 'application/octet-stream' });
      if (up.error) throw up.error;
      if (row.rid && state.mode === 'owner') {
        const { error } = await sb.from('readings').update({ photo: true }).eq('id', row.rid);
        if (error) throw error;
      } else {
        const list = pendingPhotos(month);
        if (!list.includes(p.id)) list.push(p.id);
        store.set(photoKey(month), JSON.stringify(list));
      }
      row.photo = true;
      btn.classList.add('has');
      btn.setAttribute('aria-label', t('photoRetake'));
      if (!quiet) toast(t('photoSaved'), 'good');
    } catch (e) { fail(e); } finally { busy(btn, false); }
  }

  async function showPhoto(sk, bizId, subId, month, title, path) {
    const body = h('div', { class: 'stack' }, h('div', { class: 'skeleton photo' }));
    sheet(title || t('meterPhoto'), body);
    try {
      const { data, error } = await sb.storage.from('meters').download(path || photoPath(bizId, subId, month));
      if (error) throw error;
      const bytes = await V.decBytes(sk, await data.arrayBuffer());
      if (!bytes) throw new Error('decrypt');
      const url = URL.createObjectURL(new Blob([bytes], { type: 'image/jpeg' }));
      const img = h('img', { class: 'meter-photo', alt: t('meterPhoto'), src: url });
      img.addEventListener('load', () => setTimeout(() => URL.revokeObjectURL(url), 1000));
      body.replaceChildren(img, h('small', { class: 'muted center' }, monthLabel(month)));
    } catch (e) {
      console.error(e);
      body.replaceChildren(h('p', { class: 'muted center' }, t('photoMissing')));
    }
  }

  function imageFromFile(file) {
    return createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('image')); };
      img.src = url;
    }));
  }

  function cropCanvas(src, sx, sy, sw, sh) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(sw)); c.height = Math.max(1, Math.round(sh));
    c.getContext('2d').drawImage(src, sx, sy, sw, sh, 0, 0, c.width, c.height);
    return c;
  }

  async function canvasFile(canvas) {
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
    return blob ? new File([blob], 'meter.jpg', { type: 'image/jpeg' }) : null;
  }

  async function readMeter(crop, hint, status) {
    if (!window.MeterOCR) return null;
    if (status) status.textContent = t('scanReading');
    try { return await Promise.race([window.MeterOCR.read(crop, hint), new Promise((r) => setTimeout(() => r(null), 30000))]); } catch (e) { logError(e, 'ocr'); return null; }
  }

  function scanMeter(title, hint) {
    return new Promise((resolve) => {
      let stream = null; let done = false; let torchOn = false;
      const video = h('video', { class: 'scan-video', playsinline: '', autoplay: '' });
      video.muted = true;
      const frame = h('div', { class: 'scan-frame' });
      const status = h('p', { class: 'scan-status' }, t('scanHint'));
      const shot = h('button', { type: 'button', class: 'scan-shot', 'aria-label': t('scanTake') });
      const torch = h('button', { type: 'button', class: 'scan-icon', hidden: true, 'aria-label': t('torch') }, icon('bolt'));
      const pick = h('button', { type: 'button', class: 'scan-side' }, t('scanPick'));
      const stopCam = () => { if (stream) stream.getTracks().forEach((tr) => tr.stop()); stream = null; };
      const onKey = (e) => { if (e.key === 'Escape') finish(null); };
      const wrap = h('div', { class: 'scan', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
        video, frame,
        h('div', { class: 'scan-top' }, h('button', { type: 'button', class: 'scan-icon', 'aria-label': t('cancel'), onclick: () => finish(null) }, '×'), h('strong', null, title), torch),
        status,
        h('div', { class: 'scan-bar' }, pick, shot, h('span', { class: 'scan-side' })));
      function finish(v) {
        if (done) return;
        done = true;
        stopCam();
        wrap.remove();
        document.removeEventListener('keydown', onKey);
        resolve(v);
      }
      document.addEventListener('keydown', onKey);
      document.body.append(wrap);
      if (window.MeterOCR) window.MeterOCR.warm();
      const fromFile = async () => {
        const f = await pickPhoto();
        if (!f || done) return;
        busy(shot, true);
        stopCam();
        try {
          const img = await imageFromFile(f);
          const crop = cropCanvas(img, img.width * 0.06, img.height * 0.3, img.width * 0.88, img.height * 0.4);
          const r = await readMeter(crop, hint, status);
          finish({ value: r ? r.value : null, plausible: !!(r && r.plausible), file: f });
        } catch (e) { fail(e); finish(null); }
      };
      pick.addEventListener('click', fromFile);
      shot.addEventListener('click', async () => {
        if (!stream || !video.videoWidth) return fromFile();
        busy(shot, true);
        const vw = video.videoWidth; const vh = video.videoHeight;
        const er = video.getBoundingClientRect(); const fr = frame.getBoundingClientRect();
        const k = Math.max(er.width / vw, er.height / vh);
        const ox = (vw * k - er.width) / 2; const oy = (vh * k - er.height) / 2;
        const full = cropCanvas(video, 0, 0, vw, vh);
        video.pause();
        stopCam();
        const crop = cropCanvas(full, (fr.left - er.left + ox) / k, (fr.top - er.top + oy) / k, fr.width / k, fr.height / k);
        const r = await readMeter(crop, hint, status);
        finish({ value: r ? r.value : null, plausible: !!(r && r.plausible), file: await canvasFile(full) });
      });
      torch.addEventListener('click', async () => {
        const tr = stream && stream.getVideoTracks()[0];
        if (!tr) return;
        torchOn = !torchOn;
        try { await tr.applyConstraints({ advanced: [{ torch: torchOn }] }); torch.classList.toggle('on', torchOn); } catch { torchOn = false; }
      });
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { status.textContent = t('scanNoCamera'); return; }
      navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false }).then((st) => {
        if (done) { st.getTracks().forEach((tr) => tr.stop()); return; }
        stream = st;
        video.srcObject = st;
        video.play().catch(() => {});
        const tr = st.getVideoTracks()[0];
        const caps = tr && tr.getCapabilities ? tr.getCapabilities() : {};
        if (caps && caps.torch) torch.hidden = false;
      }).catch(() => { status.textContent = t('scanNoCamera'); });
    });
  }

  let stopVoice = null;
  function voiceControl(inputs) {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR || !inputs.length) return null;
    let rec = null; let on = false; let cur = 0;
    const label = h('span', null, t('voiceStart'));
    const btn = h('button', { type: 'button', class: 'btn ghost block voice-btn' }, icon('mic'), label);
    const say = h('span', null);
    const bar = h('div', { class: 'voice-bar', hidden: true, 'aria-live': 'polite' }, h('span', { class: 'voice-dot' }), say);
    const nextEmpty = (from) => { for (let i = from; i < inputs.length; i++) if (inputs[i].inp.value === '') return i; return -1; };
    const mark = (again) => {
      inputs.forEach((x, j) => x.row.classList.toggle('listening', on && j === cur));
      const x = inputs[cur];
      if (!on || !x) return;
      say.textContent = t(again ? 'voiceAgain' : 'voiceSay', { name: x.r.title });
      x.row.scrollIntoView({ block: 'center', behavior: 'smooth' });
    };
    const stop = () => {
      on = false;
      if (rec) { try { rec.abort(); } catch {} }
      rec = null;
      btn.classList.remove('on');
      label.textContent = t('voiceStart');
      bar.hidden = true;
      mark();
      if (stopVoice === stop) stopVoice = null;
    };
    const heard = (text) => {
      if (!on) return;
      const s = String(text).toLowerCase().replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/٫/g, '.');
      if (/\b(stop|done)\b|وقف|خلص|خلصنا/.test(s)) return stop();
      if (/\b(next|skip)\b|التالي|بعدو|تخط/.test(s)) { cur = Math.min(inputs.length - 1, cur + 1); return mark(); }
      if (/\b(back|previous)\b|رجوع|ارجع|قبلو/.test(s)) { cur = Math.max(0, cur - 1); return mark(); }
      const mt = s.replace(/(\d)[\s,،'](?=\d)/g, '$1').match(/\d+(?:\.\d+)?/);
      if (!mt) return mark(true);
      const x = inputs[cur];
      x.inp.value = mt[0];
      x.inp.dispatchEvent(new Event('input'));
      if (navigator.vibrate) navigator.vibrate(15);
      let n = nextEmpty(cur + 1);
      if (n < 0) n = nextEmpty(0);
      if (n < 0) { stop(); toast(t('voiceDone'), 'good'); return; }
      cur = n;
      mark();
    };
    const start = () => {
      rec = new SR();
      rec.lang = state.lang === 'ar' ? 'ar-LB' : 'en-US';
      rec.continuous = true;
      rec.interimResults = false;
      rec.maxAlternatives = 3;
      rec.onresult = (e) => {
        const r = e.results[e.results.length - 1];
        if (!r || !r.isFinal) return;
        let pick = r[0].transcript;
        for (let i = 0; i < r.length; i++) if (/[0-9٠-٩]/.test(r[i].transcript)) { pick = r[i].transcript; break; }
        heard(pick);
      };
      rec.onerror = (e) => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed' || e.error === 'audio-capture') { toast(t('voiceDenied'), 'bad'); stop(); } };
      rec.onend = () => { if (on && rec) { try { rec.start(); } catch { stop(); } } };
      try { rec.start(); } catch { stop(); }
    };
    btn.addEventListener('click', () => {
      if (on) return stop();
      if (stopVoice) stopVoice();
      const f = inputs.findIndex((x) => x.inp === document.activeElement);
      cur = f >= 0 ? f : Math.max(0, nextEmpty(0));
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
      on = true;
      stopVoice = stop;
      btn.classList.add('on');
      label.textContent = t('voiceStop');
      bar.hidden = false;
      mark();
      start();
    });
    return { btn, bar };
  }

  function powerText(kind, meta) {
    if (kind === 'off') return t('pwOffMsg');
    if (kind === 'on') return t('pwOnMsg');
    return t('pwMaintMsg', { from: (meta && meta.from) || '…', to: (meta && meta.to) || '…' });
  }

  function timeLabel(d) { return new Date(d).toLocaleTimeString(loc(), { hour: '2-digit', minute: '2-digit' }); }

  function noAppPeople() { return state.people.filter((p) => p.active && p.status !== 'pending' && !p.cut_at && p.info.phone && !(p.devices > 0)); }

  async function postPower(kind, meta, after) {
    const biz = state.business;
    const { data, error } = await sb.from('notices').insert({ business_id: biz.id, title: powerText(kind, meta), kind, meta: meta || null }).select('id').single();
    if (error) throw error;
    toast(t('pwSent'), 'good', { label: t('undoAction'), fn: async () => {
      const r = await sb.from('notices').delete().eq('id', data.id);
      if (r.error) return fail(r.error);
      toast(t('pwUndone'));
      after();
    } });
    after();
  }

  function maintSheet(after) {
    const now = new Date();
    const hh = (d) => `${String(d.getHours()).padStart(2, '0')}:00`;
    const from = input('from', { type: 'time', value: hh(new Date(now.getTime() + 3600000)), required: true });
    const to = input('to', { type: 'time', value: hh(new Date(now.getTime() + 3 * 3600000)), required: true });
    const save = h('button', { type: 'submit', class: 'btn primary block' }, t('pwPost'));
    const close = sheet(t('pwMaint'), h('form', { class: 'stack', novalidate: true, onsubmit: async (e) => {
      e.preventDefault();
      if (!from.value || !to.value) return toast(t('required'), 'bad');
      busy(save, true);
      try { await postPower('maint', { from: from.value, to: to.value }, after); close(); } catch (err) { fail(err); } finally { busy(save, false); }
    } },
      h('p', { class: 'muted' }, t('pwMaintBody')),
      h('div', { class: 'grid2' }, field(t('fromTime'), from), field(t('toTime'), to)),
      save));
  }

  function powerCard(last, after, bare) {
    const fire = (kind) => async (e) => {
      const btn = e.currentTarget;
      busy(btn, true);
      try { await postPower(kind, null, after); } catch (err) { fail(err); } finally { busy(btn, false); }
    };
    const recent = last && last.kind && Date.now() - new Date(last.created_at).getTime() < 6 * 3600000 ? last : null;
    const off = recent && recent.kind === 'off';
    const noApp = recent ? noAppPeople() : [];
    return h('section', { class: bare ? 'power-card bare' : `card power-card ${off ? 'off' : ''}` },
      h('div', { class: 'row between' },
        h('div', { class: 'grow' }, bare ? null : h('strong', null, t('pwTitle')),
          h('small', { class: 'muted' }, recent ? `${powerText(recent.kind, recent.meta).replace(/[.。]$/, '')}${sep()}${timeLabel(recent.created_at)}` : t('genHint')))),
      h('div', { class: 'power-btns' },
        off ? null : h('button', { type: 'button', class: 'btn ghost small', onclick: fire('off') }, icon('power'), t('pwOff')),
        h('button', { type: 'button', class: `btn small ${off ? 'primary' : 'ghost'}`, onclick: fire('on') }, icon('bolt'), t('pwOn')),
        h('button', { type: 'button', class: 'btn ghost small', onclick: () => maintSheet(after) }, icon('wrench'), t('pwMaint'))),
      noApp.length ? h('button', { type: 'button', class: 'link small', onclick: () => msgQueue(noApp.map((p) => ({ p, text: `${state.business.name}: ${powerText(recent.kind, recent.meta)}` })), t('pwTitle')) }, t('pwSendWa', { n: noApp.length })) : null);
  }

  function reqLabel(r, p) {
    if (r.kind === 'no_power') return t('rqNoPower');
    if (r.kind === 'amps') return t('rqAmpsTo', { from: p ? p.amps : '?', to: r.amps });
    return t('rqOther');
  }

  async function replyRequests(ids, reply, after, msg) {
    const { error } = await sb.rpc('reply_requests', { p_ids: ids, p_reply: reply });
    if (error) throw error;
    toast(msg, 'good');
    after();
  }

  function outageCards(reqs, after) {
    const outs = reqs.filter((r) => r.kind === 'no_power');
    if (!outs.length) return null;
    const groups = new Map();
    for (const r of outs) {
      const p = state.people.find((x) => x.id === r.subscriber_id);
      const b = (p && p.info.building) || t('noBuilding');
      if (!groups.has(b)) groups.set(b, []);
      groups.get(b).push({ r, p });
    }
    const list = [...groups.entries()].sort((a, b) => b[1].length - a[1].length);
    const act = (ids, reply, label, cls, msg) => {
      const btn = h('button', { type: 'button', class: `btn small ${cls}` }, label);
      btn.addEventListener('click', async () => { busy(btn, true); try { await replyRequests(ids, reply, after, msg); } catch (e) { fail(e); busy(btn, false); } });
      return btn;
    };
    return h('section', { class: 'card flush outage-card', id: 'outage-card' },
      h('h3', { class: 'card-title' }, t('outTitle'), h('span', { class: 'badge bad' }, outs.length)),
      list.map(([b, xs]) => {
        const ids = xs.map((x) => x.r.id);
        const acked = xs.every((x) => x.r.reply === 'onit');
        return h('div', { class: 'outage' },
          h('div', { class: 'row between' }, h('strong', null, b), h('span', { class: 'pill unpaid' }, t('outReports', { n: xs.length }))),
          xs.length >= 2 ? h('small', { class: 'bad' }, t('outLikely')) : null,
          h('small', { class: 'muted' }, [xs.map((x) => (x.p ? x.p.title : '—')).join(sep()), timeLabel(xs[0].r.created_at)].join(sep())),
          acked ? h('small', { class: 'ok' }, `✓ ${t('outAcked')}`) : null,
          h('div', { class: 'row' },
            acked ? null : act(ids, 'onit', t('outOnIt'), 'ghost', t('outToldN', { n: ids.length })),
            act(ids, 'fixed', t('outFixed'), 'primary', t('outFixedN', { n: ids.length }))));
      }));
  }

  function requestCards(reqs, after) {
    const rest = reqs.filter((r) => r.kind !== 'no_power');
    if (!rest.length) return null;
    const rows = rest.map((r) => {
      const p = state.people.find((x) => x.id === r.subscriber_id);
      const note = h('small', { class: 'muted pre' });
      if (r.note && p && p.sk) V.dec(p.sk, r.note).then((o) => { if (o && o.t) note.textContent = o.t; }).catch(() => {});
      const yes = h('button', { type: 'button', class: 'btn primary small' }, r.kind === 'amps' ? t('rqApply') : t('rqDone'));
      yes.addEventListener('click', async () => {
        busy(yes, true);
        try {
          if (r.kind === 'amps' && p) {
            const { error } = await sb.from('subscribers').update({ amps: r.amps }).eq('id', p.id);
            if (error) throw error;
          }
          await replyRequests([r.id], 'done', after, r.kind === 'amps' ? t('rqApplied', { name: p ? p.title : '', n: r.amps }) : t('saved'));
        } catch (e) { fail(e); busy(yes, false); }
      });
      const no = h('button', { type: 'button', class: 'link bad', onclick: async () => {
        try { await replyRequests([r.id], 'no', after, t('rqDeclined')); } catch (e) { fail(e); }
      } }, t('reject'));
      return h('div', { class: 'item static' }, avatar(p ? p.title : '—'),
        h('div', { class: 'grow' }, h('strong', null, p ? p.title : '—'), h('small', null, reqLabel(r, p)), note,
          p && p.info.phone ? h('a', { class: 'link small', href: `tel:+${intlPhone(p.info.phone)}` }, icon('phone'), ltr(p.info.phone)) : null),
        h('div', { class: 'end-col' }, h('span', { class: 'row' }, no, yes)));
    });
    return h('section', { class: 'card flush', id: 'subreq-card' }, h('h3', { class: 'card-title' }, t('rqTitle'), h('span', { class: 'badge' }, rest.length)), rows);
  }

  function subRequestSheet(s, after) {
    const send = async (kind, amps, note, btn) => {
      busy(btn, true);
      try {
        const enc = note && s.sk ? await V.enc(s.sk, { t: note }) : null;
        const { error } = await sb.rpc('send_request', { p_sub: s.id, p_kind: kind, p_amps: amps || null, p_note: enc });
        if (error) throw error;
        close();
        toast(t('rqSent', { biz: s.business.name }), 'good');
        after();
      } catch (e) {
        if (/too_many/.test((e && e.message) || '')) toast(t('rqTooMany'), 'warn'); else fail(e);
        busy(btn, false);
      }
    };
    const body = h('div', { class: 'stack' });
    const close = sheet(t('rqAsk'), body);
    const choices = () => {
      const noPower = h('button', { type: 'button', class: 'choice' }, h('span', { class: 'choice-ic bad' }, icon('power')),
        h('span', { class: 'grow' }, h('strong', null, t('rqNoPowerBtn')), h('small', { class: 'muted' }, t('rqNoPowerSub'))));
      noPower.addEventListener('click', () => send('no_power', null, null, noPower));
      body.replaceChildren(
        noPower,
        h('button', { type: 'button', class: 'choice', onclick: ampsStep }, h('span', { class: 'choice-ic' }, icon('gauge')),
          h('span', { class: 'grow' }, h('strong', null, t('rqAmpsBtn')), h('small', { class: 'muted' }, t('rqAmpsSub', { n: s.amps })))),
        h('button', { type: 'button', class: 'choice', onclick: otherStep }, h('span', { class: 'choice-ic' }, icon('chat')),
          h('span', { class: 'grow' }, h('strong', null, t('rqOtherBtn')), h('small', { class: 'muted' }, t('rqOtherSub')))));
    };
    const ampsStep = () => {
      let val = Number(s.amps) || 5;
      const opts = [2, 3, 5, 6, 10, 15, 20, 25, 30, 40, 50, 60];
      const go2 = h('button', { type: 'button', class: 'btn primary block' }, t('rqSend'));
      const chips = h('div', { class: 'chips wrap' });
      const draw = () => chips.replaceChildren(...opts.map((n) => h('button', { type: 'button', class: n === val ? 'chip on' : 'chip', onclick: () => { val = n; draw(); } }, `${n}A`)));
      draw();
      go2.addEventListener('click', () => { if (val === Number(s.amps)) return toast(t('rqSameAmps'), 'warn'); send('amps', val, null, go2); });
      body.replaceChildren(h('p', { class: 'muted' }, t('rqAmpsNow', { n: s.amps })), chips, go2, h('button', { type: 'button', class: 'btn ghost block', onclick: choices }, t('back')));
    };
    const otherStep = () => {
      const txt = h('textarea', { name: 'note', maxlength: 500, rows: 4, placeholder: t('rqOtherHint') });
      const go2 = h('button', { type: 'button', class: 'btn primary block' }, t('rqSend'));
      go2.addEventListener('click', () => { const v = clean(txt.value, 500); if (!v) return toast(t('required'), 'bad'); send('other', null, v, go2); });
      body.replaceChildren(field(t('message'), txt), go2, h('button', { type: 'button', class: 'btn ghost block', onclick: choices }, t('back')));
      setTimeout(() => txt.focus(), 200);
    };
    choices();
  }

  function subRequestLines(list) {
    return list.map((r) => {
      const state2 = r.reply === 'onit' ? t('rqOnIt') : r.reply === 'fixed' ? t('rqFixed') : r.reply === 'no' ? t('rqNo') : r.status === 'done' ? t('rqDoneSub') : t('rqWaiting');
      const what = r.kind === 'no_power' ? t('rqNoPowerBtn') : r.kind === 'amps' ? t('rqAmpsShort', { n: r.amps }) : t('rqOtherBtn');
      return h('div', { class: 'old-row' }, h('span', null, what), h('strong', null, state2));
    });
  }

  function upkeepRows(up, biz) {
    const out = [];
    if (!up) return out;
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const days = (d) => Math.round((today - new Date(`${String(d).slice(0, 10)}T00:00:00`)) / 86400000);
    const every = Number(biz.oil_days) || 15;
    if (up.last_oil && days(up.last_oil) >= every) out.push({ kind: 'oil', title: t('upOil'), sub: t('upOilSub', { n: days(up.last_oil) }) });
    const d = (up.diesel || []).map((x) => ({ day: String(x.day).slice(0, 10), liters: Number(x.liters) })).filter((x) => x.liters > 0);
    if (d.length >= 2) {
      const span = days(d[0].day) - days(d[d.length - 1].day);
      const used = d.slice(0, -1).reduce((a, x) => a + x.liters, 0);
      if (span > 0 && used > 0) {
        const perDay = used / span;
        const last = d[d.length - 1];
        const left = Math.round(last.liters / perDay - days(last.day));
        if (left <= 2) out.push({ kind: 'diesel', title: left >= 0 ? t('upDiesel', { n: Math.max(left, 0) }) : t('upDieselLate'), sub: t('upDieselSub', { l: Math.round(perDay) }) });
      }
    }
    return out;
  }

  function oilSheet(after) {
    const amount = input('amount', { type: 'number', step: '0.01', min: '0', inputmode: 'decimal' });
    const save = h('button', { type: 'submit', class: 'btn primary block' }, t('upOilDone'));
    const close = sheet(t('cost_oil'), h('form', { class: 'stack', novalidate: true, onsubmit: async (e) => {
      e.preventDefault();
      const a = Math.round(num(amount.value) * 100) / 100;
      if (!(a > 0)) return toast(t('required'), 'bad');
      busy(save, true);
      try {
        const { error } = await sb.from('expenses').insert({ business_id: state.business.id, kind: 'oil', amount: a, day: new Date().toISOString().slice(0, 10) });
        if (error) throw error;
        close(); toast(t('saved'), 'good'); after();
      } catch (err) { fail(err); } finally { busy(save, false); }
    } }, h('p', { class: 'muted' }, t('upOilBody')), field(t('amount'), amount), save));
    setTimeout(() => amount.focus(), 250);
  }

  function loadInfo(extra) {
    const used = state.people.filter((p) => p.active && p.status !== 'pending' && !p.cut_at).reduce((a, p) => a + Number(p.amps || 0), 0) + (extra || 0);
    const cap = Number(state.business.capacity_amps) || 0;
    return { used, cap, pct: cap ? used / cap : 0 };
  }

  async function statementSheet(p) {
    const biz = state.business;
    const body = h('div', { class: 'stack' }, h('div', { class: 'skeleton' }));
    sheet(`${t('statement')}${sep()}${p.title}`, body);
    try {
      const { data, error } = await sb.from('bills').select(`*, payments(${PAY})`).eq('subscriber_id', p.id).order('month', { ascending: false }).limit(24);
      if (error) throw error;
      const bills = data.slice().sort((a, b) => a.month.localeCompare(b.month));
      const lines = [];
      let billed = 0; let paid = 0;
      for (const b of bills) {
        billed += Number(b.amount);
        lines.push([monthLabel(b.month), `${t('stBill')} ${money(b.amount)}`]);
        for (const x of (b.payments || []).slice().sort((a, c) => a.paid_at.localeCompare(c.paid_at))) {
          paid += Number(x.amount);
          lines.push([`   ${dateLabel(x.paid_at)}`, `${t('stPaid')} ${payText(x)}`]);
        }
      }
      const bal = Math.round((billed - paid) * 100) / 100;
      const all = lines.concat([[t('stBilled'), money(billed)], [t('stPaidTotal'), money(paid)], [t('stBalance'), money(bal)]]);
      const text = [biz.name, `${t('statement')}: ${p.info.name || p.title}`, ...all.map(([k, v]) => `${k.trim()}: ${v}`)].join('\n');
      body.replaceChildren(
        h('div', { class: 'summary' }, h('div', { class: 'row between' }, h('span', null, t('stBalance')), h('strong', { class: `amount ${bal > 0 ? 'bad' : 'ok'}` }, money(bal)))),
        bills.length ? h('div', { class: 'receipt statement' }, lines.map(([k, v]) => h('div', { class: `row between ${k.startsWith('   ') ? 'sub' : ''}` }, h('span', { class: 'muted' }, k.trim()), h('strong', null, v))))
          : h('p', { class: 'muted' }, t('noSubscriptionBills')),
        h('div', { class: 'actions three' },
          p.info.phone ? h('button', { type: 'button', class: `act ${p.sms ? '' : 'wa'}`, onclick: () => sendTo(p, text, !!p.sms) }, icon(p.sms ? 'send' : 'chat'), h('span', null, p.sms ? 'SMS' : 'WhatsApp')) : null,
          h('button', { type: 'button', class: 'act', onclick: (e) => { const btn = e.currentTarget; busy(btn, true); receiptImage(biz.name, `${t('statement')}: ${p.info.name || p.title}`, all).then((img) => shareFile(`statement-${digits(p.info.phone) || 'ishtirak'}.pdf`, makePdf(img.jpeg, img.w, img.h), 'application/pdf')).catch(fail).finally(() => busy(btn, false)); } }, icon('bills'), h('span', null, 'PDF')),
          h('button', { type: 'button', class: 'act', onclick: () => shareText(text) }, icon('send'), h('span', null, t('share')))));
    } catch (e) { fail(e); body.replaceChildren(h('p', { class: 'muted' }, t('error'))); }
  }

  async function unzip(buf) {
    const u = new Uint8Array(buf);
    const dv = new DataView(u.buffer, u.byteOffset, u.byteLength);
    let eocd = -1;
    for (let i = u.length - 22; i >= Math.max(0, u.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error('zip');
    const count = dv.getUint16(eocd + 10, true);
    let p = dv.getUint32(eocd + 16, true);
    const files = new Map();
    const td = new TextDecoder();
    for (let n = 0; n < count; n++) {
      if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('zip');
      const method = dv.getUint16(p + 10, true);
      const size = dv.getUint32(p + 20, true);
      const nameLen = dv.getUint16(p + 28, true);
      const extra = dv.getUint16(p + 30, true);
      const comment = dv.getUint16(p + 32, true);
      const local = dv.getUint32(p + 42, true);
      const name = td.decode(u.subarray(p + 46, p + 46 + nameLen));
      files.set(name, { method, size, local });
      p += 46 + nameLen + extra + comment;
    }
    return async (name) => {
      const f = files.get(name);
      if (!f) return null;
      const start = f.local + 30 + dv.getUint16(f.local + 26, true) + dv.getUint16(f.local + 28, true);
      const raw = u.subarray(start, start + f.size);
      if (f.method === 0) return td.decode(raw);
      if (f.method !== 8 || typeof DecompressionStream === 'undefined') throw new Error('zip');
      const stream = new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      return new Response(stream).text();
    };
  }

  function xmlDoc(s) { return new DOMParser().parseFromString(s, 'application/xml'); }
  function byTag(node, tag) { return [...node.getElementsByTagName('*')].filter((e) => e.localName === tag); }
  function colIndex(ref) { let n = 0; for (const ch of String(ref).replace(/\d+/g, '')) n = n * 26 + (ch.charCodeAt(0) - 64); return n - 1; }

  async function readXlsx(buf) {
    const get = await unzip(buf);
    const shared = [];
    const ss = await get('xl/sharedStrings.xml');
    if (ss) for (const si of byTag(xmlDoc(ss), 'si')) shared.push(byTag(si, 't').map((x) => x.textContent).join(''));
    let sheetPath = 'xl/worksheets/sheet1.xml';
    const wb = await get('xl/workbook.xml');
    const rels = await get('xl/_rels/workbook.xml.rels');
    if (wb && rels) {
      const first = byTag(xmlDoc(wb), 'sheet')[0];
      const rid = first && [...first.attributes].find((a) => a.localName === 'id' && a.prefix);
      const rel = rid && byTag(xmlDoc(rels), 'Relationship').find((r) => r.getAttribute('Id') === rid.value);
      if (rel) { const tgt = rel.getAttribute('Target'); sheetPath = tgt.startsWith('/') ? tgt.slice(1) : `xl/${tgt}`; }
    }
    const sheetXml = await get(sheetPath);
    if (!sheetXml) throw new Error('sheet');
    const rows = [];
    for (const r of byTag(xmlDoc(sheetXml), 'row')) {
      const row = [];
      for (const c of byTag(r, 'c')) {
        const type = c.getAttribute('t');
        const v = byTag(c, 'v')[0];
        let val = '';
        if (type === 's') val = shared[Number(v && v.textContent)] || '';
        else if (type === 'inlineStr') val = byTag(c, 't').map((x) => x.textContent).join('');
        else val = v ? v.textContent : '';
        row[colIndex(c.getAttribute('r'))] = val;
      }
      rows.push(Array.from(row, (x) => (x === undefined ? '' : String(x))));
    }
    return rows;
  }

  function readCsv(text) {
    text = text.replace(/^﻿/, '');
    const firstLine = text.split(/\r?\n/)[0] || '';
    const delim = [',', ';', '\t'].sort((a, b) => firstLine.split(b).length - firstLine.split(a).length)[0];
    const rows = []; let row = []; let cell = ''; let q = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) {
        if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch;
      } else if (ch === '"') q = true;
      else if (ch === delim) { row.push(cell); cell = ''; }
      else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += ch;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows;
  }

  const IMPORT_COLS = {
    name: ['name', 'full name', 'subscriber', 'subscriber name', 'customer', 'الاسم', 'اسم', 'الإسم', 'اسم المشترك', 'المشترك'],
    phone: ['phone', 'mobile', 'phone number', 'tel', 'telephone', 'whatsapp', 'الهاتف', 'هاتف', 'رقم الهاتف', 'الموبايل', 'موبايل', 'خلوي', 'الرقم', 'رقم'],
    building: ['building', 'address', 'المبنى', 'مبنى', 'بناية', 'البناية', 'العنوان'],
    floor: ['floor', 'الطابق', 'طابق'],
    amps: ['amps', 'amp', 'ampere', 'amperes', 'a', 'أمبير', 'امبير', 'الأمبير', 'الامبير', 'أمبيرات'],
    type: ['billing', 'type', 'billing type', 'plan', 'نوع', 'النوع', 'نوع الاشتراك', 'الاشتراك'],
    reading: ['meter reading', 'reading', 'start reading', 'initial reading', 'current reading', 'القراءة', 'قراءة العداد', 'القراءة الأولى', 'قراءة'],
    meter: ['meter number', 'meter no', 'meter #', 'meter', 'رقم العداد', 'العداد', 'عداد'],
    label: ['private name', 'label', 'nickname', 'my name for them', 'الاسم الخاص', 'اسم خاص', 'لقب']
  };

  function normHead(s) { return String(s || '').toLowerCase().replace(/[ً-ْ_]/g, '').replace(/\s+/g, ' ').trim(); }

  function mapColumns(header) {
    const heads = header.map(normHead);
    const map = {};
    for (const [key, names] of Object.entries(IMPORT_COLS)) {
      let i = heads.findIndex((x, idx) => names.includes(x) && !Object.values(map).includes(idx));
      if (i < 0 && key !== 'amps') i = heads.findIndex((x, idx) => x && names.some((n) => n.length > 3 && x.includes(n)) && !Object.values(map).includes(idx));
      if (i >= 0) map[key] = i;
    }
    if (map.meter !== undefined && map.reading === map.meter) delete map.meter;
    return map;
  }

  function phoneKey(v) { return intlPhone(v); }

  function prepareImport(rows) {
    const nonEmpty = rows.filter((r) => r.some((c) => String(c).trim()));
    if (nonEmpty.length < 2) return { error: t('importEmpty') };
    const map = mapColumns(nonEmpty[0]);
    if (map.name === undefined || map.phone === undefined) return { error: t('importNoCols') };
    const seen = new Set(state.people.map((p) => phoneKey(p.info.phone)).filter(Boolean));
    const ok = []; const bad = [];
    nonEmpty.slice(1).forEach((r, i) => {
      const line = i + 2;
      const get = (k) => (map[k] === undefined ? '' : String(r[map[k]] ?? '').trim());
      const name = clean(get('name'), 80);
      let phone = get('phone').replace(/\.0+$/, '');
      if (/^\d+(\.\d+)?e\+?\d+$/i.test(phone)) phone = String(Math.round(Number(phone)));
      if (/^\d{7}$/.test(phone)) phone = `0${phone}`; // Excel drops the leading 0 of Lebanese numbers
      if (!name) return bad.push({ line, why: t('nameRequired') });
      if (!validPhone(phone)) return bad.push({ line, name, why: t('phoneRequired') });
      const key = phoneKey(phone);
      if (seen.has(key)) return bad.push({ line, name, why: t('importDup') });
      const ampsRaw = get('amps');
      const amps = ampsRaw === '' ? 5 : parseInt(String(ampsRaw).replace(/[^\d]/g, ''), 10);
      if (!(amps >= 1 && amps <= 200)) return bad.push({ line, name, why: t('importAmps') });
      const typeRaw = normHead(get('type'));
      const flat = /flat|fixed|مقطوع|ثابت/.test(typeRaw);
      const reading = get('reading') === '' ? 0 : num(get('reading'));
      if (!flat && !(reading >= 0)) return bad.push({ line, name, why: t('importReading') });
      seen.add(key);
      ok.push({
        info: { name, phone: clean(phone, 20), building: clean(get('building'), 80), floor: clean(get('floor'), 20), meter: flat ? '' : clean(get('meter'), 40) },
        label: clean(get('label'), 80), amps, billing_type: flat ? 'flat' : 'metered', initial_reading: flat ? 0 : reading
      });
    });
    return { ok, bad, map };
  }

  async function runImport(list, onProgress) {
    const made = [];
    for (let i = 0; i < list.length; i += 100) {
      const chunk = list.slice(i, i + 100);
      const rows = []; const keys = [];
      for (const x of chunk) {
        const sk = V.genKey();
        keys.push(sk);
        rows.push({
          business_id: state.business.id, enc: await V.enc(sk, x.info), wk: await V.enc(state.bk, { k: sk }),
          oenc: await ownerNote(x),
          amps: x.amps, billing_type: x.billing_type, initial_reading: x.initial_reading, active: true
        });
      }
      const res = await sb.from('subscribers').insert(rows).select('id, invite_code');
      if (res.error) throw res.error;
      res.data.forEach((d, j) => made.push(Object.assign({}, d, { sk: keys[j], info: chunk[j].info, label: chunk[j].label, title: chunk[j].label || chunk[j].info.name })));
      onProgress(Math.min(list.length, i + 100));
    }
    return made;
  }

  function templateRows() {
    const head = state.lang === 'ar'
      ? ['الاسم', 'الهاتف', 'المبنى', 'الطابق', 'أمبير', 'نوع الاشتراك', 'رقم العداد', 'قراءة العداد', 'الاسم الخاص']
      : ['Name', 'Phone', 'Building', 'Floor', 'Amps', 'Billing type', 'Meter number', 'Meter reading', 'Private name'];
    const ex = state.lang === 'ar'
      ? [['جورج حداد', '03 123 456', 'بناية الأمل', '2', '10', 'عداد', 'M-204', '1520', 'أبو جورج'], ['ريما خوري', '71 987 654', 'بناية الأمل', '4', '5', 'ثابت', '', '', '']]
      : [['George Haddad', '03 123 456', 'Al Amal bldg', '2', '10', 'metered', 'M-204', '1520', 'Abu George'], ['Rima Khoury', '71 987 654', 'Al Amal bldg', '4', '5', 'flat', '', '', '']];
    return [head, ...ex];
  }

  function importSheet() {
    const body = h('div', { class: 'stack' });
    const close = sheet(t('importTitle'), body);
    const start = () => {
      const file = h('input', { type: 'file', accept: '.xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', class: 'hidden-file' });
      const pick = h('button', { type: 'button', class: 'btn primary block', onclick: () => file.click() }, t('importPick'));
      file.addEventListener('change', async () => {
        const f = file.files && file.files[0];
        if (!f) return;
        busy(pick, true);
        try {
          const buf = await f.arrayBuffer();
          const isZip = new Uint8Array(buf.slice(0, 2)).join() === '80,75';
          if (!isZip && /\.xls$/i.test(f.name)) throw new Error('xls');
          const rows = isZip ? await readXlsx(buf) : readCsv(new TextDecoder().decode(buf));
          await loadPeople();
          preview(prepareImport(rows), f.name);
        } catch (e) {
          console.error(e);
          toast(String(e && e.message) === 'xls' ? t('importOldXls') : t('importBadFile'), 'bad');
        } finally { busy(pick, false); }
      });
      body.replaceChildren(
        h('p', null, t('importBody')),
        h('ul', { class: 'hint-list' }, h('li', null, t('importCols1')), h('li', null, t('importCols2')), h('li', null, t('importCols3'))),
        file, pick,
        h('button', { type: 'button', class: 'btn ghost block', onclick: () => downloadCsv('ishtirak-subscribers-template.csv', templateRows()) }, t('importTemplate')),
        h('small', { class: 'muted' }, t('importPrivacy')));
    };
    const preview = (res, name) => {
      if (res.error) {
        body.replaceChildren(h('p', { class: 'bad' }, res.error), h('button', { type: 'button', class: 'btn ghost block', onclick: start }, t('importAgain')));
        return;
      }
      const go1 = h('button', { type: 'button', class: 'btn primary block', disabled: !res.ok.length }, t('importGo', { n: res.ok.length }));
      go1.addEventListener('click', async () => {
        busy(go1, true);
        try {
          const made = await runImport(res.ok, (n) => { go1.textContent = t('importProgress', { n, total: res.ok.length }); });
          memo.clear();
          close();
          toast(t('importDone', { n: made.length }), 'good');
          go('people');
          if (made.length) linkQueue(made);
        } catch (e) { fail(e); go1.textContent = t('importGo', { n: res.ok.length }); } finally { busy(go1, false); }
      });
      body.replaceChildren(h('div', { class: 'stack' },
        h('div', { class: 'summary' }, h('strong', null, name),
          h('span', { class: 'ok' }, t('importReady', { n: res.ok.length })),
          res.bad.length ? h('span', { class: 'bad' }, t('importSkipped', { n: res.bad.length })) : null),
        res.ok.length ? h('div', { class: 'card flush import-list' }, res.ok.slice(0, 8).map((x) => h('div', { class: 'item static' }, avatar(x.label || x.info.name),
          h('div', { class: 'grow' }, h('strong', null, x.label || x.info.name), h('small', { class: 'muted' }, [ltr(x.info.phone), x.info.building].filter(Boolean).join(sep()))),
          h('span', { class: 'row' }, h('small', { class: 'muted' }, typeLabel(x.billing_type)), h('span', { class: 'pill amps' }, `${x.amps}A`)))),
          res.ok.length > 8 ? h('p', { class: 'muted pad small' }, t('importMore', { n: res.ok.length - 8 })) : null) : null,
        res.bad.length ? h('details', { class: 'import-bad' }, h('summary', null, t('importProblems')),
          h('div', { class: 'stack tight' }, res.bad.slice(0, 50).map((b) => h('small', null, `${t('rowN', { n: b.line })}${b.name ? ` (${b.name})` : ''}: ${b.why}`)))) : null,
        go1,
        h('button', { type: 'button', class: 'btn ghost block', onclick: start }, t('importAgain'))));
    };
    start();
  }

  function linkQueue(people) {
    let i = 0;
    const body = h('div', { class: 'stack' });
    const close = sheet(t('sendLinks'), body);
    const draw = () => {
      if (i >= people.length) {
        body.replaceChildren(h('div', { class: 'empty' }, h('p', null, t('allLinksSent', { n: people.length })),
          h('button', { type: 'button', class: 'btn primary', onclick: () => close() }, t('close'))));
        return;
      }
      const p = people[i];
      const bar = h('div', { class: 'bar dark' }, h('i'));
      bar.firstChild.style.width = `${Math.round((i / people.length) * 100)}%`;
      const msg = t('linkMsg', { biz: state.business.name, name: p.info.name || '', url: inviteUrl(p) });
      body.replaceChildren(
        h('small', { class: 'muted' }, t('sendProgress', { i: i + 1, n: people.length })), bar,
        h('div', { class: 'summary' }, h('strong', null, p.title), h('span', { class: 'muted' }, ltr(p.info.phone))),
        ...sendButtons(p, msg, () => { i++; draw(); }),
        h('button', { type: 'button', class: 'btn ghost block', onclick: () => { i++; draw(); } }, t('skip')),
        h('button', { type: 'button', class: 'link', onclick: () => close() }, t('later')));
    };
    draw();
  }

  function paymentToast(msg, pays, after) {
    toast(msg, 'good', { label: t('undoAction'), fn: async () => {
      for (const x of pays) {
        const { error } = await sb.from('payments').delete().eq('id', x.id);
        if (error) return fail(error);
      }
      toast(t('paymentUndone'));
      after();
    } });
  }

  async function removePayment(pay, after) {
    const { error } = await sb.from('payments').delete().eq('id', pay.id);
    if (error) return fail(error);
    after();
    toast(t('paymentRemoved'), null, { label: t('undoAction'), fn: async () => {
      const row = { bill_id: pay.bill_id, amount: pay.amount, method: pay.method, paid_at: pay.paid_at };
      if (pay.note) row.note = pay.note;
      if (pay.lbp_amount) { row.lbp_amount = pay.lbp_amount; row.lbp_rate = pay.lbp_rate; }
      const res = await sb.from('payments').insert(row);
      if (res.error) return fail(res.error);
      after();
    } });
  }

  async function payOldestFirst(bills, amount, method) {
    const pays = [];
    let rest = Math.round(amount * 100) / 100;
    for (const b of bills.slice().sort((a, c) => a.month.localeCompare(c.month))) {
      if (rest <= 0) break;
      const a = Math.min(rest, owed(b));
      if (a <= 0) continue;
      pays.push(await payBill(b, a, method || 'cash'));
      rest = Math.round((rest - a) * 100) / 100;
    }
    return pays;
  }

  function groupOpen() {
    const by = new Map();
    for (const b of state.openBills) {
      if (owed(b) <= 0) continue;
      if (!by.has(b.subscriber_id)) by.set(b.subscriber_id, []);
      by.get(b.subscriber_id).push(b);
    }
    return by;
  }

  function floorNo(p) { return parseInt(digits(p.info.floor), 10) || 0; }
  function byPlace(a, b) {
    return (a.info.building || '').localeCompare(b.info.building || '') || floorNo(a) - floorNo(b) || a.title.localeCompare(b.title);
  }

  function awayKey() { return `away:${state.business.id}:${new Date().toISOString().slice(0, 10)}`; }
  function awaySet() { try { return new Set(JSON.parse(store.get(awayKey()) || '[]')); } catch { return new Set(); } }

  async function viewRound() {
    await Promise.all([loadPeople(), loadOpenBills()]);
    const by = groupOpen();
    const away = awaySet();
    const people = [...by.keys()].map((id) => state.people.find((p) => p.id === id)).filter(Boolean).sort(byPlace);
    const here = people.filter((p) => !away.has(p.id));
    const later = people.filter((p) => away.has(p.id));
    const dueOf = (p) => by.get(p.id).reduce((a, b) => a + owed(b), 0);
    const total = people.reduce((a, p) => a + dueOf(p), 0);
    const again = () => viewRound().catch(fail);
    const setAway = (id, on) => {
      const s = awaySet();
      if (on) s.add(id); else s.delete(id);
      store.set(awayKey(), JSON.stringify([...s]));
      again();
    };
    const card = (p) => {
      const bills = by.get(p.id).slice().sort((a, b) => a.month.localeCompare(b.month));
      const due = dueOf(p);
      const paid = h('button', { type: 'button', class: 'btn primary' }, icon('check'), t('roundPaid'));
      paid.addEventListener('click', async () => {
        busy(paid, true);
        try {
          const pays = await payOldestFirst(bills, due, 'cash');
          setAway(p.id, false);
          paymentToast(t('markedPaid', { name: p.title }), pays, again);
        } catch (e) { fail(e); busy(paid, false); }
      });
      const part = h('button', { type: 'button', class: 'btn ghost', onclick: () => partSheet(p, bills, due, again) }, t('roundPart'));
      const out = away.has(p.id)
        ? h('button', { type: 'button', class: 'btn ghost', onclick: () => setAway(p.id, false) }, t('roundBack'))
        : h('button', { type: 'button', class: 'btn ghost', onclick: () => setAway(p.id, true) }, t('roundAway'));
      return h('article', { class: 'card round-card' },
        h('div', { class: 'row between top' },
          h('div', { class: 'grow' }, h('strong', null, p.title),
            h('small', { class: 'muted' }, [p.info.floor ? `${t('floor')} ${p.info.floor}` : null, bills.length > 1 ? t('monthsN', { n: bills.length }) : monthLabel(bills[0].month)].filter(Boolean).join(sep())),
            p.cut_at ? h('span', { class: 'pill bad' }, t('cutState')) : null),
          h('strong', { class: 'amount round-due' }, money(due))),
        h('div', { class: 'round-btns' }, paid, part, out),
        p.info.phone ? h('a', { class: 'link small', href: `tel:+${intlPhone(p.info.phone)}` }, icon('phone'), ltr(p.info.phone)) : null);
    };
    const groups = [];
    let last = null;
    for (const p of here) {
      const bld = p.info.building || t('noBuilding');
      if (bld !== last) {
        const n = here.filter((x) => (x.info.building || t('noBuilding')) === bld).length;
        groups.push(h('h3', { class: 'group-title' }, bld, h('span', { class: 'badge' }, n)));
        last = bld;
      }
      groups.push(card(p));
    }
    render(head(t('round'), null, state.mode === 'collector' ? 'collect' : 'bills'),
      h('section', { class: 'hero-card' }, h('small', null, t('roundLeft', { n: here.length })),
        h('div', { class: 'hero-num' }, money(total)),
        h('div', { class: 'row between' }, h('span', null, t('roundHint')), later.length ? h('span', null, t('roundAwayN', { n: later.length })) : null)),
      people.length ? null : empty(t('allPaid')),
      groups,
      later.length ? h('h3', { class: 'group-title' }, t('roundComeBack'), h('span', { class: 'badge' }, later.length)) : null,
      later.map(card));
  }

  function partSheet(p, bills, due, after) {
    const amount = input('amount', { type: 'number', step: '0.01', min: '0', inputmode: 'decimal', value: '' });
    const save = h('button', { type: 'submit', class: 'btn primary block' }, t('recordPayment'));
    const close = sheet(p.title, h('form', { class: 'stack', novalidate: true, onsubmit: async (e) => {
      e.preventDefault();
      const d = formData(e.target);
      const a = Math.round(num(amount.value) * 100) / 100;
      if (!(a > 0)) return toast(t('required'), 'bad');
      if (a > due + 0.001) return toast(t('overpayment'), 'bad');
      busy(save, true);
      try {
        const pays = await payOldestFirst(bills, a, d.method);
        close();
        paymentToast(t('paymentSaved'), pays, after);
        after();
      } catch (err) { fail(err); } finally { busy(save, false); }
    } },
      h('div', { class: 'summary' }, h('span', { class: 'muted' }, t('totalOwed')), h('strong', { class: 'amount' }, money(due))),
      field(t('amount'), amount),
      h('div', { class: 'chips' }, [0.25, 0.5, 0.75].map((f) => h('button', { type: 'button', class: 'chip', onclick: () => { amount.value = (Math.round(due * f * 100) / 100).toFixed(2); } }, `${Math.round(f * 100)}%`))),
      segmented('method', [['cash', t('cash')], ['whish', 'Whish'], ['omt', 'OMT'], ['other', t('other')]], 'cash'),
      h('small', { class: 'muted' }, t('oldestFirst')),
      save));
    setTimeout(() => amount.focus(), 250);
  }

  function lateRows() {
    const by = groupOpen();
    return state.people.filter((p) => p.status !== 'pending').map((p) => {
      const bills = by.get(p.id) || [];
      return { p, bills, months: new Set(bills.map((b) => b.month)).size, due: bills.reduce((a, b) => a + owed(b), 0) };
    }).filter((x) => x.months >= 2 || x.p.cut_at).sort((a, b) => b.due - a.due);
  }

  function lateMsg(x) {
    return [t('lateMsg', { biz: state.business.name, name: x.p.info.name || '', amt: money(x.due), n: x.months }),
      x.p.sk && x.p.invite_code ? inviteUrl(x.p) : ''].filter(Boolean).join('\n');
  }

  async function viewLate() {
    await Promise.all([loadPeople(), loadOpenBills()]);
    const rows = lateRows();
    const again = () => viewLate().catch(fail);
    const warnBtn = h('button', { type: 'button', class: 'btn ghost block' }, icon('bell'), t('warnAllPush'));
    warnBtn.addEventListener('click', async () => {
      busy(warnBtn, true);
      try {
        const { data, error } = await sb.rpc('warn_late', { p_subs: rows.filter((x) => x.due > 0).map((x) => x.p.id) });
        if (error) throw error;
        toast(t('warnedN', { n: data }), 'good');
      } catch (e) { fail(e); } finally { busy(warnBtn, false); }
    });
    const withPhone = rows.filter((x) => x.due > 0 && x.p.info.phone);
    render(head(t('lateTitle'), null, 'home'),
      h('p', { class: 'muted' }, t('lateBody')),
      rows.length ? h('div', { class: 'stack' },
        withPhone.length ? h('button', { type: 'button', class: 'btn wa block', onclick: () => msgQueue(withPhone.map((x) => ({ p: x.p, text: lateMsg(x), sub: `${t('monthsN', { n: x.months })}${sep()}${money(x.due)}` })), t('lateTitle')) }, icon('chat'), t('warnAllWa', { n: withPhone.length })) : null,
        warnBtn,
        h('div', { class: 'card flush grid-list' }, rows.map((x) => h('div', { class: 'item static' },
          avatar(x.p.title),
          h('div', { class: 'grow' }, h('strong', null, x.p.title),
            h('small', { class: x.months >= 3 ? 'bad' : 'muted' }, [t('monthsN', { n: x.months }), x.p.info.building].filter(Boolean).join(sep())),
            x.p.cut_at ? h('span', { class: 'pill bad' }, `${t('cutState')}${sep()}${dateLabel(x.p.cut_at)}`) : null),
          h('div', { class: 'end-col' }, h('strong', { class: 'amount' }, money(x.due)),
            h('span', { class: 'row' },
              x.p.info.phone && x.due > 0 ? h('button', { type: 'button', class: 'link', onclick: () => sendTo(x.p, lateMsg(x), !!x.p.sms) }, x.p.sms ? 'SMS' : 'WhatsApp') : null,
              x.p.cut_at
                ? h('button', { type: 'button', class: 'link ok', onclick: () => reconnectSheet(x, again) }, t('reconnect'))
                : h('button', { type: 'button', class: 'link bad', onclick: async () => {
                  if (!(await confirmBox(t('cutConfirm', { name: x.p.title }), t('cut')))) return;
                  const { error } = await sb.from('subscribers').update({ cut_at: new Date().toISOString() }).eq('id', x.p.id);
                  if (error) return fail(error);
                  toast(t('cutDone', { name: x.p.title }), 'warn');
                  again();
                } }, t('cut'))))))))
        : empty(t('noLate')));
  }

  function reconnectSheet(x, after) {
    const fee = input('fee', { type: 'number', step: '0.01', min: '0', inputmode: 'decimal', value: store.get(`fee:${state.business.id}`) || '' });
    const save = h('button', { type: 'submit', class: 'btn primary block' }, t('reconnect'));
    const close = sheet(`${t('reconnect')}${sep()}${x.p.title}`, h('form', { class: 'stack', novalidate: true, onsubmit: async (e) => {
      e.preventDefault();
      const f = fee.value === '' ? 0 : Math.round(num(fee.value) * 100) / 100;
      if (!(f >= 0) || f > 10000) return toast(t('required'), 'bad');
      busy(save, true);
      try {
        if (f > 0) {
          let target = x.bills.slice().sort((a, b) => b.month.localeCompare(a.month))[0];
          if (!target) {
            const lastBill = await sb.from('bills').select('id').eq('subscriber_id', x.p.id).order('month', { ascending: false }).limit(1).maybeSingle();
            if (lastBill.error) throw lastBill.error;
            target = lastBill.data;
          }
          if (!target) throw new Error('no_bill');
          const r = await sb.rpc('add_fee', { p_bill: target.id, p_amount: f });
          if (r.error) throw r.error;
          store.set(`fee:${state.business.id}`, String(f));
        }
        const { error } = await sb.from('subscribers').update({ cut_at: null }).eq('id', x.p.id);
        if (error) throw error;
        close(); toast(t('reconnected', { name: x.p.title }), 'good'); after();
      } catch (err) { if (String(err && err.message) === 'no_bill') toast(t('noBillForFee'), 'bad'); else fail(err); } finally { busy(save, false); }
    } },
      field(t('reconnectFee'), fee, t('reconnectFeeHint')), save));
  }

  function msgQueue(items, title) {
    let i = 0;
    const body = h('div', { class: 'stack' });
    const close = sheet(title, body);
    const draw = () => {
      if (i >= items.length) {
        body.replaceChildren(h('div', { class: 'empty' }, h('p', null, t('allLinksSent', { n: items.length })),
          h('button', { type: 'button', class: 'btn primary', onclick: () => close() }, t('close'))));
        return;
      }
      const x = items[i];
      const bar = h('div', { class: 'bar dark' }, h('i'));
      bar.firstChild.style.width = `${Math.round((i / items.length) * 100)}%`;
      body.replaceChildren(
        h('small', { class: 'muted' }, t('sendProgress', { i: i + 1, n: items.length })), bar,
        h('div', { class: 'summary' }, h('strong', null, x.p.title), x.sub ? h('span', null, x.sub) : null, h('span', { class: 'muted' }, ltr(x.p.info.phone))),
        ...sendButtons(x.p, x.text, () => { i++; draw(); }),
        h('button', { type: 'button', class: 'btn ghost block', onclick: () => { i++; draw(); } }, t('skip')));
    };
    draw();
  }

  const COST_KINDS = ['diesel', 'oil', 'repair', 'salary', 'other'];

  async function viewCosts() {
    const biz = state.business;
    const m = monthDate(state.month);
    const next = monthDate(shiftMonth(state.month, 1));
    const [exp, bills, team] = await Promise.all([
      sb.from('expenses').select('*').eq('business_id', biz.id).gte('day', m).lt('day', next).order('day', { ascending: false }),
      sb.from('bills').select('amount, paid_amount, kwh, fixed_fee, billing_type').eq('business_id', biz.id).eq('month', m),
      loadCollectors()
    ]);
    if (exp.error) throw exp.error;
    if (bills.error) throw bills.error;
    const list = exp.data;
    for (const x of list) x.text = x.note ? ((await V.dec(state.bk, x.note)) || {}).t || '' : '';
    const sum = (arr, f) => arr.reduce((a, x) => a + Number(f(x) || 0), 0);
    const costs = sum(list, (x) => x.amount);
    const billed = sum(bills.data, (b) => b.amount);
    const collected = sum(bills.data, (b) => b.paid_amount);
    const kwh = sum(bills.data, (b) => b.kwh);
    const fixedIncome = sum(bills.data, (b) => (b.billing_type === 'metered' ? b.fixed_fee : b.amount));
    const liters = sum(list.filter((x) => x.kind === 'diesel'), (x) => x.liters);
    const diesel = sum(list.filter((x) => x.kind === 'diesel'), (x) => x.amount);
    const breakEven = kwh > 0 ? Math.max(0, (costs - fixedIncome) / kwh) : null;
    const withMargin = kwh > 0 ? Math.max(0, (costs * 1.2 - fixedIncome) / kwh) : null;
    const again = () => viewCosts().catch(fail);
    const stat = (label, value, cls) => h('div', { class: 'item static' }, h('div', { class: 'grow' }, h('span', null, label)), h('strong', { class: `amount ${cls || ''}` }, value));
    const kind = segmented('kind', COST_KINDS.map((k) => [k, t(`cost_${k}`)]), 'diesel');
    const litersField = field(t('liters'), input('liters', { type: 'number', step: '0.1', min: '0', inputmode: 'decimal' }));
    const members = (team || []).filter((c) => c.active);
    const amountInp = input('amount', { type: 'number', step: '0.01', min: '0', inputmode: 'decimal' });
    const who = h('select', { name: 'member', class: 'bld-select' }, h('option', { value: '' }, t('salaryWhoNone')), members.map((c) => h('option', { value: c.id }, c.name)));
    who.addEventListener('change', () => { const c = members.find((x) => x.id === who.value); if (c && Number(c.salary) > 0) amountInp.value = Number(c.salary); });
    const whoField = field(t('salaryWho'), who);
    whoField.hidden = true;
    kind.addEventListener('change', () => {
      const k = kind.querySelector('input:checked').value;
      litersField.hidden = k !== 'diesel';
      whoField.hidden = k !== 'salary' || !members.length;
    });
    const save = h('button', { type: 'submit', class: 'btn primary block' }, t('addCost'));
    const today = new Date().toISOString().slice(0, 10);
    const inMonth = today >= m && today < next;
    const salaried = members.filter((c) => Number(c.salary) > 0);
    const paidIds = new Set(list.filter((x) => x.kind === 'salary' && x.collector_id).map((x) => x.collector_id));
    const due = salaried.filter((c) => !paidIds.has(c.id));
    const dueTotal = sum(due, (c) => c.salary);
    const payAll = h('button', { type: 'button', class: 'btn primary block pay-salaries' }, icon('cash'), t('paySalaries', { amt: money(dueTotal) }));
    payAll.addEventListener('click', async () => {
      if (!(await confirmBox(t('paySalariesConfirm', { n: due.length, amt: money(dueTotal) }), t('paySalariesShort'), 'primary'))) return;
      busy(payAll, true);
      try {
        const rows = due.map((c) => ({ business_id: biz.id, kind: 'salary', amount: Number(c.salary), day: inMonth ? today : m, collector_id: c.id }));
        const { data, error } = await sb.from('expenses').insert(rows).select('id');
        if (error) throw error;
        again();
        toast(t('salariesPaid', { n: rows.length }), 'good', { label: t('undoAction'), fn: async () => {
          const r = await sb.from('expenses').delete().in('id', data.map((x) => x.id));
          if (r.error) return fail(r.error);
          again();
        } });
      } catch (err) { fail(err); busy(payAll, false); }
    });
    const salaryCard = h('section', { class: 'card stack salary-card' },
      h('div', { class: 'row between' }, h('h3', null, t('salariesTitle')), salaried.length ? h('strong', { class: 'amount' }, money(sum(salaried, (c) => c.salary))) : null),
      salaried.length
        ? h('div', { class: 'stack tight' }, salaried.map((c) => h('div', { class: 'row between sal-row' },
          h('span', null, c.name),
          h('span', { class: 'row' }, h('strong', { class: 'amount' }, money(c.salary)), h('span', { class: `pill ${paidIds.has(c.id) ? 'paid' : 'unpaid'}` }, paidIds.has(c.id) ? t('salaryPaid') : t('salaryDue'))))))
        : h('p', { class: 'muted small' }, t('salaryHint')),
      due.length ? payAll : salaried.length ? h('p', { class: 'muted small' }, `✓ ${t('salariesAllPaid')}`) : h('button', { type: 'button', class: 'btn ghost block', onclick: () => go('collectors') }, icon('people'), t('salarySetup')));
    render(head(t('tabMoney'), monthSwitch(again)),
      h('div', { class: 'cols' },
        h('div', { class: 'stack' },
          h('section', { class: `hero-card ${collected - costs >= 0 ? 'clear' : ''}` },
            h('small', null, t('profitMonth')),
            h('div', { class: 'hero-num' }, money(collected - costs)),
            h('div', { class: 'row between' }, h('span', null, t('ifAllPay')), h('strong', { class: 'amount' }, money(billed - costs)))),
          salaryCard,
          h('section', { class: 'card flush' },
            stat(t('collectedTotal'), money(collected), 'ok'),
            stat(t('costsTotal'), money(costs), costs > 0 ? 'bad' : ''),
            liters > 0 ? stat(t('dieselLiters'), `${Math.round(liters)} L${sep()}${money(diesel / liters)}/L`) : null,
            stat(t('kwhTotal'), String(Math.round(kwh))),
            breakEven !== null ? stat(t('breakEven'), `${money(breakEven)}/kWh`) : null,
            withMargin !== null ? stat(t('withMargin'), `${money(withMargin)}/kWh`, 'ok') : null),
          kwh > 0 && costs > 0 ? h('p', { class: 'muted small' }, t('priceAdvice')) : null,
          h('section', { class: 'card stack tight' },
            h('strong', null, t('oilEvery')),
            h('small', { class: 'muted' }, t('oilEveryHint')),
            h('div', { class: 'chips wrap' }, [7, 10, 15, 20, 30, 45].map((n) => h('button', { type: 'button', class: Number(biz.oil_days || 15) === n ? 'chip on' : 'chip', onclick: async () => {
              const { data, error } = await sb.from('businesses').update({ oil_days: n }).eq('id', biz.id).select().single();
              if (error) return fail(error);
              setOwnBiz(data);
              toast(t('saved'), 'good'); again();
            } }, t('daysN', { n })))))),
        h('div', { class: 'stack' },
          h('form', { class: 'card stack', novalidate: true, onsubmit: async (e) => {
            e.preventDefault();
            const d = formData(e.target);
            const amount = Math.round(num(d.amount) * 100) / 100;
            if (!(amount > 0)) return toast(t('required'), 'bad');
            const row = { business_id: biz.id, kind: d.kind, amount, day: d.day || (inMonth ? today : m) };
            if (d.kind === 'diesel' && num(d.liters) > 0) row.liters = num(d.liters);
            if (d.kind === 'salary' && d.member) row.collector_id = d.member;
            if (clean(d.note, 200)) row.note = await V.enc(state.bk, { t: clean(d.note, 200) });
            busy(save, true);
            try {
              const res = await sb.from('expenses').insert(row);
              if (res.error) throw res.error;
              toast(t('saved'), 'good'); again();
            } catch (err) { fail(err); } finally { busy(save, false); }
          } },
            h('h3', null, t('addCost')), kind, whoField,
            h('div', { class: 'grid2' },
              field(t('amount'), amountInp),
              field(t('date'), input('day', { type: 'date', value: inMonth ? today : m, min: m, max: monthDate(shiftMonth(state.month, 1)) }))),
            litersField,
            field(t('note'), input('note', { maxlength: 200 })),
            save),
          list.length ? h('section', { class: 'card flush' }, h('h3', { class: 'card-title' }, t('costsList')),
            list.map((x) => h('div', { class: 'item static' },
              h('div', { class: 'grow' }, h('strong', null, x.collector_id ? `${t(`cost_${x.kind}`)}${sep()}${memberName(x.collector_id)}` : t(`cost_${x.kind}`)),
                h('small', { class: 'muted' }, [dateLabel(x.day), x.liters ? `${Number(x.liters)} L` : null, x.text].filter(Boolean).join(sep()))),
              h('div', { class: 'end-col' }, h('strong', { class: 'amount' }, money(x.amount)),
                h('button', { type: 'button', class: 'link bad', onclick: async () => {
                  const { error } = await sb.from('expenses').delete().eq('id', x.id);
                  if (error) return fail(error);
                  again();
                  toast(t('costRemoved'), null, { label: t('undoAction'), fn: async () => {
                    const back = { business_id: x.business_id, kind: x.kind, amount: x.amount, day: x.day, liters: x.liters, note: x.note, collector_id: x.collector_id };
                    const r = await sb.from('expenses').insert(back);
                    if (r.error) return fail(r.error);
                    again();
                  } });
                } }, t('delete'))))))
            : empty(t('noCosts')))));
  }

  const CODE_ABC = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  function payCode(id) {
    let n = BigInt(`0x${String(id).replace(/-/g, '').slice(0, 12)}`);
    let out = '';
    for (let i = 0; i < 6; i++) { out = CODE_ABC[Number(n % 32n)] + out; n /= 32n; }
    return `ISH-${out}`;
  }

  function nsn(v) {
    let d = digits(v);
    if (d.startsWith('00')) d = d.slice(2);
    if (d.startsWith('961')) d = d.slice(3);
    if (d.startsWith('0')) d = d.slice(1);
    return d;
  }

  function validPayNo(v) { return /^\+?[0-9 ]{6,20}$/.test(v); }

  function payNumbersSheet() {
    const biz = state.business;
    const save = h('button', { type: 'submit', class: 'btn primary block' }, t('save'));
    const close = sheet(t('payNumbers'), h('form', { class: 'stack', novalidate: true, onsubmit: async (e) => {
      e.preventDefault();
      const d = formData(e.target);
      const w = clean(d.pay_whish, 20); const o = clean(d.pay_omt, 20);
      if ((w && !validPayNo(w)) || (o && !validPayNo(o))) return toast(t('phoneRequired'), 'bad');
      busy(save, true);
      try {
        const { data, error } = await sb.from('businesses').update({ pay_whish: w || null, pay_omt: o || null }).eq('id', biz.id).select().single();
        if (error) throw error;
        setOwnBiz(data); close(); toast(t('saved'), 'good'); viewMore();
      } catch (err) { fail(err); } finally { busy(save, false); }
    } },
      h('p', { class: 'muted' }, t('payNumbersBody')),
      field('Whish', input('pay_whish', { type: 'tel', maxlength: 20, inputmode: 'tel', value: biz.pay_whish || '', placeholder: '03 123 456' })),
      field('OMT Pay', input('pay_omt', { type: 'tel', maxlength: 20, inputmode: 'tel', value: biz.pay_omt || '', placeholder: '03 123 456' })),
      h('small', { class: 'muted' }, t('payNumbersHint')),
      save));
  }

  // Reads pasted Whish / OMT messages. Each message is one payment.
  function parsePayMessages(text) {
    let parts = String(text || '').split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean);
    const AMT = /(?:\$|usd|us\$|دولار|lbp|l\.l\.?|ل\.ل\.?|ليرة|\bll\b)/i;
    if (parts.length === 1) {
      const lines = parts[0].split('\n').map((x) => x.trim()).filter(Boolean);
      if (lines.length > 1 && lines.filter((l) => AMT.test(l) && /\d/.test(l)).length === lines.length) parts = lines;
    }
    return parts.slice(0, 200).map((raw) => {
      const body = raw.replace(/[٠-٩]/g, (c) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(c))).replace(/٫/g, '.').replace(/٬/g, ',');
      const main = body.split(/(?:new\s+)?balance|available|رصيدك|الرصيد|رصيد/i)[0];
      const n = '(\\d{1,3}(?:[,\\s]\\d{3})+|\\d+)(?:\\.(\\d{1,2}))?';
      const toNum = (a, b) => Number(`${a.replace(/[,\s]/g, '')}${b ? `.${b}` : ''}`);
      let usd = null; let lbpAmt = null;
      const u = main.match(new RegExp(`(?:\\$|usd|us\\$)\\s*${n}`, 'i')) || main.match(new RegExp(`${n}\\s*(?:\\$|usd|us\\$|دولار)`, 'i'));
      const l = main.match(new RegExp(`(?:lbp|l\\.l\\.?|ل\\.ل\\.?)\\s*${n}`, 'i')) || main.match(new RegExp(`${n}\\s*(?:lbp|l\\.l\\.?|ل\\.ل\\.?|ليرة|ll\\b)`, 'i'));
      if (u && (!l || u.index <= l.index)) usd = toNum(u[1], u[2]); else if (l) lbpAmt = toNum(l[1], l[2]);
      const code = (body.toUpperCase().match(/ISH[\s-]?([2-9A-HJ-NP-Z]{6})\b/) || [])[1];
      const txn = (body.match(/(?:ref(?:erence)?|transaction|txn|trx|id|رقم العملية|رقم المرجع|المرجع)\s*(?:no\.?|number|#|:)?\s*[:#]?\s*([A-Z0-9-]{5,})/i) || [])[1] || null;
      const phones = [...body.matchAll(/(?:\+|00)?[\d][\d\s-]{6,16}\d/g)].map((x) => nsn(x[0]))
        .filter((d) => d !== nsn(txn) && ((d.length === 7 && d[0] === '3') || (d.length === 8 && /^(70|71|76|78|79|81)/.test(d))));
      const method = /omt/i.test(body) ? 'omt' : /whish|ويش/i.test(body) ? 'whish' : null;
      let hash = 0;
      for (let i = 0; i < body.length; i++) hash = (hash * 31 + body.charCodeAt(i)) | 0;
      return { raw, usd, lbp: lbpAmt, code: code ? `ISH-${code}` : null, phones: [...new Set(phones)], txn, method, hash: String(hash >>> 0) };
    });
  }

  function seenMsgs(bizId) { try { return new Set(JSON.parse(store.get(`paidmsg:${bizId}`) || '[]')); } catch { return new Set(); } }
  function rememberMsgs(bizId, hashes) {
    const all = [...seenMsgs(bizId), ...hashes];
    store.set(`paidmsg:${bizId}`, JSON.stringify(all.slice(-500)));
  }

  async function matchSheet() {
    const biz = state.business;
    const body = h('div', { class: 'stack' });
    const close = sheet(t('matchTitle'), body);
    const area = h('textarea', { name: 'msgs', rows: 7, maxlength: 40000, placeholder: t('matchPlaceholder') });
    const method = segmented('method', [['whish', 'Whish'], ['omt', 'OMT']], biz.pay_omt && !biz.pay_whish ? 'omt' : 'whish');
    const find = h('button', { type: 'button', class: 'btn primary block' }, t('matchFind'));
    const paste = navigator.clipboard && navigator.clipboard.readText ? h('button', { type: 'button', class: 'btn ghost block', onclick: async () => {
      try { area.value = await navigator.clipboard.readText(); } catch { toast(t('pasteBlocked'), 'warn'); }
    } }, icon('copy'), t('pasteMsgs')) : null;
    body.replaceChildren(h('p', { class: 'muted' }, t('matchBody')), paste, field(t('matchMsgs'), area), field(t('matchDefault'), method), find);
    find.addEventListener('click', async () => {
      const msgs = parsePayMessages(area.value).filter((x) => x.usd || x.lbp);
      if (!msgs.length) return toast(t('matchNone'), 'warn');
      busy(find, true);
      try {
        const [people, open, claimsRes] = await Promise.all([loadPeople(), loadOpenBills(),
          sb.from('payment_claims').select('*').eq('business_id', biz.id).eq('status', 'pending')]);
        if (claimsRes.error) throw claimsRes.error;
        const claims = claimsRes.data || [];
        for (const c of claims) {
          const p = people.find((x) => x.id === c.subscriber_id);
          c.refText = c.ref && p && p.sk ? ((await V.dec(p.sk, c.ref)) || {}).t || '' : '';
        }
        showMatches(msgs, people, open.slice(), claims);
      } catch (err) { fail(err); } finally { busy(find, false); }
    });

    function showMatches(msgs, people, open, claims) {
      const rate = Number(biz.lbp_rate) || 0;
      const seen = seenMsgs(biz.id);
      const own = new Set([biz.pay_whish, biz.pay_omt, biz.phone].filter(Boolean).map(nsn));
      const left = new Map(open.map((b) => [b.id, owed(b)]));
      const byCode = new Map(open.map((b) => [payCode(b.id), b]));
      const subsWithOpen = people.filter((p) => open.some((b) => b.subscriber_id === p.id && owed(b) > 0));
      const near = (a, b) => Math.abs(a - b) < 0.011;
      const rows = msgs.map((m) => {
        const usd = m.usd !== null ? m.usd : rate ? Math.round((m.lbp / rate) * 100) / 100 : 0;
        const r = { m, usd, method: m.method, sub: null, first: null, why: null, dup: seen.has(m.hash) };
        const codeHit = m.code && byCode.get(m.code);
        const codeClaim = !codeHit && m.code && claims.find((c) => (c.refText || '').toUpperCase().includes(m.code));
        if (codeHit) { r.sub = codeHit.subscriber_id; r.first = codeHit.id; r.why = 'code'; }
        else if (codeClaim) { r.sub = codeClaim.subscriber_id; r.first = codeClaim.bill_id; r.why = 'code'; }
        if (!r.sub) {
          const phones = m.phones.filter((d) => !own.has(d));
          const hits = people.filter((p) => p.info && p.info.phone && phones.includes(nsn(p.info.phone)));
          if (hits.length === 1) { r.sub = hits[0].id; r.why = 'phone'; }
        }
        if (!r.sub) {
          const cs = claims.filter((c) => near(Number(c.amount), usd) && (!m.method || c.method === m.method));
          if (cs.length === 1) { r.sub = cs[0].subscriber_id; r.first = cs[0].bill_id; r.why = 'claim'; }
        }
        if (!r.sub) {
          const bs = open.filter((b) => near(owed(b), usd));
          const subs = [...new Set(bs.map((b) => b.subscriber_id))];
          if (subs.length === 1) { r.sub = subs[0]; r.first = bs[0].id; r.why = 'amount'; }
        }
        return r;
      });
      const plan = (r) => {
        const out = [];
        if (!r.sub || !(r.usd > 0)) return out;
        let rest = r.usd;
        const mine = open.filter((b) => b.subscriber_id === r.sub).sort((a, b) => (a.id === r.first ? -1 : b.id === r.first ? 1 : a.month < b.month ? -1 : 1));
        for (const b of mine) {
          const l = left.get(b.id) || 0;
          if (rest <= 0.004) break;
          if (l <= 0.004) continue;
          const take = Math.round(Math.min(l, rest) * 100) / 100;
          out.push({ b, amount: take });
          rest = Math.round((rest - take) * 100) / 100;
        }
        return { parts: out, extra: rest > 0.004 ? rest : 0 };
      };
      const methodOf = (r) => r.method || method.querySelector('input:checked').value;
      const label = { code: t('byCode'), phone: t('byPhone'), claim: t('byClaim'), amount: t('byAmount') };
      const list = h('div', { class: 'card flush' });
      const go2 = h('button', { type: 'button', class: 'btn primary block' });
      const checks = [];
      const draw = () => {
        left.clear(); open.forEach((b) => left.set(b.id, owed(b)));
        list.replaceChildren();
        let n = 0;
        rows.forEach((r, i) => {
          const pl = plan(r);
          if (pl.parts) pl.parts.forEach((x) => left.set(x.b.id, Math.round(((left.get(x.b.id) || 0) - x.amount) * 100) / 100));
          r.pl = pl;
          const ok = !!(pl.parts && pl.parts.length);
          const cb = h('input', { type: 'checkbox', checked: ok && !r.dup && r.why !== 'amount' ? true : (checks[i] ? checks[i].checked && ok : false), disabled: !ok });
          cb.addEventListener('change', count);
          checks[i] = cb;
          const pick = h('select', { class: 'bld-select', onchange: (e) => { r.sub = e.target.value || null; r.first = null; r.why = r.sub ? 'manual' : null; draw(); } },
            h('option', { value: '' }, t('matchPick')),
            subsWithOpen.map((p) => h('option', { value: p.id, selected: p.id === r.sub }, p.title)));
          const amountTxt = r.m.usd !== null ? money(r.m.usd) : `${lbpText(r.m.lbp)} ≈ ${money(r.usd)}`;
          const bills = ok ? pl.parts.map((x) => `${monthLabel(x.b.month)} ${money(x.amount)}`).join(sep()) : '';
          list.append(h('div', { class: 'item static' },
            h('label', { class: 'check' }, cb),
            h('div', { class: 'grow stack tight' },
              h('strong', null, `${methodOf(r) === 'omt' ? 'OMT' : 'Whish'} ${amountTxt}`),
              h('small', { class: 'muted' }, r.m.raw.length > 140 ? `${r.m.raw.slice(0, 140)}…` : r.m.raw),
              pick,
              ok ? h('small', { class: r.why === 'amount' ? 'warn-text' : 'ok-text' }, `${label[r.why] || t('byHand')}${sep()}${bills}`) : h('small', { class: 'warn-text' }, r.sub ? t('matchNothingOwed') : t('matchNoMatch')),
              pl.extra ? h('small', { class: 'warn-text' }, t('matchExtra', { amt: money(pl.extra) })) : null,
              r.dup ? h('small', { class: 'warn-text' }, t('matchDup')) : null)));
          n += 1;
        });
        count();
        return n;
      };
      function count() {
        const k = checks.filter((c) => c && c.checked).length;
        go2.textContent = t('matchRecord', { n: k });
        go2.disabled = k === 0;
      }
      go2.addEventListener('click', async () => {
        busy(go2, true);
        let done = 0; let total = 0;
        const hashes = [];
        try {
          for (let i = 0; i < rows.length; i++) {
            const r = rows[i];
            if (!checks[i] || !checks[i].checked || !r.pl.parts) continue;
            const mth = methodOf(r);
            for (const x of r.pl.parts) {
              const note = [mth === 'omt' ? 'OMT' : 'Whish', r.m.txn, r.m.code].filter(Boolean).join(' ');
              const lbpPart = r.m.lbp !== null && r.m.usd === null && r.usd > 0 ? Math.round(r.m.lbp * (x.amount / r.usd)) : null;
              await payBill(x.b, x.amount, mth, note, lbpPart);
              total += x.amount;
              for (const c of claims.filter((c) => c.bill_id === x.b.id && c.status === 'pending')) {
                const u = await sb.from('payment_claims').update({ status: 'accepted', decided_at: new Date().toISOString() }).eq('id', c.id);
                if (u.error) throw u.error;
                c.status = 'accepted';
              }
            }
            hashes.push(r.m.hash);
            done += 1;
          }
        } catch (err) { fail(err); } finally {
          if (hashes.length) rememberMsgs(biz.id, hashes);
          busy(go2, false);
          if (done) {
            memo.clear();
            close();
            toast(t('matchDone', { n: done, amt: money(total) }), 'good');
            route();
          }
        }
      });
      const matched = rows.filter((r) => r.sub).length;
      body.replaceChildren(
        h('p', { class: 'muted' }, t('matchFound', { n: matched, all: rows.length })),
        list,
        h('small', { class: 'muted' }, t('matchCheck')),
        go2,
        h('button', { type: 'button', class: 'link', onclick: () => { close(); matchSheet(); } }, t('back')));
      draw();
    }
  }

  function payClaimRow(c, after) {
    const p = state.people.find((x) => x.id === c.subscriber_id);
    const name = p ? p.title : '—';
    const ok = h('button', { type: 'button', class: 'btn primary small' }, t('confirm'));
    ok.addEventListener('click', async () => {
      busy(ok, true);
      try {
        const left = c.bills ? owed(c.bills) : 0;
        if (left > 0) await payBill(c.bills, Math.min(Number(c.amount), left), c.method, [c.method === 'omt' ? 'OMT' : 'Whish', c.refText].filter(Boolean).join(' '));
        const { error } = await sb.from('payment_claims').update({ status: 'accepted', decided_at: new Date().toISOString() }).eq('id', c.id);
        if (error) throw error;
        toast(left > 0 ? t('claimAccepted', { name }) : t('alreadyPaidBill'), left > 0 ? 'good' : 'warn');
        after();
      } catch (e) { fail(e); busy(ok, false); }
    });
    const no = h('button', { type: 'button', class: 'link bad', onclick: async () => {
      if (!(await confirmBox(t('rejectClaim'), t('reject')))) return;
      const { error } = await sb.from('payment_claims').update({ status: 'rejected', decided_at: new Date().toISOString() }).eq('id', c.id);
      if (error) return fail(error);
      after();
    } }, t('reject'));
    return h('div', { class: 'item static' }, avatar(name),
      h('div', { class: 'grow' }, h('strong', null, name),
        h('small', { class: 'muted' }, [c.method === 'omt' ? 'OMT' : c.method === 'whish' ? 'Whish' : t('other'), c.bills ? monthLabel(c.bills.month) : null, c.refText ? `${t('ref')}: ${c.refText}` : null].filter(Boolean).join(sep()))),
      h('div', { class: 'end-col' }, h('strong', { class: 'amount' }, money(c.amount)), h('span', { class: 'row' }, no, ok)));
  }

  function readClaimRow(c, after) {
    const p = state.people.find((x) => x.id === c.subscriber_id);
    const name = p ? p.title : '—';
    const info = h('small', { class: 'muted' }, `${monthLabel(c.month)}${sep()}${Number(c.value)}`);
    sb.from('readings').select('value').eq('subscriber_id', c.subscriber_id).lt('month', c.month).order('month', { ascending: false }).limit(1).maybeSingle().then(({ data }) => {
      const prev = data ? Number(data.value) : p ? Number(p.initial_reading) : null;
      if (prev === null) return;
      const diff = Number(c.value) - prev;
      info.textContent = `${monthLabel(c.month)}${sep()}${t('prev')}: ${prev} → ${Number(c.value)} (${diff >= 0 ? '+' : ''}${diff.toFixed(1)} kWh)`;
      if (diff < 0) info.className = 'bad';
    });
    const ok = h('button', { type: 'button', class: 'btn primary small' }, t('approve'));
    ok.addEventListener('click', async () => {
      busy(ok, true);
      try {
        const biz = state.business.id;
        let photo = false;
        if (c.photo) {
          const src = photoPath(biz, c.subscriber_id, c.month).replace(/\.bin$/, '-sub.bin');
          const dl = await sb.storage.from('meters').download(src);
          if (!dl.error) {
            const up = await sb.storage.from('meters').upload(photoPath(biz, c.subscriber_id, c.month), new Uint8Array(await dl.data.arrayBuffer()), { upsert: true, contentType: 'application/octet-stream' });
            if (up.error) throw up.error;
            photo = true;
          }
        }
        const cur = await sb.from('readings').select('id').eq('subscriber_id', c.subscriber_id).eq('month', c.month).maybeSingle();
        if (cur.error) throw cur.error;
        const row = Object.assign({ value: Number(c.value) }, photo ? { photo: true } : {});
        const res = cur.data
          ? await sb.from('readings').update(row).eq('id', cur.data.id)
          : await sb.from('readings').insert(Object.assign({ subscriber_id: c.subscriber_id, month: c.month }, row));
        if (res.error) throw res.error;
        const { error } = await sb.from('reading_claims').update({ status: 'accepted', decided_at: new Date().toISOString() }).eq('id', c.id);
        if (error) throw error;
        toast(t('readingApproved', { name }), 'good');
        after();
      } catch (e) { fail(e); busy(ok, false); }
    });
    const no = h('button', { type: 'button', class: 'link bad', onclick: async () => {
      const { error } = await sb.from('reading_claims').update({ status: 'rejected', decided_at: new Date().toISOString() }).eq('id', c.id);
      if (error) return fail(error);
      after();
    } }, t('reject'));
    const see = c.photo && p && p.sk ? h('button', { type: 'button', class: 'link', onclick: () => showPhoto(p.sk, state.business.id, c.subscriber_id, c.month, name, photoPath(state.business.id, c.subscriber_id, c.month).replace(/\.bin$/, '-sub.bin')) }, icon('camera')) : null;
    return h('div', { class: 'item static' }, avatar(name),
      h('div', { class: 'grow' }, h('strong', null, name), info),
      h('div', { class: 'end-col' }, h('strong', { class: 'amount' }, String(Number(c.value))), h('span', { class: 'row' }, see, no, ok)));
  }

  function usageChart(bills) {
    const list = bills.slice(0, 12).reverse();
    if (list.length < 2) return null;
    const metered = list.some((b) => b.billing_type === 'metered' && b.kwh !== null);
    const val = (b) => (metered ? Number(b.kwh || 0) : Number(b.amount));
    const max = Math.max(...list.map(val), 1);
    const last3 = bills.slice(0, 3).map((b) => Number(b.amount));
    const est = last3.reduce((a, v) => a + v, 0) / last3.length;
    const short = (d) => { const [y, mo] = String(d).slice(0, 7).split('-').map(Number); return new Date(y, mo - 1, 1).toLocaleDateString(loc(), { month: 'short' }); };
    return h('section', { class: 'card stack' },
      h('div', { class: 'row between' }, h('h3', null, metered ? t('usageKwh') : t('usageAmount')), h('small', { class: 'muted' }, t('lastMonths', { n: list.length }))),
      h('div', { class: 'bars', role: 'img', 'aria-label': list.map((b) => `${monthLabel(b.month)}: ${val(b)}`).join(', ') },
        list.map((b, i) => {
          const bar = h('i');
          bar.style.height = `${Math.max(4, Math.round((val(b) / max) * 100))}%`;
          return h('div', { class: `bar-col ${i === list.length - 1 ? 'now' : ''}` }, h('small', null, String(Math.round(val(b)))), h('div', { class: 'bar-track' }, bar), h('small', { class: 'muted' }, short(b.month)));
        })),
      h('div', { class: 'row between' }, h('span', null, t('nextEstimate')), h('strong', { class: 'amount' }, `≈ ${money(est)}`)));
  }

  const vendorLoads = {};
  function loadVendor(src, name) {
    if (window[name]) return Promise.resolve(window[name]);
    if (!vendorLoads[src]) vendorLoads[src] = new Promise((resolve, reject) => {
      const el = document.createElement('script');
      el.src = src;
      el.onload = () => (window[name] ? resolve(window[name]) : reject(new Error('load ' + src)));
      el.onerror = () => { delete vendorLoads[src]; reject(new Error('load ' + src)); };
      document.head.append(el);
    });
    return vendorLoads[src];
  }

  function subQrText(p) { return `${cfg.publicUrl}#/m/${p.id}`; }

  async function qrMatrix(text) {
    const make = await loadVendor('vendor/qr/qrcode.js', 'qrcode');
    const q = make(0, 'M');
    q.addData(text);
    q.make();
    const n = q.getModuleCount();
    const rows = [];
    for (let r = 0; r < n; r++) { const row = []; for (let c = 0; c < n; c++) row.push(q.isDark(r, c)); rows.push(row); }
    return rows;
  }

  function qrSvg(rows) {
    const ns = 'http://www.w3.org/2000/svg';
    const n = rows.length; const q = 4;
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', `0 0 ${n + q * 2} ${n + q * 2}`);
    svg.setAttribute('class', 'qr-svg');
    svg.setAttribute('shape-rendering', 'crispEdges');
    const bg = document.createElementNS(ns, 'rect');
    bg.setAttribute('width', String(n + q * 2)); bg.setAttribute('height', String(n + q * 2)); bg.setAttribute('fill', '#fff');
    const path = document.createElementNS(ns, 'path');
    let d = '';
    rows.forEach((row, r) => row.forEach((on, c) => { if (on) d += `M${c + q} ${r + q}h1v1h-1z`; }));
    path.setAttribute('d', d); path.setAttribute('fill', '#0b1230');
    svg.append(bg, path);
    return svg;
  }

  function placeLine(p) {
    return [p.info.building, p.info.floor && `${t('floor')} ${p.info.floor}`, p.info.meter && `#${p.info.meter}`].filter(Boolean).join(sep());
  }

  function drawSticker(ctx, x, y, w, hh, p, rows) {
    const rtl = state.lang === 'ar';
    ctx.save();
    ctx.fillStyle = '#fff';
    ctx.fillRect(x, y, w, hh);
    ctx.setLineDash([10, 8]); ctx.strokeStyle = '#c3cad8'; ctx.lineWidth = 2;
    ctx.strokeRect(x + 1, y + 1, w - 2, hh - 2);
    ctx.setLineDash([]);
    const band = 54;
    ctx.fillStyle = '#2346d8';
    ctx.fillRect(x + 14, y + 14, w - 28, band);
    ctx.fillStyle = '#ffd166';
    ctx.font = '700 26px "IBM Plex Sans Arabic", sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.direction = rtl ? 'rtl' : 'ltr';
    const fit = (txt, max) => { let s2 = String(txt || ''); while (s2.length > 1 && ctx.measureText(s2).width > max) s2 = s2.slice(0, -2) + '…'; return s2; };
    ctx.fillText(fit(`⚡ ${state.business.name}`, w - 60), x + w / 2, y + 14 + band / 2 + 1);
    const n = rows.length + 8;
    const size = Math.min(w - 50, hh - band - 150);
    const cell = Math.floor(size / n);
    const qx = Math.round(x + (w - cell * n) / 2); const qy = y + band + 30;
    ctx.fillStyle = '#0b1230';
    rows.forEach((row, r) => row.forEach((on, c) => { if (on) ctx.fillRect(qx + (c + 4) * cell, qy + (r + 4) * cell, cell, cell); }));
    let ty = qy + cell * n + 24;
    ctx.fillStyle = '#0f1620';
    ctx.font = '700 30px "IBM Plex Sans Arabic", sans-serif';
    ctx.fillText(fit(p.title, w - 40), x + w / 2, ty);
    ty += 36;
    ctx.fillStyle = '#5d6877';
    ctx.font = '400 22px "IBM Plex Sans Arabic", sans-serif';
    const pl = placeLine(p);
    if (pl) { ctx.fillText(fit(pl, w - 40), x + w / 2, ty); ty += 32; }
    ctx.fillStyle = '#2649c9';
    ctx.font = '500 20px "IBM Plex Sans Arabic", sans-serif';
    ctx.fillText(fit(t('stickerScan'), w - 40), x + w / 2, ty);
    ctx.restore();
  }

  async function stickersPdf(list) {
    if (!list.length) return toast(t('noPeopleYet'), 'bad');
    try { await document.fonts.load('700 20px "IBM Plex Sans Arabic"'); await document.fonts.load('400 20px "IBM Plex Sans Arabic"'); } catch {}
    const W = 1240; const H = 1754; const cols = 3; const rowsN = 3; const m = 40;
    const cw = (W - m * 2) / cols; const ch = (H - m * 2) / rowsN;
    const pages = [];
    for (let i = 0; i < list.length; i += cols * rowsN) {
      const c = document.createElement('canvas');
      c.width = W; c.height = H;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
      const chunk = list.slice(i, i + cols * rowsN);
      for (let j = 0; j < chunk.length; j++) {
        const col = j % cols; const row = Math.floor(j / cols);
        const cx = state.lang === 'ar' ? m + (cols - 1 - col) * cw : m + col * cw;
        drawSticker(ctx, cx + 8, m + row * ch + 8, cw - 16, ch - 16, chunk[j], await qrMatrix(subQrText(chunk[j])));
      }
      const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.92));
      pages.push({ jpeg: new Uint8Array(await blob.arrayBuffer()), w: W, h: H });
    }
    const name = list.length === 1 ? `ishtirak-qr-${slug(list[0].title)}.pdf` : `ishtirak-qr-stickers.pdf`;
    await shareFile(name, makePdfPages(pages, 595, 842), 'application/pdf');
  }

  function slug(s2) { return String(s2 || 'sub').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 40) || 'sub'; }

  async function qrSheet(p) {
    const rows = await qrMatrix(subQrText(p));
    const btn = h('button', { type: 'button', class: 'btn primary block' }, icon('bills'), t('qrPrint'));
    btn.addEventListener('click', async () => { busy(btn, true); try { await stickersPdf([p]); } catch (e) { fail(e); } finally { busy(btn, false); } });
    sheet(t('qrCode'), h('div', { class: 'stack' },
      h('div', { class: 'qr-card' }, qrSvg(rows), h('strong', null, p.title), placeLine(p) ? h('small', null, placeLine(p)) : null),
      h('p', { class: 'muted' }, t('qrSheetHint')),
      btn));
  }

  async function stickersFor(list, btn) {
    if (btn) busy(btn, true);
    toast(t('qrGenerating'));
    try { await stickersPdf(list.filter((p) => p.status !== 'pending').sort(byPlace)); } catch (e) { fail(e); } finally { if (btn) busy(btn, false); }
  }

  function scanQR() {
    return new Promise((resolve) => {
      let stream = null; let done = false; let timer = null; let detector = null; let decode = null;
      const video = h('video', { class: 'scan-video', playsinline: '', autoplay: '' });
      video.muted = true;
      const frame = h('div', { class: 'scan-frame qr' });
      const status = h('p', { class: 'scan-status qr' }, t('qrHint'));
      const pick = h('button', { type: 'button', class: 'scan-side' }, t('scanPick'));
      const stopCam = () => { clearTimeout(timer); if (stream) stream.getTracks().forEach((tr) => tr.stop()); stream = null; };
      const onKey = (e) => { if (e.key === 'Escape') finish(null); };
      const wrap = h('div', { class: 'scan', role: 'dialog', 'aria-modal': 'true', 'aria-label': t('qrScan') },
        video, frame,
        h('div', { class: 'scan-top' }, h('button', { type: 'button', class: 'scan-icon', 'aria-label': t('cancel'), onclick: () => finish(null) }, '×'), h('strong', null, t('qrScan')), h('span', { class: 'scan-icon ghost' })),
        status,
        h('div', { class: 'scan-bar' }, pick, h('span', { class: 'scan-side' })));
      function finish(v) {
        if (done) return;
        done = true;
        stopCam();
        wrap.remove();
        document.removeEventListener('keydown', onKey);
        resolve(v);
      }
      const readFrom = async (src, w, hh) => {
        if (detector) {
          try { const r = await detector.detect(src); if (r && r[0] && r[0].rawValue) return r[0].rawValue; } catch {}
        }
        if (!decode) return null;
        const scale = Math.min(1, 800 / Math.max(w, hh));
        const c = document.createElement('canvas');
        c.width = Math.round(w * scale); c.height = Math.round(hh * scale);
        const ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(src, 0, 0, c.width, c.height);
        const img = ctx.getImageData(0, 0, c.width, c.height);
        const r = decode(img.data, c.width, c.height, { inversionAttempts: 'dontInvert' });
        return r ? r.data : null;
      };
      const tick = async () => {
        if (done) return;
        if (video.readyState >= 2 && video.videoWidth) {
          const text = await readFrom(video, video.videoWidth, video.videoHeight);
          if (text && !done) { if (navigator.vibrate) { try { navigator.vibrate(30); } catch {} } return finish(text); }
        }
        timer = setTimeout(tick, 180);
      };
      pick.addEventListener('click', async () => {
        const f = await pickPhoto();
        if (!f || done) return;
        try {
          const img = await imageFromFile(f);
          const text = await readFrom(img, img.width, img.height);
          if (text) finish(text); else status.textContent = t('qrNone');
        } catch (e) { fail(e); }
      });
      document.addEventListener('keydown', onKey);
      document.body.append(wrap);
      (async () => {
        if ('BarcodeDetector' in window) {
          try { const f = await window.BarcodeDetector.getSupportedFormats(); if (f.includes('qr_code')) detector = new window.BarcodeDetector({ formats: ['qr_code'] }); } catch {}
        }
        try { decode = await loadVendor('vendor/qr/jsqr.js', 'jsQR'); } catch (e) { if (!detector) { status.textContent = t('qrNone'); logError(e, 'qr'); } }
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { status.textContent = t('scanNoCamera'); return; }
        try {
          const st = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
          if (done) { st.getTracks().forEach((tr) => tr.stop()); return; }
          stream = st;
          video.srcObject = st;
          video.play().catch(() => {});
          tick();
        } catch { status.textContent = t('scanNoCamera'); }
      })();
    });
  }

  async function scanAndOpen() {
    const text = await scanQR();
    if (!text) return;
    const m = String(text).match(/#\/m\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/);
    if (!m) return toast(t('qrBad'), 'bad');
    openScanned(m[1]);
  }

  async function openScanned(id) {
    try {
      const people = await loadPeople();
      const p = people.find((x) => x.id === id && x.status !== 'pending');
      if (!p) return toast(t('qrNotFound'), 'bad');
      await meterSheet(p);
    } catch (e) { fail(e); }
  }

  async function meterSheet(p) {
    const owner = state.mode === 'owner';
    const reads = canRead() && p.billing_type === 'metered';
    const m = monthDate(state.month);
    const [billsRes, rdRes] = await Promise.all([
      canCollect() ? sb.from('bills').select(`*, payments(${PAY})`).eq('subscriber_id', p.id).order('month', { ascending: false }).limit(12) : Promise.resolve({ data: [] }),
      reads ? readingsSource([p.id], m) : Promise.resolve({ data: [], billed: new Set() })
    ]);
    if (billsRes.error) throw billsRes.error;
    const bills = billsRes.data || [];
    const locked = !owner && rdRes.billed.has(p.id);
    const cur = rdRes.data.find((r) => r.month === m);
    const prevRow = rdRes.data.find((r) => r.month !== m);
    const prev = prevRow ? Number(prevRow.value) : Number(p.initial_reading) || 0;
    const owedNow = bills.reduce((a, b) => a + Math.max(0, Number(b.amount) - Number(b.paid_amount)), 0);
    const last = bills.find((b) => b.kwh !== null && b.kwh !== undefined);
    let close = () => {};
    const reopen = () => { close(); meterSheet(p).catch(fail); };
    let readBox = null;
    if (reads && locked) readBox = h('p', { class: 'notice-bar' }, `🔒 ${t('lockedBilled')}`);
    else if (reads) {
      const inp = input('reading', { type: 'number', step: '0.1', min: '0', inputmode: 'decimal', value: cur ? Number(cur.value) : '', placeholder: String(prev), class: 'reading-input' });
      const diff = h('small', { class: 'muted' }, `${t('prev')}: ${prev}`);
      inp.addEventListener('input', () => {
        const v = num(inp.value);
        diff.textContent = inp.value === '' ? `${t('prev')}: ${prev}` : v < prev ? t('lowerThanPrev') : `+${(v - prev).toFixed(1)} ${t('kwh')}`;
        diff.className = inp.value !== '' && v < prev ? 'bad' : 'muted';
      });
      const cam = h('button', { type: 'button', class: 'icon-btn', 'aria-label': t('scanTake') }, icon('camera'));
      cam.addEventListener('click', async () => {
        const res = await scanMeter(p.title, { prev, use: last ? Number(last.kwh) : 0 });
        if (res && res.value !== null) { inp.value = res.value; inp.dispatchEvent(new Event('input')); }
      });
      const save = h('button', { type: 'button', class: 'btn primary block' }, t('saveReading'));
      save.addEventListener('click', async () => {
        const v = num(inp.value);
        if (inp.value === '' || !(v >= 0)) return toast(t('enterReading'), 'bad');
        if (v < prev && !(await confirmBox(t('lowerThanPrev'), t('save')))) return;
        busy(save, true);
        try { await pushReadings(m, { [p.id]: Math.round(v * 100) / 100 }); toast(t('readingSaved'), 'good'); reopen(); } catch (e) { fail(e); } finally { busy(save, false); }
      });
      readBox = h('section', { class: 'card stack' },
        h('div', { class: 'row between' }, h('h3', null, t('meterReadingNow', { month: monthLabel(m) })), cur ? h('span', { class: 'pill paid' }, `✓ ${t('done')}`) : null),
        h('div', { class: 'row read-row' }, inp, cam), diff, save);
    }
    const chart = usageChart(bills);
    const meterNow = reads ? (cur ? Number(cur.value) : prev) : null;
    close = sheet(p.title, h('div', { class: 'stack' },
      h('div', { class: 'wallet meter-hero' },
        h('span', { class: 'wallet-label' }, [placeLine(p), `${p.amps}A${sep()}${typeLabel(p.billing_type)}`].filter(Boolean).join(sep())),
        h('strong', { class: 'wallet-total amount' }, last ? `${Number(last.kwh)} ${t('kwh')}` : meterNow !== null ? String(meterNow) : money(owedNow)),
        h('span', { class: 'wallet-sub' }, last ? `${t('lastUse')}${sep()}${monthLabel(last.month)}` : meterNow !== null ? t('meterNow') : t('totalOwed')),
        owedNow > 0 && last ? h('span', { class: 'wallet-owe' }, `${t('totalOwed')}: ${ltr(money(owedNow))}`) : null),
      readBox,
      canCollect() ? chart || h('p', { class: 'muted small' }, t('noHistory')) : null,
      bills.length ? h('h3', { class: 'section-title' }, t('recentBills')) : null,
      bills.length ? h('section', { class: 'card flush' }, bills.slice(0, 3).map((b) => billRow(b, reopen))) : null,
      owner ? h('div', { class: 'grid2' },
        h('button', { type: 'button', class: 'btn ghost', onclick: () => { close(); statementSheet(p); } }, icon('bills'), t('statement')),
        h('button', { type: 'button', class: 'btn ghost', onclick: () => { close(); personSheet(p); } }, t('details'))) : null,
      h('button', { type: 'button', class: 'btn ghost block', onclick: () => { close(); scanAndOpen(); } }, icon('qr'), t('qrScanNext'))));
  }

  function claimSheet(s, b, after) {
    const left = Math.round((Number(b.amount) - Number(b.paid_amount)) * 100) / 100;
    const amount = input('amount', { type: 'number', step: '0.01', min: '0', inputmode: 'decimal', value: left.toFixed(2) });
    const save = h('button', { type: 'submit', class: 'btn primary block' }, t('sendToOwner'));
    const code = payCode(b.id);
    const nums = { whish: s.business.pay_whish, omt: s.business.pay_omt };
    const seg = segmented('method', [['whish', 'Whish'], ['omt', 'OMT'], ['other', t('other')]], nums.whish || !nums.omt ? 'whish' : 'omt');
    const refInput = input('ref', { maxlength: 80, placeholder: t('refHint'), value: code });
    const payBox = h('div', { class: 'pay-box' });
    function drawBox() {
      const mth = seg.querySelector('input:checked').value;
      const no = nums[mth];
      const a = Math.round(num(amount.value) * 100) / 100;
      if (!no) { payBox.hidden = true; return; }
      payBox.hidden = false;
      payBox.replaceChildren(
        h('small', { class: 'muted' }, t('payTo', { m: mth === 'omt' ? 'OMT Pay' : 'Whish' })),
        h('div', { class: 'row between' }, h('strong', { class: 'mono' }, ltr(no)),
          h('button', { type: 'button', class: 'btn ghost small', onclick: () => copyText(digits(no)) }, icon('copy'), t('copy'))),
        a > 0 ? h('small', { class: 'muted' }, t('payAmountLine', { usd: money(a), lbp: lbp(a, s.business.lbp_rate) })) : null,
        h('small', { class: 'muted' }, t('payCodeLabel')),
        h('div', { class: 'row between' }, h('strong', { class: 'mono pay-code' }, code),
          h('button', { type: 'button', class: 'btn ghost small', onclick: () => copyText(code) }, icon('copy'), t('copy'))),
        h('small', { class: 'muted' }, t('payCodeHint')));
    }
    const close = sheet(t('iPaid'), h('form', { class: 'stack', novalidate: true, onsubmit: async (e) => {
      e.preventDefault();
      const d = formData(e.target);
      const a = Math.round(num(amount.value) * 100) / 100;
      if (!(a > 0) || a > left + 0.001) return toast(t('overpayment'), 'bad');
      busy(save, true);
      try {
        const ref = clean(d.ref, 80);
        const { error } = await sb.rpc('claim_payment', { p_bill: b.id, p_method: d.method, p_amount: a, p_ref: ref && s.sk ? await V.enc(s.sk, { t: ref }) : null });
        if (error) throw error;
        close(); toast(t('claimSent'), 'good'); after();
      } catch (err) { fail(err); } finally { busy(save, false); }
    } },
      h('p', { class: 'muted' }, t('iPaidBody', { biz: s.business.name })),
      h('small', { class: 'muted' }, monthLabel(b.month)),
      seg,
      payBox,
      field(t('amount'), amount),
      field(t('ref'), refInput),
      save));
    seg.addEventListener('change', drawBox);
    amount.addEventListener('input', drawBox);
    drawBox();
  }

  function readingSheet(s, after, hint) {
    const m = monthDate(currentMonth());
    const value = input('value', { type: 'number', step: '0.01', min: '0', inputmode: 'decimal' });
    let photoBytes = null;
    const camBtn = h('button', { type: 'button', class: 'btn primary block' }, icon('camera'), t('scanTitle'));
    camBtn.addEventListener('click', async () => {
      const res = await scanMeter(t('sendReading'), hint || null);
      if (!res) return;
      if (res.value !== null && res.value !== undefined) {
        value.value = String(res.value);
        value.classList.add('scanned');
        toast(res.plausible ? t('scanGot', { v: res.value }) : t('scanCheck', { v: res.value }), res.plausible ? 'good' : 'warn');
      } else toast(t('scanFailed'), 'warn');
      if (!res.file) return;
      busy(camBtn, true);
      try { photoBytes = await shrinkPhoto(res.file); camBtn.classList.add('has'); camBtn.lastChild.textContent = t('photoReady'); } catch (e) { fail(e); } finally { busy(camBtn, false); }
    });
    const save = h('button', { type: 'submit', class: 'btn primary block' }, t('sendToOwner'));
    const close = sheet(t('sendReading'), h('form', { class: 'stack', novalidate: true, onsubmit: async (e) => {
      e.preventDefault();
      const v = num(value.value);
      if (!(v >= 0) || value.value === '') return toast(t('required'), 'bad');
      busy(save, true);
      try {
        if (photoBytes && s.sk) {
          const enc = await V.encBytes(s.sk, photoBytes);
          const up = await sb.storage.from('meters').upload(photoPath(s.business_id, s.id, m).replace(/\.bin$/, '-sub.bin'), enc, { upsert: true, contentType: 'application/octet-stream' });
          if (up.error) throw up.error;
        }
        const { error } = await sb.rpc('submit_reading', { p_sub: s.id, p_month: m, p_value: v, p_photo: !!photoBytes });
        if (error) throw error;
        close(); toast(t('readingSent'), 'good'); after();
      } catch (err) {
        if (/already_read/.test((err && err.message) || '')) toast(t('alreadyRead'), 'warn'); else fail(err);
      } finally { busy(save, false); }
    } },
      h('p', { class: 'muted' }, t('sendReadingBody', { month: monthLabel(m) })),
      camBtn,
      field(t('currentReading'), value, t('scanEdit')),
      save));
  }

  function makePdf(jpeg, w, hgt) {
    return makePdfPages([{ jpeg, w, h: hgt }], 420);
  }

  function makePdfPages(pages, pageW, pageH) {
    const enc = new TextEncoder();
    const parts = []; const offsets = []; let len = 0;
    const push = (x) => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); len += b.length; };
    const obj = (n, body) => { offsets[n] = len; push(`${n} 0 obj\n${body}\nendobj\n`); };
    const total = 2 + pages.length * 3;
    push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
    obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
    obj(2, `<< /Type /Pages /Kids [${pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}] /Count ${pages.length} >>`);
    pages.forEach((pg, i) => {
      const n = 3 + i * 3;
      const W = pageW; const H = pageH || Math.round((pg.h / pg.w) * W);
      obj(n, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /Im0 ${n + 1} 0 R >> >> /Contents ${n + 2} 0 R >>`);
      offsets[n + 1] = len;
      push(`${n + 1} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${pg.w} /Height ${pg.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${pg.jpeg.length} >>\nstream\n`);
      push(pg.jpeg);
      push('\nendstream\nendobj\n');
      const content = `q ${W} 0 0 ${H} 0 0 cm /Im0 Do Q`;
      obj(n + 2, `<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
    });
    const xref = len;
    const rows = [];
    for (let n = 1; n <= total; n++) rows.push(`${String(offsets[n]).padStart(10, '0')} 00000 n \n`);
    push(`xref\n0 ${total + 1}\n0000000000 65535 f \n${rows.join('')}trailer\n<< /Size ${total + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
    const out = new Uint8Array(len);
    let o = 0;
    for (const p of parts) { out.set(p, o); o += p.length; }
    return out;
  }


  async function receiptImage(bizName, title, lines) {
    try { await document.fonts.load('700 20px "IBM Plex Sans Arabic"'); await document.fonts.load('400 20px "IBM Plex Sans Arabic"'); } catch {}
    const k = 2; const W = 600; const pad = 36; const rowH = 46;
    const H = 170 + lines.length * rowH + 90;
    const c = document.createElement('canvas');
    c.width = W * k; c.height = H * k;
    const g = c.getContext('2d');
    g.scale(k, k);
    const rtl = state.lang === 'ar';
    g.direction = rtl ? 'rtl' : 'ltr';
    const font = (wt, px) => `${wt} ${px}px "IBM Plex Sans Arabic", "Segoe UI", Tahoma, sans-serif`;
    const start = rtl ? W - pad : pad; const end = rtl ? pad : W - pad;
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#121a24'; g.fillRect(0, 0, W, 130);
    g.fillStyle = '#ffb21a'; g.fillRect(0, 126, W, 4);
    g.textAlign = rtl ? 'right' : 'left';
    g.fillStyle = '#f2f5f8'; g.font = font(700, 30); g.fillText(bizName, start, 62);
    g.fillStyle = '#93a1b2'; g.font = font(400, 18); g.fillText(title, start, 98);
    let y = 170;
    for (const [label, value] of lines) {
      g.textAlign = rtl ? 'right' : 'left'; g.fillStyle = '#5d6877'; g.font = font(400, 18); g.fillText(label, start, y);
      g.textAlign = rtl ? 'left' : 'right'; g.fillStyle = '#0f1620'; g.font = font(700, 19); g.fillText(String(value), end, y);
      g.fillStyle = '#dde3ea'; g.fillRect(pad, y + 16, W - pad * 2, 1);
      y += rowH;
    }
    g.textAlign = 'center'; g.fillStyle = '#8a95a3'; g.font = font(400, 15);
    g.fillText(t('receiptFooter'), W / 2, H - 40);
    const blob = await new Promise((resolve) => c.toBlob(resolve, 'image/jpeg', 0.9));
    return { jpeg: new Uint8Array(await blob.arrayBuffer()), w: c.width, h: c.height };
  }

  function b64(bytes) {
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }

  async function shareFile(name, bytes, type) {
    if (isNative && plugins.Filesystem && plugins.Share) {
      try {
        const res = await plugins.Filesystem.writeFile({ path: name, data: b64(bytes), directory: 'CACHE' });
        await plugins.Share.share({ title: name, url: res.uri });
      } catch (e) { if (!/cancel/i.test((e && e.message) || '')) fail(e); }
      return;
    }
    const file = new File([bytes], name, { type });
    if (navigator.canShare && navigator.canShare({ files: [file] }) && window.matchMedia('(pointer: coarse)').matches) {
      try { await navigator.share({ files: [file] }); } catch {}
      return;
    }
    const url = URL.createObjectURL(file);
    const a = h('a', { href: url, download: name });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  async function receiptPdf(bizName, title, lines, no) {
    const img = await receiptImage(bizName, title, lines);
    await shareFile(`receipt-${no}.pdf`, makePdf(img.jpeg, img.w, img.h), 'application/pdf');
  }

  const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
  let digitObs = null;
  function fixDigits(node) {
    const p = node.parentElement;
    if (!p || p.closest('input, textarea, script, style, [data-latin]')) return;
    if (/[0-9]/.test(node.nodeValue)) node.nodeValue = node.nodeValue.replace(/[0-9]/g, (d) => AR_DIGITS[d]);
  }
  function arabizeTree(root) {
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = w.nextNode())) fixDigits(n);
  }
  function themeSheet(after) {
    const cur = window.Theme ? window.Theme.get() : 'system';
    const pick = (v) => { if (window.Theme) window.Theme.set(v); close(); after(); };
    const opt = (v, ic, sub) => h('button', { type: 'button', class: `choice ${cur === v ? 'on' : ''}`, 'aria-pressed': String(cur === v), onclick: () => pick(v) },
      h('span', { class: 'choice-ic' }, icon(ic)),
      h('span', { class: 'grow' }, h('strong', null, t(`theme_${v}`)), h('small', { class: 'muted' }, sub)),
      cur === v ? h('span', { class: 'choice-check' }, icon('check')) : null);
    const close = sheet(t('theme'), h('div', { class: 'stack' },
      opt('system', 'phone', t('themeSystemSub')),
      opt('light', 'sun', t('themeLightSub')),
      opt('dark', 'moon', t('themeDarkSub'))));
  }

  function applyDisplayPrefs() {
    const root = document.documentElement;
    root.classList.toggle('big', store.get('big') === '1');
    const on = state.lang === 'ar' && store.get('arnum') === '1';
    if (on && !digitObs) {
      digitObs = new MutationObserver((muts) => {
        for (const mu of muts) {
          if (mu.type === 'characterData') fixDigits(mu.target);
          mu.addedNodes.forEach((n) => { if (n.nodeType === 3) fixDigits(n); else if (n.nodeType === 1) arabizeTree(n); });
        }
      });
      digitObs.observe(document.body, { childList: true, subtree: true, characterData: true });
      arabizeTree(document.body);
    } else if (!on && digitObs) {
      digitObs.disconnect();
      digitObs = null;
    }
  }

  const recentErrors = [];
  const lastLogged = {};
  function logContext(where) {
    return {
      where: where || null, route: state.route || null, lang: state.lang, online: navigator.onLine, native: isNative,
      homeScreen: standalone(), screen: `${screen.width}x${screen.height}`, ua: navigator.userAgent.slice(0, 220), path: location.pathname
    };
  }
  function logError(e, where) {
    try {
      const msg = String((e && (e.stack || e.message)) || e || '').slice(0, 1500);
      if (!msg || /failed to fetch|networkerror|load failed|aborterror|the operation was aborted/i.test(msg)) return;
      recentErrors.unshift(`${new Date().toISOString().slice(11, 19)} ${msg.split('\n')[0].slice(0, 200)}`);
      recentErrors.length = Math.min(recentErrors.length, 5);
      const key = msg.slice(0, 200);
      if (lastLogged[key] && Date.now() - lastLogged[key] < 60000) return;
      lastLogged[key] = Date.now();
      sb.rpc('log_event', {
        p_level: 'error', p_message: msg, p_context: logContext(where), p_mode: state.mode || (state.user ? 'none' : 'guest'),
        p_version: cfg.version, p_business: state.business ? state.business.id : null
      }).then(() => {}, () => {});
    } catch {}
  }

  function reportSheet() {
    const text = h('textarea', { name: 'msg', rows: 5, maxlength: 1500, placeholder: t('reportHint') });
    const save = h('button', { type: 'submit', class: 'btn primary block' }, t('reportSend'));
    const close = sheet(t('reportProblem'), h('form', { class: 'stack', novalidate: true, onsubmit: async (e) => {
      e.preventDefault();
      const d = formData(e.target);
      const msg = clean(d.msg, 1500);
      if (msg.length < 3) return toast(t('required'), 'bad');
      busy(save, true);
      try {
        const ctx = d.details ? Object.assign(logContext('report'), { errors: recentErrors.slice() }) : null;
        const { error } = await sb.rpc('log_event', {
          p_level: 'report', p_message: msg, p_context: ctx, p_mode: state.mode || 'guest',
          p_version: cfg.version, p_business: state.business ? state.business.id : null
        });
        if (error) throw error;
        close(); toast(t('reportSent'), 'good');
      } catch (err) { fail(err); } finally { busy(save, false); }
    } },
      h('p', { class: 'muted' }, t('reportBody')),
      field(t('message'), text),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'details', checked: true }), h('span', null, t('reportDetails'))),
      save));
    setTimeout(() => text.focus(), 250);
  }

  async function viewAdmin() {
    if (!state.isAdmin) { state.route = defaultRoute(); return route(); }
    const { data, error } = await sb.rpc('admin_stats');
    if (error) throw error;
    if (!data) { state.route = defaultRoute(); return route(); }
    const again = () => viewAdmin().catch(fail);
    const stat = (label, value, cls) => h('div', { class: 'item static' }, h('div', { class: 'grow' }, h('span', null, label)), h('strong', { class: `amount ${cls || ''}` }, value));
    const when = (d) => (d ? new Date(d).toLocaleDateString(loc(), { day: 'numeric', month: 'short' }) : '—');
    const gens = data.generators || [];
    let priv = null; let grants = [];
    try { priv = await ensureAdminKey(); const g = await sb.rpc('admin_grants'); if (!g.error) grants = g.data || []; } catch (e) { logError(e, 'adminKey'); }
    render(head(t('adminTitle'), h('button', { type: 'button', class: 'icon-btn', onclick: again, 'aria-label': t('refresh') }, '↻'), 'more'),
      h('p', { class: 'muted' }, t('adminBody')),
      h('section', { class: 'card flush' },
        stat(t('admOwners'), String(data.owners)),
        stat(t('admSubs'), `${data.active_subs} / ${data.subscribers}`),
        stat(t('admCollectors'), String(data.collectors)),
        stat(t('admBills'), `${data.bills_month} / ${data.bills}`),
        stat(t('admPayments'), `${data.payments_30d}${sep()}${money(data.collected_30d)}`, 'ok'),
        stat(t('admErrors'), String(data.errors_24h), data.errors_24h > 0 ? 'bad' : '')),
      h('h3', { class: 'section-title' }, t('admGenerators')),
      gens.length ? h('section', { class: 'card flush' }, gens.map((g) => h('div', { class: 'item static' },
        h('div', { class: 'grow' }, h('strong', null, g.name || '—'),
          h('small', { class: 'muted' }, [g.area, t('admSubsN', { n: g.subs }), t('admBillsN', { n: g.bills }), when(g.last)].filter(Boolean).join(sep()))),
        h('strong', { class: 'amount ok' }, money(g.collected)))))
        : empty(t('admNoGens')),
      h('h3', { class: 'section-title' }, t('supSection')),
      h('p', { class: 'muted small' }, t('supSectionBody')),
      grants.length ? h('section', { class: 'card flush' }, grants.map((g) => h('button', { type: 'button', class: 'item', onclick: () => supportView(g.business_id, priv) },
        h('span', { class: 'row-ic ok' }, icon('lock')),
        h('div', { class: 'grow' }, h('strong', null, g.name || '—'),
          h('small', { class: 'muted' }, [g.area, g.last_access ? t('supLastAccess', { d: when(g.last_access) }) : t('supNotYet')].filter(Boolean).join(sep()))),
        h('span', { class: 'chev flip' }, icon('fwd')))))
        : empty(t('supNone')));
  }

  async function ensureAdminKey() {
    const me = state.user.id;
    const priv = store.get(`adminpriv:${me}`);
    const { data: row } = await sb.from('admin_pubkeys').select('pub').eq('admin_id', me).maybeSingle();
    if (priv && row && row.pub) return priv;
    const pair = await V.genPair();
    const up = await sb.from('admin_pubkeys').upsert({ admin_id: me, pub: pair.pub });
    if (up.error) throw up.error;
    store.set(`adminpriv:${me}`, pair.priv);
    return pair.priv;
  }

  async function supportView(businessId, priv) {
    const body = h('div', { class: 'stack' }, h('div', { class: 'skeleton' }), h('div', { class: 'skeleton short' }));
    sheet(t('supViewTitle'), body);
    try {
      const { data, error } = await sb.rpc('admin_view_business', { p_business: businessId });
      if (error) throw error;
      const opened = priv ? await V.open(priv, data.wbk) : null;
      if (!opened || !opened.k) { body.replaceChildren(h('p', { class: 'muted' }, t('supCantOpen'))); return; }
      const bk = opened.k;
      const subs = [];
      for (const s of data.subscribers) {
        if (s.status === 'pending') continue;
        const sk = ((await V.dec(bk, s.wk)) || {}).k;
        const info = sk ? (await V.dec(sk, s.enc)) || {} : {};
        const label = ((await V.dec(bk, s.oenc)) || {}).label || '';
        subs.push({ id: s.id, title: label || info.name || '—', phone: info.phone || '', amps: s.amps });
      }
      subs.sort((a, b) => a.title.localeCompare(b.title));
      const owedBy = {};
      for (const b of data.bills) owedBy[b.subscriber_id] = (owedBy[b.subscriber_id] || 0) + (Number(b.amount) - Number(b.paid_amount));
      body.replaceChildren(
        h('p', { class: 'muted' }, t('supViewBody', { name: data.business.name })),
        subs.length ? h('div', { class: 'card flush' }, subs.map((p) => h('div', { class: 'item static' }, avatar(p.title),
          h('div', { class: 'grow' }, h('strong', null, p.title), h('small', { class: 'muted' }, [ltr(p.phone), `${p.amps}A`].filter(Boolean).join(sep()))),
          h('strong', { class: `amount ${owedBy[p.id] > 0.004 ? 'bad' : 'ok'}` }, money(owedBy[p.id] || 0)))))
          : empty(t('supViewEmpty')));
    } catch (e) { body.replaceChildren(h('p', { class: 'muted' }, errMsg(e))); }
  }

  async function supportSheet() {
    const biz = state.business;
    const body = h('div', { class: 'stack' }, h('div', { class: 'skeleton' }));
    const close = sheet(t('supTitle'), body);
    try {
      const [grants, keys, logs] = await Promise.all([
        sb.from('support_grants').select('admin_id').eq('business_id', biz.id),
        sb.from('admin_pubkeys').select('admin_id, pub'),
        sb.from('support_access_log').select('at').eq('business_id', biz.id).order('at', { ascending: false }).limit(5)
      ]);
      if (grants.error) throw grants.error;
      const on = (grants.data || []).length > 0;
      const admins = keys.data || [];
      const toggle = h('button', { type: 'button', class: `btn ${on ? 'danger' : 'primary'} block` }, on ? t('supRevoke') : t('supEnable'));
      toggle.addEventListener('click', async () => {
        busy(toggle, true);
        try {
          if (on) {
            const r = await sb.from('support_grants').delete().eq('business_id', biz.id);
            if (r.error) throw r.error;
          } else {
            if (!admins.length) { toast(t('supNoAdmin'), 'warn'); busy(toggle, false); return; }
            if (!state.bk) { toast(t('error'), 'bad'); busy(toggle, false); return; }
            const rows = [];
            for (const a of admins) rows.push({ business_id: biz.id, admin_id: a.admin_id, wbk: await V.seal(a.pub, { k: state.bk }) });
            const r = await sb.from('support_grants').insert(rows);
            if (r.error) throw r.error;
          }
          close(); toast(t('saved'), 'good');
        } catch (e) { fail(e); busy(toggle, false); }
      });
      body.replaceChildren(...[
        h('p', { class: 'muted' }, t('supBody')),
        h('div', { class: 'card stack tight', style: 'padding:14px 16px' },
          h('strong', { class: on ? 'ok' : '' }, on ? t('supOn') : t('supOff')),
          h('small', { class: 'muted' }, on ? t('supOnSub') : t('supOffSub'))),
        toggle,
        (logs.data || []).length ? h('div', { class: 'stack tight' }, h('h4', null, t('supLog')),
          ...logs.data.map((l) => h('small', { class: 'muted' }, new Date(l.at).toLocaleString(loc())))) : null
      ].filter(Boolean));
    } catch (e) { body.replaceChildren(h('p', { class: 'muted' }, errMsg(e))); }
  }

  async function viewLogs(level) {
    if (!state.isAdmin) { state.route = defaultRoute(); return route(); }
    level = level || 'all';
    let q = sb.from('app_logs').select('*').order('created_at', { ascending: false }).limit(200);
    if (level !== 'all') q = q.eq('level', level);
    const { data, error } = await q;
    if (error) throw error;
    const again = () => viewLogs(level).catch(fail);
    const when = (d) => new Date(d).toLocaleString(loc(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    render(head(t('appLogs'), h('button', { type: 'button', class: 'icon-btn', onclick: again, 'aria-label': t('refresh') }, '↻'), 'more'),
      h('p', { class: 'muted' }, t('appLogsBody')),
      h('div', { class: 'chips' }, ['all', 'report', 'error'].map((f) => h('button', { type: 'button', class: f === level ? 'chip on' : 'chip', onclick: () => viewLogs(f).catch(fail) }, t(`log_${f}`)))),
      data.length ? h('div', { class: 'card flush' }, data.map((x) => h('details', { class: 'item col log-item' },
        h('summary', { class: 'row between' },
          h('span', { class: 'grow log-line' }, h('span', { class: `pill ${x.level === 'report' ? 'partial' : 'unpaid'}` }, t(`log_${x.level}`)), ' ', x.message.split('\n')[0].slice(0, 140)),
          h('small', { class: 'muted' }, when(x.created_at))),
        h('div', { class: 'stack tight detail' },
          h('small', { class: 'muted' }, [x.mode, x.anon ? t('linkUser') : null, x.version && `v${x.version}`, x.user_id && `#${String(x.user_id).slice(0, 8)}`].filter(Boolean).join(sep())),
          h('pre', { class: 'log-pre', 'data-latin': '' }, x.message),
          x.context ? h('pre', { class: 'log-pre', 'data-latin': '' }, JSON.stringify(x.context, null, 2)) : null,
          h('button', { type: 'button', class: 'link bad', onclick: async () => {
            const res = await sb.from('app_logs').delete().eq('id', x.id);
            if (res.error) return fail(res.error);
            again();
          } }, t('delete'))))))
        : empty(t('noLogs')));
  }

  function menuRow(label, value, onclick, ic) {
    return h(onclick ? 'button' : 'div', { class: 'item', type: onclick ? 'button' : null, onclick },
      h('span', { class: 'row-ic' }, icon(ic)),
      h('div', { class: 'grow' }, h('strong', null, label), value ? h('small', { class: 'muted' }, value) : null),
      onclick ? h('span', { class: 'chev flip' }, icon('fwd')) : null);
  }

  function viewMore() {
    const parts = [];
    const group = (title, ...rows) => {
      const list = rows.flat().filter(Boolean);
      if (list.length) parts.push(h('h3', { class: 'section-title' }, title), h('section', { class: 'card flush' }, list));
    };
    if (state.mode === 'owner') {
      const biz = state.business;
      group(t('grpGenerator'),
        menuRow(t('sitesTitle'), state.ownBusinesses.length > 1 ? t('sitesCount', { n: state.ownBusinesses.length, name: biz.name }) : t('sitesShort'), () => go('sites'), 'grid'),
        menuRow(t('business'), [biz.name, ltr(biz.phone)].filter(Boolean).join(sep()), bizSheet, 'bolt'),
        menuRow(t('payNumbers'), [biz.pay_whish ? `Whish ${biz.pay_whish}` : null, biz.pay_omt ? `OMT ${biz.pay_omt}` : null].filter(Boolean).join(sep()) || t('payNumbersShort'), payNumbersSheet, 'wallet'),
        menuRow(t('matchTitle'), t('matchShort'), matchSheet, 'check'),
        menuRow(t('stepPrice'), monthLabel(monthDate(state.month)), async () => {
          const cur = await sb.from('tariffs').select('*').eq('business_id', biz.id).eq('month', monthDate(state.month)).maybeSingle();
          tariffSheet(cur.data, () => {});
        }, 'tag'),
        menuRow(t('tabNotices'), t('noticesShort'), () => go('notices'), 'power'),
        menuRow(t('qrStickers'), t('qrStickersShort'), async () => stickersFor(await loadPeople()), 'qr'),
        menuRow(t('periodTitle'), periodLabel(biz), periodSheet, 'calendar'),
        menuRow(t('reminders'), reminderLabel(biz.reminder_days ?? 7), reminderSheet, 'bell'),
        menuRow(t('costsTitle'), t('costsShort'), () => go('costs'), 'wrench'));
      group(t('grpTeam'),
        menuRow(t('collectors'), t('collectorsShort'), () => go('collectors'), 'people'),
        menuRow(t('reports'), t('reportsShort'), () => go('reports'), 'bills'));
      group(t('grpAccount'),
        menuRow(t('supTitle'), t('supShort'), supportSheet, 'lock'),
        state.subs.length ? menuRow(t('switchToSubscriber'), null, () => { state.mode = 'subscriber'; go('mybills'); }, 'home') : null);
    } else if (state.mode === 'collector') {
      group(t('grpGenerator'),
        menuRow(state.business.name, [state.role.name, roleText(state.role)].filter(Boolean).join(sep()), null, 'bolt'),
        canCollect() ? menuRow(t('round'), t('roundShort'), () => go('round'), 'people') : null);
      group(t('grpAccount'), state.subs.length ? menuRow(t('switchToSubscriber'), null, () => { state.mode = 'subscriber'; go('mybills'); }, 'home') : null);
    } else {
      group(t('grpMine'),
        state.subs.filter((s) => s.status === 'active').map((s) => menuRow(t('myDetails'), [s.info.name, ltr(s.info.phone), s.business.name].filter(Boolean).join(sep()), () => myInfoSheet(s), 'people')),
        menuRow(t('addGenerator'), t('addGeneratorShort'), viewEnterCode, 'plus'));
      group(t('grpAccount'),
        state.ownBusiness ? menuRow(t('switchToOwner'), null, () => { state.mode = 'owner'; go('home'); }, 'bolt') : null,
        state.roles.length ? menuRow(t('switchToCollector'), null, () => { state.mode = 'collector'; applyMode(); go(defaultRoute()); }, 'check') : null);
    }
    group(t('grpSettings'),
      pushStatus() !== 'none' ? menuRow(t('notifications'), pushLabel(), () => togglePush(viewMore), 'bell') : null,
      menuRow(t('language'), state.lang === 'ar' ? 'العربية' : 'English', switchLang, 'globe'),
      menuRow(t('theme'), t(`theme_${window.Theme ? window.Theme.get() : 'system'}`), () => themeSheet(viewMore), window.Theme && window.Theme.isLight() ? 'sun' : 'moon'),
      menuRow(t('textSize'), store.get('big') === '1' ? t('textLarge') : t('textNormal'), () => { if (store.get('big') === '1') store.del('big'); else store.set('big', '1'); applyDisplayPrefs(); viewMore(); }, 'text'),
      state.lang === 'ar' ? menuRow(t('numbers'), store.get('arnum') === '1' ? '١٢٣' : '123', () => {
        if (store.get('arnum') === '1') { store.del('arnum'); applyDisplayPrefs(); route(); } else { store.set('arnum', '1'); applyDisplayPrefs(); viewMore(); }
      }, 'hash') : null);
    group(t('grpHelp'),
      menuRow(t('reportProblem'), t('reportShort'), reportSheet, 'chat'),
      state.isAdmin ? menuRow(t('adminTitle'), t('adminShort'), () => go('admin'), 'grid') : null,
      state.isAdmin ? menuRow(t('appLogs'), t('appLogsShort'), () => go('logs'), 'bills') : null,
      menuRow(t('security'), t('securityShort'), null, 'lock'));
    parts.push(h('button', { type: 'button', class: 'btn danger ghost block', onclick: async () => {
      if (state.user.is_anonymous && !(await confirmBox(t('leaveConfirm'), t('signOut')))) return;
      signOut();
    } }, t('signOut')),
      h('p', { class: 'muted center small' }, [state.user.email, `${t('version')} ${cfg.version}`].filter(Boolean).join(sep())));
    render(head(t('tabMore')), parts);
  }

  function bizSheet() {
    const biz = state.business;
    const save = h('button', { type: 'submit', class: 'btn primary block' }, t('save'));
    const close = sheet(t('business'), h('form', { class: 'stack', novalidate: true, onsubmit: async (e) => {
      e.preventDefault();
      const d = formData(e.target);
      const rate = num(d.lbp_rate);
      if (!clean(d.name, 120) || !(rate > 0)) return toast(t('required'), 'bad');
      if (!validPhone(d.phone)) return toast(t('phoneRequired'), 'bad');
      busy(save, true);
      try {
        const cap = d.capacity_amps === '' ? null : Math.round(num(d.capacity_amps));
        if (cap !== null && !(cap >= 1 && cap <= 100000)) return toast(t('required'), 'bad');
        const { data, error } = await sb.from('businesses').update({ name: clean(d.name, 120), phone: clean(d.phone, 30), area: clean(d.area, 120) || null, lbp_rate: rate, capacity_amps: cap }).eq('id', biz.id).select().single();
        if (error) throw error;
        setOwnBiz(data); close(); toast(t('saved'), 'good'); viewMore();
      } catch (err) { fail(err); } finally { busy(save, false); }
    } },
      field(t('businessName'), input('name', { required: true, maxlength: 120, value: biz.name })),
      field(t('phone'), input('phone', { type: 'tel', required: true, maxlength: 30, value: biz.phone || '', inputmode: 'tel' })),
      field(t('area'), input('area', { maxlength: 120, value: biz.area || '' })),
      field(t('lbpRate'), input('lbp_rate', { type: 'number', step: '1', min: '1', value: biz.lbp_rate, inputmode: 'decimal' })),
      field(t('capacity'), input('capacity_amps', { type: 'number', step: '1', min: '1', value: biz.capacity_amps || '', inputmode: 'numeric', placeholder: '250' }), t('capacityHint', { n: loadInfo().used })),
      save));
  }

  async function signOut() {
    for (const b of state.ownBusinesses.length ? state.ownBusinesses : state.ownBusiness ? [state.ownBusiness] : []) { store.del(`bk:${b.id}`); store.del(`snap:${b.id}`); }
    memo.clear();
    store.del('lastMode');
    await sb.auth.signOut();
    Object.assign(state, {
      user: null, pw: null, business: null, ownBusiness: null, ownBusinesses: [], bk: null, priv: null, subs: [], roles: [], role: null, mode: null,
      people: [], collectors: [], openBills: [], invite: null, join: null, cinvite: null
    });
    if (location.hash) history.replaceState(null, '', location.pathname + location.search);
    route();
  }

  async function fastStart() {
    try {
      if (state.mode || state.user.is_anonymous || state.invite || state.join || state.cinvite || state.route !== 'home') return;
      if (store.get('lastMode') !== 'owner') return;
      const ctx = JSON.parse(store.get(`ctx:${state.user.id}`) || 'null');
      const bk = ctx && store.get(`bk:${ctx.id}`);
      const row = ctx && JSON.parse(store.get(`bkr:${ctx.id}`) || 'null');
      if (!bk || !row) return;
      state.ownBusiness = ctx; state.business = ctx; state.mode = 'owner';
      if (!state.ownBusinesses.length) state.ownBusinesses = [ctx];
      if (!(await adoptKey(row, bk)) || !(await loadSnapshot(ctx))) { state.mode = null; state.bk = null; state.ownBusiness = null; state.business = null; return; }
      if (navigator.onLine) verifyKeys(ctx, bk);
      await route();
    } catch (e) { console.error(e); }
  }

  async function boot(force) {
    if (holdBoot && !force) return;
    if (!state.user && !state.mode) {
      const early = storedUser();
      if (early) { state.user = early; await fastStart(); }
    }
    const { data } = await sb.auth.getSession();
    state.user = data.session ? data.session.user : null;
    if (!state.user && !navigator.onLine) state.user = storedUser();
    if (!state.user && state.mode) Object.assign(state, { mode: null, business: null, ownBusiness: null, bk: null, priv: null });
    if (state.user) await fastStart();
    try {
      if (!state.user && (state.invite || state.join || state.cinvite)) await ensureSession();
      else if (state.user) await loadContext();
    } catch (e) { state.invite = null; state.join = null; state.cinvite = null; fail(e); }
    route();
  }

  function storedUser() {
    try {
      const ref = new URL(cfg.supabaseUrl).hostname.split('.')[0];
      const raw = JSON.parse(store.get(`sb-${ref}-auth-token`) || 'null');
      return raw && raw.user ? raw.user : null;
    } catch { return null; }
  }

  window.addEventListener('online', () => {
    memo.clear();
    syncDrafts().then((n) => { if (n && state.route === 'home') route(); }).catch(() => {});
  });

  sb.auth.onAuthStateChange((event, session) => {
    const uid = session ? session.user.id : null;
    if (uid === lastUid) return;
    lastUid = uid;
    setTimeout(boot, 0);
  });

  let lastHidden = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { lastHidden = Date.now(); return; }
    if (pendingReload && !document.querySelector('.sheet-wrap')) { location.reload(); return; }
    if (lastHidden && Date.now() - lastHidden > 120000 && state.user && state.mode && !document.querySelector('.sheet-wrap')) { memo.clear(); route(); }
  });

  let pendingReload = false;
  if ('serviceWorker' in navigator && window.isSecureContext && /^https?:$/.test(location.protocol) && !isNative) {
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController) return;
      const busyNow = document.querySelector('.sheet-wrap') || (document.activeElement && /INPUT|TEXTAREA/.test(document.activeElement.tagName));
      if (busyNow) pendingReload = true; else location.reload();
    });
    navigator.serviceWorker.register('sw.js').then((reg) => {
      let lastCheck = 0;
      let applying = false;
      const newer = (a, b) => {
        const x = String(a).split('.').map(Number); const y = String(b).split('.').map(Number);
        for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); }
        return false;
      };
      const busyNow = () => document.querySelector('.sheet-wrap') || (document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName));
      const hardReload = async () => {
        try { await Promise.all(['index.html', 'js/config.js', 'js/theme.js', 'js/i18n.js', 'js/app.js', 'js/vault.js', 'js/ocr.js', 'css/app.css'].map((u) => fetch(u, { cache: 'reload' }))); } catch {}
        try { const keys = await caches.keys(); await Promise.all(keys.filter((k) => !k.startsWith('ishtirak-ocr')).map((k) => caches.delete(k))); } catch {}
        try { await reg.unregister(); } catch {}
        location.reload();
      };
      const tries = (v) => { try { const o = JSON.parse(sessionStorage.getItem('upd') || '{}'); return o.v === v && Date.now() - o.at < 600000 ? o.n : 0; } catch { return 0; } };
      const apply = async (v) => {
        if (applying || tries(v) >= 2) return;
        if (busyNow()) { pendingReload = true; return; }
        try { sessionStorage.setItem('upd', JSON.stringify({ v, n: tries(v) + 1, at: Date.now() })); } catch {}
        applying = true;
        toast(t('updating', { v }), 'good');
        try { await reg.update(); } catch {}
        setTimeout(() => { if (applying) hardReload(); }, 6000);
      };
      const check = async (force) => {
        if (!navigator.onLine || (!force && Date.now() - lastCheck < 60000)) return;
        lastCheck = Date.now();
        try {
          const res = await fetch(`js/config.js?fresh=${Date.now()}`, { cache: 'no-store' });
          if (!res.ok) return;
          const m = (await res.text()).match(/version:\s*'([\d.]+)'/);
          if (m && newer(m[1], cfg.version)) apply(m[1]);
        } catch {}
      };
      const resume = () => { if (!document.hidden) { reg.update().catch(() => {}); check(); } };
      document.addEventListener('visibilitychange', resume);
      window.addEventListener('pageshow', resume);
      window.addEventListener('focus', resume);
      window.addEventListener('online', () => check(true));
      setInterval(() => check(true), 5 * 60000);
      setTimeout(() => check(true), 3000);
    }).catch(() => {});
  }

  function fixViewport() {
    const root = document.documentElement;
    if (isNative || !isIOS() || !standalone()) return;
    const probe = h('div', { class: 'safe-probe' });
    document.body.append(probe);
    const safeTop = parseFloat(getComputedStyle(probe).paddingTop) || 0;
    probe.remove();
    if (safeTop < 20) return;
    const portrait = matchMedia('(orientation: portrait)').matches;
    const hgt = portrait ? Math.max(screen.width, screen.height) : Math.min(screen.width, screen.height);
    if (!hgt || hgt < innerHeight) { root.classList.remove('ios-app'); return; }
    root.style.setProperty('--app-h', `${hgt}px`);
    root.classList.add('ios-app');
  }
  fixViewport();
  window.addEventListener('error', (ev) => logError(ev.error || ev.message, 'window'));
  window.addEventListener('unhandledrejection', (ev) => logError(ev.reason, 'promise'));
  window.addEventListener('orientationchange', () => setTimeout(fixViewport, 300));
  window.addEventListener('resize', fixViewport);
  setTimeout(() => document.body.classList.remove('boot'), 10000);

  applyLang();
})();
