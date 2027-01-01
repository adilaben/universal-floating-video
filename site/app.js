/* Floating Video landing page: hero tabs, live demo, section keyboard navigation. No dependencies. */
(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const SPEEDS = [1, 1.25, 1.5, 2];
  const LENGTH = 1380; // 23:00
  const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const pad = (n) => String(Math.floor(n)).padStart(2, '0');
  const fmt = (t) => pad(t / 60) + ':' + pad(t % 60);
  const small = () => window.innerWidth < 700;

  /* ---------- a player: time, play/pause, speed, shared by several video surfaces ---------- */
  function Player(root, t) {
    const p = { root, t, speed: 1, playing: !reduce, listeners: [] };
    p.paint = () => {
      root.style.setProperty('--sp', p.speed);
      root.style.setProperty('--ps', p.playing ? 'running' : 'paused');
      $$('[data-time]', root).forEach((el) => { el.textContent = fmt(p.t) + (el.closest('.mini') ? '' : ' / 23:00'); });
      $$('[data-prog]', root).forEach((el) => { el.style.width = (p.t / LENGTH * 100).toFixed(2) + '%'; });
      $$('[data-act="play"]', root).forEach((el) => { el.textContent = p.playing ? '❚❚' : '▶'; });
      $$('[data-act="speed"]', root).forEach((el) => { el.textContent = p.speed + '×'; });
      p.listeners.forEach((f) => f());
    };
    p.tick = (paused) => { if (p.playing && !paused) { p.t += 0.25 * p.speed; if (p.t >= LENGTH) p.t = 0; } p.paint(); };
    p.setSpeed = (v) => { p.speed = v; p.paint(); };
    root.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]'); if (!b || !root.contains(b)) return;
      if (b.dataset.act === 'play') { p.playing = !p.playing; p.paint(); }
      if (b.dataset.act === 'speed') p.setSpeed(SPEEDS[(SPEEDS.indexOf(p.speed) + 1) % SPEEDS.length]);
    });
    p.paint();
    return p;
  }

  /* ---------- a floating window: drag with corner snap, resize from the opposite corner ---------- */
  function Floater(mini, area, onMove) {
    const f = { corner: 'br', w: small() ? 176 : 300 };
    const place = () => {
      mini.style.left = mini.style.top = mini.style.transition = '';
      mini.className = mini.className.replace(/\bc-(tl|tr|bl|br)\b/g, '').trim() + ' c-' + f.corner;
      mini.style.width = f.w + 'px';
      const rz = $('.rz', mini);
      if (rz) rz.className = 'rz h-' + (f.corner[0] === 'b' ? 't' : 'b') + (f.corner[1] === 'r' ? 'l' : 'r');
    };
    f.reset = (corner) => { f.corner = corner || f.corner; place(); };
    mini.addEventListener('pointerdown', (e) => {
      if (e.button > 0) return;
      const rz = e.target.closest('.rz');
      if (!rz && e.target.closest('button')) return;
      e.preventDefault();
      const sr = area.getBoundingClientRect(), r = mini.getBoundingClientRect();
      if (rz) {
        const x0 = e.clientX, w0 = f.w, sign = f.corner[1] === 'r' ? -1 : 1;
        const mn = sr.width < 520 ? 140 : 200, mx = Math.min(520, sr.width * 0.7);
        const mv = (ev) => { f.w = Math.round(Math.max(mn, Math.min(mx, w0 + sign * (ev.clientX - x0)))); mini.style.width = f.w + 'px'; };
        const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); onMove && onMove(); };
        addEventListener('pointermove', mv); addEventListener('pointerup', up);
        return;
      }
      const ox = e.clientX - r.left, oy = e.clientY - r.top; let last = null;
      mini.classList.add('dragging');
      const mv = (ev) => {
        last = { l: Math.max(0, Math.min(sr.width - r.width, ev.clientX - sr.left - ox)), t: Math.max(0, Math.min(sr.height - r.height, ev.clientY - sr.top - oy)) };
        mini.className = mini.className.replace(/\bc-(tl|tr|bl|br)\b/g, '');
        mini.style.transition = 'none'; mini.style.left = last.l + 'px'; mini.style.top = last.t + 'px';
      };
      const up = () => {
        removeEventListener('pointermove', mv); removeEventListener('pointerup', up);
        mini.classList.remove('dragging');
        if (!last) return;
        const m = 18, right = last.l + r.width / 2 > sr.width / 2, bottom = last.t + r.height / 2 > sr.height / 2;
        f.corner = (bottom ? 'b' : 't') + (right ? 'r' : 'l');
        mini.style.transition = reduce ? 'none' : 'left .38s cubic-bezier(.3,1.35,.5,1),top .38s cubic-bezier(.3,1.35,.5,1)';
        mini.style.left = (right ? sr.width - r.width - m : m) + 'px';
        mini.style.top = (bottom ? sr.height - r.height - m : m) + 'px';
        setTimeout(place, reduce ? 0 : 400);
        onMove && onMove();
      };
      addEventListener('pointermove', mv); addEventListener('pointerup', up);
    });
    place();
    return f;
  }

  const players = [];

  /* ---------- hero: two tabs, the video follows you ---------- */
  const hero = $('#hero');
  if (hero) {
    const hp = Player(hero, 418); players.push(() => hp.tick());
    const mini = $('.mini', hero), body = $('.hbody', hero), fl = Floater(mini, body);
    fl.w = small() ? 170 : 320;
    const note = $('.note2', hero);
    const show = (tab) => {
      const work = tab === 'work';
      $$('.htab', hero).forEach((b) => {
        const on = b.dataset.tab === tab;
        b.classList.toggle('on', on); b.setAttribute('aria-selected', on);
        b.classList.toggle('pulse', !work && b.dataset.tab === 'work');
      });
      $('.hvid', hero).hidden = work; $('.hdoc', hero).hidden = !work; mini.hidden = !work;
      if (work) fl.reset('br');
      note.textContent = work ? 'drag it anywhere · go back to dock it' : '← switch to “My work”';
    };
    $$('.htab', hero).forEach((b) => b.addEventListener('click', () => show(b.dataset.tab)));
    show('video');
  }

  /* ---------- demo: tabs, popup, auto-float, site rule, checklist ---------- */
  const br = $('#demo-browser');
  if (br) {
    const stage = $('.stage', br), mini = $('.mini', stage), pop = $('.popup', br);
    const dp = Player(br, 754);
    const S = { tab: 'video', float: false, auto: true, never: false, autoF: false, did: { float: false, drag: false, tab: false, rule: false } };
    const URLS = { video: 'youtube.com/watch?v=casa-night-4k', docs: 'docs.google.com/document/d/q1-plan/edit', mail: 'mail.google.com/mail/u/0/#inbox' };
    const blocked = () => S.float && S.tab === 'mail' && S.never;
    const fl = Floater(mini, stage, () => { S.did.drag = true; render(); });
    fl.corner = 'bl';
    players.push(() => dp.tick(blocked()));

    function render() {
      $$('.tab', br).forEach((b) => b.classList.toggle('on', b.dataset.tab === S.tab));
      $('[data-url]', br).textContent = URLS[S.tab];
      $$('[data-page]', stage).forEach((p) => { p.hidden = p.dataset.page !== S.tab; });
      $('.player', stage).hidden = S.float; $('.gone', stage).hidden = !S.float;
      const showMini = S.float && !blocked();
      if (mini.hidden === showMini) { mini.hidden = !showMini; if (showMini) fl.reset(); }
      $('.toast', stage).hidden = !blocked();
      $('.big', pop).classList.toggle('dock', S.float);
      $('[data-big]', pop).textContent = S.float ? 'Dock the video' : 'Float this video';
      $$('.seg button', pop).forEach((b) => b.classList.toggle('on', Number(b.dataset.speed) === dp.speed));
      $$('.tg', pop).forEach((b) => { const on = S[b.dataset.t]; $('.sw', b).classList.toggle('on', on); b.setAttribute('aria-checked', on); });
      let n = 0;
      $$('.st').forEach((el) => { const d = S.did[el.dataset.k]; if (d) n++; el.classList.toggle('done', d); $('b', el).textContent = d ? '✓' : String($$('.st').indexOf(el) + 1); });
      const dc = $('[data-done]'); if (dc) dc.textContent = n + '/4';
    }
    dp.listeners.push(() => $$('.seg button', pop).forEach((b) => b.classList.toggle('on', Number(b.dataset.speed) === dp.speed)));

    function toggleFloat() { S.float = !S.float; S.autoF = false; if (S.float) { S.did.float = true; fl.corner = 'bl'; } render(); }
    function pick(tab) {
      if (tab === S.tab) return;
      if (S.tab === 'video' && tab !== 'video' && !S.float && S.auto && dp.playing) { S.float = true; S.autoF = true; }
      else if (tab === 'video' && S.float && S.autoF) { S.float = false; S.autoF = false; }
      S.tab = tab;
      if (tab !== 'video' && S.float) S.did.tab = true;
      if (blocked()) S.did.rule = true;
      render();
    }
    br.addEventListener('click', (e) => {
      const tab = e.target.closest('.tab'); if (tab) return pick(tab.dataset.tab);
      const act = e.target.closest('[data-act]');
      if (act && act.dataset.act === 'float') return toggleFloat();
      if (act && act.dataset.act === 'dock') return toggleFloat();
      if (act && act.dataset.act === 'pop') { pop.hidden = !pop.hidden; return; }
      const sp = e.target.closest('[data-speed]'); if (sp) return dp.setSpeed(Number(sp.dataset.speed));
      const tg = e.target.closest('.tg');
      if (tg) { S[tg.dataset.t] = !S[tg.dataset.t]; if (blocked()) S.did.rule = true; render(); }
    });
    addEventListener('keydown', (e) => {
      if (e.altKey && (e.code === 'KeyP' || e.key === 'p' || e.key === 'P')) { e.preventDefault(); toggleFloat(); }
    });
    render();
  }

  /* one clock for every player */
  if (players.length) setInterval(() => { if (!document.hidden) players.forEach((f) => f()); }, 250);

  /* ---------- keyboard: one section per key press ---------- */
  addEventListener('keydown', (e) => {
    const tg = (e.target && e.target.tagName) || '';
    if (/INPUT|TEXTAREA|SELECT/.test(tg) || e.altKey || e.ctrlKey || e.metaKey) return;
    const space = e.key === ' ' && tg !== 'BUTTON' && tg !== 'A';
    const down = e.key === 'ArrowDown' || e.key === 'PageDown' || (space && !e.shiftKey);
    const up = e.key === 'ArrowUp' || e.key === 'PageUp' || (space && e.shiftKey);
    if (!down && !up) return;
    const y = scrollY, tops = $$('[data-snap]').map((el) => Math.round(el.getBoundingClientRect().top + y)).sort((a, b) => a - b);
    if (!tops.length) return;
    const t = down ? tops.find((x) => x > y + 8) : tops.slice().reverse().find((x) => x < y - 8);
    if (t === undefined) return;
    e.preventDefault();
    scrollTo({ top: t, behavior: reduce ? 'auto' : 'smooth' });
  });
})();
