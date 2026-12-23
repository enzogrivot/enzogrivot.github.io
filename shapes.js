// Les formes du nuage de points. Chaque forme remplit le même nombre de points,
// pour que n'importe quelle scène puisse se transformer en la suivante.
//
// Par point : position (p), mouvement (m, 4 valeurs), couleur + taille + phase.
//   m.w = 0  le point glisse de p vers p+m quand on fait défiler (décalé par la phase)
//   m.w > 0  le point boucle de p vers p+m à la vitesse m.w
//   m.w < 0  le point oscille autour de p
//   m.w = -100  le point appartient à l'objet n° m.x, qui tourne sur lui-même
//   phase < 0 (avec m.w = 0)  le point s'allume quand le défilement atteint -phase

const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mixc = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

function randomizer(seed) {
  return () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 11 flottants par point : p(3) m(4) rgb(3 en 0..1 tassés) taille phase -> voir STRIDE
const STRIDE = 12;
class Cloud {
  constructor(n, seed) { this.n = n; this.d = new Float32Array(n * STRIDE); this.i = 0; this.r = randomizer(seed); }
  put(x, y, z, c, size, mx = 0, my = 0, mz = 0, mw = 0, phase = 0) {
    const k = this.i * STRIDE, d = this.d;
    d[k] = x; d[k + 1] = y; d[k + 2] = z; d[k + 3] = mx; d[k + 4] = my; d[k + 5] = mz; d[k + 6] = mw;
    d[k + 7] = c[0] / 255; d[k + 8] = c[1] / 255; d[k + 9] = c[2] / 255; d[k + 10] = size; d[k + 11] = phase;
    this.i++;
  }
  // parts = [[poids, fonction], …] : tirage au sort pondéré, donc l'ordre est déjà mélangé
  fill(parts) {
    const sum = parts.reduce((s, p) => s + p[0], 0), cum = []; let a = 0;
    for (const p of parts) cum.push(a += p[0] / sum);
    while (this.i < this.n) {
      const u = this.r(); let lo = 0, hi = cum.length - 1;
      while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] < u) lo = m + 1; else hi = m; }
      parts[lo][1]();
    }
    return this.d;
  }
}

// Suite quasi aléatoire : couvre une surface sans trous ni paquets, quel que soit le nombre de points
const even = r => { let i = Math.floor(r() * 9999); return () => { i++; return [(i * .7548776662466927) % 1, (i * .5698402909980532) % 1]; }; };

const LIGHT = (() => { const v = [-.45, .75, .55], l = Math.hypot(...v); return v.map(x => x / l); })();
const lit = (n, dark, light) => mixc(dark, light, clamp(.22 + .85 * Math.max(0, n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2])));

// Boîte orientée dans le plan xy (angle a), éclairée ; q règle la part de points sur les arêtes
function box(C, o) {
  const { x, y, z, w, h, d, a = 0, dark, light, size = .016, edge = .3, edgeColor = dark, m = [0, 0, 0, 0], ph = 0 } = o;
  const ca = Math.cos(a), sa = Math.sin(a), A = [h * d, h * d, w * d, w * d, w * h, w * h].map((v, i) => v * (o.faces ? o.faces[i] : 1)), T = A.reduce((s, v) => s + v, 0), r = C.r, E = A.map(() => even(r));
  return () => {
    let u = r() * T, f = 0; while (u > A[f] && f < 5) u -= A[f++];
    const g = E[f](), ax = f >> 1, s = f & 1 ? 1 : -1, n = [0, 0, 0], D = [w, h, d], p = [0, 0, 0];
    p[(ax + 1) % 3] = (g[0] - .5) * D[(ax + 1) % 3]; p[(ax + 2) % 3] = (g[1] - .5) * D[(ax + 2) % 3];
    p[ax] = s * [w, h, d][ax] / 2; n[ax] = s;
    if (o.keep && !o.keep(p[0], p[1])) { C.put(0, -40, 0, dark, 0); return; }
    const e = r() < edge;
    if (e) { const b = (ax + 1 + (r() < .5 ? 0 : 1)) % 3; p[b] = (r() < .5 ? -.5 : .5) * [w, h, d][b]; }
    const N = [n[0] * ca - n[1] * sa, n[0] * sa + n[1] * ca, n[2]];
    C.put(x + p[0] * ca - p[1] * sa, y + p[0] * sa + p[1] * ca, z + p[2], e ? edgeColor : lit(N, dark, light), size, m[0], m[1], m[2], m[3], ph);
  };
}
// Cylindre d'axe quelconque de A vers B
function tube(C, A, B, rad, dark, light, o = {}) {
  const { size = .016, m = [0, 0, 0, 0], ph = 0, rad2 = rad, caps = .16 } = o, r = C.r;
  const v = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], L = Math.hypot(...v), t = v.map(q => q / L);
  const up = Math.abs(t[1]) < .9 ? [0, 1, 0] : [1, 0, 0];
  let e1 = [t[1] * up[2] - t[2] * up[1], t[2] * up[0] - t[0] * up[2], t[0] * up[1] - t[1] * up[0]]; const l1 = Math.hypot(...e1); e1 = e1.map(q => q / l1);
  const e2 = [t[1] * e1[2] - t[2] * e1[1], t[2] * e1[0] - t[0] * e1[2], t[0] * e1[1] - t[1] * e1[0]], E = even(r);
  return () => {
    const g = E(), th = g[0] * 6.2832, c = Math.cos(th), s = Math.sin(th); let k = g[1], R = lerp(rad, rad2, k), n = [0, 1, 2].map(i => e1[i] * c + e2[i] * s);
    if (r() < caps) { const q = Math.sqrt(k); k = r() < .5 ? 0 : 1; R = lerp(rad, rad2, k) * q; const nn = t.map(q => k ? q : -q); C.put(...[0, 1, 2].map(i => A[i] + v[i] * k + n[i] * R), lit(nn, dark, light), size, ...m, ph); return; }
    C.put(...[0, 1, 2].map(i => A[i] + v[i] * k + n[i] * R), lit(n, dark, light), size, ...m, ph);
  };
}
function ball(C, x, y, z, R, dark, light, o = {}) {
  const { size = .016, m = [0, 0, 0, 0], ph = 0 } = o, E = even(C.r);
  return () => { const g = E(), u = 2 * g[0] - 1, th = g[1] * 6.2832, q = Math.sqrt(1 - u * u), n = [q * Math.cos(th), u, q * Math.sin(th)]; C.put(x + n[0] * R, y + n[1] * R, z + n[2] * R, lit(n, dark, light), size, ...m, ph); };
}
function line(C, A, B, c, o = {}) {
  const { size = .015, j = .004, m = [0, 0, 0, 0], ph = 0 } = o, r = C.r;
  return () => { const k = r(); C.put(lerp(A[0], B[0], k) + (r() - .5) * j, lerp(A[1], B[1], k) + (r() - .5) * j, lerp(A[2], B[2], k) + (r() - .5) * j, c, size, ...m, ph); };
}

