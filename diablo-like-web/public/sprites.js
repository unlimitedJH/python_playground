'use strict';
// Every sprite is rendered from code (no image assets): small 3D models built from ellipsoids and convex blocks are
// ray-cast into pixel art, lit from the upper left, reduced to a few tones per colour and outlined.
// Frames are rendered on first use and cached. Sprite canvases hold 2 pixels per logical game pixel (RS).
const Sprites = (() => {
  const RS = 2, TAU = Math.PI * 2;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t;
  function mk(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.imageSmoothingEnabled = false; if (draw) draw(g, w, h); return c; }
  function hash(x, y) { let h = (x * 374761393 + y * 668265263) ^ 0x5bd1e995; h = Math.imul(h ^ (h >>> 13), 1274126177); return (h ^ (h >>> 16)) >>> 0; }
  const rng = (seed) => { let i = 0; return () => (hash(seed * 7919 + 13, ++i * 31 + 7) % 100003) / 100003; };

  // ---- colour ramps: 8 tones, shadows drift to violet, highlights to warm white ----
  const ramps = new Map();
  function hex(c) {
    if (c[0] === '#') return [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
    const [h, s, l] = c.slice(4).split(',').map(parseFloat), S = s / 100, L = l / 100, k = (n) => (n + h / 30) % 12, a = S * Math.min(L, 1 - L), f = (n) => 255 * (L - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1))));
    return [f(0), f(8), f(4)];
  }
  const hsl = (h, s, l) => `hsl(${Math.round(((h % 360) + 360) % 360)},${s},${l})`;
  function ramp(c) {
    let r = ramps.get(c); if (r) return r;
    const b = hex(c); r = [];
    for (const t of [0.2, 0.36, 0.53, 0.72, 0.9, 1.06, 1.24, 1.45]) {
      const o = b.map((v) => v * Math.min(t, 1)), dk = Math.max(0, 0.62 - t) * 0.5, lt = Math.max(0, t - 1) * 0.85;
      r.push([lerp(lerp(o[0], 26, dk), 255, lt), lerp(lerp(o[1], 14, dk), 246, lt), lerp(lerp(o[2], 44, dk), 214, lt)]);
    }
    ramps.set(c, r); return r;
  }

  // ---- model builder. Body space in logical pixels: +x = the character's left, +y = up, +z = forward ----
  const LT = (() => { const l = [-0.52, 0.7, 0.5], n = Math.hypot(...l); return l.map((v) => v / n); })();
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const ID = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  function euler(yaw, pitch, roll) {
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll);
    const m = (v) => { let [x, y, z] = v;[x, y] = [x * cr - y * sr, x * sr + y * cr];[y, z] = [y * cp - z * sp, y * sp + z * cp]; return [x * cy + z * sy, y, -x * sy + z * cy]; };
    return ID.map(m);
  }
  function model(yaw, o = {}) {
    const list = [], c = Math.cos(yaw), s = Math.sin(yaw), k = o.k || 1, fall = o.fall || 0, cf = Math.cos(fall), sf = Math.sin(fall), dy = o.dy || 0;
    const dir = ([x, y, z]) => { if (fall) [y, z] = [y * cf + z * sf, -y * sf + z * cf]; const X = x * c + z * s, D = -x * s + z * c; return [X, y * 0.866 - D * 0.5, y * 0.5 + D * 0.866]; };
    const pos = ([x, y, z]) => { const p = dir([x * k, y * k + (fall ? 0 : dy), z * k]); if (fall) { p[1] += sf * 3 * 0.866; p[2] += sf * 3 * 0.5; } return p; };
    const M = {
      list, dir, pos, yaw,
      // ellipsoid
      E(x, y, z, rx, ry, rz, col, q = {}) { if (rx === ry && ry === rz) list.push({ t: 2, c: pos([x, y, z]), rad: rx * k, col, em: q.em, n: q.n || 0, mt: q.mt }); else list.push({ t: 0, c: pos([x, y, z]), b: (q.r || ID).map(dir), s: [rx * k, ry * k, rz * k], col, em: q.em, n: q.n || 0, mt: q.mt }); return M; },
      // convex block from planes [normal, distance]
      P(x, y, z, planes, rad, col, q = {}) { list.push({ t: 1, c: pos([x, y, z]), pl: planes.map(([n, d]) => [dir(norm(n)), d * k]), rad: rad * k, col, em: q.em, n: q.n || 0, mt: q.mt, cap: q.cap, fold: q.fold && dir([q.fold / k, 0, 0]) }); return M; },
      // oriented box
      B(x, y, z, hx, hy, hz, col, q = {}) { const r = q.r || ID, h = [hx, hy, hz], pl = []; r.forEach((a, i) => { pl.push([a, h[i]], [a.map((v) => -v), h[i]]); }); return M.P(x, y, z, pl, Math.hypot(hx, hy, hz), col, q); },
      // cloth cone: elliptic frustum with n flat folds, from (y0, r0) up to (y1, r1); sz sways the hem forward/back
      C(y0, r0, y1, r1, sq, col, q = {}) { const n = 11, H = y1 - y0, m = (r0 + r1) / 2, pl = [[[0, 1, 0], H / 2], [[0, -1, 0], H / 2]], sw = (q.sz || 0) / H; for (let i = 0; i < n; i++) { const a = (i + 0.5) / n * TAU, c = Math.cos(a), e = Math.sin(a), nn = [c, (r0 - r1) / H + e * sw, e]; pl.push([nn, m * Math.hypot(c, e * sq) / Math.hypot(...nn)]); } return M.P(0, (y0 + y1) / 2, (q.z || 0) + (q.sz || 0) / 2, pl, Math.hypot(H / 2, Math.max(r0, r1)) + Math.abs(q.sz || 0), col, q); },
      // tapered limb
      L(a, b, r0, r1, col, q = {}) { const l = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), n = Math.max(1, Math.ceil(l / Math.max(0.5, Math.min(r0, r1) * 0.55))); for (let i = 0; i <= n; i++) { const t = i / n, r = lerp(r0, r1, t); M.E(lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t), r, r, r, col, q); } return M; },
      // flat bar from a to b
      Bar(a, b, w, t, col, q = {}) { const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], u = norm(d), v = norm(cross(u, Math.abs(u[1]) > 0.95 ? [0, 0, 1] : [0, 1, 0])), n = cross(u, v); return M.B((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, Math.hypot(...d) / 2, t, w, col, { ...q, r: [u, v, n] }); },
    };
    return M;
  }
  const at = (a, d, l) => [a[0] + d[0] * l, a[1] + d[1] * l, a[2] + d[2] * l];

  let ZB = new Float32Array(0), LB, CB, EB;
  // Rasterise a model. w,h and the anchor (ax,ay = ground point) are logical pixels.
  function render(M, w, h, ax, ay, o = {}) {
    const PW = w * RS, PH = h * RS, N = PW * PH;
    if (ZB.length < N) { ZB = new Float32Array(N); LB = new Float32Array(N); CB = new Uint8Array(N); EB = new Uint8Array(N); }
    ZB.fill(-1e9, 0, N); CB.fill(0, 0, N);
    const cols = [null], ci = new Map();
    for (const p of M.list) {
      let id = ci.get(p.col); if (!id) { id = cols.length; cols.push(ramp(p.col)); ci.set(p.col, id); }
      let cap = 0; if (p.cap) { cap = ci.get(p.cap); if (!cap) { cap = cols.length; cols.push(ramp(p.cap)); ci.set(p.cap, cap); } }
      const [cx, cy, cz] = p.c;
      let ex, ey, G = null;
      if (p.t === 0) { ex = Math.hypot(p.b[0][0] * p.s[0], p.b[1][0] * p.s[1], p.b[2][0] * p.s[2]); ey = Math.hypot(p.b[0][1] * p.s[0], p.b[1][1] * p.s[1], p.b[2][1] * p.s[2]); G = p.b.map((b, i) => [b[0] / p.s[i], b[1] / p.s[i], b[2] / p.s[i]]); }
      else ex = ey = p.rad;
      const x0 = Math.max(0, Math.floor((ax + cx - ex) * RS)), x1 = Math.min(PW - 1, Math.ceil((ax + cx + ex) * RS)), y0 = Math.max(0, Math.floor((ay - cy - ey) * RS)), y1 = Math.min(PH - 1, Math.ceil((ay - cy + ey) * RS));
      let A = 0; if (G) A = G[0][2] ** 2 + G[1][2] ** 2 + G[2][2] ** 2;
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const dx = (x + 0.5) / RS - ax - cx, dy = ay - (y + 0.5) / RS - cy; let z, nx, ny, nz;
        if (p.t === 2) { z = p.rad * p.rad - dx * dx - dy * dy; if (z < 0) continue; z = Math.sqrt(z); nx = dx / p.rad; ny = dy / p.rad; nz = z / p.rad; }
        else if (G) {
          const e0 = G[0][0] * dx + G[0][1] * dy, e1 = G[1][0] * dx + G[1][1] * dy, e2 = G[2][0] * dx + G[2][1] * dy;
          const B = G[0][2] * e0 + G[1][2] * e1 + G[2][2] * e2, D = B * B - A * (e0 * e0 + e1 * e1 + e2 * e2 - 1); if (D < 0) continue;
          z = (-B + Math.sqrt(D)) / A; const q0 = e0 + G[0][2] * z, q1 = e1 + G[1][2] * z, q2 = e2 + G[2][2] * z;
          nx = q0 * G[0][0] + q1 * G[1][0] + q2 * G[2][0]; ny = q0 * G[0][1] + q1 * G[1][1] + q2 * G[2][1]; nz = q0 * G[0][2] + q1 * G[1][2] + q2 * G[2][2];
          const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1; nx /= l; ny /= l; nz /= l;
        } else {
          let hi = 1e9, lo = -1e9, bn = null;
          for (let k = 0; k < p.pl.length; k++) { const n = p.pl[k][0], v = p.pl[k][1] - n[0] * dx - n[1] * dy; if (n[2] > 1e-5) { const t = v / n[2]; if (t < hi) { hi = t; bn = n; } } else if (n[2] < -1e-5) { const t = v / n[2]; if (t > lo) lo = t; } else if (v < 0) { hi = -1e9; break; } }
          if (hi <= lo || !bn) continue; z = hi; nx = bn[0]; ny = bn[1]; nz = bn[2];
        }
        const i = y * PW + x; z += cz; if (z <= ZB[i]) continue; ZB[i] = z; CB[i] = cap && ny * 0.866 + nz * 0.5 + ((hash(x >> 2, y >> 1) & 255) / 255 - 0.5) * 0.16 > 0.66 ? cap : id; // snow or moss gathers on upward faces
        if (p.em) { EB[i] = 1; LB[i] = p.em; continue; } EB[i] = 0;
        const df = Math.max(0, nx * LT[0] + ny * LT[1] + nz * LT[2]); let l = 0.2 + df * 0.7;
        if (p.mt) { const r = 2 * df * nz - LT[2]; if (r > 0) l += Math.pow(r, 5) * 0.55; l = (l - 0.45) * 1.15 + 0.47; }
        if (p.n) l += ((hash(x >> 1, y + id * 77) & 255) / 255 - 0.5) * p.n + ((hash(x + 9, y * 3) & 255) / 255 - 0.5) * p.n * 0.5;
        if (p.fold) l += Math.sin(dx * p.fold[0] + dy * p.fold[1] + (z - cz) * p.fold[2] + 0.6) * 0.13; // hanging cloth
        LB[i] = l;
      }
    }
    const cv = document.createElement('canvas'); cv.width = PW; cv.height = PH; const g = cv.getContext('2d'), im = g.createImageData(PW, PH), d = im.data;
    for (let y = 0; y < PH; y++) for (let x = 0; x < PW; x++) {
      const i = y * PW + x, j = i * 4;
      if (CB[i]) {
        let t; const z = ZB[i];
        if (EB[i]) t = LB[i]; else {
          t = LB[i]; // darken where another part sits in front: gives the inner contour lines
          const gap = (k, ok) => ok && CB[k] ? ZB[k] - z : 0, m = Math.max(gap(i - 1, x > 0), gap(i + 1, x < PW - 1), gap(i - PW, y > 0), gap(i + PW, y < PH - 1)); if (m > 1.6) t -= m > 4 ? 0.3 : 0.17;
          t += ((x + y) & 1) ? 0.022 : -0.022;
        }
        const c = cols[CB[i]][clamp(Math.floor(t * 8), 0, 7)]; d[j] = c[0]; d[j + 1] = c[1]; d[j + 2] = c[2]; d[j + 3] = 255;
      } else if (!o.noOut && ((x > 0 && CB[i - 1]) || (x < PW - 1 && CB[i + 1]) || (y > 0 && CB[i - PW]) || (y < PH - 1 && CB[i + PW]))) { d[j] = 12; d[j + 1] = 7; d[j + 2] = 14; d[j + 3] = 255; }
    }
    g.putImageData(im, 0, 0);
    let out = cv; if (o.alpha) out = mk(PW, PH, (q) => { q.globalAlpha = o.alpha; q.drawImage(cv, 0, 0); });
    out.lw = w; out.lh = h; out.ax = ax; out.ay = ay; return out;
  }

  // ---- shared humanoid rig ----
  const ATT = [ // right-hand position and weapon direction through a swing
    [[-7, 27, -4], [-0.2, 0.75, -0.65]], [[-7, 27, 5], [-0.1, 0.85, 0.55]], [[-2, 17, 10], [0.45, -0.1, 0.9]], [[3, 13, 8], [0.85, -0.35, 0.4]],
  ];
  function weapon(M, kind, h, d, w = {}) {
    const col = w.col || '#c4cad6', q = w.glow ? { em: 0.8 } : { mt: 1 };
    if (kind === 'sword') { M.Bar(at(h, d, 2), at(h, d, 15.5), 1.15, 0.45, col, { mt: 1 }); if (w.glow) M.Bar(at(h, d, 3), at(h, d, 14), 0.4, 0.55, w.glow, { em: 0.92 }); M.E(...at(h, d, 16), 0.8, 0.8, 0.8, col, { mt: 1 }); const s = norm(cross(d, [0, 1, 0.01])); M.Bar(at(at(h, d, 1.8), s, -2.6), at(at(h, d, 1.8), s, 2.6), 0.7, 0.7, '#b8923c', { mt: 1 }); M.Bar(at(h, d, -2.2), at(h, d, 1.6), 0.6, 0.6, '#4a2c18'); M.E(...at(h, d, -2.6), 0.9, 0.9, 0.9, '#b8923c', { mt: 1 }); }
    else if (kind === 'staff') { M.Bar(at(h, d, -12), at(h, d, 11), 0.65, 0.65, '#6a4526'); for (let i = 0; i < 4; i++) { const a = i * TAU / 4; M.L(at(h, d, 10.5), [h[0] + d[0] * 14 + Math.cos(a) * 2, h[1] + d[1] * 14, h[2] + d[2] * 14 + Math.sin(a) * 2], 0.7, 0.45, '#8a6a3a'); } M.E(...at(h, d, 14), 1.9, 1.9, 1.9, col, { em: 0.82 }); M.E(h[0] + d[0] * 14 - 0.6, h[1] + d[1] * 14 + 0.9, h[2] + d[2] * 14 + 1, 0.8, 0.8, 0.8, col, { em: 0.95 }); }
    else if (kind === 'mace') { M.Bar(at(h, d, -2), at(h, d, 9), 0.7, 0.7, '#5a3a22'); M.E(...at(h, d, 10.5), 2.3, 2.3, 2.3, col, { mt: 1 }); for (const [x, y, z] of [[2.4, 0, 0], [-2.4, 0, 0], [0, 2.4, 0], [0, 0, 2.4], [0, 0, -2.4]]) { const c = at(h, d, 10.5); M.E(c[0] + x, c[1] + y, c[2] + z, 0.8, 0.8, 0.8, w.glow || col, w.glow ? { em: 0.85 } : { mt: 1 }); } }
    else if (kind === 'axe') { M.Bar(at(h, d, -4), at(h, d, 14), 0.75, 0.75, '#5a3a22'); const c = at(h, d, 11.5), f = norm(cross(d, [1, 0, 0])); M.B(c[0] + f[0] * 2.4, c[1] + f[1] * 2.4, c[2] + f[2] * 2.4, 2.7, 3, 0.5, col, { mt: 1, r: [f, d, norm(cross(f, d))] }); }
    else if (kind === 'club') { M.L(at(h, d, -3), at(h, d, 13), 1, 2.7, '#6e4a2a', { n: 0.15 }); for (const t of [8, 11]) M.E(h[0] + d[0] * t + 2.2, h[1] + d[1] * t, h[2] + d[2] * t + 1, 0.8, 0.8, 0.8, '#d8d2bc'); }
    else if (kind === 'dagger') { M.Bar(at(h, d, 1), at(h, d, 8), 0.9, 0.4, col, { mt: 1 }); M.Bar(at(h, d, -1.5), at(h, d, 1), 0.7, 0.7, '#4a2c18'); }
  }
  function bow(M, h, f, pull) { // held upright in the left hand, string towards the body
    let p = null; for (let i = 0; i <= 10; i++) { const a = (i / 10 - 0.5) * 2, q = [h[0] + f[0] * (1 - a * a) * 2 - f[0] * a * a * 2.4, h[1] + a * 9.5, h[2] + f[2] * (1 - a * a) * 2 - f[2] * a * a * 2.4]; if (p) M.Bar(p, q, 0.6, 0.6, '#8a5a2c'); p = q; }
    const t = [h[0] - f[0] * (2.4 + pull), h[1], h[2] - f[2] * (2.4 + pull)], e = [h[0] - f[0] * 2.4, h[1] + 9.5, h[2] - f[2] * 2.4], b = [e[0], h[1] - 9.5, e[2]]; M.Bar(e, t, 0.22, 0.22, '#e8e2cc', { em: 0.75 }); M.Bar(b, t, 0.22, 0.22, '#e8e2cc', { em: 0.75 });
    if (pull) M.Bar(t, [h[0] + f[0] * 6, h[1], h[2] + f[2] * 6], 0.35, 0.35, '#d8d0b0', { em: 0.75 });
  }
  function humanoid(M, o, an, f) {
    const walk = an === 'w', att = an === 'a', ph = walk ? f / 6 * TAU : 0, br = an === 'i' && f ? 0.45 : 0, bob = walk ? Math.abs(Math.cos(ph)) * 1.1 - 0.4 : 0, up = (o.up || 0) + bob, bk = o.bulk || 1, thin = o.thin ? 0.55 : 1, hunch = o.hunch || 0, sit = o.sit;
    const hipY = 12.5 + up, shY = 22 + up - hunch * 0.3 - br * 0.5, leanZ = hunch + (att ? [-1, 0.5, 2, 1.6][f] : walk ? 0.8 : 0);
    const legC = o.legs || '#3b3550', bootC = o.boots || '#33221a', skin = o.skin || '#dba57e', top = o.top || '#5a5a6a', arm = o.arm || top;
    // legs / robe
    if (!o.robe || sit) for (const s of [-1, 1]) {
      if (sit && s * Math.sin(M.yaw) > 0.5) continue; // the leg behind the horse
      const a = ph + (s > 0 ? Math.PI : 0), sw = walk ? Math.sin(a) * 5 : att ? s * -2.6 : s * -0.6, lift = walk ? Math.max(0, Math.cos(a)) * 2.6 : 0;
      const hip = [s * 2.5 * bk, hipY, 0], foot = sit ? [s * 6.5, hipY - 9, 2.5] : [s * 2.9 * bk, 1.4 + lift, sw], knee = sit ? [s * 6, hipY - 2.5, 3.5] : [s * 2.9 * bk, (hipY + foot[1]) / 2 + 0.6, sw * 0.5 + 1.5];
      M.L(hip, knee, 2.4 * thin * bk, 1.9 * thin * bk, legC, { n: 0.05 }); M.L(knee, foot, 1.8 * thin * bk, 1.6 * thin * bk, o.greave || bootC, o.greave ? { mt: 1 } : {}); M.E(foot[0], foot[1] - 0.2, foot[2] + 1, 1.9 * thin * bk, 1.4, 2.8 * thin * bk, o.greave || bootC);
    }
    if (o.robe) { const sw = walk ? Math.sin(ph) * 1.6 : 0, y0 = sit ? hipY - 5 : (o.float || 0), R = (o.robeW || 6.4) * bk; M.C(y0 + 0.3, R, hipY + 2, 4.2 * bk, 0.86, o.robe, { n: 0.05, sz: -sw, fold: 1.5 }); if (o.float) for (let i = 0; i < 9; i++) { const a = i / 9 * TAU, l = 3 + (i * 7 % 4) + Math.sin(ph + i) * 1.4; M.L([Math.cos(a) * R * 0.75, y0 + 1.5, Math.sin(a) * R * 0.66 - sw], [Math.cos(a) * R * 0.7, y0 + 1 - l, Math.sin(a) * R * 0.6 - sw], 1.6, 0.4, o.robe); } else if (o.trim) M.C(y0, R + 0.25, y0 + 1.7, R - 0.1, 0.86, o.trim, { z: -sw * 0.9 }); if (o.sash) { M.B(0, hipY - 3.5, 4.6 * bk, 1.3, 5, 0.6, o.sash); } }
    // torso
    const tz = leanZ * 0.55;
    if (o.ribs) { M.L([0, hipY, 0], [0, shY, leanZ * 0.8], 1.1, 1.1, skin); for (let i = 0; i < 4; i++) { const y = hipY + 3.2 + i * 2.1, z = leanZ * (i + 1) * 0.18; M.E(0, y, z + 0.4, 3.3 + i * 0.45, 0.75, 2.7, skin); M.E(0, y - 1, z + 0.4, 2.9 + i * 0.4, 0.8, 2.3, '#2a2230'); } M.E(0, hipY, 0, 3.2, 1.5, 2, skin); }
    else { M.E(0, hipY + 1.5, tz * 0.3, 4.1 * bk, 3.4, 3.2 * bk, top, { n: o.tn || 0.04 }); M.E(0, shY - 3.2, tz, 5 * bk, 5 + br * 0.4, 3.7 * bk, top, { n: o.tn || 0.04, mt: o.plate }); }
    if (o.belt) M.E(0, hipY + 1.4, tz * 0.3, 4.4 * bk, 1.05, 3.6 * bk, o.belt);
    if (o.buckle) M.E(0, hipY + 1.4, tz * 0.3 + 3.6 * bk, 1.2, 1.1, 0.7, o.buckle, { mt: 1 });
    if (o.chest) { M.B(0, shY - 3.5, tz + 3.3 * bk, 0.9, 3.6, 0.7, o.chest); }
    if (o.wounds) { M.E(1.8, shY - 4, tz + 3.4, 1.5, 1.2, 0.8, '#7a1c1c'); M.E(-2, hipY + 2, tz + 3, 1.2, 1.4, 0.8, '#7a1c1c'); }
    // cape
    if (o.cape && !sit) { const back = (walk || att ? 6 : 2.6) + (walk ? Math.sin(ph * 2) * 0.9 : br), y0 = 4.5 + up, y1 = shY + 1, H = y1 - y0, sl = back / H, x = 4.6 * bk, tp = 1.7 * bk / H; M.P(0, (y0 + y1) / 2, tz - 3.5 * bk - back / 2, [[[0, sl, -1], 0.8], [[0, -sl, 1], 0.8], [[0, 1, 0], H / 2], [[0, -1, 0], H / 2], [[1, tp, 0], x], [[-1, tp, 0], x], [[0.8, sl * 0.8, -1], x * 0.7 + 0.35], [[-0.8, sl * 0.8, -1], x * 0.7 + 0.35]], H / 2 + 8, o.cape, { n: 0.05, fold: 1.7 }); M.E(0, shY + 0.6, tz - 2, 4.8 * bk, 1.5, 2.6 * bk, o.cape); }
    if (o.quiver) { M.L([2.4, 14 + up, tz - 4.4], [-2.4, 24 + up, tz - 4.6], 1.5, 1.6, '#6a4326'); for (let i = 0; i < 3; i++) M.E(-2.8 - i * 0.7 + 0.8, 26.2 + up, tz - 4.6 + i * 0.6, 0.6, 1.2, 0.6, ['#e8e2cc', '#c84a3a', '#e8e2cc'][i]); }
    // arms
    let rh, wd, lh; const shR = [-5.3 * bk, shY - 0.3, leanZ * 0.8], shL = [5.3 * bk, shY - 0.3, leanZ * 0.8];
    const wsw = walk ? Math.sin(ph) * 3.6 : 0;
    if (o.reach) { const r = att ? [2, 5, 7, 4][f] : 3 + Math.sin(ph) * 1.2, h = att ? [3, 4, -1, -2][f] : 0; rh = [-4.5 * bk, shY - 1 + h, 6 + r]; lh = [4.5 * bk, shY - 2.4 + h, 5 + r]; wd = [0, 0, 1]; }
    else if (att && o.bow) { lh = [3, shY - 1, 9]; rh = [-1.5, shY - 1, [5, 1, -1, 5][f]]; wd = [0, 1, 0]; }
    else if (att && o.cast) { rh = [-6.5, [20, 25, 25, 22][f] + up, [3, 5, 8, 8][f]]; lh = [5, [18, 22, 23, 20][f] + up, [4, 7, 10, 8][f]]; wd = norm([-0.1, 0.9, [0, 0.1, 0.5, 0.4][f]]); }
    else if (att) { rh = [ATT[f][0][0] * bk, ATT[f][0][1] + up - hunch * 0.3, ATT[f][0][2] + hunch * 0.5]; wd = norm(ATT[f][1]); lh = [6.8 * bk, 15.5 + up, [4, 3, -2, -3][f]]; }
    else { rh = [-7.3 * bk, 13.8 + up - br - hunch * 0.3, 3 + wsw + hunch * 0.6]; lh = [7.3 * bk, 13.8 + up - br - hunch * 0.3, 2.4 - wsw + hunch * 0.6]; wd = norm(o.cast ? [-0.06, 1, 0.12] : [-0.32, 0.78, 0.5]); if (o.bow) lh = [6, 16 + up, 6 - wsw * 0.3]; if (o.shield) lh = [6.6 * bk, 15.5 + up, 5 - wsw * 0.3]; if (sit) { rh = [-6, 16 + up, 5]; if (!o.bow && !o.shield) lh = [3, 14 + up, 7]; } }
    for (const [a, b, s] of [[shR, rh, -1], [shL, lh, 1]]) { const el = [(a[0] + b[0]) / 2 + s * 1.3 * bk, (a[1] + b[1]) / 2 - 0.8, (a[2] + b[2]) / 2 - 1.1]; const r = 1.9 * thin * bk; M.L(a, el, r, r * 0.88, arm, { n: 0.04 }); M.L(el, b, r * (o.sleeve ? 1.15 : 0.85), r * (o.sleeve ? 1.4 : 0.8), o.fore || arm); M.E(b[0], b[1], b[2], 1.6 * (thin < 1 ? 0.75 : 1) * bk, 1.6 * (thin < 1 ? 0.75 : 1) * bk, 1.6 * (thin < 1 ? 0.75 : 1) * bk, o.glove || skin); if (o.pad) M.E(a[0] + s * 0.5, a[1] + 0.8, a[2], 2.9 * bk, 2.2 * bk, 2.8 * bk, o.pad, { mt: o.padSoft ? 0 : 1 }); if (o.spike) M.L([a[0] + s, a[1] + 2, a[2]], [a[0] + s * 3, a[1] + 5.5, a[2]], 1, 0.3, '#ddd6c0'); }
    // head
    const hy = shY + 6 - hunch * 0.35, hz = leanZ * 1.1 + 0.4 + hunch * 0.4, hr = o.head || 1;
    const H = (x, y, z, a, b, c, col, q) => M.E(x * hr, hy + y * hr, hz + z * hr, a * hr, b * hr, c * hr, col, q);
    M.L([0, shY, leanZ * 0.8], [0, hy - 2, hz], 1.7 * thin, 1.6 * thin, skin);
    H(0, 0, 0, 3.7, 4, 3.8, skin, { n: o.sn || 0 });
    if (o.skull) { H(0, -3, 1.3, 2.4, 1.6, 2.2, skin); for (const s of [-1, 1]) { H(s * 1.5, 0.1, 3.2, 1.15, 1.2, 1, '#120c16'); H(s * 1.5, 0.1, 3.9, 0.55, 0.6, 0.5, o.eye || '#c8483a', { em: 0.85 }); } H(0, -1.7, 3.6, 0.5, 0.6, 0.5, '#120c16'); H(0, -3.2, 3.2, 1.7, 0.4, 0.5, '#3a3038'); }
    else if (o.eye) for (const s of [-1, 1]) H(s * 1.45, 0.3, 3.5, 0.8, 0.7, 0.7, o.eye, { em: 0.9 });
    else { for (const s of [-1, 1]) H(s * 1.4, 0.2, 3.5, 0.6, 0.85, 0.5, '#1a1218', { em: 0.3 }); H(0, -0.8, 3.8, 0.6, 0.7, 0.6, skin); }
    if (o.jaw) { H(0, -2.2, 3, 2, 0.7, 1.1, '#3a1212'); for (const s of [-1, 1]) H(s * 1.3, -1.9, 3.6, 0.4, 0.9, 0.4, '#e8e0c8'); }
    if (o.ears) for (const s of [-1, 1]) M.L([s * 3.2 * hr, hy + 0.3, hz], [s * 7.4 * hr, hy + 2.2, hz - 1.6], 1.4 * hr, 0.35, skin);
    if (o.beard) { H(0, -2.9, 2.4, 2.6, 2.4, 1.8, o.beard, { n: 0.1 }); }
    if (o.hair) { H(0, 1.4, -0.9, 4.1, 3.6, 3.8, o.hair, { n: 0.12 }); H(0, 3, 1, 3.6, 1.7, 3.1, o.hair, { n: 0.12 }); if (o.long) H(0, -2.5, -2.4, 3.6, 5, 2, o.hair, { n: 0.12 }); }
    if (o.helm) { H(0, 1.1, -0.5, 4.4, 4.3, 4.3, o.helm, { mt: 1 }); H(0, 0.4, 3.2, 3.2, 0.9, 1.5, '#151018'); for (const s of [-1, 1]) H(s * 1.4, 0.5, 4.2, 0.6, 0.5, 0.5, '#e8e8f8', { em: 0.75 }); M.B(0, hy + 0.2 * hr, hz + 4.2 * hr, 0.6, 2.6, 0.5, o.helm, { mt: 1 }); if (o.plume) for (let i = 0; i < 5; i++) H(0, 5.2 - i * 0.5, 1.6 - i * 1.7, 0.9, 1.7, 1.4, o.plume); }
    if (o.band) { H(0, 1.7, 0, 4.2, 0.9, 4.2, o.band, { mt: 1 }); H(0, 1.9, 4.1, 0.9, 0.9, 0.6, o.gem || '#e84a4a', { em: 0.85 }); }
    if (o.hood) { H(0, 0.9, -1.1, 4.7, 4.8, 4.4, o.hood, { n: 0.05 }); H(0, 3.3, 0.9, 3.9, 1.9, 3.6, o.hood, { n: 0.05 }); for (const s of [-1, 1]) H(s * 3.5, -0.8, 0.8, 1.2, 3.6, 2.6, o.hood); if (o.hoodPt) H(0, 3.4, -4.4, 1.7, 1.7, 2.4, o.hood); }
    if (o.hat) { H(0, 2.4, 0, 6.8, 0.8, 6.8, o.hat); for (let i = 0; i < 7; i++) { const t = i / 6; H(0, 3.2 + t * 8, -t * t * 3.4, lerp(3.9, 0.6, t), 1.6, lerp(3.9, 0.6, t), i === 0 ? o.trim || '#d8b04a' : o.hat); } }
    if (o.horns) for (const s of [-1, 1]) { const w = o.horns; M.L([s * 2.4 * hr, hy + 2.6 * hr, hz], [s * (3.6 + w) * hr, hy + (3.8 + w * 0.6) * hr, hz - 0.4], 1.25 * hr, 1 * hr, '#d9cda8'); M.L([s * (3.6 + w) * hr, hy + (3.8 + w * 0.6) * hr, hz - 0.4], [s * (3.4 + w * 0.8) * hr, hy + (5 + w * 1.9) * hr, hz + 1.2], 1 * hr, 0.3 * hr, '#efe6c8'); }
    if (o.crown) { H(0, 2.6, 0, 4.1, 1.1, 4.1, o.crown, { mt: 1 }); for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; M.L([Math.sin(a) * 3.6 * hr, hy + 3 * hr, hz + Math.cos(a) * 3.6 * hr], [Math.sin(a) * 4.1 * hr, hy + (i % 2 ? 5 : 6.4) * hr, hz + Math.cos(a) * 4.1 * hr], 0.8 * hr, 0.3 * hr, o.crown, { mt: 1 }); } H(0, 2.8, 4, 0.9, 0.9, 0.6, o.gem || '#e83a3a', { em: 0.88 }); }
    if (o.wings) { const fl = walk ? Math.sin(ph * 2) * 3 : att ? [4, 5, -2, 0][f] : br * 2; for (const s of [-1, 1]) { const a = [s * 2, shY, leanZ * 0.6 - 3], b = [s * 10 * o.wings, shY + 7 + fl, -5], c = [s * 15 * o.wings, shY - 3 + fl * 0.4, -7]; M.L(a, b, 1.1, 0.8, o.wingC); M.L(b, c, 0.8, 0.4, o.wingC); for (let i = 0; i <= 14; i++) { const t = i / 14, p = [lerp(a[0], c[0], t), (t < 0.6 ? lerp(a[1], b[1], t / 0.6) : lerp(b[1], c[1], (t - 0.6) / 0.4)), lerp(a[2], c[2], t)], len = (11 - t * 5) * (0.8 + 0.2 * Math.cos(t * TAU * 2)); M.L(p, [p[0] - s * 1.5, p[1] - len, p[2] + 0.5], 0.8, 0.5, o.wingM); } } }
    if (o.tail) { let p = [0, hipY, -2.5]; for (let i = 1; i <= 7; i++) { const t = i / 7, q = [Math.sin(t * 4 + ph) * 2.4, hipY - 7 * Math.sin(t * 2.4), -3 - t * 9]; M.L(p, q, 1.5 * (1 - t) + 0.45, 1.5 * (1 - t) + 0.35, o.tail); p = q; } }
    if (o.sack) { M.E(2.5, shY - 3, -6.2, 5.4, 5.8, 4.8, '#8a6236', { n: 0.08 }); M.E(1.6, shY + 2.4, -4.5, 1.8, 1.7, 1.8, '#6a4826'); M.E(3.6, shY - 0.4, -8.8, 1.3, 1.2, 1.2, '#ffd24a', { em: 0.85 }); }
    if (o.shield) { const c = [lh[0] + 1.2, lh[1] + 0.6, lh[2] + 1.4], r = euler(0.75, -0.1, 0); M.P(...c, [[r[2], 0.8], [r[2].map((v) => -v), 0.8], [r[0], 4.4], [r[0].map((v) => -v), 4.4], [r[1], 5.4], [norm([-0.75 * r[0][0] - 0.75 * r[1][0], -0.75 * r[1][1], -0.75 * r[0][2] - 0.75 * r[1][2]]), 5.2], [norm([0.75 * r[0][0] - 0.75 * r[1][0], -0.75 * r[1][1], 0.75 * r[0][2] - 0.75 * r[1][2]]), 5.2]], 9, o.shield, { mt: 1 }); M.E(...at(c, r[2], 0.8), 1.7, 1.7, 0.9, o.boss || '#d8b04a', { mt: 1 }); M.Bar(at(at(c, r[2], 0.75), r[1], -5), at(at(c, r[2], 0.75), r[1], 4.6), 0.5, 0.5, o.boss || '#d8b04a', { mt: 1 }); }
    if (o.bow) bow(M, lh, [0, 0, 1], att ? [2, 5, 7, 0][f] : 0);
    if (o.weapon) weapon(M, o.weapon, rh, wd, o.wp);
    if (o.orb && att) M.E(rh[0], rh[1] + 2, rh[2] + 4, 2.4, 2.4, 2.4, o.orb, { em: 0.9 });
  }

  // ---- players ----
  const RC = { normal: '#8a8f99', magic: '#5f86ee', rare: '#e8c040', unique: '#ff8a2a' };
  const WC = { '': '#aab0bc', normal: '#bcc2ce', magic: '#8fb0ff', rare: '#ffe48a', unique: '#ffb060' }, WG = { magic: '#8fc4ff', rare: '#fff0a0', unique: '#ff8a2a' };
  function heroOpt(hue, w, a, h, cls, sit) {
    const main = hsl(hue, 48, 40), dark = hsl(hue, 50, 26), trim = a && a !== 'normal' ? RC[a] : '#a88a4a', wp = { col: WC[w || ''], glow: WG[w] }, base = { sit, hair: ['#5a3820', '#2e2228', '#8a5a2a', '#c8a050', '#7a3018'][hash(hue | 0, 5) % 5] };
    const helm = h ? { helm: h === 'normal' ? '#8d95a5' : h === 'magic' ? '#7c94d0' : h === 'rare' ? '#d8b44a' : '#e08a3a', plume: h === 'normal' ? null : main, hair: null } : {};
    if (cls === 1) return { ...base, bulk: 1.12, top: a === 'unique' ? '#a8703a' : a === 'rare' ? '#b09448' : '#838b9c', plate: 1, arm: '#6c7486', fore: '#8b93a4', legs: '#4c5062', greave: '#8b93a4', pad: trim === '#a88a4a' ? '#98a0b2' : trim, belt: '#4a3020', buckle: trim, chest: main, cape: dark, weapon: 'sword', wp, shield: main, boss: trim, ...helm };
    if (cls === 2) return { ...base, robe: main, top: main, arm: main, sleeve: 1, trim, sash: trim, belt: dark, weapon: 'staff', cast: 1, wp: { col: { '': '#6ac8ff', normal: '#6ac8ff', magic: '#7a9aff', rare: '#ffe070', unique: '#ff8a3a' }[w || ''] }, beard: hue % 40 < 20 ? '#d8d4cc' : null, ...(h ? { hat: dark, trim: RC[h] } : { hood: dark, hoodPt: 1, hair: null }) };
    if (cls === 3) return { ...base, bulk: 0.94, top: '#6a4a2c', arm: main, fore: '#5a3c22', legs: '#4a3c30', boots: '#4a2e1a', belt: '#33201a', buckle: trim, chest: trim, cape: dark, quiver: 1, bow: 1, pad: a ? trim : null, ...(h ? { band: RC[h], long: 1 } : { hood: main, hoodPt: 1, hair: null }) };
    if (cls === 4) return { ...base, robe: '#d8d2c2', robeW: 6, top: '#d8d2c2', arm: '#d8d2c2', sleeve: 1, trim, sash: main, belt: trim, pad: main, padSoft: 1, cape: main, weapon: 'mace', wp, ...(h ? { band: RC[h] } : { hood: '#e6e0d0', hair: null }) };
    return { ...base, top: main, arm: '#c8b898', fore: '#6a4a30', legs: '#4a4256', belt: '#3a2416', buckle: trim, chest: dark, pad: a ? trim : null, cape: a && a !== 'normal' ? dark : null, weapon: 'sword', wp, ...helm };
  }
  const NPCO = {
    merchant: { bulk: 1.18, robe: '#6a3a6e', robeW: 6.8, top: '#7a4480', arm: '#c8a860', sleeve: 1, trim: '#d8b04a', belt: '#d8b04a', beard: '#8a5a30', hat: null, band: '#d8b04a', hair: '#8a5a30', gem: '#5ae08a' },
    smith: { bulk: 1.22, top: '#7a4a2c', arm: '#dba57e', legs: '#3a3440', belt: '#2a1a12', chest: '#4a2c1a', beard: '#4a3428', weapon: 'mace', wp: { col: '#70757f' }, glove: '#4a3020' },
  };

  // ---- monsters: [logical height for bars/hit tests, half width, canvas size, build] ----
  const BONE = '#d3cbae';
  const skel = (x) => ({ skin: BONE, thin: 1, ribs: 1, skull: 1, legs: BONE, boots: '#b0a88c', arm: BONE, ...x });
  const ogre = (x) => ({ bulk: 1.55, head: 1.15, hunch: 3, skin: '#a8763f', top: '#a8763f', arm: '#a8763f', legs: '#5a4030', boots: '#8a5f34', belt: '#4a2e1c', buckle: '#d8d2bc', eye: '#ffdf5a', jaw: 1, weapon: 'club', sn: 0.08, tn: 0.08, ...x });
  const HM = (o, k) => (yaw, an, f, q) => { const M = model(yaw, { ...q, k }); humanoid(M, o, an, f); return M; };
  function spider(yaw, an, f, q) {
    const M = model(yaw, { ...q, k: 0.95 }), ph = an === 'w' ? f / 6 * TAU : 0, r = an === 'a' ? [0, 3, 5, 2][f] : an === 'i' ? f * 0.4 : 0, c = '#4a5a34';
    M.E(0, 9.5, -7.5, 6.6, 5.8, 7.4, c, { n: 0.16 }); for (let i = 0; i < 4; i++) M.E(0, 15 - i * 0.7 - (i > 2 ? 1 : 0), -4.4 - i * 2.6, 1.6 - i * 0.2, 0.8, 1.1, '#b8e04a', { em: 0.78 });
    M.E(0, 8 + r * 0.6, 1.5, 4.2, 3.4, 4, '#3a4628', { n: 0.12 }); M.E(0, 8 + r, 5.6, 2.9, 2.5, 2.7, '#445230');
    for (const [x, y, s] of [[-1.3, 9.4, 0.8], [1.3, 9.4, 0.8], [-2.4, 8.8, 0.5], [2.4, 8.8, 0.5]]) M.E(x, y + r, 7.6, s, s, s, '#ff5030', { em: 0.92 });
    for (const s of [-1, 1]) { M.L([s * 1.1, 6.6 + r, 7.6], [s * 0.8, 3.8 + r, 9], 0.9, 0.3, '#d8d2bc'); for (let i = 0; i < 4; i++) { const a = -0.95 + i * 0.62, lp = ph + (i % 2 ? Math.PI : 0) + (s > 0 ? Math.PI : 0), li = an === 'w' ? Math.max(0, Math.sin(lp)) * 2.6 : (i === 3 ? r : 0), st = an === 'w' ? Math.cos(lp) * 1.8 : 0, kx = s * (3 + Math.cos(a) * 7), kz = 1 + Math.sin(a) * 9 + st; M.L([s * 3, 8, 1 + Math.sin(a) * 2.4], [kx, 14 + li, kz], 1.15, 0.95, '#38442a'); M.L([kx, 14 + li, kz], [s * (4 + Math.cos(a) * 12), 0.6 + li, 1 + Math.sin(a) * 14 + st], 0.95, 0.4, '#5c6c3c'); } }
    return M;
  }
  const MON = {
    skeleton: [30, 9, 60, HM(skel({ weapon: 'sword', wp: { col: '#a89a80' }, belt: '#5a3a26', pad: '#7a6248', eye: '#ff6a3a' }), 1)],
    archer: [30, 9, 60, HM(skel({ bow: 1, quiver: 1, hood: '#4a6236', cape: '#3a4e2a', belt: '#5a3a26', eye: '#b8ff5a' }), 1)],
    zombie: [30, 9, 60, HM({ skin: '#7f9a5c', top: '#66553e', arm: '#6f8a50', legs: '#474236', boots: '#6f8a50', reach: 1, hunch: 2.5, eye: '#ffe25a', wounds: 1, jaw: 1, hair: '#3a3a2a', sn: 0.12, tn: 0.14, bulk: 1.05 }, 1)],
    fallen: [23, 8, 52, HM({ skin: '#c4452c', top: '#a83420', arm: '#c4452c', legs: '#8a2a1a', boots: '#6a1e14', belt: '#5a3a1a', buckle: '#d8d2bc', head: 1.28, horns: 1.2, hunch: 2.5, eye: '#ffe44a', jaw: 1, ears: 1, weapon: 'dagger', wp: { col: '#c4cad6' } }, 0.76)],
    imp: [24, 10, 60, HM({ skin: '#a648c0', top: '#8a34a8', arm: '#a648c0', legs: '#6c2888', boots: '#4a1a60', head: 1.25, horns: 1.6, hunch: 2, eye: '#8affc8', jaw: 1, tail: '#8a34a8', wings: 0.75, wingC: '#5a2070', wingM: '#7a2c8c', reach: 1, up: 3 }, 0.72)],
    goblin: [24, 9, 56, HM({ skin: '#7fae3e', top: '#8a6a2c', arm: '#7fae3e', legs: '#5a4426', boots: '#3c2a1a', belt: '#3a2416', buckle: '#ffd24a', head: 1.3, ears: 1, hunch: 2.5, eye: '#fff06a', sack: 1, weapon: 'dagger', wp: { col: '#ffd86a' } }, 0.78)],
    necro: [33, 9, 64, HM({ robe: '#4a2670', robeW: 6.6, top: '#4a2670', arm: '#56307e', sleeve: 1, trim: '#8adf5a', sash: '#2c1448', skin: BONE, skull: 1, eye: '#9cff6a', hood: '#38195a', hoodPt: 1, pad: BONE, spike: 1, weapon: 'staff', wp: { col: '#8aff5a' }, cast: 1 }, 1.06)],
    wraith: [32, 10, 62, HM({ robe: '#4c78b8', robeW: 5, float: 4, up: 3, top: '#5a88c8', arm: '#6a9ad8', sleeve: 1, skin: '#24304e', eye: '#d8f8ff', hood: '#5a88c8', hoodPt: 1, reach: 1, glove: '#c8e8ff' }, 1.02), 0.8],
    demon: [44, 13, 92, HM({ bulk: 1.35, skin: '#b02c22', top: '#9a241e', arm: '#b02c22', legs: '#6c1814', boots: '#241014', greave: '#3a1a1c', belt: '#2c1412', buckle: '#d8b04a', chest: '#d0482c', head: 1.1, horns: 3.2, eye: '#ffd83a', jaw: 1, wings: 1, wingC: '#5c1616', wingM: '#7e201c', tail: '#8a201a', weapon: 'axe', wp: { col: '#e08a4a' }, spike: 1, pad: '#5a2020' }, 1.24)],
    ogre: [40, 13, 80, HM(ogre({}), 1.1)],
    boss: [58, 17, 124, HM(skel({ bulk: 1.25, thin: 1, crown: '#f0be3a', cape: '#7a1c24', pad: '#b8923c', spike: 1, belt: '#8a2c24', buckle: '#f0be3a', weapon: 'sword', wp: { col: '#c8b8b0', glow: '#ff4a2a' }, eye: '#ff3a20', shield: '#5a2a2e' }), 1.82)],
    boss2: [58, 17, 124, HM({ robe: '#8a1430', robeW: 7.6, top: '#a01c3a', arm: '#e0b8b0', fore: '#8a1430', skin: '#ecc8c0', eye: '#ff3a5a', hair: '#1e1220', long: 1, crown: '#d83a5a', gem: '#ffe04a', trim: '#e0a030', sash: '#4a0c20', pad: '#5a1028', spike: 1, cape: '#3a0c1e', weapon: 'staff', wp: { col: '#ff3a5a' }, cast: 1, wings: 0.8, wingC: '#4a1022', wingM: '#6a1a34' }, 1.72)],
    boss3: [60, 17, 124, HM({ robe: '#2c5a8a', robeW: 7.4, top: '#3a72a6', arm: '#4a86ba', sleeve: 1, skin: '#c8dce8', skull: 1, eye: '#6af0ff', crown: '#a8ecff', gem: '#ffffff', trim: '#c8f4ff', sash: '#183858', pad: '#a8dcf4', spike: 1, cape: '#1c3c64', weapon: 'staff', wp: { col: '#8af0ff' }, cast: 1 }, 1.78)],
    boss4: [60, 20, 132, HM(ogre({ skin: '#b8703a', top: '#8a4a26', arm: '#b8703a', crown: '#f0be3a', cape: '#6a2418', pad: '#6a6068', spike: 1, belt: '#3a2016', buckle: '#f0be3a', eye: '#ff9a2a', weapon: 'axe', wp: { col: '#d8c0a0' }, horns: 1.6 }), 1.62)],
    spider: [21, 13, 66, spider],
  };
  const monKind = (m) => m.v === 3 ? 'boss4' : m.v === 2 ? 'boss3' : m.v ? 'boss2' : m.ty;
  // At most a few new frames are rendered per screen refresh; until then the closest finished frame stands in.
  let budget = 1e9; const last = new Map();
  const spend = (k1, k2, make) => { const alt = budget <= 0 && (last.get(k1) || last.get(k2)); if (alt) return [alt, false]; budget--; const c = make(); last.set(k1, c); last.set(k2, c); return [c, true]; };
  const FR = { i: 2, w: 6, a: 4, d: 4 };
  const q8 = (dir) => ((Math.round(dir / (TAU / 8)) % 8) + 8) % 8;
  let cache = new Map(), heroCache = new Map();
  const poseOf = (an, f) => an === 'd' ? { an: 'i', f: 0, q: { fall: [0.5, 1.05, 1.42, 1.5][f] } } : { an, f, q: {} };
  function mon(kind, dir, an, f) {
    const K = MON[kind] ? kind : 'skeleton', d = q8(dir); f %= FR[an]; const key = K + d + an + f; let c = cache.get(key); if (c) return c;
    const [, , sz, build, alpha] = MON[K], p = poseOf(an, f), ay = Math.round(an === 'd' ? sz * 0.62 : sz * 0.8); const [im, ok] = spend(K + d + (an === 'd'), K + (an === 'd'), () => render(build(d * TAU / 8, p.an, p.f, p.q), sz, sz, sz / 2, ay, { alpha })); if (ok) cache.set(key, im); return im;
  }
  function hero(o, dir, an, f) {
    const hue = Math.round((o.hue || 0) / 15) * 15, d = q8(dir); f %= FR[an]; const key = [hue, o.w, o.ar, o.hr, o.c, o.npc, o.sit ? 1 : 0, d, an, f].join(); let c = heroCache.get(key); if (c) return c;
    if (heroCache.size > 900) { heroCache = new Map(); last.clear(); }
    const who = ['h', hue, o.w, o.ar, o.hr, o.c, o.npc, o.sit ? 1 : 0, an === 'd'].join();
    const [im, ok] = spend(who + d, who, () => { const p = poseOf(an, f), M = model(d * TAU / 8, p.q); humanoid(M, o.npc ? NPCO[o.npc] : heroOpt(hue, o.w, o.ar, o.hr, o.c | 0, o.sit), p.an, p.f); return render(M, 64, 64, 32, an === 'd' ? 40 : 50); });
    if (ok) heroCache.set(key, im); return im;
  }
  const white = new WeakMap();
  const flash = (img) => { let c = white.get(img); if (!c) { c = mk(img.width, img.height, (g) => { g.drawImage(img, 0, 0); g.globalCompositeOperation = 'source-atop'; g.fillStyle = 'rgba(255,240,225,0.78)'; g.fillRect(0, 0, img.width, img.height); }); c.lw = img.lw; c.lh = img.lh; c.ax = img.ax; c.ay = img.ay; white.set(img, c); } return c; };

  // ---- four-legged animals ----
  const beasts = new Map();
  function beast(kind, dir, an, f) {
    const d = q8(dir); f %= FR[an]; const key = kind + d + an + f; let c = beasts.get(key); if (c) return c;
    const wolf = kind === 'wolf', M = model(d * TAU / 8, { k: wolf ? 0.62 : 1 }), ph = an === 'w' ? f / 6 * TAU : 0, col = wolf ? '#7e8494' : kind === 'gold' ? '#e0b040' : '#7a4c2c', dk = wolf ? '#4c5060' : kind === 'gold' ? '#fff0b0' : '#2e1c14', b = an === 'w' ? Math.abs(Math.sin(ph)) * 0.9 : an === 'i' ? f * 0.3 : 0, y = 14 + b;
    M.E(0, y, -1, 4.4, 4.6, 9.4, col, { n: wolf ? 0.14 : 0.04 }); M.E(0, y + 0.6, 6, 4.4, 5, 4.6, col, { n: wolf ? 0.14 : 0.04 });
    for (const [sx, sz, o] of [[-1, 7, 0], [1, 7, Math.PI], [-1, -7, Math.PI], [1, -7, 0]]) { const sw = an === 'w' ? Math.sin(ph + o) * 4.5 : 0, li = an === 'w' ? Math.max(0, Math.cos(ph + o)) * 2.5 : 0; M.L([sx * 2.6, y - 2, sz], [sx * 2.8, 7 + li * 0.6, sz + sw * 0.4 + (sz < 0 ? -1 : 1)], 2, 1.3, col); M.L([sx * 2.8, 7 + li * 0.6, sz + sw * 0.4 + (sz < 0 ? -1 : 1)], [sx * 2.8, 1 + li, sz + sw], 1.3, 1.2, wolf ? col : dk); }
    if (wolf) { M.L([0, y + 2, 8], [0, y + 5, 12], 3.4, 3, col, { n: 0.14 }); M.E(0, y + 6, 13, 3.6, 3.3, 3.6, col, { n: 0.1 }); M.L([0, y + 5, 15], [0, y + 4.4, 19], 1.9, 1.3, '#a0a6b4'); M.E(0, y + 5, 20, 0.9, 0.8, 0.8, '#15121a'); for (const s of [-1, 1]) { M.L([s * 2.2, y + 8.4, 12], [s * 2.6, y + 12.4, 11.6], 1.3, 0.3, dk); M.E(s * 1.6, y + 7, 16, 0.7, 0.7, 0.7, an === 'a' ? '#ff5a3a' : '#ffd24a', { em: 0.9 }); } M.L([0, y + 1, -10], [0, y - 1 + Math.sin(ph) * 2, -18], 2.2, 0.9, dk, { n: 0.14 }); }
    else { M.L([0, y + 2, 8], [0, y + 12, 13], 3.6, 2.6, col); M.L([0, y + 13, 13.5], [0, y + 9, 19.5], 2.6, 1.8, col); M.E(0, y + 8.6, 20, 1.8, 1.6, 1.5, kind === 'gold' ? '#fff0b0' : '#4a2c1c'); for (const s of [-1, 1]) { M.L([s * 1.4, y + 15, 12.6], [s * 1.8, y + 18.2, 12.4], 1, 0.3, col); M.E(s * 2.2, y + 12.8, 15.5, 0.6, 0.7, 0.7, '#120c10'); } for (let i = 0; i < 6; i++) M.E(0, y + 15 - i * 2, 10.6 - i * 1.1, 1.1, 1.8, 1.8, dk, { n: 0.12 }); M.L([0, y + 2, -10], [0, y - 7, -13 - Math.sin(ph) * 1.5], 1.8, 1.1, dk, { n: 0.12 }); M.E(0, y + 4.4, 0, 3.8, 1.3, 4.4, '#8a2c24'); M.E(0, y + 5.2, -3.4, 2.8, 1.5, 1, '#5a2a18'); for (const s of [-1, 1]) M.E(s * 4.4, y, 0.5, 0.8, 4, 3, '#8a2c24'); }
    c = render(M, wolf ? 48 : 72, wolf ? 40 : 64, wolf ? 24 : 36, wolf ? 28 : 48); beasts.set(key, c); return c;
  }

  // ---- scenery (lazy) ----
  const lazy = new Map(), once = (k, fn) => { let c = lazy.get(k); if (!c) { c = fn(); lazy.set(k, c); } return c; };
  function rockShape(M, r, x, y, z, s, col, q) { const pl = [[[0, 1, 0], s * (0.6 + r() * 0.3)], [[0, -1, 0], s]]; const n = 7, a0 = r() * TAU; for (let i = 0; i < n; i++) { const a = a0 + i / n * TAU + r() * 0.4; pl.push([[Math.cos(a), 0.1 + r() * 0.35, Math.sin(a)], s * (0.72 + r() * 0.24)]); if (i % 2) pl.push([[Math.cos(a), 1 + r() * 0.7, Math.sin(a)], s * (0.72 + r() * 0.14)]); } M.P(x, y, z, pl, s * 1.75, col, q); }
  const RK = ['#6e6a72', '#6b6e68', '#7c6a56', '#5c4c54', '#8fb0cc', '#54302c'];
  const rock = (zn, v, big) => once('r' + zn + v + (big ? 'b' : ''), () => {
    const M = model(0), r = rng(v * 17 + zn * 131 + (big ? 7 : 1)), c = RK[zn], q = { n: 0.09, cap: zn === 4 ? '#e4eef8' : zn === 1 && v !== 1 ? '#56743a' : 0 }, s = big ? 13 : 9.5;
    rockShape(M, r, 0, s * 0.5, 0, s, c, q); rockShape(M, r, -9 + r() * 3, 4, 5, 6 + r() * 2, c, q); rockShape(M, r, 9 - r() * 3, 3.5, 3, 5.5 + r() * 2, c, q); if (big) rockShape(M, r, 3 - r() * 6, 17, -3, 8.5, c, q); rockShape(M, r, 4, 1.5, 10, 2.6, c, q);
    if (zn === 4) { for (let i = 0; i < 2 && !big; i++) { const a = r() * 5; M.P(-8 + i * 15, 5, 7 - i * 2, [[[1, 0.1, 0], 1.6], [[-1, 0.1, 0], 1.6], [[0, 0.1, 1], 1.6], [[0, 0.1, -1], 1.6], [[Math.cos(a), 1.2, Math.sin(a)], 7], [[0, -1, 0], 7]], 12, '#8adcff'); } }
    if (zn === 5) for (let i = 0; i < 6; i++) M.E(-7 + r() * 14, 1 + r() * 4, 8 + r() * 3, 1.6 + r() * 2, 0.7, 0.9, '#ff7a1e', { em: 0.8 + r() * 0.15 });
    return render(M, 48, 52, 24, 38);
  });
  const tree = (zn, v) => once('t' + zn + v, () => {
    const M = model(0), r = rng(v * 29 + zn * 53 + 3), W = 60, H = 88;
    if (zn <= 1 && v % 3 !== 2) { // broad oak
      const h = 24 + r() * 6, lean = r() * 6 - 3; M.L([0, 0, 0], [lean, h, 0], 3.2, 2, '#5a3d28', { n: 0.14 }); for (let i = 0; i < 4; i++) { const a = i * 1.6 + r(); M.L([Math.cos(a) * 1.5, 1, Math.sin(a) * 1.5], [Math.cos(a) * 6, 0, Math.sin(a) * 6], 1.8, 0.7, '#4c3220'); }
      for (let i = 0; i < 4; i++) { const a = i * 1.7 + r(); M.L([lean * 0.7, h - 7, 0], [lean + Math.cos(a) * 9, h + 6, Math.sin(a) * 9], 1.5, 0.8, '#5a3d28'); }
      const cs = [['#2f5a2a', '#3a6a2e'], ['#36602c', '#44702e'], ['#2a5230', '#356236']][v % 3]; for (let i = 0; i < 17; i++) { const a = i * 2.4, q = Math.sqrt(i / 17) * 12, s = 5 + r() * 3.4; M.E(lean + Math.cos(a) * q, h + 9 + r() * 10 - q * 0.45, Math.sin(a) * q, s, s * 0.82, s, cs[i % 2], { n: 0.42 }); }
    } else if (zn <= 1 || zn === 4) { // pine, snowy in the ice fields
      const h = 50 + r() * 8; M.L([0, 0, 0], [0, 16, 0], 2.6, 2, '#4e3524', { n: 0.12 }); const T = 7; for (let i = 0; i < T; i++) { const t = i / T, R = lerp(15, 3, t), y = lerp(12, h, t); for (let k = 0; k < 9; k++) { const a = k / 9 * TAU + i * 0.5; M.L([0, y + 6, 0], [Math.cos(a) * R, y - 1 - r() * 1.5, Math.sin(a) * R], 2.8 * (1 - t * 0.5), 1.1, zn === 4 ? '#3c6a68' : '#27503a', { n: 0.3 }); if (zn === 4) M.E(Math.cos(a) * R * 0.66, y + 2.7, Math.sin(a) * R * 0.66, 3.2 * (1 - t * 0.4), 1.2, 3.2 * (1 - t * 0.4), '#eaf4ff', { n: 0.08 }); } } M.L([0, h, 0], [0, h + 7, 0], 2.4, 0.4, zn === 4 ? '#eaf4ff' : '#2f5c40');
    } else { // dead trees: bleached in the wastes, charred in the ash and hell zones
      const c = zn === 2 ? '#7c6248' : zn === 3 ? '#3e3238' : '#38201e', br = (p, d, l, w, k) => { const e = [p[0] + d[0] * l, p[1] + d[1] * l, p[2] + d[2] * l]; M.L(p, e, w, w * 0.62, c, { n: 0.14 }); if (zn !== 2 && k < 2 && r() < 0.8) M.E(...e, w * 0.8, w * 0.8, w * 0.8, '#ff7a22', { em: 0.82 }); if (k > 0) for (let i = 0; i < (k > 2 ? 3 : 2); i++) br(e, norm([d[0] + (r() - 0.5) * 1.9, d[1] * 0.8 + (r() - 0.2) * 0.6, d[2] + (r() - 0.5) * 1.9]), l * (0.6 + r() * 0.2), w * 0.62, k - 1); };
      br([0, 0, 0], norm([(r() - 0.5) * 0.5, 1, (r() - 0.5) * 0.3]), 19 + r() * 5, 3, 3); for (let i = 0; i < 4; i++) { const a = i * 1.6 + r(); M.L([0, 1.4, 0], [Math.cos(a) * 7, 0, Math.sin(a) * 7], 1.8, 0.6, c); }
      if (zn === 5) for (let i = 0; i < 4; i++) M.E((r() - 0.5) * 2, 3 + i * 4, 2.6, 0.8, 1.6, 0.8, '#ff6a1a', { em: 0.85 });
    }
    return render(M, W, H, W / 2, H - 12);
  });
  // dungeon wall blocks: one tile wide, brick / cave rock / ice / obsidian
  const WALL = [['#6a6270', '#4c4654', 'brick'], ['#5a4e48', '#3e3634', 'rough'], ['#86a2b8', '#5a7890', 'brick'], ['#4a2c2e', '#30191e', 'lava']];
  const wall = (th, low, v) => once('w' + th + (low ? 'l' : 'h') + v, () => {
    const H = low ? 9 : 30, [ct, cs, st] = WALL[th], A = ramp(ct), B = ramp(cs), PW = 32 * RS, PH = (16 + H) * RS;
    const c = mk(PW, PH, (g) => {
      const im = g.createImageData(PW, PH), d = im.data, hw = 16 * RS, hh = 8 * RS;
      for (let y = 0; y < PH; y++) for (let x = 0; x < PW; x++) {
        const ux = Math.abs(x + 0.5 - hw) / hw, yT = (y + 0.5) / hh; let t, R = A; const nn = ((hash(x >> 1, (y >> 1) + v * 97) & 255) / 255 - 0.5), n2 = ((hash((x >> 3) + v * 5, (y >> 2) + th * 9) & 255) / 255 - 0.5);
        if (Math.abs(yT - 1) + ux <= 1) { t = 0.6 + nn * 0.1 + n2 * 0.12; if (Math.abs(yT - 1) + ux > 0.88) t += yT > 1 ? 0.2 : 0.06; if (th === 2) t += 0.16; }
        else if (y + 0.5 > hh * (2 - ux) && y + 0.5 < H * RS + hh * (2 - ux)) {
          const left = x < hw, vv = (y + 0.5) - hh * (2 - ux), u = left ? x : PW - x; R = B; t = (left ? 0.68 : 0.42) + nn * 0.1; const row = Math.floor(vv / 11), br = Math.floor((u + (row & 1) * 8) / 16);
          if (st === 'brick') { const m = ((vv % 11) + 11) % 11, k = (u + (row & 1) * 8) % 16; t += ((hash(br + v * 7, row + (left ? 3 : 90)) & 255) / 255 - 0.5) * 0.2; if (m < 1.4 || k < 1.4) t -= 0.26; else if (m < 3 || k < 2.6) t += 0.12; } else { const lx = u + Math.sin(vv * 0.21 + v) * 3, ly = vv + Math.sin(u * 0.3 + v * 2) * 3, c1 = Math.floor(ly / 13), c2 = Math.floor((lx + (c1 & 1) * 9) / 15), mx = (lx + (c1 & 1) * 9) - c2 * 15, my = ly - c1 * 13; t += ((hash(c2 + v * 5, c1 + (left ? 2 : 60)) & 255) / 255 - 0.5) * 0.26; if (mx < 1.6 || my < 1.6) t -= 0.24; else if (my < 4 || mx < 3) t += 0.13; }
          t -= clamp(vv / (H * RS), 0, 1) * 0.2; if (vv < 2) t += 0.22;
          if (st === 'lava' && Math.abs(Math.sin(u * 0.19 + v * 2.1 + Math.sin(vv * 0.17) * 1.4)) < 0.09 && vv > 8) { R = ramp('#ff7a1e'); t = 0.72 + nn * 0.3; }
          if (th === 1 && vv > H * RS * (0.72 + 0.16 * Math.sin(u * 0.4 + v * 2)) && nn > -0.3) R = ramp('#566e34');
        } else continue;
        const q = R[clamp(Math.floor(t * 8), 0, 7)], j = (y * PW + x) * 4; d[j] = q[0]; d[j + 1] = q[1]; d[j + 2] = q[2]; d[j + 3] = 255;
      } g.putImageData(im, 0, 0);
    }); c.lw = 32; c.lh = 16 + H; c.ax = 16; c.ay = H + 8; return c;
  });
  const prop = (k, v = 0) => once('p' + k + v, () => {
    const M = model(k === 'stall' ? 0.785 : k === 'chest' ? 0.5 : 0); const box = (x, y, z, a, b, c, col, q) => M.B(x, y, z, a, b, c, col, q);
    if (k === 'chest') { box(0, 3.6, 0, 7, 3.6, 4.6, '#7a4c28', { n: 0.08 }); for (let i = 0; i <= 6; i++) { const a = i / 6 * Math.PI; box(0, 7 + Math.sin(a) * 3.4, Math.cos(a) * 3.8, 7, 1.1, 1.3, '#8e5c32', { r: euler(0, a - Math.PI / 2, 0) }); } for (const x of [-5.4, 5.4]) { box(x, 4, 0, 0.9, 4, 5, '#d0a040', { mt: 1 }); M.E(x, 7.4, 0, 1, 4, 4.9, '#d0a040', { mt: 1 }); } box(0, 7, 4.9, 1.6, 2, 0.7, '#f0c850', { mt: 1 }); return render(M, 32, 30, 16, 22); }
    if (k === 'shrine') { const c = ['#ff6a3a', '#5ad0ff', '#c58aff', '#6aff8a'][v]; M.E(0, 0.8, 0, 9.5, 1.5, 9.5, '#5c5866', { n: 0.1 }); M.E(0, 2.6, 0, 7, 1.5, 7, '#6c6878', { n: 0.1 }); M.L([0, 3, 0], [0, 14, 0], 3.6, 2.6, '#767284', { n: 0.08 }); M.E(0, 15, 0, 5, 1.6, 5, '#8a8698'); for (let i = 0; i < 4; i++) { const a = i * TAU / 4 + 0.4; M.L([Math.cos(a) * 4, 15.4, Math.sin(a) * 4], [Math.cos(a) * 4.6, 21, Math.sin(a) * 4.6], 1, 0.4, '#8a8698'); } M.P(0, 23.5, 0, [[[1, 0.6, 0.2], 2.8], [[-1, 0.6, 0.2], 2.8], [[0.2, 0.6, 1], 2.8], [[0, 0.6, -1], 2.8], [[1, -0.6, 0.2], 2.8], [[-1, -0.6, 0.2], 2.8], [[0.2, -0.6, 1], 2.8], [[0, -0.6, -1], 2.8]], 7, c, { em: 0.72 }); M.E(-1, 24.6, 2.4, 0.9, 1.6, 0.8, c, { em: 0.97 }); return render(M, 36, 44, 18, 34); }
    if (k === 'herb') { for (let i = 0; i < 7; i++) { const a = i * 0.9; M.L([0, 0, 0], [Math.cos(a) * 4.6, 5 + (i % 3) * 1.6, Math.sin(a) * 4.6], 0.9, 1.3, i % 2 ? '#4aa646' : '#35843a'); } for (const [x, y, z] of [[0, 9.6, 0], [3, 8, 2], [-3, 8.2, 1]]) { M.L([0, 1, 0], [x, y, z], 0.5, 0.5, '#4aa646'); M.E(x, y + 0.6, z, 1.5, 1.3, 1.5, '#f4ec6a', { em: 0.82 }); } return render(M, 24, 24, 12, 18); }
    if (k === 'torch') { M.L([0, 0, 0], [0, 25, 0], 1.5, 1.1, '#5a3d28', { n: 0.1 }); for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; M.L([0, 23, 0], [Math.cos(a) * 3.2, 28, Math.sin(a) * 3.2], 0.6, 0.6, '#6a6a78', { mt: 1 }); } M.E(0, 25.6, 0, 2.6, 0.9, 2.6, '#4a4a56', { mt: 1 }); for (let i = 0; i < 5; i++) { const a = i * 1.26; rockShape(M, rng(i + 3), Math.cos(a) * 2.8, 0.8, Math.sin(a) * 2.8, 1.7, '#6e6a72', {}); } return render(M, 20, 36, 10, 30); }
    if (k === 'fire') { for (let i = 0; i < 11; i++) { const a = i / 11 * TAU; rockShape(M, rng(i + 1), Math.cos(a) * 10, 1.6, Math.sin(a) * 10, 2.7, '#7a757e', { n: 0.08 }); } M.E(0, 0.3, 0, 8.6, 0.8, 8.6, '#2c1c18', { n: 0.3 }); for (let i = 0; i < 5; i++) { const a = i * 1.26 + 0.3; M.L([Math.cos(a) * 7, 1, Math.sin(a) * 7], [-Math.cos(a) * 1.4, 6, -Math.sin(a) * 1.4], 1.5, 1.2, '#5c3a22', { n: 0.16 }); } for (let i = 0; i < 9; i++) M.E(Math.cos(i * 2.4) * i * 0.6, 1.4, Math.sin(i * 2.4) * i * 0.6, 1.2, 0.8, 1.2, '#ff7a1e', { em: 0.7 + (i % 3) * 0.1 }); return render(M, 36, 28, 18, 18); }
    if (k === 'stall') { for (const [x, z] of [[-11, -6], [11, -6], [-11, 6], [11, 6]]) box(x, z > 0 ? 11 : 13, z, 0.8, z > 0 ? 11 : 13, 0.8, '#6a4628'); box(0, 7.5, 4, 12, 1, 4, '#8a5e36', { n: 0.08 }); box(0, 3.5, 7, 12, 3.6, 0.6, '#6e4828', { n: 0.08 }); const r = euler(0, -0.27, 0); for (let i = 0; i < 8; i++) box(-10.5 + i * 3, 24, 0, 1.55, 0.7, 9.5, i % 2 ? '#e4dcc4' : '#a8322c', { r: euler(0, 0.27, 0) }); for (let i = 0; i < 6; i++) { const x = -9 + i * 3.6; if (i % 2) M.E(x, 10.2, 4, 1.4, 1.7, 1.4, ['#d83a3a', '#3a6ad8', '#4ac86a'][i >> 1], { mt: 1 }); else M.E(x, 9.6, 5, 1.7, 1.2, 1.7, '#d8b04a', { mt: 1 }); } return render(M, 52, 54, 26, 42); }
    if (k === 'anvil') { M.L([0, 0, 0], [0, 6, 0], 4.4, 4, '#6a4628', { n: 0.12 }); box(0, 8, 0, 2.4, 1.6, 2, '#5c6270', { mt: 1 }); box(0, 10.6, 0, 5.4, 1.3, 2.4, '#737a8a', { mt: 1 }); M.L([5, 10.8, 0], [9, 11.4, 0], 1.8, 0.4, '#737a8a', { mt: 1 }); return render(M, 32, 28, 16, 20); }
    if (k === 'forge') { box(0, 6, 0, 9, 6, 7, '#6c6068', { n: 0.16 }); box(0, 21, -3, 4, 11, 3.6, '#5e545c', { n: 0.16 }); box(0, 12.6, 0, 9.6, 1, 7.6, '#7c7078', { n: 0.1 }); box(0, 6, 7, 4, 3.6, 0.6, '#1a1014'); for (let i = 0; i < 7; i++) M.E(-3 + i, 3.6 + (i % 3), 7.6, 1.2, 1.3 + (i % 2), 0.5, '#ff8a22', { em: 0.7 + (i % 3) * 0.12 }); return render(M, 40, 48, 20, 38); }
    if (k === 'crate') { box(-3, 5, 0, 5, 5, 5, '#8a6236', { n: 0.08, r: euler(0.4, 0, 0) }); box(-3, 13, -0.5, 3.8, 3.4, 3.8, '#7a5430', { n: 0.08, r: euler(0.9, 0, 0) }); for (let i = 0; i < 6; i++) { const y = 1 + i * 1.8, q = 4.3 + Math.sin(i / 5 * Math.PI) * 0.9; M.E(8, y, 3, q, 1.5, q, i === 1 || i === 4 ? '#6a6a76' : '#7a4c28', i === 1 || i === 4 ? { mt: 1 } : { n: 0.08 }); } return render(M, 40, 36, 20, 26); }
    if (k === 'pillar') { box(0, 1.6, 0, 5.4, 1.6, 5.4, '#7a7680', { n: 0.1 }); M.L([0, 3, 0], [0, 23 - v * 9, 0], 3.7, 3.3, '#8a8690', { n: 0.1 }); if (!v) { box(0, 25, 0, 5, 1.5, 5, '#7a7680', { n: 0.1 }); for (let i = 0; i < 3; i++) M.E(Math.cos(i * 2) * 4, 27 - i * 5, 3.4, 2.4, 1.6, 1.4, '#4a6a30', { n: 0.3 }); } return render(M, 28, 44, 14, 36); }
    return render(M, 8, 8, 4, 6);
  });
  // small ground details baked into the terrain
  const decor = (k, v) => once('d' + k + v, () => {
    const M = model(v * 1.3), r = rng(v * 11 + k.length * 7);
    if (k === 'tuft') for (let i = 0; i < 8; i++) { const a = r() * TAU, l = 2 + r() * 2.5; M.L([Math.cos(a), 0, Math.sin(a)], [Math.cos(a) * l, 3 + r() * 4, Math.sin(a) * l], 0.7, 0.3, i % 2 ? '#4c7a34' : '#3a6430'); }
    else if (k === 'flower') for (let i = 0; i < 4; i++) { const x = r() * 9 - 4.5, z = r() * 7 - 3.5, h = 2.5 + r() * 2; M.L([x, 0, z], [x, h, z], 0.45, 0.4, '#4c7a34'); M.E(x, h + 0.7, z, 1.2, 0.9, 1.2, ['#e8dff0', '#d8c04a', '#b87ad0'][v % 3]); }
    else if (k === 'shroom') for (const [x, z, s] of [[0, 0, 1], [4, 2, 0.7], [-3, 3, 0.6]]) { M.L([x, 0, z], [x, 3 * s, z], 0.9 * s, 0.8 * s, '#e0d6bc'); M.E(x, 3.7 * s, z, 2.6 * s, 1.6 * s, 2.6 * s, v % 2 ? '#5aa0c8' : '#c04434'); }
    else if (k === 'bones') { M.L([-5, 0.8, 2], [3, 0.8, 4], 0.8, 0.8, BONE); M.L([-3, 0.9, 5], [2, 0.9, -1], 0.7, 0.7, '#b8b094'); M.E(3, 2, -1.5, 2.5, 2.3, 2.6, BONE); for (const s of [-1, 1]) M.E(3 + s, 2.2, 1, 0.7, 0.8, 0.5, '#1c141c'); }
    else if (k === 'ribs') { M.L([-7, 0.8, 0], [7, 0.8, 0], 0.9, 0.6, BONE); for (let i = 0; i < 5; i++) for (const s of [-1, 1]) { const x = -5 + i * 2.4; M.L([x, 0.8, 0], [x, 4, s * 3.4], 0.6, 0.5, BONE); M.L([x, 4, s * 3.4], [x, 6, s * 1.6], 0.5, 0.3, BONE); } }
    else if (k === 'stones') for (let i = 0; i < 4; i++) rockShape(M, r, r() * 12 - 6, 0.8, r() * 8 - 4, 1.4 + r() * 1.5, '#77727a', {});
    else if (k === 'ember') for (let i = 0; i < 5; i++) { const x = r() * 12 - 6, z = r() * 8 - 4; rockShape(M, r, x, 0.6, z, 1.6 + r(), '#3a2a30', {}); if (i % 2) M.E(x, 1.8, z + 0.6, 0.9, 0.7, 0.9, '#ff7a22', { em: 0.85 }); }
    else if (k === 'crystal') for (let i = 0; i < 4; i++) { const h = 3 + r() * 5, x = r() * 7 - 3.5, z = r() * 5 - 2.5; M.L([x, 0, z], [x + (r() - 0.5) * 4, h, z], 1.3, 0.3, '#8fdcff', { mt: 1 }); }
    else if (k === 'web') for (let i = 0; i < 7; i++) { const a = i / 7 * TAU; M.L([0, 0.3, 0], [Math.cos(a) * 9, 0.3, Math.sin(a) * 9], 0.35, 0.3, '#b8b8c4'); const b = (i + 1) / 7 * TAU; for (const q of [4, 7]) M.L([Math.cos(a) * q, 0.3, Math.sin(a) * q], [Math.cos(b) * q, 0.3, Math.sin(b) * q], 0.3, 0.3, '#a0a0b0'); }
    return render(M, 28, 24, 14, 15, { noOut: k === 'web' });
  });

  // ---- ground items ----
  function dropIcon(kind, rarity) {
    return once('i' + kind + rarity, () => {
      const M = model(0.4), c = RC[rarity] || '#a8a8b0', steel = rarity === 'normal' ? '#b4bac6' : c;
      if (kind === 'gold') { const r = rng(4); for (let i = 0; i < 16; i++) { const q = Math.sqrt(i / 16) * 6, a = i * 2.4; M.E(Math.cos(a) * q, 0.7 + (1 - q / 6) * 3.2, Math.sin(a) * q, 1.7, 0.7, 1.7, '#f0bc38', { mt: 1, r: euler(r(), r() * 0.6, r() * 0.6) }); } }
      else if (kind.startsWith('potion')) { const l = kind === 'potion-hp' ? '#d8323a' : kind === 'potion-mp' ? '#3468dc' : '#b04ad8'; M.E(0, 4, 0, 4, 4, 4, l, { mt: 1 }); M.L([0, 7, 0], [0, 10, 0], 1.6, 1.4, '#c8d4dc', { mt: 1 }); M.E(0, 11, 0, 1.6, 1, 1.6, '#8a5c34'); M.E(-1.4, 5.8, 3, 0.9, 1.2, 0.6, '#ffffff', { em: 0.95 }); }
      else if (kind === 'weapon') weapon(M, 'sword', [-6, 1.2, 5], norm([0.8, 0.1, -0.6]), { col: steel, glow: WG[rarity] });
      else if (kind === 'helm') { M.E(0, 4, 0, 4.6, 4.6, 4.6, steel, { mt: 1 }); M.E(0, 3, 3.6, 3, 1, 1.4, '#151018'); M.E(0, 1.2, 0, 4.9, 0.9, 4.9, '#6a5030'); }
      else if (kind === 'armor') { M.E(0, 4.4, 0, 5, 5, 3, steel, { mt: 1 }); for (const s of [-1, 1]) M.E(s * 5.2, 7.4, 0, 2.4, 1.9, 2.4, steel, { mt: 1 }); M.E(0, 9, 0.6, 1.9, 1, 1.9, '#1c141c'); M.B(0, 4.4, 2.9, 0.6, 4, 0.5, '#d8b04a', { mt: 1 }); }
      else if (kind === 'boots') for (const s of [-1, 1]) { M.L([s * 2.8, 6.5, -1], [s * 2.8, 1.6, -1], 1.9, 1.7, rarity === 'normal' ? '#7a4e2c' : c); M.E(s * 2.8, 1.4, 1.2, 1.8, 1.4, 3.2, rarity === 'normal' ? '#7a4e2c' : c); }
      else if (kind === 'ring') { for (let i = 0; i < 14; i++) { const a = i / 14 * TAU; M.E(Math.cos(a) * 3.2, 4 + Math.sin(a) * 3.2, 0, 1, 1, 1, '#f0c850', { mt: 1 }); } M.E(0, 8.2, 0, 1.7, 1.5, 1.7, rarity === 'normal' ? '#d8e4f0' : c, { em: 0.85 }); }
      else { M.B(0, 3.4, 0, 5, 3.4, 4, '#7a5230', { n: 0.08 }); M.B(0, 3.4, 0, 1, 3.7, 4.3, steel, { mt: 1 }); }
      return render(M, 26, 24, 13, 18);
    });
  }

  // render scenery ahead of time, one piece per call, so that entering a new area does not stutter
  const queue = []; for (const z of [1, 2, 3, 4, 5]) { for (let v = 0; v < 6; v++) queue.push(() => tree(z, v)); for (let v = 0; v < 3; v++) queue.push(() => rock(z, v, false), () => rock(z, v, true)); }
  for (let t = 0; t < 4; t++) for (let v = 0; v < 3; v++) queue.push(() => { wall(t, false, v); wall(t, true, v); });
  const prewarm = () => { const f = queue.shift(); if (f) f(); };

  // ---- soft glow, used additively ----
  const glow = (r, g, b) => once('g' + r + ',' + g + ',' + b, () => mk(64, 64, (c) => { const q = c.createRadialGradient(32, 32, 0, 32, 32, 32); q.addColorStop(0, `rgba(${r},${g},${b},1)`); q.addColorStop(0.35, `rgba(${r},${g},${b},0.42)`); q.addColorStop(0.7, `rgba(${r},${g},${b},0.1)`); q.addColorStop(1, `rgba(${r},${g},${b},0)`); c.fillStyle = q; c.fillRect(0, 0, 64, 64); }));
  const shadow = () => once('sh', () => mk(64, 32, (c) => { c.scale(1, 0.5); const q = c.createRadialGradient(32, 32, 6, 32, 32, 32); q.addColorStop(0, 'rgba(4,2,8,0.62)'); q.addColorStop(0.6, 'rgba(4,2,8,0.42)'); q.addColorStop(1, 'rgba(4,2,8,0)'); c.fillStyle = q; c.fillRect(0, 0, 64, 64); }));
  const monSize = (m) => { const e = MON[monKind(m)] || MON.skeleton; return { w: e[1] * 2, h: e[0] }; };
  return { setBudget: (n) => { budget = n; }, RS, mk, hash, ramp, mon, monKind, monSize, hero, beast, flash, tree, rock, wall, prewarm, prop, decor, dropIcon, glow, shadow, kinds: Object.keys(MON) };
})();
