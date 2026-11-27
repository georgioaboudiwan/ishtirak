(() => {
  const root = document.documentElement;
  const mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: light)') : null;
  const get = () => { try { return localStorage.getItem('theme') || 'system'; } catch { return 'system'; } };
  const apply = () => {
    const pref = get();
    const light = pref === 'light' || (pref === 'system' && !!mq && mq.matches);
    root.classList.toggle('light', light);
    root.style.colorScheme = light ? 'light' : 'dark';
    const meta = document.querySelector('meta[name=theme-color]');
    if (meta) meta.setAttribute('content', light ? '#f2f4fa' : '#070a12');
  };
  apply();
  if (mq) { if (mq.addEventListener) mq.addEventListener('change', apply); else if (mq.addListener) mq.addListener(apply); }
  window.Theme = {
    get,
    set: (v) => { try { if (v === 'system') localStorage.removeItem('theme'); else localStorage.setItem('theme', v); } catch {} apply(); },
    isLight: () => root.classList.contains('light')
  };
})();