function noise2(seed) {
  const h = (x, y) => { let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + seed * 1013; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
  return (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = smooth(0, 1, x - i), v = smooth(0, 1, y - j); return lerp(lerp(h(i, j), h(i + 1, j), u), lerp(h(i, j + 1), h(i + 1, j + 1), u), v); };
}

const SHAPES = {
  // Le portrait : hauteur 1, centré, relief calculé depuis la photo
  portrait(n) {
    const C = new Cloud(n, 1), raw = atob(SCAN.data), b = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) b[i] = raw.charCodeAt(i);
    const v = new DataView(b.buffer), W = 1 / SCAN.ratio, ink = hex('#14183A'), warm = hex('#5B3A6E'), pin = hex('#1E9E4B');
    for (let i = 0; i < n; i++) {
      const k = (i % SCAN.n) * 8, x = v.getUint16(k, true) / 65535 - .5, y = .5 - v.getUint16(k + 2, true) / 65535;
      C.put(x * W, y, (b[k + 4] / 255 - .62) * .42, b[k + 6] ? pin : mixc(ink, warm, b[k + 7] / 255 * .7), SCAN.size * b[k + 5] / 100);
    }
    return C.d;
  },

  // 30 chargés d'affaires autour d'un centre
  team(n) {
    const C = new Cloud(n, 2), parts = [], pal = ['#CDC6F7', '#FFC400', '#7FD8D0', '#FF6B3D', '#7C93FF', '#9CD0F7', '#FFB3C7'].map(hex), ink = hex('#2A2F63');
    for (let i = 0; i < 30; i++) {
      const y = 1 - (i + .5) / 15, q = Math.sqrt(1 - y * y), a = i * 2.39996, R = 1.42, c = [q * Math.cos(a) * R, y * R, q * Math.sin(a) * R], col = pal[i % 7];
      parts.push([1, ball(C, ...c, .185, mixc(ink, col, .35), col, { size: .02 })]);
      parts.push([.13, line(C, [0, 0, 0], c, hex('#5C64B0'), { size: .009 })]);
    }
    parts.push([5, ball(C, 0, 0, 0, .44, hex('#B8860B'), hex('#FFE9A8'), { size: .021 })]);
    return C.fill(parts);
  },

  // Tunnel ferroviaire, portiques RFID et opérateurs qui les franchissent
  tunnel(n) {
    const C = new Cloud(n, 3), r = C.r, ink = hex('#1D1A10'), mid = hex('#5E4A05'), white = hex('#FFFFFF'), red = hex('#E8330F'), parts = [], R = 1.55, fy = -1.05;
    const z0 = 1.3, z1 = -15, rib = .46;
    parts.push([13, () => { // anneaux de voussoirs
      const z = z1 + Math.round(r() * (z0 - z1) / rib) * rib + (r() - .5) * .07, a = lerp(-.42, Math.PI + .42, r()), q = R - (r() < .4 ? .07 : 0);
      C.put(Math.cos(a) * q, Math.sin(a) * q, z, ink, .024);
    }]);
    parts.push([2.6, () => { const a = lerp(-.42, Math.PI + .42, r()), q = R + r() * .2; C.put(Math.cos(a) * q, Math.sin(a) * q, z0 + (r() - .5) * .1, ink, .026); }]);
    parts.push([5, () => { const z = lerp(z1, z0, r()), a = lerp(-.42, Math.PI + .42, Math.round(r() * 11) / 11); C.put(Math.cos(a) * R, Math.sin(a) * R, z, mid, .015); }]);
    parts.push([4, () => { const z = lerp(z1, z0, r()), a = lerp(-.42, Math.PI + .42, r()); C.put(Math.cos(a) * R, Math.sin(a) * R, z, mid, .012); }]);
    for (const s of [-1, 1]) {
      parts.push([2.2, () => C.put(s * .4 + (r() - .5) * .05, fy + .05, lerp(z1, z0, r()), ink, .022)]);
      parts.push([1, () => C.put(s * 1.28 + (r() - .5) * .02, .1 + (r() - .5) * .02, lerp(z1, z0, r()), white, .02)]);
    }
    parts.push([3, () => C.put((r() - .5) * 1.25, fy + (r() - .5) * .02, z1 + Math.round(r() * 60) / 60 * (z0 - z1) + (r() - .5) * .09, mid, .016)]);
    for (const z of [-.9, -4.2, -7.8]) {
      parts.push([1.6, box(C, { x: -.92, y: -.25, z, w: .1, h: 1.6, d: .1, dark: hex('#B9B4A4'), light: white, edge: .2, edgeColor: ink, size: .02 })]);
      parts.push([1.6, box(C, { x: .92, y: -.25, z, w: .1, h: 1.6, d: .1, dark: hex('#B9B4A4'), light: white, edge: .2, edgeColor: ink, size: .02 })]);
      parts.push([1.8, box(C, { x: 0, y: .6, z, w: 1.94, h: .12, d: .1, dark: hex('#B9B4A4'), light: white, edge: .2, edgeColor: ink, size: .02 })]);
      for (const ph of [0, .33, .66]) parts.push([.55, () => { const a = Math.PI + r() * Math.PI, c = Math.cos(a), s = Math.sin(a); C.put(c * .08, .5 + s * .08, z, red, .016, c * .95, s * .95, 0, .32, ph); }]);
    }
    for (let i = 0; i < 8; i++) { // les opérateurs
      const x = [-.62, .1, .62, -.2, .5, -.55, .2, -.05][i], z = [-.2, -1.7, -2.6, -3.6, -5, -6, -7.4, -9][i], ph = i * .137 % 1, m = [0, 0, -3, .04], o = { size: .017, m, ph };
      parts.push([1.1, tube(C, [x, fy + .42, z], [x, fy + .82, z], .115, hex('#9E1F05'), red, { ...o, rad2: .135 })]);
      parts.push([.25, tube(C, [x, fy + .6, z], [x, fy + .65, z], .137, white, white, o)]);
      for (const s of [-1, 1]) parts.push([.35, tube(C, [x + s * .06, fy + .04, z + s * .07], [x + s * .05, fy + .42, z], .05, ink, mid, o)]);
      parts.push([.5, ball(C, x, fy + .95, z, .1, hex('#C9C4B0'), white, o)]);
    }
    return C.fill(parts);
  },

  // Le Rhône : courbes de niveau, courant, prélèvements de sédiments
  river(n) {
    const C = new Cloud(n, 4), r = C.r, N = noise2(7), pale = hex('#D9F5EE'), low = hex('#3E9A9C'), aqua = hex('#5EE6E0'), gold = hex('#FFCB45'), parts = [];
    const zc = x => .5 * Math.sin(x * 1.25 + .4), h = (x, z) => { const d = Math.abs(z - zc(x)); return -.62 * Math.exp(-((d / .5) ** 2)) + .5 * smooth(.45, 1.7, d) * (.55 + .9 * N(x * 1.3 + 5, z * 1.3 + 5)) + .07 * N(x * 4, z * 4); };
    const step = .082, inside = () => { const a = r() * 6.2832, q = 1.95 * Math.sqrt(r()); return [Math.cos(a) * q, Math.sin(a) * q * .92]; };
    parts.push([7, () => {
      let [x, z] = inside();
      const L = Math.round(h(x, z) / step) * step;
      for (let k = 0; k < 4; k++) { const e = .004, f = h(x, z) - L, gx = (h(x + e, z) - h(x - e, z)) / (2 * e), gz = (h(x, z + e) - h(x, z - e)) / (2 * e), g = gx * gx + gz * gz + .02; x -= f * gx / g * .9; z -= f * gz / g * .9; }
      const y = h(x, z); C.put(x, y, z, mixc(low, pale, smooth(-.6, .35, y)), Math.abs(Math.round(L / step) % 4) === 0 ? .019 : .0125);
    }]);
    parts.push([1.6, () => { const [x, z] = inside(); C.put(x, h(x, z), z, low, .009); }]);
    parts.push([3.2, () => { const x = lerp(-1.85, 1.6, r()), z = zc(x) + (r() + r() - 1) * .42, L = .34, s = zc(x + L) - zc(x); C.put(x, -.14, z, aqua, .014, L, 0, s, .22, r()); }]);
    for (let i = 0; i < 24; i++) {
      const x = lerp(-1.6, 1.6, (i + .5) / 24), z = zc(x) + Math.sin(i * 2.7) * .26, y = h(x, z), H = .52 + .2 * Math.sin(i * 1.7), ph = i / 24;
      const m = [0, H + .3, 0, 0];
      parts.push([.12, line(C, [x, y - H - .3, z], [x, y - .3, z], gold, { size: .014, m, ph })]);
      parts.push([.15, ball(C, x, y - .3, z, .042, hex('#C98A00'), hex('#FFF0BF'), { size: .014, m, ph })]);
    }
    return C.fill(parts);
  },

  // Bras robotisé et préhenseur à deux mors
  gripper(n) {
    const C = new Cloud(n, 5), parts = [], navy = hex('#14183A'), blue = hex('#4C56A8'), w0 = hex('#B8A79F'), w1 = hex('#FFFFFF'), s0 = hex('#8E8172'), s1 = hex('#FFF1D8');
    const o = { size: .018 };
    parts.push([3, tube(C, [1.25, -1.35, 0], [1.25, -.95, 0], .42, navy, blue, o)]);
    parts.push([2, tube(C, [1.25, -.95, 0], [1.25, -.55, 0], .3, w0, w1, o)]);
    parts.push([1.6, tube(C, [1.25, -.5, -.34], [1.25, -.5, .34], .27, navy, blue, o)]);
    parts.push([4, tube(C, [1.25, -.5, 0], [.86, .92, 0], .2, w0, w1, { ...o, rad2: .16 })]);
    parts.push([1.4, tube(C, [.86, .95, -.27], [.86, .95, .27], .22, navy, blue, o)]);
    parts.push([3.4, tube(C, [.86, .95, 0], [-.42, 1.12, 0], .16, w0, w1, { ...o, rad2: .12 })]);
    parts.push([1.1, tube(C, [-.42, 1.12, -.2], [-.42, 1.12, .2], .165, navy, blue, o)]);
    parts.push([.9, tube(C, [-.42, 1.1, 0], [-.42, .72, 0], .1, w0, w1, o)]);
    parts.push([1.6, box(C, { x: -.42, y: .66, z: 0, w: 1.3, h: .13, d: .34, dark: navy, light: blue, edgeColor: w1, edge: .12, size: .018 })]);
    for (const s of [-1, 1]) { // les mors se referment au défilement
      const m = [-s * .24, 0, 0, 0], x = -.42 + s * .72;
      parts.push([1.7, box(C, { x, y: .24, z: 0, w: .09, h: .78, d: .44, dark: navy, light: blue, edgeColor: w1, edge: .14, m, size: .018 })]);
      parts.push([.6, box(C, { x: x - s * .09, y: -.08, z: 0, w: .09, h: .16, d: .5, dark: hex('#C79300'), light: hex('#FFE27A'), m, size: .018 })]);
    }
    parts.push([3.4, box(C, { x: -.42, y: -.06, z: 0, w: .84, h: .2, d: .8, dark: s0, light: s1, edge: .25, edgeColor: hex('#5B4E40'), size: .017 })]);
    for (let i = 0; i < 2; i++) parts.push([2.4, box(C, { x: -.42 + (i ? .05 : -.04), y: -.62 - i * .22, z: 0, w: .84, h: .19, d: .8, dark: s0, light: s1, edge: .25, edgeColor: hex('#5B4E40'), size: .016 })]);
    parts.push([1.8, box(C, { x: -.42, y: -1.02, z: 0, w: 1.3, h: .1, d: 1, dark: navy, light: blue, edgeColor: w1, edge: .2 })]);
    for (const x of [-.95, .11]) for (const z of [-.4, .4]) parts.push([.3, tube(C, [x, -1.35, z], [x, -1.06, z], .05, navy, blue, o)]);
    parts.push([1.4, () => { const a = C.r() * 6.2832, q = lerp(.2, 2.1, Math.sqrt(C.r())); C.put(Math.cos(a) * q + .3, -1.36, Math.sin(a) * q * .7, hex('#B53410'), .012); }]);
    return C.fill(parts);
  },

  // Immeuble en coupe : le courant monte et les pièces s'allument étage par étage
  building(n) {
    const C = new Cloud(n, 6), r = C.r, parts = [], W = hex('#FFFFFF'), pale = hex('#B9C6FF'), mid = hex('#5E78F5'), deep = hex('#0C1C80'), night = hex('#122BA8'), Y = hex('#FFD21F'), warm = hex('#FFF4BE');
    const X = 1.12, Z = .52, H = .46, F = 6, y0 = -1.45, wall = -Z, cols = [[-X, -.62], [-.62, -.13], [.13, .62], [.62, X]];
    const plane = (w, fn, col, size, ph = 0) => { const E = even(r); parts.push([w, () => { const p = fn(...E()); C.put(p[0], p[1], p[2], typeof col === 'function' ? col(p) : col, size, 0, 0, 0, 0, ph); }]); };
    for (let f = 0; f <= F; f++) { // dalles
      const y = y0 + f * H;
      parts.push([1.5, box(C, { x: 0, y, z: 0, w: X * 2 + .06, h: .045, d: Z * 2, dark: deep, light: mid, edge: 0, size: .024 })]);
      parts.push([1.7, line(C, [-X - .03, y, Z], [X + .03, y, Z], W, { size: .02, j: .03 })]); for (const s of [-1, 1]) parts.push([.7, line(C, [s * (X + .03), y, -Z], [s * (X + .03), y, Z], W, { size: .018, j: .026 })]);
    }
    for (let f = 0; f < F; f++) {
      const y = y0 + f * H + .02, top = y + H - .04, on = q => -(.04 + f * .145 + q * .035);
      plane(.5, (u, v) => [lerp(-.13, .13, u), lerp(y, top, v), wall], deep, .02); // gaine technique
      cols.forEach(([a, b], i) => {
        const cx = (a + b) / 2, q = Math.abs(i - 1.5) - .5, ph = on(q + .4), ly = top - .05;
        plane(1.5, (u, v) => [lerp(a, b, u), lerp(y, top, v), wall], night, .027);
        const glow = p => mixc(warm, Y, clamp(Math.hypot((p[0] - cx) * 1.5, p[1] - ly) * 2.1));
        plane(3.6, (u, v) => [lerp(a + .015, b - .015, u), lerp(y + .01, top - .01, v), wall + .02], glow, .029, ph);
        plane(1.5, (u, v) => [lerp(a + .02, b - .02, u), y + .012, lerp(wall, Z, v)], p => mixc(Y, hex('#D99500'), clamp((p[2] + Z) * .9)), .028, ph);
        parts.push([.3, box(C, { x: cx, y: ly + .03, z: -.05, w: .2, h: .022, d: .16, dark: pale, light: W, size: .013 })]);
        parts.push([.3, box(C, { x: cx, y: ly + .014, z: -.05, w: .19, h: .012, d: .15, dark: W, light: W, size: .018, ph })]);
        if (f && (f * 3 + i) % 4 !== 1) { // bureau, écran, parfois quelqu'un
          const dx = cx + (i % 2 ? .06 : -.06);
          parts.push([.5, box(C, { x: dx, y: y + .13, z: -.05, w: .28, h: .026, d: .2, dark: deep, light: deep, edge: 0, size: .017 })]);
          for (const s of [-1, 1]) parts.push([.09, line(C, [dx + s * .12, y, -.02], [dx + s * .12, y + .13, -.02], deep, { size: .017 })]);
          parts.push([.24, box(C, { x: dx, y: y + .2, z: -.08, w: .15, h: .1, d: .015, dark: deep, light: deep, size: .016 })]);
          if ((f + i) % 2) { const px = dx + (i % 2 ? -.2 : .2); parts.push([.36, tube(C, [px, y + .02, .08], [px, y + .2, .08], .034, deep, night, { size: .016, rad2: .048 })]); parts.push([.18, ball(C, px, y + .255, .08, .04, deep, night, { size: .015 })]); }
        }
      });
      for (const x of [-.62, -.13, .13, .62]) plane(.42, (u, v) => [x, lerp(y, top, v), lerp(wall, .3, u)], mid, .013);
      for (const s of [-1, 1]) { // pignons vitrés
        plane(1.15, (u, v) => [s * X, lerp(y, top, v), lerp(-Z, Z, u)], p => mixc(mid, pale, .2 + .3 * (p[1] - y0) / 2.8), .027);
        for (const z of [-.27, .22]) { plane(.45, (u, v) => [s * (X + .012), lerp(y + .09, top - .07, v), z + (u - .5) * .3], deep, .024); plane(.75, (u, v) => [s * (X + .025), lerp(y + .09, top - .07, v), z + (u - .5) * .3], Y, .026, on(1.6)); }
      }
      if (f) parts.push([.55, box(C, { x: 0, y: y + .19, z: -.3, w: .18, h: .27, d: .1, dark: W, light: W, edge: 0, size: .019 })]); // tableau d'étage
      for (const s of [-1, 1]) { parts.push([.2, line(C, [0, top - .03, -.05], [s * .87, top - .03, -.05], Y, { size: .013 })]); parts.push([.1, () => C.put(0, top - .03, -.02, W, .024, s * .87, 0, 0, .35, r() * .12 + (f % 3) / 3)]); }
    }
    parts.push([1.5, tube(C, [0, y0, -.2], [0, y0 + F * H, -.2], .036, hex('#E0A400'), Y, { size: .02 })]); // colonne montante
    for (const ph of [0, .25, .5, .75]) parts.push([.22, () => C.put((r() - .5) * .05, y0 + r() * .14, -.17, W, .027, 0, F * H, 0, .22, ph)]);
    parts.push([2.2, box(C, { x: 0, y: y0 + .22, z: .16, w: .44, h: .36, d: .2, dark: pale, light: W, edge: 0, size: .022 })]); // tableau général
    for (let k = 0; k < 8; k++) parts.push([.11, box(C, { x: -.15 + (k % 4) * .1, y: y0 + (k < 4 ? .3 : .16), z: .28, w: .06, h: .075, d: .02, dark: deep, light: deep, edge: 0, size: .015 })]);
    parts.push([.5, line(C, [-2.1, y0 + .03, .4], [-.25, y0 + .03, .16], Y, { size: .017 })]);
    for (const ph of [0, .33, .66]) parts.push([.12, () => { const k = r() * .05; C.put(-2.1 + k * 1.85, y0 + .05, .42 - k * .24, W, .027, 1.85, 0, -.24, .3, ph); }]);
    for (const [x, w] of [[-.55, .42], [.5, .5]]) parts.push([.7, box(C, { x, y: y0 + F * H + .11, z: -.1, w, h: .17, d: .4, dark: mid, light: W, edge: .25, edgeColor: W, size: .015 })]);
    parts.push([.12, line(C, [.95, y0 + F * H, -.3], [.95, y0 + F * H + .42, -.3], W, { size: .014 })]);
    parts.push([1.5, () => { const a = r() * 6.2832, q = lerp(1, 2.5, Math.sqrt(r())); C.put(Math.cos(a) * q, y0 - .03, Math.sin(a) * q * .6, mid, .012); }]);
    return C.fill(parts);
  },

  // Les quatre pôles : un objet par colonne, chacun tourne sur lui-même
  poles(n) {
    const C = new Cloud(n, 12), parts = [], m = i => [i, 0, 0, -100], W = hex('#FFFFFF'), ink = hex('#14183A');
    { // Digital : fenêtre de navigateur et téléphone
      const o = { m: m(0), size: .019 }, d = hex('#8FA2FF');
      parts.push([5, box(C, { x: -.12, y: .1, z: -.12, w: 1.6, h: 1.12, d: .1, dark: d, light: W, edge: .12, edgeColor: W, ...o })]);
      parts.push([1.9, box(C, { x: -.12, y: .57, z: -.065, w: 1.6, h: .18, d: .03, dark: ink, light: hex('#3A4390'), edge: 0, ...o })]);
      ['#FF6236', '#FFC400', '#7FE0A8'].forEach((c, i) => parts.push([.1, ball(C, -.8 + i * .12, .57, -.04, .035, hex(c), hex(c), { ...o, size: .014 })]));
      parts.push([1, box(C, { x: -.5, y: .2, z: -.055, w: .62, h: .42, d: .03, dark: hex('#FF6236'), light: hex('#FF8F6E'), edge: 0, ...o })]);
      [[.28, .34, .62], [.28, .2, .62], [.2, .06, .46], [-.36, -.16, .9], [-.46, -.3, .7]].forEach(([x, y, w]) => parts.push([.4, box(C, { x, y, z: -.055, w, h: .06, d: .03, dark: d, light: hex('#6F86F7'), edge: 0, ...o })]));
      parts.push([2, box(C, { x: .62, y: -.24, z: .28, w: .5, h: .96, d: .09, dark: ink, light: hex('#2F3784'), edge: .22, edgeColor: W, ...o })]);
      parts.push([1.2, box(C, { x: .62, y: -.24, z: .335, w: .42, h: .8, d: .02, dark: hex('#FFC400'), light: hex('#FFDD6B'), edge: 0, ...o })]);
      [.02, -.14, -.3].forEach(y => parts.push([.16, box(C, { x: .62, y, z: .355, w: .3, h: .09, d: .02, dark: ink, light: ink, edge: 0, ...o, size: .016 })]));
    }
    { // Data et IA : réseau de neurones
      const o = { m: m(1), size: .018 }, L = [[-.86, 4], [-.05, 6], [.8, 3]], P = L.map(([x, k], l) => Array.from({ length: k }, (_, i) => { const a = i / k * 6.2832 + l * .5, q = [.55, .82, .42][l]; return [x, Math.sin(a) * q, Math.cos(a) * q]; }));
      P[0].forEach(a => P[1].forEach(b => parts.push([.13, line(C, a, b, hex('#7A6FD0'), { ...o, size: .011 })]))); P[1].forEach(a => P[2].forEach(b => parts.push([.13, line(C, a, b, hex('#7A6FD0'), { ...o, size: .011 })])));
      P.forEach((q, l) => q.forEach(p => parts.push([1, ball(C, ...p, .16, [ink, hex('#1C3DE3'), hex('#C2300C')][l], [hex('#6F78C9'), hex('#8CA0FF'), hex('#FF9A78')][l], o)])));
    }
    { // Stratégie : une dame d'échecs, tournée au tour
      const pr = [[0, -1], [.5, -1], [.52, -.9], [.42, -.82], [.44, -.74], [.3, -.66], [.2, -.45], [.15, -.1], [.17, .2], [.3, .27], [.3, .34], [.18, .38], [.2, .5], [.34, .82], [.27, .84], [.12, .74], [0, .76]], r = C.r, seg = pr.slice(1).map((b, i) => { const a = pr[i], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy); return { a, dx, dy, l, w: l * (a[0] + b[0]) / 2 }; }), T = seg.reduce((s, q) => s + q.w, 0);
      parts.push([13, () => { let u = r() * T, i = 0; while (u > seg[i].w && i < seg.length - 1) u -= seg[i++].w; const s = seg[i], k = r(), R = s.a[0] + s.dx * k, y = s.a[1] + s.dy * k, t = r() * 6.2832, nx = s.dy / s.l, ny = -s.dx / s.l, sh = lit([Math.cos(t) * nx, ny, Math.sin(t) * nx], hex('#1D1A10'), hex('#8A6B12')); C.put(Math.cos(t) * R, y, Math.sin(t) * R, sh, .021, ...m(2)); }]);
      for (let i = 0; i < 8; i++) { const a = i / 8 * 6.2832; parts.push([.2, ball(C, Math.cos(a) * .33, .88, Math.sin(a) * .33, .055, hex('#1D1A10'), W, { m: m(2), size: .016 })]); }
      parts.push([.45, ball(C, 0, .87, 0, .11, hex('#1D1A10'), W, { m: m(2), size: .017 })]);
    }
    { // Ingénierie : deux engrenages
      const r = C.r, gear = (w, cx, cy, cz, R, teeth, dark, light, rot) => {
        const prof = t => { const k = ((t + rot) / 6.2832 * teeth % 1 + 1) % 1; return R * (k < .5 ? 1 : .8); };
        parts.push([w, () => { const t = r() * 6.2832, side = r(), h = .15, R1 = prof(t); let p, nn;
          if (side < .62) { const q = Math.sqrt(lerp((R * .3) ** 2, R1 * R1, r())), s = r() < .5 ? 1 : -1; p = [Math.cos(t) * q, Math.sin(t) * q, s * h]; nn = [0, 0, s]; const ring = q > R * .46 && q < R * .64 && Math.abs(Math.sin(t * 2.5)) > .35; if (ring) p[2] *= .45; C.put(cx + p[0], cy + p[1], cz + p[2], ring ? dark : lit(nn, dark, light), .025, ...m(3)); return; }
          if (side < .72) { p = [Math.cos(t) * R * .3, Math.sin(t) * R * .3, lerp(-h, h, r())]; nn = [-Math.cos(t), -Math.sin(t), 0]; }
          else { const k = Math.floor(r() * teeth * 2), e = (k * .5 / teeth) * 6.2832 - rot; if (r() < .4) { const q = lerp(R * .8, R, r()); p = [Math.cos(e) * q, Math.sin(e) * q, lerp(-h, h, r())]; nn = [-Math.sin(e), Math.cos(e), 0]; } else { p = [Math.cos(t) * R1, Math.sin(t) * R1, lerp(-h, h, r())]; nn = [Math.cos(t), Math.sin(t), 0]; } }
          C.put(cx + p[0], cy + p[1], cz + p[2], lit(nn, dark, light), .024, ...m(3)); }]);
      };
      gear(9.5, -.3, .16, 0, .82, 12, ink, hex('#8E97E8'), 0); gear(4, .55, -.56, 0, .46, 7, hex('#C9BDB2'), W, .32);
    }
    return C.fill(parts);
  },

  // Chantier : le camion livre, la grue lève, chaque pierre part de la remorque et prend sa place
  facade(n) {
    const C = new Cloud(n, 7), r = C.r, parts = [], R = randomizer(70), ink = hex('#6B4A1C'), W = hex('#FFFFFF'), navy = hex('#14183A'), org = hex('#F2501E'), orgL = hex('#FF9A72');
    const tones = ['#FFF6DF', '#FCE9C2', '#F5DBA4', '#EECB88', '#FFF0D0'].map(hex), y0 = -1.42, x0 = -1.35, x1 = .95, cx = (x0 + x1) / 2, h = .115, rows = 20, H = rows * h, bays = [-.76, 0, .76].map(v => cx + v);
    const FLY = .13, shown = ph => -Math.min(1.04, (ph * (1 - FLY) + FLY) / .86), rowPh = y => clamp((y - y0) / (H + .25));
    // La remorque, et les 18 emplacements où attendent les pierres
    const tx = .42, tz = 1.32, bed = y0 + .27, slot = k => [tx - .36 + (k % 3) * .36, bed + .07 + Math.floor(k / 6) * .122, tz - .1 + (Math.floor(k / 3) % 2) * .2];
    let id = 0;
    const stone = (x, y, z, w, hh, d, ph, o = {}) => {
      const t = o.tone || tones[Math.floor(R() * 5)], s = slot(id++ % 18), faces = o.faces || [.35, .35, .1, .3, 0, 1];
      const area = w * hh * faces[5] + hh * d * (faces[0] + faces[1]) + w * d * (faces[2] + faces[3]);
      parts.push([area * 10, box(C, { x: s[0], y: s[1], z: s[2], w, h: hh, d, a: o.a || 0, dark: mixc(ink, t, .42), light: t, edge: .2, edgeColor: mixc(ink, t, .38), size: .0195, m: [x - s[0], y - s[1], z - s[2], 0], ph, faces, keep: o.keep })]);
    };
    // Ouvertures de la façade principale : trois arcades, puis deux rangs de fenêtres
    const spring = y0 + .46, ri = .24, ro = .35, L1 = [y0 + 1.035, y0 + 1.495], L2 = [y0 + 1.84, y0 + 2.07];
    const inArch = (x, y) => bays.some(b => y < spring ? Math.abs(x - b) < ri : Math.hypot(x - b, y - spring) < ro);
    const half = y => y < spring ? ri : y - h / 2 < spring + ro ? Math.sqrt(Math.max(0, ro * ro - Math.max(0, y - h / 2 - spring) ** 2)) : y > L1[0] && y < L1[1] ? .15 : y > L2[0] && y < L2[1] ? .13 : 0;
    for (let j = 0; j < rows; j++) {
      const y = y0 + (j + .5) * h, g = half(y), cuts = [x0, ...(g > .03 ? bays.flatMap(b => [b - g, b + g]) : []), x1];
      for (let c = 0; c < cuts.length; c += 2) {
        let x = cuts[c]; const end = cuts[c + 1]; let first = j % 2;
        while (x < end - .01) { let w = first ? .15 : .24 + R() * .16; first = 0; if (end - x - w < .11) w = end - x; const mx = x + w / 2; stone(mx, y, -.11, w - .012, h - .012, .22, rowPh(y) + R() * .03, y > spring - h && y < spring + ro + h ? { keep: (px, py) => !inArch(mx + px, y + py) } : {}); x += w; }
      }
    }
    for (const b of bays) { // claveaux des arcs
      for (let i = 0; i < 9; i++) { const a = (i + .5) / 9 * Math.PI, m = (ri + ro) / 2, key = i === 4; stone(b + Math.cos(a) * (m + (key ? .02 : 0)), spring + Math.sin(a) * (m + (key ? .02 : 0)), -.09, ro - ri + (key ? .05 : 0), Math.PI * m / 9 - .008, key ? .32 : .27, rowPh(spring + .1 + Math.sin(a) * ro), { a, tone: key ? W : tones[i % 2 ? 0 : 3], faces: [.3, .3, .2, .2, 0, 1] }); }
      stone(b, L1[0] - .02, -.06, .42, .045, .3, rowPh(L1[0])); stone(b, L1[1] + .035, -.06, .44, .05, .3, rowPh(L1[1] + .05), { tone: W });
      for (const s of [-1, 1]) stone(b + s * .108, L1[1] + .1, -.06, .235, .04, .28, rowPh(L1[1] + .12), { a: -s * .4, tone: W });
      stone(b, L2[0] - .02, -.07, .36, .04, .28, rowPh(L2[0])); stone(b, L2[1] + .03, -.08, .36, .055, .26, rowPh(L2[1] + .05), { tone: W });
    }
    for (const [y, hh, d] of [[y0 + .945, .055, .34], [y0 + 1.735, .055, .34], [y0 + H + .03, .06, .36], [y0 + H + .1, .085, .5]]) for (let i = 0; i < 6; i++) { const w = (x1 - x0 + .1) / 6; stone(x0 - .05 + w * (i + .5), y, -.05, w - .006, hh, d, clamp(rowPh(y) + i * .006), { tone: W, faces: [.2, .2, .3, .8, 0, 1] }); }
    // Pignon en retour
    const zs = [-.55, -1.02], hz = y => (y > y0 + .3 && y < y0 + .72) || (y > L1[0] && y < L1[1]) || (y > L2[0] && y < L2[1]) ? .12 : 0;
    for (let j = 0; j < rows; j++) { const y = y0 + (j + .5) * h, g = hz(y), cuts = [-.225, ...(g ? zs.flatMap(z => [z + g, z - g]) : []), -1.38]; for (let c = 0; c < cuts.length; c += 2) { let z = cuts[c]; const end = cuts[c + 1]; while (z > end + .01) { let l = .24 + R() * .16; if (z - end - l < .11) l = z - end; stone(x1 - .11, y, z - l / 2, .22, h - .012, l - .012, rowPh(y) + R() * .03, { faces: [0, 1, .05, .2, .1, .1] }); z -= l; } } }
    // Vitrages et menuiseries, visibles une fois l'étage monté
    const glassA = hex('#1E4C7C'), glassB = hex('#5C9BD0');
    const pane = (w, fn, ph, inside) => { const E = even(r); parts.push([w, () => { let p; for (let k = 0; k < 6; k++) { p = fn(...E()); if (!inside || inside(p)) break; } C.put(p[0], p[1], p[2], mixc(glassA, glassB, clamp((p[1] - y0) / H * .7 + .25 * Math.sin((p[0] + p[2]) * 9 + p[1] * 7))), .024, 0, 0, 0, 0, shown(ph)); }]); };
    for (const b of bays) {
      pane(1.7, (u, v) => [b + (u - .5) * ri * 2, lerp(y0, spring + ri, v), -.19], rowPh(spring + ro), p => p[1] < spring || Math.hypot(p[0] - b, p[1] - spring) < ri);
      for (const [q, w] of [[L1, .15], [L2, .13]]) { pane((q[1] - q[0]) * w * 14, (u, v) => [b + (u - .5) * w * 2, lerp(q[0], q[1], v), -.17], rowPh(q[1]));
        const o = { size: .015, ph: shown(rowPh(q[1])) }; parts.push([.16, line(C, [b, q[0], -.15], [b, q[1], -.15], W, o)]); parts.push([.1, line(C, [b - w, lerp(q[0], q[1], .62), -.15], [b + w, lerp(q[0], q[1], .62), -.15], W, o)]); }
    }
    for (const z of zs) for (const q of [[y0 + .3, y0 + .72], L1, L2]) pane((q[1] - q[0]) * 1.3, (u, v) => [x1 - .16, lerp(q[0], q[1], v), z + (u - .5) * .24], rowPh(q[1]));
    parts.push([1.6, box(C, { x: cx, y: y0 + H + .16, z: -.72, w: x1 - x0 - .16, h: .06, d: 1.16, dark: hex('#3E5E86'), light: hex('#86A9CF'), edge: 0, size: .022, ph: -1.04 })]);
    // Camion
    const T = { size: .018 };
    parts.push([3.9, box(C, { x: tx - .02, y: bed - .03, z: tz, w: 1.24, h: .06, d: .46, dark: navy, light: hex('#59639E'), edge: .2, edgeColor: W, ...T })]);
    parts.push([4.94, box(C, { x: tx + .83, y: y0 + .33, z: tz, w: .32, h: .46, d: .44, dark: org, light: orgL, edge: .14, edgeColor: W, ...T })]);
    parts.push([1.3, box(C, { x: tx + .9, y: y0 + .42, z: tz, w: .2, h: .17, d: .455, dark: navy, light: hex('#33407F'), edge: 0, ...T })]);
    parts.push([1.3, box(C, { x: tx + .2, y: y0 + .16, z: tz, w: 1.5, h: .07, d: .3, dark: navy, light: navy, edge: 0, ...T })]);
    for (const wx of [-.5, -.28, .3, .84]) for (const s of [-1, 1]) { parts.push([0.936, tube(C, [tx + wx, y0 + .1, tz + s * .17], [tx + wx, y0 + .1, tz + s * .235], .1, navy, hex('#2C335E'), { ...T, caps: .6 })]); parts.push([0.182, tube(C, [tx + wx, y0 + .1, tz + s * .235], [tx + wx, y0 + .1, tz + s * .245], .04, W, W, { size: .013, caps: .8 })]); }
    // Grue
    const mx = 1.42, mz = .3, top = 1.62, G = (a, b, w = 1, size = .016) => parts.push([w * Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) * .62, line(C, a, b, org, { size, j: .008 })]);
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) G([mx + a * .055, y0, mz + b * .055], [mx + a * .055, top + .1, mz + b * .055]);
    for (let k = 0; k < 20; k++) { const y = y0 + k * .152, s = k % 2 ? 1 : -1; G([mx - s * .055, y, mz + .055], [mx + s * .055, y + .152, mz + .055], .8, .012); G([mx + .055, y, mz - s * .055], [mx + .055, y + .152, mz + s * .055], .8, .012); }
    G([mx + .55, top, mz - .04], [-1.35, top, mz - .04]); G([mx + .55, top, mz + .04], [-1.35, top, mz + .04]); G([mx + .1, top + .12, mz], [-1.3, top + .1, mz], .9);
    for (let k = 0; k < 24; k++) { const x = mx - .1 - k * .11, s = k % 2; G([x, top + (s ? .11 : 0), mz], [x - .11, top + (s ? 0 : .11), mz], .8, .012); }
    G([mx, top + .1, mz], [mx, top + .36, mz], 1.2); G([mx, top + .36, mz], [-.6, top + .11, mz], .7, .011); G([mx, top + .36, mz], [mx + .5, top, mz], .8, .011);
    parts.push([1.3, box(C, { x: mx + .46, y: top - .07, z: mz, w: .2, h: .2, d: .16, dark: navy, light: hex('#59639E'), edge: .1, edgeColor: W, ...T })]);
    parts.push([.9, box(C, { x: mx - .12, y: top - .1, z: mz + .05, w: .13, h: .16, d: .13, dark: hex('#C9D6EA'), light: W, edge: .3, edgeColor: navy, size: .014 })]);
    const sw = [.045, 0, .02, -1.1]; // la pierre suspendue se balance
    parts.push([.16, () => { const k = r(); C.put(-.35, lerp(top, 1.3, k), mz, navy, .012, sw[0] * k, 0, sw[2] * k, sw[3], 0); }]);
    for (const s of [-1, 1]) parts.push([.06, line(C, [-.35, 1.32, mz], [-.35 + s * .15, 1.25, mz], navy, { size: .012, m: sw })]);
    parts.push([3.2, box(C, { x: -.35, y: 1.17, z: mz, w: .36, h: .16, d: .22, dark: hex('#D9B673'), light: W, edge: .16, edgeColor: org, size: .019, m: sw })]);
    // Compagnons
    for (const [px, pz, c] of [[-.72, .55, org], [-.42, .72, navy], [1.52, 1.12, org]]) { const o = { size: .013 }; for (const s of [-1, 1]) parts.push([0.168, tube(C, [px + s * .025, y0, pz], [px + s * .022, y0 + .13, pz], .02, navy, navy, o)]); parts.push([0.48, tube(C, [px, y0 + .13, pz], [px, y0 + .27, pz], .042, mixc(c, navy, .3), mixc(c, W, .15), { ...o, rad2: .05 })]); parts.push([0.24, ball(C, px, y0 + .325, pz, .038, hex('#D8D8E0'), W, o)]); }
    // Sol
    const E = even(r); parts.push([3.4, () => { const g = E(), a = g[0] * 6.2832, q = Math.sqrt(g[1]) * 2.5, x = Math.cos(a) * q + .1, z = Math.sin(a) * q * .82 + .1, sh = (x > x0 && x < x1 + .7 && z < 0 && z > -1.5) || (Math.abs(x - tx - .15) < .95 && Math.abs(z - tz + .05) < .3); C.put(x, y0 - .015, z, sh ? hex('#4F8FC4') : hex('#7DB8E6'), .014); }]);
    return C.fill(parts);
  },

  // Atelier : postes éparpillés et flux emmêlé, puis une ligne droite (diagramme spaghetti, puis lean)
  atelier(n) {
    const C = new Cloud(n, 13), r = C.r, parts = [], W = hex('#FFFFFF'), navy = hex('#14183A'), blue = hex('#1C3DE3'), sky = hex('#8CA0FF'), Y = hex('#FFC400'), Yl = hex('#FFE68A'), red = hex('#D3123F'), grey = hex('#B9B4DC'), y0 = FLOW.y;
    const at = i => { const [a, b] = [FLOW.from[i], FLOW.to[i]]; return { x: a[0], z: a[1], m: [b[0] - a[0], 0, b[1] - a[1], 0], ph: FLOW.ph(i) }; };
    const put = (i, w, dx, y, dz, bw, bh, bd, dark, light, o = {}) => { const s = at(i); parts.push([w, box(C, { x: s.x + dx, y: y0 + y, z: s.z + dz, w: bw, h: bh, d: bd, dark, light, edge: .14, edgeColor: W, size: .016, m: s.m, ph: s.ph, ...o })]); };
    const cyl = (i, w, a, b, rad, dark, light, o = {}) => { const s = at(i), g = p => [s.x + p[0], y0 + p[1], s.z + p[2]]; parts.push([w, tube(C, g(a), g(b), rad, dark, light, { size: .016, m: s.m, ph: s.ph, ...o })]); };
    // 0 : rayonnage de stock
    for (const x of [-.24, .24]) for (const z of [-.12, .12]) put(0, .28, x, .34, z, .03, .68, .03, blue, sky, { edge: 0 });
    for (const y of [.1, .32, .54]) { put(0, .5, 0, y, 0, .52, .025, .28, blue, sky, { edge: 0 }); for (const x of [-.15, .02, .17]) put(0, .32, x, y + .075, 0, .12, .11, .2, hex('#C98F00'), x ? Y : Yl, { edgeColor: navy }); }
    // 1 : centre d'usinage
    put(1, 1.6, 0, .24, 0, .52, .48, .36, grey, W, { edgeColor: navy }); put(1, .5, -.06, .28, .185, .28, .22, .015, navy, blue, { edge: 0 }); put(1, .2, .19, .3, .19, .07, .16, .02, navy, Y, { edge: 0 });
    // 2 : presse
    for (const x of [-.18, .18]) put(2, .5, x, .32, 0, .08, .64, .26, navy, sky); put(2, .7, 0, .64, 0, .46, .14, .28, navy, sky); put(2, .5, 0, .08, 0, .4, .16, .28, navy, sky); put(2, .35, 0, .42, 0, .22, .12, .2, hex('#C98F00'), Y); cyl(2, .16, [0, .47, 0], [0, .6, 0], .035, grey, W);
    // 3 : robot
    cyl(3, .5, [0, 0, 0], [0, .12, 0], .14, navy, sky); cyl(3, .5, [0, .12, 0], [-.1, .48, .02], .055, hex('#C98F00'), Y); cyl(3, .25, [-.1, .48, -.06], [-.1, .48, .1], .07, navy, sky); cyl(3, .45, [-.1, .48, .02], [.2, .62, .12], .045, hex('#C98F00'), Y); cyl(3, .25, [.2, .62, .12], [.27, .4, .22], .035, hex('#C98F00'), Y); put(3, .12, .28, .37, .24, .1, .04, .06, navy, navy, { edge: 0 });
    // 4 : four de traitement
    put(4, 1.7, 0, .2, 0, .62, .4, .34, hex('#8E1230'), hex('#FF6B7E')); put(4, .35, 0, .2, .175, .4, .16, .015, hex('#FFC400'), hex('#FFF0B0'), { edge: 0 }); cyl(4, .3, [.18, .4, -.05], [.18, .72, -.05], .05, grey, W);
    // 5 : contrôle qualité, un opérateur et son écran
    put(5, .7, 0, .2, 0, .48, .04, .28, grey, W, { edgeColor: navy }); for (const x of [-.2, .2]) put(5, .16, x, .1, 0, .03, .2, .22, navy, navy, { edge: 0 }); put(5, .4, .06, .35, -.06, .24, .16, .02, navy, blue, { edgeColor: W }); cyl(5, .4, [-.02, 0, -.26], [-.02, .32, -.26], .055, navy, blue, { rad2: .075 });
    { const s = at(5); parts.push([.22, ball(C, s.x - .02, y0 + .42, s.z - .26, .062, hex('#C98F00'), Y, { size: .015, m: s.m, ph: s.ph })]); }
    // 6 : palette prête à partir
    put(6, .35, 0, .03, 0, .5, .05, .36, navy, sky, { edge: 0 }); for (const y of [.13, .28]) for (const x of [-.13, .13]) put(6, .5, x, y, 0, .24, .14, .32, hex('#C98F00'), y > .2 ? Yl : Y, { edgeColor: navy });
    // Le flux : même matière, avant et après
    const A = i => { const p = FLOW.from[clamp(i, 0, 6)]; return [p[0], p[1] + .3]; }, spl = (u, f) => { const i = Math.min(5, Math.floor(u)), t = u - i, [a, b, c, d] = [f(i - 1), f(i), f(i + 1), f(i + 2)]; return [0, 1].map(k => .5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t)); };
    const knot = u => { const p = spl(u, A), f = u % 1, i = Math.floor(u), k = Math.sin(f * Math.PI) ** 2; return [p[0] + Math.sin(u * 5.1 + 1) * .34 * k, p[1] + Math.cos(u * 4.3 + i) * .4 * k]; };
    const line2 = u => [lerp(FLOW.to[0][0] - .1, FLOW.to[6][0] + .1, u / 6), FLOW.to[0][1] + .32], phU = u => lerp(FLOW.ph(Math.floor(u)), FLOW.ph(Math.min(6, Math.floor(u) + 1)), u % 1);
    const E = even(r); parts.push([6.2, () => { const g = E(), u = g[0] * 5.9999, a = knot(u), b = line2(u), h = (g[1] - .5), e = .01, c = knot(Math.min(5.999, u + e)), dx = c[0] - a[0], dz = c[1] - a[1], l = Math.hypot(dx, dz) || 1, x = a[0] - dz / l * h * .075, z = a[1] + dx / l * h * .075; C.put(x, y0 + .022, z, red, .017, b[0] - x, 0, b[1] + h * .13 - z, 0, phU(u)); }]);
    for (let i = 0; i < 13; i++) { const u = (i + .5) / 13 * 6, a = knot(u), b = line2(u); parts.push([.32, box(C, { x: a[0], y: y0 + .075, z: a[1], w: .1, h: .09, d: .1, dark: hex('#C98F00'), light: Y, edge: .2, edgeColor: navy, size: .014, m: [b[0] - a[0], 0, b[1] - a[1], 0], ph: phU(u) })]); }
    // Sol quadrillé
    const F = even(r); parts.push([3.2, () => { const g = F(), x = (g[0] - .5) * 4.3, z = (g[1] - .5) * 2.7; C.put(x, y0 - .01, z, hex('#EE8FA9'), .012); }]);
    parts.push([2.2, () => { const v = r() < .5; C.put(v ? (Math.round(r() * 10) / 10 - .5) * 4.3 : (r() - .5) * 4.3, y0 - .008, v ? (r() - .5) * 2.7 : (Math.round(r() * 6) / 6 - .5) * 2.7, W, .0125); }]);
    return C.fill(parts);
  },

  // Foyer biomasse : flamme, combustible, capteurs et signaux
  furnace(n) {
    const C = new Cloud(n, 8), r = C.r, parts = [], shell = hex('#C2607A'), dim = hex('#8A2C46'), W = hex('#FFFFFF'), R = .98, y0 = -1.25, y1 = 1.1;
    for (let i = 0; i < 16; i++) { const a = i / 16 * 6.2832; parts.push([.3, line(C, [Math.cos(a) * R, y0, Math.sin(a) * R], [Math.cos(a) * R, y1, Math.sin(a) * R], dim, { size: .011 })]); }
    for (const y of [y0, -.5, .3, y1]) parts.push([.75, () => { const a = r() * 6.2832; C.put(Math.cos(a) * R, y + (r() - .5) * .03, Math.sin(a) * R, shell, .015); }]);
    parts.push([1, () => { const a = r() * 6.2832, k = r(); C.put(Math.cos(a) * lerp(R, .24, k), lerp(y1, 1.5, Math.sqrt(k)), Math.sin(a) * lerp(R, .24, k), shell, .013); }]);
    parts.push([.6, tube(C, [0, 1.5, 0], [0, 1.95, 0], .24, dim, shell, { caps: 0, size: .013 })]);
    const flame = (w, R0, top, c, size, sp) => parts.push([w, () => { const a = r() * 6.2832, q = R0 * Math.sqrt(r()), x = Math.cos(a) * q, z = Math.sin(a) * q, k = 1 - q / R0, H = top * (.3 + .7 * Math.sqrt(k)) * (.55 + .6 * Math.abs(Math.sin(a * 2.5 + R0 * 9))) * (.7 + .5 * r()); C.put(x, y0 + .2, z, c, size, -x * .5 + (r() - .5) * .3, H, -z * .5 + (r() - .5) * .3, sp * (.8 + .4 * r()), r()); }]);
    flame(4.6, .74, 2.05, hex('#E2341D'), .021, .42); flame(5, .58, 1.75, hex('#FF8A1F'), .022, .5); flame(3.6, .4, 1.35, hex('#FFD25A'), .022, .58); flame(1.6, .24, .85, hex('#FFF7DA'), .022, .66);
    parts.push([2.6, () => { const a = r() * 6.2832, q = .84 * Math.sqrt(r()); C.put(Math.cos(a) * q, y0 + .02 + r() * .2 * (1 - q * .7), Math.sin(a) * q, r() < .5 ? hex('#D99A4E') : hex('#8F4F22'), .024); }]);
    [[-.5, 0], [.05, 1], [.6, 2]].forEach(([y, i]) => { // capteurs, puis courbes de mesure
      const a = [.5, .15, -.2][i], p = [Math.cos(a) * R, y, Math.sin(a) * R];
      parts.push([.35, ball(C, ...p, .06, hex('#D7B7C0'), W, { size: .016 })]);
      parts.push([.9, () => { const k = r(), x = p[0] + .1 + k * 1.15; C.put(x, y + .1 * Math.sin(k * (11 + i * 6) + i) * Math.sin(k * 5 + i * 2) * 1.2, p[2], W, .015, 0, .035, 0, -2.2 - i * .5); }]);
    });
    return C.fill(parts);
  },

  // Angers, Lyon, Dublin sur la carte réelle (Natural Earth)
  europe(n) {
    const C = new Cloud(n, 9), r = C.r, parts = [], raw = atob(EUROPE.pos), f = atob(EUROPE.flag), b = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) b[i] = raw.charCodeAt(i);
    const v = new DataView(b.buffer), land = hex('#3E9A76'), coast = hex('#CFF5E2'), fr = hex('#8FDDB8'), W = hex('#FFFFFF'), gold = hex('#FFCB45');
    let k = 0;
    parts.push([7, () => { const i = k++ % EUROPE.n, g = f.charCodeAt(i), jit = k > EUROPE.n ? .02 : 0, p = geo(v.getInt16(i * 4, true) / 1000 + (r() - .5) * jit, v.getInt16(i * 4 + 2, true) / 500 + (r() - .5) * jit); C.put(...p, g & 1 ? coast : g & 6 ? fr : land, g & 1 ? .0135 : g & 6 ? .017 : .014); }]);
    const L = geo(...CITY.lyon), A = geo(...CITY.angers), D = geo(...CITY.dublin);
    for (const [c, col] of [[L, W], [A, gold], [D, gold]]) {
      parts.push([.25, ball(C, c[0], c[1], c[2] + .03, .045, mixc(col, land, .3), col, { size: .013 })]);
      for (const ph of [0, .5]) if (c !== L) parts.push([.16, () => { const a = r() * 6.2832, x = Math.cos(a), y = Math.sin(a); C.put(c[0] + x * .05, c[1] + y * .05, c[2] + .02, col, .012, x * .24, y * .24, 0, .3, ph); }]);
    }
    const arc = (P, Q, h, col, w, from, bow) => parts.push([w, () => { const t = r(), s = Math.sin(t * Math.PI), x = lerp(P[0], Q[0], t) - (Q[1] - P[1]) * bow * s, y = lerp(P[1], Q[1], t) + (Q[0] - P[0]) * bow * s, z = lerp(P[2], Q[2], t) + s * h; C.put(P[0], P[1], P[2], col, .016, x - P[0], y - P[1], z - P[2], 0, from + t * (.6 - from)); }]);
    arc(A, D, .3, gold, .8, 0, .16); arc(L, D, .55, W, 1.2, .25, -.3);
    return C.fill(parts);
  },

  // Bivouac : la montagne, la tente, le sentier qui monte
  mountain(n) {
    const C = new Cloud(n, 10), r = C.r, N = noise2(21), parts = [], snow = hex('#FFFFFF'), midc = hex('#A9A1F2'), low = hex('#554DB5'), gold = hex('#FFCB45');
    const ridge = (x, z) => { let s = 0, a = 1, q = 1.05; for (let o = 0; o < 4; o++) { s += a * (1 - Math.abs(2 * N(x * q + 11, z * q + 3) - 1)); a *= .48; q *= 2.05; } return s / 1.9; };
    const h = (x, z) => { const pk = Math.exp(-1.5 * Math.hypot(x - .25, (z + .35) * 1.15, .1)), p2 = Math.exp(-2.1 * Math.hypot(x + 1.1, (z + .1) * 1.1, .1)), p3 = Math.exp(-2.3 * Math.hypot(x - 1.35, (z + .5) * 1.1, .12)); return -1.1 + (2.75 * pk + 1.25 * p2 + 1.1 * p3) * (.42 + .72 * ridge(x * 1.25, z * 1.25)) + .16 * ridge(x * 1.6, z * 1.6); };
    parts.push([11, () => {
      let x = lerp(-2.1, 2.1, r()), z = lerp(-1.5, 1.35, r()); const st = .062, L = Math.round(h(x, z) / st) * st;
      if (r() < .62) for (let k = 0; k < 4; k++) { const e = .005, f = h(x, z) - L, gx = (h(x + e, z) - h(x - e, z)) / (2 * e), gz = (h(x, z + e) - h(x, z - e)) / (2 * e), g = gx * gx + gz * gz + .05; x -= f * gx / g * .8; z -= f * gz / g * .8; }
      const y = h(x, z), e = .02, sl = clamp(.5 + (h(x - e, z) - h(x + e, z)) / e * -.16);
      C.put(x, y, z, mixc(mixc(low, midc, smooth(-1, .1, y)), snow, smooth(-.05, .55, y) * (1 - .55 * sl)), .0135);
    }]);
    const tx = -.72, tz = .98, ty = h(tx, tz) + .01, s = .2;
    const tri = (a, b, c, col, w) => parts.push([w, () => { let u = r(), v = r(); if (u + v > 1) { u = 1 - u; v = 1 - v; } C.put(...[0, 1, 2].map(i => a[i] + (b[i] - a[i]) * u + (c[i] - a[i]) * v), col, .013); }]);
    const a0 = [tx - s, ty, tz + .16], b0 = [tx + s, ty, tz + .16], t0 = [tx, ty + .26, tz + .16], a1 = [tx - s, ty, tz - .2], b1 = [tx + s, ty, tz - .2], t1 = [tx, ty + .26, tz - .2];
    tri(a0, b0, t0, hex('#FFF0B8'), .4); tri(a0, a1, t0, gold, .22); tri(a1, t1, t0, gold, .22); tri(b0, b1, t0, hex('#E09A12'), .22); tri(b1, t1, t0, hex('#E09A12'), .22);
    parts.push([.55, () => { const t = r(), x = lerp(tx + .1, .22, t) + Math.sin(t * 19) * .24 * (1 - t), z = lerp(tz - .15, -.3, t), y = h(x, z) + .025; C.put(x, y - .02, z, gold, .017, 0, .02, 0, 0, t); }]);
    parts.push([.35, () => { const x = lerp(-3.4, 3.4, r()), y = lerp(.3, 2.3, r()); C.put(x, y, -2.6, snow, .012 + .014 * r() ** 4); }]);
    parts.push([1, ball(C, -1.25, 1.28, -1.6, .2, hex('#8C84DD'), hex('#FFF6D8'), { size: .015 })]);
    return C.fill(parts);
  }
};

