{
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const calm = matchMedia('(prefers-reduced-motion:reduce)').matches, wide = () => innerWidth >= 1000;

  /* ---------- Index des chapitres ---------- */
  const chapters = $$('main > section[data-name]');
  $('#index').innerHTML = chapters.map(s => `<a href="#${s.id}" style="--c:${s.dataset.dot || s.style.getPropertyValue('--g')}"><i></i><span>${s.dataset.name}</span></a>`).join('');
  const dotsNav = [...$('#index').children];
  const markChapter = () => { let k = 0; chapters.forEach((s, i) => { if (s.getBoundingClientRect().top < innerHeight * .5) k = i; }); dotsNav.forEach((a, i) => i === k ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')); };

  const fr = s => s.replace(/'/g, '’').replace(/ ([:?!;%])/g, '\u00a0$1'); // apostrophes et espaces insécables

  /* ---------- Le nom : la largeur des lettres répond au curseur ---------- */
  const w1 = $('#w1'), w2 = $('#w2');
  const setName = x => { // x de -1 à 1
    if (innerWidth >= 600) { w1.style.setProperty('--w', 103 - x * 14 + '%'); w2.style.setProperty('--w', 72 + x * 9 + '%'); }
    else { w1.style.setProperty('--w', '140%'); w2.style.setProperty('--w', '104%'); }
  };
  const fitName = () => { // mobile : chaque ligne prend toute la largeur
    const h = w1.parentNode; [w1, w2].forEach(w => { w.style.fontSize = ''; if (innerWidth >= 600) return; w.style.display = 'inline-block'; const k = h.clientWidth / w.offsetWidth; w.style.display = ''; w.style.fontSize = parseFloat(getComputedStyle(h).fontSize) * k * .985 + 'px'; });
  };

  /* ---------- La phrase s'allume mot à mot ---------- */
  const say = $('#say'), words = say.textContent.trim().split(' ');
  say.innerHTML = words.map(w => `<b>${w}</b>`).join(' ');
  const wordEls = [...say.children];

  /* ---------- Scènes : caméra de chaque forme ---------- */
  const rgb = h => { const n = parseInt(h.trim().slice(1), 16); return [n >> 16, n >> 8 & 255, n & 255]; };
  const orbit = (a, y, d, g = [0, 0, 0]) => ({ eye: [g[0] + Math.sin(a) * d, y, g[2] + Math.cos(a) * d], look: g });
  const CAM = {
    portrait: () => ({ eye: [0, 0, 6], look: [0, 0, 0] }),
    team: (t, p, k, T) => orbit(T * .13 + p.x * .35 + t * .8, .9 - p.y * .5, 6.3 * k),
    tunnel: (t, p) => { const z = 7.4 - t * 5.6; return { eye: [p.x * .3 + .15, .1 - p.y * .15 - t * .15, z], look: [p.x * .1, -.12, z - 7] }; },
    river: (t, p, k) => orbit(-.55 + t * .95 + p.x * .18, (3.1 - t * .9 - p.y * .4) * k, 4.9 * k, [0, -.12, 0]),
    building: (t, p, k) => orbit(-.62 + t * .95 + p.x * .22, .95 - t * .45 - p.y * .4, 6.7 * k, [0, .02, 0]),
    facade: (t, p, k) => orbit(-.5 + t * .95 + p.x * .2, (1.35 - t * .5 - p.y * .35) * Math.min(k, 1.5), 7.6 * k, [.05, -.06, 0]),
    poles: () => ({ eye: [0, 0, 6], look: [0, 0, 0] }),
    atelier: (t, p, k) => orbit(-.55 + t * .75 + p.x * .2, (3.1 - t * .7 - p.y * .35) * k, 5.1 * k, [0, -.44 + t * .24, 0]),
    europe: (t, p, k) => orbit(-.1 + t * .2 + p.x * .1, -1.5 + t * .7 - p.y * .25, 5.7 * k),
    mountain: (t, p, k) => orbit(-.38 + t * .6 + p.x * .15, .55 + t * .35 - p.y * .3, 6.5 * k, [.1, .1, 0]),
  };
  const GRAIN = { team: 1.2, building: 1.1, facade: 1.12, mountain: 1.1, poles: 1.35, atelier: 1.1};
  const SHIFT = { team: .42, tunnel: .34, river: .44, building: .42, facade: .42, atelier: .43, europe: .42, mountain: .43, portrait: .44 };
  const FOG = { tunnel: [4.5, 16], river: [5, 9.5], team: [5.4, 9], mountain: [5.5, 10] };

  const secs = $$('.scene').map(el => ({ el, name: el.dataset.scene, color: rgb(el.style.getPropertyValue('--g')), t: 0 }));
  const photo = $('#photo'), scan = $('#scan'), canvas = $('#world'), pins = $$('.pin'), spots = $$('.spot'), spin = [.5, .2, 0, -.35].map(a => ({ a, v: .5 }));
  const ptr = { x: 0, y: 0, tx: 0, ty: 0, cx: -999, cy: -999, r: 0, on: false };
  let world = null, G = 0, last = 0, T = 0, pulse = -1, running = false, dpr = Math.min(devicePixelRatio || 1, 1.75), slow = 0, frames = 0;

  // Petits écrans : place libre au-dessus du texte de chaque scène
  let room = [];
  const measure = () => room = secs.map(s => { const h = s.el.querySelector('.half'), H = innerHeight; if (!h || wide()) return null; const t = h.firstElementChild.getBoundingClientRect().top - h.parentNode.getBoundingClientRect().top - 14, a = Math.max(.2, (t - 62) / H); return { free: a, mid: 1 - 2 * (62 / H + a / 2), lo: 1 - 2 * t / H }; });

  const read = () => { // position de défilement -> scène en cours, mélange, progression
    const H = innerHeight; let cur = 0;
    const tops = secs.map(s => s.el.getBoundingClientRect());
    tops.forEach((r, i) => { if (r.top <= 0) cur = i; });
    const nx = tops[cur + 1], mix = nx && nx.top < H ? 1 - Math.max(0, nx.top) / H : 0;
    const ts = tops.map(r => Math.min(1, Math.max(0, -r.top / Math.max(1, r.height - H))));
    const seen = tops.some(r => r.top < H && r.bottom > 0);
    return { g: cur + mix, ts, seen };
  };

  function frame(now, force) {
    const dt = Math.min(.05, (now - last) / 1000 || .016); last = now; T += dt;
    const s = read(), k = force || calm ? 1 : 1 - Math.exp(-dt * 8.5), W = innerWidth, H = canvas.clientHeight, big = wide();
    if (Math.abs(s.g - G) > 1.4) G = s.g; // saut par la navigation : on ne traverse pas toutes les formes
    G += (s.g - G) * k; if (Math.abs(s.g - G) < .0004) G = s.g;
    secs.forEach((q, i) => q.t += (s.ts[i] - q.t) * k);
    ptr.x += (ptr.tx - ptr.x) * k * .6; ptr.y += (ptr.ty - ptr.y) * k * .6;

    // La phrase
    const sp = calm ? 1 : clamp(secs[1].t * 1.75 + Math.max(0, G - .45) * .55 - .12);
    wordEls.forEach((b, i) => b.style.opacity = calm || i / words.length < sp ? 1 : .28);

    if (!world || !s.seen) return s;
    const i = Math.min(secs.length - 1, Math.floor(G)), j = Math.min(secs.length - 1, i + 1), mix = G - i, A = secs[i], B = secs[j];
    const aspect = W / H, kOf = n => big ? Math.max(1, 1.62 / aspect) : room[n] ? Math.max(.98 / aspect, .93 / room[n].free) : 1, kA = kOf(i), kB = kOf(j), kk = lerp(kA, kB, smooth(.08, .92, mix));
    const calmT = calm ? 0 : T, e = smooth(.08, .92, mix);
    const ca = CAM[A.name](A.t, ptr, kA, calmT), cb = CAM[B.name](B.t, ptr, kB, calmT);

    // Portrait calé sur la photo (accueil), libre et en relief (contact)
    const unit = 2 * 6 * TAN / H, tf = n => {
      if (n === 0) { const r = photo.getBoundingClientRect(), h = r.height * unit; return [(r.left + r.width / 2 - W / 2) * unit, (H / 2 - r.top - r.height / 2) * unit, 0, h]; }
      if (n === secs.length - 1) { const h = big ? Math.min(3.5, 3.05 * aspect / 1.6) : Math.min(room[n].free * 3.7, unit * W * 1.05); return [0, big ? -1.9 + h / 2 : 0, 0, h]; }
      return [0, 0, 0, 1];
    };
    if (j === secs.length - 1) { const a = ptr.x * .42 + Math.sin(calmT * .5) * .12, c = i === j ? ca : cb; c.eye = [Math.sin(a) * 6, -ptr.y * .8, Math.cos(a) * 6]; }
    const shiftOf = n => n === 0 ? [0, 0] : secs[n].name === 'poles' ? [0, 0] : big ? [SHIFT[secs[n].name], 0] : [0, room[n].mid - (secs[n].name === 'tunnel' ? .08 : 0)];
    const shA = shiftOf(i), shB = shiftOf(j), L = (a, b) => a.map((v, q) => lerp(v, b[q], e));
    const lo = n => room[n] ? room[n].lo : -.2;
    const clr = n => n === 0 || secs[n].name === 'poles' ? 0 : 1, cl = lerp(clr(i), clr(j), e);
    const clear = big ? [0, -.22, .12, cl] : [1, lerp(lo(i), lo(j), e), lerp(lo(i), lo(j), e) + .07, cl];

    // Accueil : bande scannée + loupe sous le curseur
    let band = [0, 0, 0], lens = [0, 0, 0], wave = 0;
    if (i === 0) {
      const r = photo.getBoundingClientRect(), q = clamp((A.t - .04) / .82);
      if (q > 0) pulse = -1;
      let y0 = -9999, y1 = r.top - 2 + (r.height + 4) * q; if (q <= 0) y1 = -9999;
      if (pulse >= 0 && q <= 0) { pulse += dt / 2.1; const c = r.top + r.height * (pulse * 1.35 - .2); y0 = c - r.height * .11; y1 = c + r.height * .11; if (pulse > 1) pulse = -1; }
      const over = ptr.on && ptr.cx > r.left && ptr.cx < r.right && ptr.cy > r.top; ptr.r += ((over && q < 1 ? Math.min(150, r.width * .2) : 0) - ptr.r) * Math.min(1, dt * 9);
      const full = q >= 1;
      photo.style.visibility = full ? 'hidden' : 'visible';
      photo.style.setProperty('--y0', (y0 - r.top) + 'px'); photo.style.setProperty('--y1', (y1 - r.top) + 'px');
      photo.style.setProperty('--lx', ptr.cx - r.left + 'px'); photo.style.setProperty('--ly', ptr.cy - r.top + 'px'); photo.style.setProperty('--lr', ptr.r + 'px');
      scan.style.opacity = (q > 0 && q < 1) || pulse > 0 ? 1 : 0; scan.style.transform = `translate(-50%,${y1}px)`;
      band = full ? [0, 0, 0] : [y0, y1, 1]; lens = [ptr.cx, ptr.cy, ptr.r]; wave = 1;
      if (!full) { ca.eye = [0, 0, 6]; } else { const a = ptr.x * .3; ca.eye = [Math.sin(a) * 6, 0, Math.cos(a) * 6]; }
    } else if (photo.style.visibility !== 'hidden') { photo.style.visibility = 'hidden'; scan.style.opacity = 0; }

    const grainOf = n => n === 0 || n === secs.length - 1 ? 1 : GRAIN[secs[n].name] || 1;
    const anim = q => q.name === 'facade' ? clamp(q.t * 1.3 + .14) : q.name === 'building' ? clamp(q.t * 1.45 + .1) : q.name === 'atelier' ? clamp(q.t * 1.55 - .12) : clamp(q.t * 1.5 + .05);
    const f = n => FOG[n] ? FOG[n].map(v => n === 'tunnel' ? v : v * kk) : [90, 99];
    // Quatre pôles : chaque objet suit sa colonne, et accélère sous le curseur
    let cells = null;
    if (A.name === 'poles' || B.name === 'poles') {
      cells = new Float32Array(16);
      spots.forEach((el, c) => { const r = el.getBoundingClientRect(), hot = el.parentNode.matches(':hover,:focus-visible'); spin[c].v += ((hot ? 2.1 : .5) - spin[c].v) * Math.min(1, dt * 4); if (!calm) spin[c].a += dt * spin[c].v; cells.set([(r.left + r.width / 2 - W / 2) * unit, (H / 2 - r.top - r.height / 2) * unit, Math.min(r.width * .435, r.height * .46) * unit, spin[c].a + ptr.x * .5], c * 4); });
    }
    world.resize(dpr);
    world.render({
      a: A.name, b: B.name, mix, time: calmT, animA: anim(A), animB: anim(B), ta: tf(i), tb: tf(j), flatA: i === 0 ? 1 : 0, flatB: 0,
      eye: L(ca.eye, cb.eye), look: L(ca.look, cb.look), shift: L(shA, shB), clear, band, lens, wave, cells, grain: (big ? 1 : 1.3 * Math.max(1, kk * .5)) * lerp(grainOf(i), grainOf(j), e) * Math.sqrt(world.n / world.draw),
      fogA: A.color, fogB: B.color, fog: [...f(A.name), ...f(B.name)],
    });

    // Étiquettes accrochées aux points 3D (villes, immeuble)
    const seenAt = name => { const k = secs.findIndex(q => q.name === name); return i === k ? 1 - smooth(.05, .3, mix) : j === k ? smooth(.7, .95, mix) : 0; }, vis = { europe: seenAt('europe'), building: seenAt('building'), facade: seenAt('facade'), atelier: seenAt('atelier') };
    pins.forEach(p => {
      const city = p.dataset.city, show = vis[city ? 'europe' : p.dataset.in]; p.style.opacity = show; if (!show) return;
      const [x, y] = world.project(city ? geo(...CITY[city]) : p.dataset.in === 'atelier' ? stationAt(+p.dataset.at, anim(secs.find(q => q.name === 'atelier'))) : p.dataset.at.split(',').map(Number)), left = city ? city !== 'lyon' : p.dataset.side === 'l', mid = p.dataset.side === 'c';
      p.style.transform = `translate(${mid ? x - p.offsetWidth / 2 : left ? x - p.offsetWidth - 22 : x + 24}px,${Math.min(y - p.offsetHeight / (mid ? 1 : 2), H - p.offsetHeight - 12)}px)`;
    });

    // Machine modeste : d'abord moins de pixels, puis un peu moins de points, grossis pour garder la même densité
    if (!force && ++frames > 40) { slow = slow * .95 + dt * .05; if (slow > .03 && frames % 60 === 0) { if (dpr > 1) dpr = Math.max(1, dpr * .8); else if (world.draw === world.n) world.draw = Math.floor(world.n * .72); slow = .016; } }
    return s;
  }

  const loop = now => { if (!running) return; const s = frame(now); if (calm && s) { running = false; return; } requestAnimationFrame(loop); };
  const wake = () => { if (!running && !window.__still) { running = true; last = performance.now(); requestAnimationFrame(loop); } };

  /* ---------- Démarrage ---------- */
  setName(0); fitName(); measure(); document.fonts?.ready.then(() => { fitName(); measure(); wake(); }); markChapter();
  try {
    if (typeof World === 'undefined' || typeof SCAN === 'undefined') throw new Error('données absentes');
    world = new World(canvas, window.__points || (wide() ? 74000 : Math.floor(SCAN.n * .7)));
    world.pair('portrait', 'team'); if (!calm && scrollY < 40) pulse = 0;
    // Les autres formes se préparent pendant les temps morts
    const todo = [...new Set(secs.map(q => q.name))].filter(n => !world.buf[n]), idle = window.requestIdleCallback || (f => setTimeout(f, 60));
    const next = () => { const n = todo.shift(); if (n) { world.shape(n); idle(next); } }; if (!window.__still) idle(next);
  } catch (err) { console.warn('Scène 3D désactivée :', err.message); world = null; canvas.hidden = true; pins.forEach(p => p.hidden = true); }
  window.__draw = () => { G = read().g; secs.forEach((q, i) => q.t = read().ts[i]); return frame(performance.now(), true); };
  window.__state = { ptr, get world() { return world; } };

  addEventListener('scroll', () => { markChapter(); wake(); }, { passive: true });
  addEventListener('resize', () => { setName(ptr.tx); fitName(); measure(); wake(); });
  addEventListener('pointermove', ev => { ptr.tx = ev.clientX / innerWidth * 2 - 1; ptr.ty = ev.clientY / innerHeight * 2 - 1; if (ev.pointerType === 'mouse') { ptr.cx = ev.clientX; ptr.cy = ev.clientY; ptr.on = true; } if (scrollY < innerHeight * 1.2) setName(ptr.tx); wake(); }, { passive: true });
  document.addEventListener('pointerleave', () => ptr.on = false);
  document.addEventListener('visibilitychange', () => { if (document.hidden) running = false; else wake(); });
  wake();

  /* ---------- Chez ETIC : trois visuels ---------- */
  {
    const NEW = { 4: ['Qualification', '#1C3DE3', '#fff'], 5: ['Du besoin à l’offre', '#FFC400', '#1D1A10'], 6: ['Atelier pitch', '#FF6236', '#1C0F0A'], 10: ['Fidélisation', '#14183A', '#fff'] };
    $('#stair').innerHTML = Array.from({ length: 10 }, (_, i) => { const n = NEW[i + 1]; return `<i style="--h:${46 + i * 6};--i:${i}${n ? `;--c:${n[1]};--k:${n[2]}` : ''}">${n ? `<span>${n[0]}</span>` : ''}</i>`; }).join('');
    const D = [['Contexte', '#14183A', '#fff'], ['Objectifs', '#1C3DE3', '#fff'], ['Phases', '#CDC6F7', '#14183A'], ['Livrables', '#FFC400', '#1D1A10'], ['Échéancier', '#FF6236', '#1C0F0A'], ['Références', '#00545F', '#fff']], L = [92, 74, 86, 58];
    $('#deck').innerHTML = D.map(([t, c, k], i) => `<i style="--c:${c};--k:${k};--i:${i}"><b>${t}</b>${L.map((w, j) => `<u style="--w:${(w + i * 13) % 45 + 50}%;--j:${j}"></u>`).join('')}</i>`).join('');
    const acts = $$('.act'), heads = acts.map(a => a.querySelector('h3'));
    if (!calm) {
      const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.remove('pre'); io.unobserve(e.target); } }), { threshold: .35 });
      acts.forEach(a => { if (a.getBoundingClientRect().top > innerHeight) { a.classList.add('pre'); io.observe(a); } });
      const widen = () => { if (innerWidth < 1000) return; heads.forEach(h => { const t = clamp((innerHeight - h.getBoundingClientRect().top) / (innerHeight * .75)); h.style.setProperty('--s', (h.textContent.length > 8 ? 60 + t * 38 : 60 + t * 80).toFixed(1) + '%'); }); };
      addEventListener('scroll', widen, { passive: true }); widen();
    }
  }

  /* ---------- Planning ---------- */
  {
    const T0 = 2024 * 12 + 6, T1 = 2027 * 12 + 12, pc = (y, m) => ((y * 12 + m - 1) - T0) / (T1 - T0) * 100;
    const R = [
      ['Cycle préparatoire', "INSA Lyon. GPA de 4,0 sur 4 sur les deux années.", [2024, 9], [2026, 7], '#CDC6F7'],
      ['Stage en maintenance aéronautique', "Sabena Technics, Perpignan. Visite lourde d'un Airbus A330, procédures certifiées.", [2025, 7], [2025, 8], '#9CD0F7'],
      ["Chargé d'affaires", 'ETIC INSA Technologies. Prospection, cadrage, négociation, suivi de projets.', [2025, 10], [2026, 4], '#FFC400'],
      ['Responsable commercial et administrateur', "ETIC INSA Technologies. Un pôle de 30 chargés d'affaires, des grands comptes menés de front.", [2026, 4], [2027, 4], '#FF6236'],
      ['Génie industriel', 'INSA Lyon, département obtenu en premier vœu.', [2026, 9], null, '#1C3DE3'],
      ['Business game européen', 'Dublin, avec Google. La France, en équipe de quatre.', [2027, 2.5], 0, '#00492F'],
      ['Co-dirigeant, directeur des partenariats', 'ETIC INSA Technologies.', [2027, 4], null, '#14183A'],
    ];
    const g = $('#gantt'), now = new Date(), np = pc(now.getFullYear(), now.getMonth() + 1 + now.getDate() / 31);
    g.innerHTML = `<div class="months">${[2025, 2026, 2027].map(y => `<b style="left:${pc(y, 1)}%">${y}</b>`).join('')}</div>` + R.map(([t, p, a, b, c]) => { const A = pc(...a), B = b ? pc(...b) - A : 100 - A; return `<div class="row"><div><h3>${fr(t)}</h3><p>${fr(p)}</p></div><div class="trk"><i class="${b === 0 ? 'd' : b ? '' : 'open'}" style="--a:${A};--b:${B};--c:${c}"></i></div></div>`; }).join('')
      + `<div class="cur"><span></span></div>` + (np > 0 && np < 100 ? `<div class="now" style="left:calc(var(--l) + (100% - var(--l))*${np / 100})"><span>Aujourd’hui</span></div>` : '');
    const cur = g.querySelector('.cur'), M = ['janv.', 'févr.', 'mars', 'avril', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
    g.addEventListener('pointermove', e => { const r = g.querySelector('.months').getBoundingClientRect(), x = (e.clientX - r.left) / r.width; if (x < 0 || x > 1) { cur.style.opacity = 0; return; } const m = Math.floor(T0 + x * (T1 - T0)); cur.style.opacity = 1; cur.style.left = r.left - g.getBoundingClientRect().left + x * r.width + 'px'; cur.firstChild.textContent = `${M[m % 12]} ${Math.floor(m / 12)}`; });
    g.addEventListener('pointerleave', () => cur.style.opacity = 0);
    if (!calm && g.getBoundingClientRect().top > innerHeight) { g.classList.add('pre'); const io = new IntersectionObserver(es => { if (es.some(x => x.isIntersecting)) { g.classList.remove('pre'); io.disconnect(); } }, { rootMargin: '0px 0px -25% 0px' }); io.observe(g); }
  }

  /* ---------- Copier l'adresse ---------- */
  $('#copy').addEventListener('click', async e => {
    const b = e.currentTarget; try { await navigator.clipboard.writeText('enzo.grivot@etic-insa.com'); b.textContent = 'Adresse copiée'; } catch { b.textContent = 'Sélectionnez l’adresse ci-dessus'; }
    setTimeout(() => b.textContent = 'Copier l’adresse', 2400);
  });
}
