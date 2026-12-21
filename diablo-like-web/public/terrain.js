'use strict';
// Ground renderer: the floor is painted per pixel (blended biomes, cobblestones, lava cracks, shade around walls)
// into cached 128x128 chunks, a few milliseconds per frame, instead of repeating one diamond tile.
const Terrain = (() => {
  const CS = 128, RS = Sprites.RS, PX = CS * RS, MAX = 72;
  let W = 0, H = 0, WH = 0, tiles, zone, town, wallK, chunks = new Map(), stamp = 0;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

  // tileable value noise, 256x256, several octaves
  const NS = 256, noiseTable = (seed, cells, oct) => {
    const t = new Float32Array(NS * NS); let amp = 1, sum = 0, n = cells;
    for (let o = 0; o < oct; o++) { const st = NS / n; for (let y = 0; y < NS; y++) for (let x = 0; x < NS; x++) { const gx = x / st, gy = y / st, x0 = gx | 0, y0 = gy | 0, h = (a, b) => (Sprites.hash((a % n) + seed * 91 + o * 17, (b % n) + seed * 57) & 1023) / 1023; let u = gx - x0, v = gy - y0; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); t[y * NS + x] += amp * ((h(x0, y0) * (1 - u) + h(x0 + 1, y0) * u) * (1 - v) + (h(x0, y0 + 1) * (1 - u) + h(x0 + 1, y0 + 1) * u) * v); } sum += amp; amp *= 0.5; n *= 2; }
    for (let i = 0; i < t.length; i++) t[i] /= sum; return t;
  };
  let NA, NB;
  const smp = (T, x, y) => { // bilinear, wrapping
    const fx = Math.floor(x), fy = Math.floor(y), u = x - fx, v = y - fy, x0 = fx & 255, y0 = (fy & 255) << 8, x1 = (fx + 1) & 255, y1 = ((fy + 1) & 255) << 8;
    return (T[y0 + x0] * (1 - u) + T[y0 + x1] * u) * (1 - v) + (T[y1 + x0] * (1 - u) + T[y1 + x1] * u) * v;
  };
  const rgb = (a) => a.map((c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)));
  const PAL = {
    town: rgb(['#2e2a2c', '#453f3e', '#5b534d', '#6f655b', '#837769', '#978a78', '#ab9d88']),
    grass: rgb(['#16241a', '#1e3220', '#274026', '#314f2b', '#3e6032', '#4f733b', '#668646']),
    dirt: rgb(['#2c2119', '#3d2d20', '#4e3a28', '#604831', '#73583c', '#876a49', '#9c7e59']),
    ash: rgb(['#1c161c', '#292027', '#362b31', '#44373b', '#534447', '#645356', '#776567']),
    ice: rgb(['#4a6784', '#5d7e9b', '#7596b0', '#90aec4', '#adc6d7', '#cadde8', '#e8f3f9']),
    hell: rgb(['#170c10', '#241216', '#33191b', '#442120', '#562a26', '#6a352d', '#804437']),
    crypt: rgb(['#1b181f', '#29252f', '#38333f', '#474150', '#575061', '#686073', '#7b7286']),
    cave: rgb(['#191512', '#28211c', '#372d26', '#473a30', '#584a3c', '#6a5a49', '#7f6d58']),
    fort: rgb(['#2c3f56', '#3c546d', '#4f6b85', '#65839c', '#7f9db3', '#9db7c8', '#c0d5e0']),
    lava: rgb(['#120a0e', '#1d1015', '#2a171b', '#381e21', '#472728', '#583230', '#6c403a']),
  };
  const HOT = rgb(['#8a2210', '#d8481a', '#ff8a2a', '#ffd25a']);
  const ZN = ['town', 'grass', 'dirt', 'ash', 'ice', 'hell'], DN = ['crypt', 'crypt', 'crypt', 'cave', 'fort', 'lava'];

  function init(o) {
    ({ W, H, WH, tiles, zone, town } = o); chunks = new Map(); NA = NA || noiseTable(3, 8, 5); NB = NB || noiseTable(8, 32, 3);
    // 0 = hidden inside rock, 1 = tall wall, 2 = low wall (would hide the floor behind it)
    wallK = new Uint8Array(W * H); const open = (x, y) => x >= 0 && y >= 0 && x < W && y < H && !tiles[y * W + x];
    for (let y = WH; y < H; y++) for (let x = 0; x < W; x++) { if (!tiles[y * W + x]) continue; const back = open(x - 1, y) || open(x, y - 1) || open(x - 1, y - 1) || open(x - 2, y - 2) || open(x - 2, y - 1) || open(x - 1, y - 2), front = open(x + 1, y) || open(x, y + 1) || open(x + 1, y + 1); wallK[y * W + x] = back ? 2 : front ? 1 : 0; }
  }
  const solid = (x, y) => (x < 0 || y < 0 || x >= W || y >= H) ? 1 : tiles[y * W + x] ? 1 : 0;

  function paint(cx, cy) {
    const c = Sprites.mk(PX, PX), g = c.getContext('2d'), im = g.createImageData(PX, PX), d = im.data, X0 = cx * CS, Y0 = cy * CS;
    for (let py = 0; py < PX; py++) for (let px = 0; px < PX; px++) {
      const gx = (X0 + (px + 0.5) / RS) / 16, gy = (Y0 + (py + 0.5) / RS) / 8, wx = (gx + gy) / 2, wy = (gy - gx) / 2;
      if (wx < 0 || wy < 0 || wx >= W || wy >= H) continue;
      const tx = wx | 0, ty = wy | 0, ti = ty * W + tx, dg = wy >= WH;
      if (dg && tiles[ti] && !wallK[ti]) continue;
      const n1 = smp(NA, wx * 7, wy * 7), n2 = smp(NB, wx * 22, wy * 22), hh = (Sprites.hash(X0 * RS + px, Y0 * RS + py) & 255) / 255;
      let P, v, hot = 0, name;
      if (dg) name = DN[zone[ti]];
      else {
        const r = Math.hypot(wx - town.x, wy - town.y), q = r + (n1 - 0.5) * 5 + (n2 - 0.5) * 1.6; name = r + (n2 - 0.5) * 1.1 < town.r ? 'town' : q < 20 ? 'grass' : q < 30 ? 'dirt' : q < 38 ? 'ash' : q < 43 ? 'ice' : 'hell';
        if (name === 'grass') { const w = Math.min(Math.abs(wx - town.x), Math.abs(wy - town.y)) + (n1 - 0.5) * 3.4 + (n2 - 0.5) * 0.9; if (w < 1 || (n1 < 0.36 && n2 < 0.52)) name = 'dirt'; }
        else if (name === 'dirt' && n1 > 0.6 && r < 27) name = 'grass';
      }
      P = PAL[name];
      if (name === 'town' || name === 'crypt' || name === 'fort') { // paving
        let u, w, id; const r = Math.hypot(wx - town.x, wy - town.y);
        if (name === 'town' && r < 3.4) { const ring = Math.floor(r / 0.56), cnt = Math.max(5, ring * 7 + 4), a = (Math.atan2(wy - town.y, wx - town.x) / 6.28318 + 1.5 + ring * 0.13) * cnt; u = a - Math.floor(a); w = r / 0.56 - ring; id = Sprites.hash(ring + 40, Math.floor(a) % cnt); u = 0.5 + (u - 0.5) * 1; }
        else { const sx = name === 'town' ? 1.9 : 1, sy = name === 'town' ? 2.6 : 1.5, wob = name === 'fort' ? 0 : (n2 - 0.5) * 0.16, by = (wy + wob) * sy, row = Math.floor(by), bx = (wx + wob) * sx + (row & 1) * 0.5 + (Sprites.hash(row, 5) % 7) * 0.09; u = bx - Math.floor(bx); w = by - row; id = Sprites.hash(Math.floor(bx), row); }
        const e = name === 'town' ? 0.1 : 0.05, tone = (id & 255) / 255; v = 0.42 + (tone - 0.5) * 0.24 + (n2 - 0.5) * 0.34 + (hh - 0.5) * 0.07;
        if (u < e || w < e * 1.25 || u > 1 - e * 0.5) { v = 0.08 + n2 * 0.18; if (name === 'town' && n1 > 0.53) P = PAL.grass; } else if (u < e * 2.1 || w < e * 2.6) v += 0.17; else if (u > 1 - e * 2 || w > 1 - e * 1.8) v -= 0.12;
        if (name !== 'town' && (id >>> 9) % 5 === 0 && Math.abs(smp(NB, wx * 34 + 60, wy * 34) - 0.5) < 0.022) v -= 0.28;
        if (name === 'crypt' && n1 > 0.62 && n2 > 0.5) { P = PAL.dirt; v -= 0.12; } if (name === 'fort' && n1 + n2 * 0.4 > 0.82) { P = PAL.ice; v = 0.62 + (n2 - 0.5) * 0.7; }
      } else if (name === 'grass') { v = 0.4 + (n1 - 0.5) * 0.75 + (n2 - 0.5) * 0.5; if (hh > 0.93) v += 0.2; else if (hh < 0.07) v -= 0.14; if (((px * 3 + (Sprites.hash(px >> 1, cy * 512 + (py >> 2)) & 7)) % 11) === 0) v += 0.1; }
      else if (name === 'ice') { v = 0.5 + (n1 - 0.5) * 0.9 + (n2 - 0.5) * 0.35; const cr = Math.abs(smp(NA, wx * 11 + 90, wy * 11 + 31) - 0.5); if (cr < 0.008 && n1 < 0.55) v -= 0.26; else if (cr < 0.017 && n1 < 0.55) v += 0.17; if (hh > 0.985) v = 1; }
      else {
        v = 0.4 + (n1 - 0.5) * 0.5 + (n2 - 0.5) * 0.6 + (hh - 0.5) * 0.12; const cr = Math.abs(smp(NA, wx * 12 + 40, wy * 12 + 77) - 0.5);
        if (name === 'hell' || name === 'lava') { const wd = name === 'lava' ? 0.015 : 0.02; if (cr < wd && n1 > 0.42) { hot = 1 - cr / wd; } else if (cr < wd * 2.2 && n1 > 0.42) v -= 0.2; }
        else if (cr < 0.01) { v -= 0.24; if (name === 'ash' && n1 > 0.56 && cr < 0.006) hot = 0.25 + n2 * 0.3; } else if (cr < 0.018) v += 0.09;
        if (name === 'cave' && n1 > 0.6 && n2 > 0.55) P = PAL.grass;
      }
      // soft shade next to trees, rocks and walls
      const ax = wx - 0.5, ay = wy - 0.5, ix = Math.floor(ax), iy = Math.floor(ay), fu = ax - ix, fv = ay - iy, s = (solid(ix, iy) * (1 - fu) + solid(ix + 1, iy) * fu) * (1 - fv) + (solid(ix, iy + 1) * (1 - fu) + solid(ix + 1, iy + 1) * fu) * fv;
      const j = (py * PX + px) * 4; let q;
      if (hot > 0) q = HOT[clamp(Math.floor(hot * 4 + (hh - 0.5) * 0.6), 0, 3)];
      else q = P[clamp(Math.floor((v - s * 0.3) * 7 + (((px + py) & 1) ? 0.16 : -0.16)), 0, 6)];
      d[j] = q[0]; d[j + 1] = q[1]; d[j + 2] = q[2]; d[j + 3] = 255;
    }
    g.putImageData(im, 0, 0);
    // scattered details, drawn in every chunk they overlap
    g.setTransform(RS, 0, 0, RS, -X0 * RS, -Y0 * RS); g.imageSmoothingEnabled = false;
    const a0 = (X0 - 20) / 16, a1 = (X0 + CS + 20) / 16, b0 = (Y0 - 20) / 8, b1 = (Y0 + CS + 20) / 8;
    for (let y = Math.max(0, Math.floor((b0 - a1) / 2) - 1); y <= Math.min(H - 1, (b1 - a0) / 2 + 1); y++) for (let x = Math.max(0, Math.floor((a0 + b0) / 2) - 1); x <= Math.min(W - 1, (a1 + b1) / 2 + 1); x++) {
      const i = y * W + x; if (tiles[i]) continue; const h = Sprites.hash(x * 7 + 3, y * 13 + 5), z = zone[i], dn = y >= WH; if (h % (z === 0 ? 17 : z === 1 && !dn ? 3 : 6)) continue;
      const sx = (x - y) * 16 + (h >>> 4) % 13 - 6, sy = (x + y + 1) * 8 + (h >>> 8) % 7 - 3; if (sx < X0 - 18 || sx > X0 + CS + 18 || sy < Y0 - 14 || sy > Y0 + CS + 18) continue;
      const L = dn ? [['stones'], ['stones'], ['bones', 'ribs', 'stones', 'web'], ['web', 'shroom', 'bones', 'stones'], ['crystal', 'bones', 'stones'], ['ember', 'ribs', 'ember']][z] : [['tuft'], ['tuft', 'tuft', 'tuft', 'flower', 'shroom', 'stones'], ['bones', 'stones', 'ribs', 'tuft', 'stones'], ['ember', 'bones', 'stones'], ['crystal', 'stones', 'crystal', 'bones'], ['ember', 'ribs', 'ember', 'bones']][z];
      const o = Sprites.decor(L[(h >>> 12) % L.length], (h >>> 16) % 4); g.drawImage(o, sx - o.ax, sy - o.ay, o.lw, o.lh);
    }
    return c;
  }
  // gx,gy: world position (logical pixels) of the top-left corner of the screen
  function draw(ctx, gx, gy, vw, vh, ms) {
    const t0 = performance.now(), x0 = Math.floor((gx - 8) / CS), x1 = Math.floor((gx + vw + 8) / CS), y0 = Math.floor((gy - 8) / CS), y1 = Math.floor((gy + vh + 8) / CS), need = []; stamp++;
    const mx = gx + vw / 2, my = gy + vh / 2, want = (x, y, vis) => { const k = x + ',' + y, c = chunks.get(k); if (c) { if (vis) c.st = stamp; return c; } need.push([vis ? 0 : 1, Math.hypot((x + 0.5) * CS - mx, (y + 0.5) * CS - my), x, y, k]); return null; };
    for (let y = y0 - 1; y <= y1 + 1; y++) for (let x = x0 - 1; x <= x1 + 1; x++) want(x, y, x >= x0 && x <= x1 && y >= y0 && y <= y1);
    need.sort((a, b) => a[0] - b[0] || a[1] - b[1]); let made = 0;
    for (const [pre, , x, y, k] of need) { if (pre && (made || stamp % 4)) break; const im = paint(x, y); chunks.set(k, { im, st: stamp }); made++; if (performance.now() - t0 > ms) break; }
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const c = chunks.get(x + ',' + y); if (c) ctx.drawImage(c.im, x * CS - gx, y * CS - gy, CS, CS); }
    if (chunks.size > MAX) { const old = [...chunks].sort((a, b) => a[1].st - b[1].st).slice(0, chunks.size - MAX); for (const [k] of old) chunks.delete(k); }
    return made;
  }
  return { init, draw, wallAt: (i) => wallK[i] };
})();