// Atelier : position des sept postes avant et après, partagée avec les étiquettes HTML
const FLOW = { y: -.72, w: .36, ph: i => i * .105, from: [[-1.55, .55], [1.2, -.85], [-.75, -.95], [1.55, .5], [-.1, .75], [.25, -.3], [-1.6, -.5]], to: [[-1.68, -.22], [-1.1, -.22], [-.54, -.22], [0, -.22], [.56, -.22], [1.13, -.22], [1.7, -.22]] };
const stationAt = (i, a) => { const d = FLOW.ph(i) * (1 - FLOW.w), k = smooth(d, d + FLOW.w, a), p = FLOW.from[i], q = FLOW.to[i]; return [lerp(p[0], q[0], k), FLOW.y + (i ? .52 : .86) + .16 * Math.sin(k * Math.PI), lerp(p[1], q[1], k)]; };

// Projection géographique locale : une calotte de globe centrée sur la Manche
const CITY = { lyon: [4.835, 45.764], angers: [-.563, 47.478], dublin: [-6.26, 53.35] };
function geo(lon, lat) {
  const R = 8.4, c0 = 49.6 * Math.PI / 180, l = (lon - 1.2) * Math.PI / 180, p = lat * Math.PI / 180;
  const x = Math.cos(p) * Math.sin(l), y = Math.cos(c0) * Math.sin(p) - Math.sin(c0) * Math.cos(p) * Math.cos(l), z = Math.sin(c0) * Math.sin(p) + Math.cos(c0) * Math.cos(p) * Math.cos(l);
  return [x * R, y * R, (z - 1) * R];
}
