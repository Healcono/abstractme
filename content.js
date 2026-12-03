// Abstractme in-page card. Reads nothing from the page; never steals focus.
(() => {
  if (window.__abstractmeLoaded) return;
  window.__abstractmeLoaded = true;
  const CSS = `
    :host { all: initial; }
    .wrap { position: fixed; bottom: 20px; right: 20px; width: min(440px, calc(100vw - 40px)); z-index: 2147483647;
      font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; }
    .card { --bg:#F8FAFE; --bd:#D3DCEE; --tx:#17223A; --sub:#5A6A86; --ac:#1E3A6E; --abg:#E3EAF7; --track:#D3DCEE;
      box-sizing: border-box; padding: 18px 20px 0; background: var(--bg); border: 1px solid var(--bd); border-radius: 16px;
      overflow: hidden; color: var(--tx); box-shadow: 0 10px 30px rgba(23,34,58,.2);
      opacity: 0; transform: translateY(12px); transition: opacity .6s ease, transform .7s ease; }
    @media (prefers-color-scheme: dark) { .card { --bg:#162036; --bd:#2B3A58; --tx:#E8EEFA; --sub:#9FB0CE; --ac:#8FB0EE; --abg:#1E2D4A; --track:#2B3A58; box-shadow: 0 10px 30px rgba(0,0,0,.5); } }
    .card.in { opacity: 1; transform: none; } .card.out { opacity: 0; transform: translateY(6px); transition: opacity .4s ease, transform .4s ease; }
    @media (prefers-reduced-motion: reduce) { .card { transform: none; } }
    .kick { font-size: 11px; letter-spacing: .08em; text-transform: uppercase; color: var(--ac); font-weight: 700; margin: 0 0 6px; }
    .title { margin: 0; font-family: Georgia, 'Times New Roman', serif; font-size: 18px; line-height: 1.4; font-weight: 700; }
    .meta { margin: 6px 0 0; font-size: 12px; color: var(--sub); }
    .abs { margin: 12px 0 0; font-size: 14px; line-height: 1.65; max-height: 210px; overflow-y: auto; padding-inline-end: 4px; }
    .doi { margin: 10px 0 0; font-size: 12px; } .doi a { color: var(--ac); }
    .btns { display: flex; align-items: center; gap: 8px; margin: 14px 0 14px; }
    button { font-family: inherit; cursor: pointer; height: 38px; border-radius: 12px; font-size: 14px; }
    button:focus-visible, a:focus-visible, .abs:focus-visible { outline: 2px solid var(--ac); outline-offset: 2px; }
    .next { flex: 1; border: 0; background: var(--abg); color: var(--ac); font-weight: 700; }
    .ghost { width: 42px; border: 1px solid var(--bd); background: transparent; color: var(--sub); font-size: 17px; padding: 0; }
    .ghost.on { color: #C4505F; border-color: #C4505F; }
    .track { margin: 0 -20px; height: 3px; background: var(--track); } .fill { height: 3px; background: var(--ac); width: 100%; }
    @keyframes drain { from { width: 100%; } to { width: 0; } }
  `;
  function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

  function show(p) {
    const old = document.getElementById('abstractme-root');
    if (old) old.remove();
    const host = document.createElement('div');
    host.id = 'abstractme-root';
    const shadow = host.attachShadow({ mode: 'closed' });
    const style = document.createElement('style'); style.textContent = CSS;
    const wrap = el('div', 'wrap'); const card = el('div', 'card');
    card.setAttribute('role', 'status'); card.setAttribute('aria-live', 'polite');
    const body = el('div'); const btns = el('div', 'btns'); const track = el('div', 'track'); const fill = el('div', 'fill');
    track.setAttribute('aria-hidden', 'true'); track.appendChild(fill);
    card.append(body, btns, track); wrap.appendChild(card); shadow.append(style, wrap);
    (document.body || document.documentElement).appendChild(host);
    let finished = false, timer = null, cur = p;

    function close() { if (finished) return; finished = true; clearTimeout(timer); card.classList.remove('in'); card.classList.add('out'); setTimeout(() => host.remove(), 500); }
    function start() { clearTimeout(timer); fill.style.animation = 'none'; void fill.offsetWidth; fill.style.animation = 'drain ' + cur.seconds + 's linear forwards'; timer = setTimeout(close, cur.seconds * 1000); }
    function stop() { clearTimeout(timer); fill.style.animation = 'none'; fill.style.width = '100%'; }
    const send = (m, cb) => { try { chrome.runtime.sendMessage(m, cb); } catch (e) { /* reloaded */ } };

    function render() {
      body.replaceChildren(); btns.replaceChildren();
      const x = cur.paper;
      body.append(el('p', 'kick', 'Abstractme'), el('h2', 'title', x.title));
      body.lastChild.style.margin = '0';
      const meta = [x.authors, x.journal, x.year].filter(Boolean).join(' · ');
      if (meta) body.append(el('p', 'meta', meta));
      const abs = el('div', 'abs', x.abstract); abs.tabIndex = 0; abs.setAttribute('role', 'region'); abs.setAttribute('aria-label', 'Abstract');
      body.append(abs);
      if (x.doi) {
        const d = el('p', 'doi'); d.append('DOI: ');
        const a = el('a', null, x.doi); a.href = 'https://doi.org/' + x.doi; a.target = '_blank'; a.rel = 'noopener noreferrer'; d.append(a);
        body.append(d);
      }
      const next = el('button', 'next', 'Another'); next.type = 'button';
      const fav = el('button', 'ghost' + (x.faved ? ' on' : ''), x.faved ? '♥' : '♡'); fav.type = 'button';
      fav.setAttribute('aria-label', x.faved ? 'Remove from favorites' : 'Favorite');
      const cl = el('button', 'ghost', '✕'); cl.type = 'button'; cl.setAttribute('aria-label', 'Close');
      btns.append(fav, next, cl);
      next.addEventListener('click', () => send({ type: 'next' }, (np) => { if (np && !np.empty && !finished) { cur = np; render(); start(); } }));
      fav.addEventListener('click', () => send({ type: 'fav', id: x.id }, (r) => {
        if (!r) return; x.faved = r.faved; fav.textContent = r.faved ? '♥' : '♡'; fav.classList.toggle('on', r.faved);
        fav.setAttribute('aria-label', r.faved ? 'Remove from favorites' : 'Favorite');
      }));
      cl.addEventListener('click', close);
    }
    render();
    card.addEventListener('mouseenter', stop); card.addEventListener('mouseleave', () => !finished && start());
    card.addEventListener('focusin', stop); card.addEventListener('focusout', () => !finished && start());
    requestAnimationFrame(() => { card.classList.add('in'); start(); });
  }
  chrome.runtime.onMessage.addListener((msg) => { if (msg && msg.type === 'show' && msg.payload) show(msg.payload); });
})();
