'use strict';
const Snd = (() => {
  let ac = null; const last = {}, o = { muted: false };
  o.init = () => { try { if (!ac) ac = new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume(); } catch (e) {} };
  function tone(f, d, type = 'square', v = 0.05, slide = 0, delay = 0) {
    if (!ac || o.muted) return; const t = ac.currentTime + delay, g = ac.createGain(), s = ac.createOscillator();
    s.type = type; s.frequency.setValueAtTime(f, t); if (slide) s.frequency.exponentialRampToValueAtTime(Math.max(30, f + slide), t + d);
    g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d); s.connect(g); g.connect(ac.destination); s.start(t); s.stop(t + d);
  }
  function noise(d, v = 0.08, f = 1200) {
    if (!ac || o.muted) return; const n = Math.floor(ac.sampleRate * d), b = ac.createBuffer(1, n, ac.sampleRate), c = b.getChannelData(0); for (let i = 0; i < n; i++) c[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const s = ac.createBufferSource(), g = ac.createGain(), fl = ac.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = f; g.gain.value = v; s.buffer = b; s.connect(fl); fl.connect(g); g.connect(ac.destination); s.start();
  }
  const ok = (k, ms = 60) => { const n = performance.now(); if (last[k] && n - last[k] < ms) return false; last[k] = n; return true; };
  // quiet generative drone that changes with the zone (two detuned sines + slow tremolo)
  let amb = null, ambZone = null;
  o.ambient = (zone) => {
    if (!ac) return;
    if (!amb) {
      const master = ac.createGain(); master.gain.value = 0; master.connect(ac.destination);
      const lfo = ac.createOscillator(), lg = ac.createGain(); lfo.frequency.value = 0.12; lg.gain.value = 0.012; lfo.connect(lg); lg.connect(master.gain); lfo.start();
      const a = ac.createOscillator(), b = ac.createOscillator(), fl = ac.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = 420;
      a.type = 'sawtooth'; b.type = 'triangle'; a.connect(fl); b.connect(fl); fl.connect(master); a.start(); b.start(); amb = { master, a, b };
    }
    if (zone !== ambZone) { ambZone = zone; const root = [110, 98, 82, 65, 147, 55][Math.max(0, Math.min(5, zone))] || 110, t = ac.currentTime; amb.a.frequency.setTargetAtTime(root, t, 1.5); amb.b.frequency.setTargetAtTime(root * (zone === 3 ? 1.0595 : zone === 4 ? 1.335 : zone === 5 ? 1.0595 : 1.5), t, 1.5); }
    amb.master.gain.setTargetAtTime(o.muted ? 0 : 0.03, ac.currentTime, 0.5);
  };
  o.pick = () => { if (ok('pick')) { tone(880, 0.08, 'triangle', 0.06); tone(1320, 0.1, 'triangle', 0.05, 0, 0.06); } };
  o.ev = (e) => {
    if (e.t === 'dmg' && ok('dmg' + e.k)) { if (e.k === 'p') { tone(140, 0.15, 'sawtooth', 0.07, -60); noise(0.08, 0.06, 600); } else { noise(0.06, e.crit ? 0.14 : 0.09, e.crit ? 2500 : 1500); tone(e.crit ? 300 : 200, 0.07, 'square', 0.04, -80); } }
    else if (e.t === 'nova' && ok('nova')) { tone(900, 0.45, 'sine', 0.08, -700); noise(0.3, 0.05, 3000); }
    else if (e.t === 'cleave' && ok('cleave')) noise(0.18, 0.12, 2200);
    else if (e.t === 'boom' && ok('boom')) { noise(0.15, 0.1, 900); tone(120, 0.15, 'sawtooth', 0.06, -60); }
    else if (e.t === 'die' && ok('die')) { tone(260, 0.3, 'sawtooth', 0.06, -200); noise(0.2, 0.08, 500); }
    else if (e.t === 'lvl') { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.25, 'triangle', 0.08, 0, i * 0.1)); }
    else if (e.t === 'blink' && ok('blink')) tone(300, 0.2, 'sine', 0.07, 900);
    else if (e.t === 'warn') { tone(110, 0.5, 'sawtooth', 0.05, 40); }
    else if (e.t === 'slam') { noise(0.4, 0.2, 400); tone(70, 0.4, 'sine', 0.12, -30); }
    else if (e.t === 'heal' && ok('heal')) tone(600, 0.2, 'sine', 0.07, 300);
  };
  return o;
})();
(() => {
  let VW = 480, VH = 270; const TW = 16, TH = 8, RS = Sprites.RS; // the canvas holds RS x RS pixels per logical pixel
  const $ = (id) => document.getElementById(id);
  const cv = $('game'), ctx = cv.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  const light = document.createElement('canvas'); const lctx = light.getContext('2d');
  // Text is drawn on a separate full-resolution canvas so Korean glyphs stay sharp (the game canvas is low-res and scaled up).
  const tcv = document.createElement('canvas'); tcv.id = 'txt'; tcv.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none'; cv.after(tcv); const tctx = tcv.getContext('2d');
  const TFONT = '"Apple SD Gothic Neo","Malgun Gothic","Noto Sans CJK KR","Noto Sans KR",sans-serif';
  let scale = 2;
  // Fill the whole window (desktop, phone portrait/landscape): pick a pixel scale, derive the logical resolution from it.
  function resize() {
    scale = Math.max(2, Math.floor(Math.min(innerWidth / 480, innerHeight / 270)));
    VW = Math.ceil(innerWidth / scale); VH = Math.ceil(innerHeight / scale);
    cv.width = VW * RS; cv.height = VH * RS; light.width = VW; light.height = VH; ctx.imageSmoothingEnabled = false;
    cv.style.width = VW * scale + 'px'; cv.style.height = VH * scale + 'px';
    { const dpr = Math.min(3, window.devicePixelRatio || 1); tcv.width = Math.round(VW * scale * dpr); tcv.height = Math.round(VH * scale * dpr); tcv.style.width = VW * scale + 'px'; tcv.style.height = VH * scale + 'px'; }
    document.body.classList.toggle('touch', matchMedia('(pointer:coarse)').matches || innerWidth < 820);
  }
  addEventListener('resize', resize); addEventListener('orientationchange', () => setTimeout(resize, 200)); resize();

  // ---------- state ----------
  let ws = null, joined = false, myId = 0, W = 0, H = 0, tiles = null, town = { x: 40.5, y: 40.5, r: 8 };
  let zone = null, variant = null, miniBase = null, WHc = 80, DGPc = 68, dgsInfo = [];
  let me = { x: 40, y: 40, hp: 1, mp: 1, maxhp: 1, maxmp: 1, xp: 0, xpn: 1, lvl: 1, dead: 0, cd: [0, 0, 0] };
  const players = new Map(), monsters = new Map(); let drops = [], projs = [], projT = 0;
  let pstats = {}, ppts = 0, pskills = {}, pspts = 0, pcls = 0, stashCap = 30;
  const DEFSK = [['🔥', '파이어볼', '피해 +15%/레벨'], ['❄️', '프로스트 노바', '피해·범위 증가'], ['⚔️', '회전 베기', '피해·범위 증가'], ['✨', '순간이동', '거리↑ 쿨타임↓'], ['☄️', '유성 낙하 (Lv10)', '피해·범위 증가']];
  const CLSK = {
    1: { n: '전사', sk: [DEFSK[0], ['📣', '전투 함성', '8초 공격력 +30%, 체력 10% 회복'], ['🪓', '강타 회전', '넓은 범위 강한 피해'], ['🐗', '돌진', '돌진하며 피해'], ['🌋', '대지 분쇄 (Lv10)', '주변 둔화+큰 피해']] },
    2: { n: '마법사', sk: [DEFSK[0], DEFSK[1], ['⚡', '연쇄 번개', '가까운 적 4명에게 번개'], DEFSK[3], DEFSK[4]] },
    3: { n: '궁수', sk: [['🏹', '정조준 화살', '강한 단일 화살'], ['🎯', '삼연발', '화살 3발 부채꼴'], ['☠️', '독화살', '맞은 적 둔화'], ['💨', '후퇴 사격', '뒤로 빠짐'], ['🌧️', '화살비 (Lv10)', '지정 지점 범위 피해']] },
    4: { n: '성직자', sk: [['✝️', '성스러운 화살', '빛의 화살'], ['💖', '치유의 빛', '나와 파티 체력 30% 회복'], ['🔨', '신성 일격', '적을 때리며 체력 회복'], ['🛡️', '신성한 보호막', '최대 체력 30% 피해 흡수'], ['⚖️', '심판 (Lv10)', '주변 큰 피해+파티 회복']] },
  };
  // Server-side item/monster names are English; show Korean (old saved items keep their English names, so translate on display).
  const KRW = { 'Skeleton': '해골', 'Zombie': '좀비', 'Fallen One': '타락한 자', 'Bone Archer': '뼈 궁수', 'Venom Spider': '독거미', 'Imp': '임프', 'Ogre King': '오우거 왕', 'Ogre': '오우거', 'Wraith': '망령', 'Blood Demon': '피의 악마', 'Necromancer': '강령술사', 'Bone Lord': '뼈 군주', 'Blood Queen': '피의 여왕', 'Frost Lich': '서리 리치',
    'Rusty Blade': '녹슨 검', 'Short Sword': '단검', 'War Axe': '전투 도끼', 'Spiked Mace': '가시 철퇴', 'Broad Sword': '장검', 'Great Cleaver': '대형 마도', 'Cap': '모자', 'Iron Helm': '철 투구', 'Horned Helm': '뿔 투구', 'Great Helm': '대형 투구', 'Rags': '누더기', 'Leather Vest': '가죽 조끼', 'Chain Mail': '사슬 갑옷', 'Plate Armor': '판금 갑옷', 'Sandals': '샌들', 'Leather Boots': '가죽 장화', 'Greaves': '정강이 보호대', 'Copper Ring': '구리 반지', 'Silver Ring': '은 반지', 'Gold Ring': '금 반지',
    'Sturdy': '튼튼한', 'Sharp': '날카로운', 'Vital': '활력의', 'Arcane': '비전의', 'Fierce': '사나운', 'Deadly': '치명적인', 'Warded': '보호받는',
    "Bonelord's Reaver": '뼈 군주의 학살검', 'Crown of the Fallen King': '몰락한 왕의 왕관', 'Heart of the Abyss': '심연의 심장', 'Ashen Treads': '잿빛 발걸음', 'Ring of Ending': '종말의 반지',
    'Doom Edge': '파멸의 날', 'Soul Reaver': '영혼 수확자', 'Grim Visage': '음산한 얼굴', 'Dusk Bastion': '황혼의 보루', 'Night Stride': '밤의 걸음', 'Blood Oath': '피의 맹세', 'Ash Song': '재의 노래', 'Wraith Bane': '망령 사냥꾼',
    'Healing Potion': '체력 물약', 'Mana Potion': '마나 물약', 'Rejuvenation Potion': '회복의 물약' };
  const KRSUF = { 'of the Bear': '곰의', 'of Flame': '불꽃의', 'of the Sage': '현자의', 'of Stone': '바위의', 'of Doom': '파멸의', 'of the Leech': '흡혈의', 'of Fury': '분노의', 'of Fortune': '행운의' };
  const KRRE = new RegExp(Object.keys(KRW).sort((a, b) => b.length - a.length).map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'g');
  const KRSRE = new RegExp('^(.*) (' + Object.keys(KRSUF).join('|') + ')$');
  function kr(s) {
    if (typeof s !== 'string') return s;
    if (s.indexOf('(') >= 0) s = s.replace(/([가-힣])(은\(는\)|이\(가\)|을\(를\)|과\(와\))/g, (_, c, j) => c + (((c.charCodeAt(0) - 0xac00) % 28) ? j[0] : j[2]));
    if (!/[A-Za-z]/.test(s)) return s;
    let suf = ''; const mm = KRSRE.exec(s); if (mm) { s = mm[1]; suf = KRSUF[mm[2]] + ' '; }
    const JP = { '을': ['을', '를'], '를': ['을', '를'], '은': ['은', '는'], '는': ['은', '는'], '이': ['이', '가'], '가': ['이', '가'], '과': ['과', '와'], '와': ['과', '와'] };
    return suf + s.replace(KRRE, (w) => KRW[w] + '\u0001').replace(/([가-힣])\u0001([을를은는이가과와])(?![가-힣])/g, (_, c, j) => c + JP[j][((c.charCodeAt(0) - 0xac00) % 28) ? 0 : 1]).replace(/\u0001/g, '');
  }
  const krItems = (a) => { if (Array.isArray(a)) for (const it of a) if (it && it.name) it.name = kr(it.name); };
  const skInfo = (i) => ((CLSK[pcls] || {}).sk || DEFSK)[i];
  let ahTab = 0, ahData = null;
  function ahSum(it) {
    if (it.type === 'potion') return (it.kind === 'hp' ? '체력' : it.kind === 'rv' ? '체력·마나' : '마나') + ' ' + it.amt + ' 회복';
    const a = []; for (const [k, n, sf] of [['dmg', '공격', ''], ['def', '방어', ''], ['hp', '체력', ''], ['mp', '마나', ''], ['crit', '치명', '%'], ['ls', '흡혈', '%'], ['mf', '발견', '%']]) if (it[k]) a.push(n + '+' + it[k] + sf);
    return (SLOTN[it.slot] || '') + ' iLv' + it.ilvl + ' · ' + a.join(' ');
  }
  function showAH(m) {
    if (m) { ahData = m; for (const e of m.list) e.it.name = kr(e.it.name); for (const x of m.mail) if (x.it) x.it.name = kr(x.it.name); for (const x of m.inv) x.it.name = kr(x.it.name); }
    const d = ahData; if (!d) return;
    let ov = document.getElementById('ahOv'); if (!ov) { ov = document.createElement('div'); ov.id = 'ahOv'; ov.style.cssText = 'position:fixed;inset:0;z-index:60;background:#000d;display:flex;flex-direction:column;padding:10px;gap:6px;font-size:13px;color:#ddd'; document.body.appendChild(ov); }
    ov.style.display = 'flex'; ov.innerHTML = '';
    const mk = (tag, txt, css, fn) => { const e = document.createElement(tag); e.textContent = txt; if (css) e.style.cssText = css; if (fn) e.onclick = fn; return e; };
    const bar = mk('div', '', 'display:flex;gap:6px;align-items:center;flex-wrap:wrap');
    bar.append(mk('b', '🏪 경매장 · 📬 우편  (소지 ' + d.gold + 'G)', 'flex:1;color:#ffd24a'));
    for (const [i, t] of ['🛒 구매', '💰 등록', '📬 우편 ' + d.mail.length].entries()) bar.append(mk('button', t, 'padding:6px 10px;' + (i === ahTab ? 'outline:2px solid #ffd24a' : ''), () => { ahTab = i; showAH(); }));
    bar.append(mk('button', '✖ 닫기', 'padding:6px 10px', () => { ov.style.display = 'none'; }));
    ov.append(bar);
    const list = mk('div', '', 'flex:1;overflow-y:auto;display:flex;flex-direction:column;gap:4px'); ov.append(list);
    const row = (it, right) => { const r = mk('div', '', 'display:flex;gap:6px;align-items:center;background:#1a1208;border:1px solid #5a4a2a;padding:5px'); const l = mk('div', '', 'flex:1;min-width:0'); l.append(mk('div', it.name, 'color:' + (RCOL[it.rarity] || '#fff') + ';font-weight:bold'), mk('div', ahSum(it), 'font-size:11px;color:#9a9')); r.append(l, ...right); list.append(r); };
    if (ahTab === 0) {
      if (!d.list.length) list.append(mk('div', '등록된 물건이 없습니다.', 'padding:10px;color:#998'));
      for (const e of d.list) { const mine = e.s === (curName || ''); row(e.it, [mk('div', e.pr + 'G · ' + e.s + ' · ' + e.h + '시간', 'font-size:11px;color:#cb8'), mine ? mk('button', '회수', 'padding:6px 10px', () => send({ t: 'ah', k: 'cancel', id: e.id })) : mk('button', '구매', 'padding:6px 10px', () => send({ t: 'ah', k: 'buy', id: e.id }))]); }
    } else if (ahTab === 1) {
      list.append(mk('div', '가방의 아이템을 눌러 가격을 정해 등록합니다. (수수료 5%, 24시간, 최대 5개)', 'padding:4px;color:#998;font-size:11px'));
      for (const x of d.inv) row(x.it, [mk('button', '등록', 'padding:6px 10px', () => { const v = window.prompt(x.it.name + ' 가격(골드)?', '100'); if (v === null) return; const pr = Math.floor(+v); if (!(pr >= 1)) return; send({ t: 'ah', k: 'list', i: x.i, price: pr }); })]);
    } else {
      if (!d.mail.length) list.append(mk('div', '받을 우편이 없습니다.', 'padding:10px;color:#998'));
      else list.append(mk('button', '전부 받기', 'padding:8px;align-self:flex-start', () => send({ t: 'ah', k: 'mail', i: -1 })));
      for (const x of d.mail) { const it = x.it || { name: x.g + ' 골드', rarity: 'normal', type: 'potion', kind: 'hp', amt: 0 }; const r = mk('div', '', 'display:flex;gap:6px;align-items:center;background:#1a1208;border:1px solid #5a4a2a;padding:5px'); r.append(mk('div', '📬 ' + x.f + ' — ' + (x.g ? x.g + '골드 ' : '') + (x.it ? x.it.name : ''), 'flex:1;color:' + (x.it ? RCOL[x.it.rarity] : '#ffd24a')), mk('button', '받기', 'padding:6px 10px', () => send({ t: 'ah', k: 'mail', i: x.i }))); list.append(r); }
    }
  }
  const QBN = [['해골 사냥', 15], ['좀비 소탕', 15], ['타락한 자 토벌', 20], ['궁수 정리', 12], ['거미 소굴 청소', 12], ['보스 사냥', 1], ['임프 퇴치', 15], ['오우거 사냥', 8], ['망령 퇴치', 12], ['악마 토벌', 12], ['강령술사 척결', 4], ['대사냥꾼', 60]];
  const TYN = { skeleton: '해골', zombie: '좀비', fallen: '타락한 자', archer: '해골 궁수', spider: '거미', boss: '보스', imp: '임프', ogre: '오우거', wraith: '망령', demon: '악마', necro: '강령술사', any: '아무 몬스터' };
  function showQB(m) {
    let ov = document.getElementById('qbOv'); if (!ov) { ov = document.createElement('div'); ov.id = 'qbOv'; ov.style.cssText = 'position:fixed;inset:0;z-index:60;background:#000d;display:flex;flex-direction:column;padding:10px;gap:6px;font-size:13px;color:#ddd'; document.body.appendChild(ov); }
    ov.style.display = 'flex'; ov.innerHTML = '';
    const mk = (tag, txt, css, fn) => { const e = document.createElement(tag); e.textContent = txt; if (css) e.style.cssText = css; if (fn) e.onclick = fn; return e; };
    const bar = mk('div', '', 'display:flex;gap:6px;align-items:center'); bar.append(mk('b', `📜 퀘스트 게시판 (진행 ${m.ql.length}/5)`, 'flex:1;color:#ffd24a'), mk('button', '✖ 닫기', 'padding:6px 10px', () => { ov.style.display = 'none'; })); ov.append(bar);
    const list = mk('div', '', 'flex:1;overflow-y:auto;display:flex;flex-direction:column;gap:4px'); ov.append(list);
    for (const b of m.board) {
      const r = mk('div', '', 'display:flex;gap:6px;align-items:center;background:#1a1208;border:1px solid #5a4a2a;padding:6px'), l = mk('div', '', 'flex:1;min-width:0');
      l.append(mk('div', `${b.nm}  (Lv${b.lv}+)`, 'font-weight:bold;color:' + (b.st === 2 ? '#ffd24a' : '#fff')), mk('div', `${TYN[b.ty] || b.ty} ${b.n}마리${b.st === 1 || b.st === 2 ? ' · 진행 ' + b.pr + '/' + b.n : ''} · 보상 ${b.g}G, 경험치 ${b.xp}`, 'font-size:11px;color:#9a9'));
      r.append(l);
      if (b.st === 0) r.append(mk('button', '수락', 'padding:6px 10px', () => send({ t: 'qb', k: 'take', id: b.id })));
      else if (b.st === 1) r.append(mk('button', '포기', 'padding:6px 10px', () => send({ t: 'qb', k: 'drop', id: b.id })));
      else if (b.st === 2) r.append(mk('button', '보상 받기', 'padding:6px 10px;background:#5a3a10', () => send({ t: 'qb', k: 'turn', id: b.id })));
      else r.append(mk('span', '✔ 오늘 완료', 'color:#6a6'));
      list.append(r);
    }
  }
  function showFate(opts) {
    let ov = document.getElementById('fateOv'); if (!ov) { ov = document.createElement('div'); ov.id = 'fateOv'; ov.style.cssText = 'position:fixed;inset:0;z-index:60;background:#000b;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:14px'; document.body.appendChild(ov); }
    ov.innerHTML = ''; ov.style.display = 'flex';
    const h = document.createElement('div'); h.textContent = '🃏 운명 카드 — 한 장을 고르세요 (15분, 죽으면 사라짐)'; h.style.cssText = 'color:#ffd24a;font-size:16px;text-align:center;margin-bottom:4px'; ov.appendChild(h);
    for (const o of opts) { const b = document.createElement('button'); b.className = 'sb'; b.style.cssText = 'width:min(92vw,360px);padding:12px;font-size:15px;white-space:normal;line-height:1.35;border:2px solid #c8a24a;background:#2a2014;color:#fff'; b.innerHTML = '<b>' + o.n + '</b><br><span style="font-size:13px;color:#ddd">' + o.d + '</span>'; b.onclick = () => { send({ t: 'fatepick', i: o.i }); ov.style.display = 'none'; }; ov.appendChild(b); }
    const x = document.createElement('button'); x.className = 'sb'; x.textContent = '나중에 고르기'; x.onclick = () => { ov.style.display = 'none'; }; ov.appendChild(x);
  }
  function applyCls() { document.querySelectorAll('.slot[data-s]').forEach((el, i) => { const [ic, nm, ds] = skInfo(i); if (el.firstChild && el.firstChild.nodeType === 3) el.firstChild.nodeValue = ic; el.title = nm + ' — ' + ds; }); }
  let trade = null, psets = [], achDefs = [], ach = { ids: [], kills: 0 };
  let inv = [], equip = {}, gold = 0, pdmg = 0, pdef = 0, pcrit = 0, pls = 0, pmf = 0, lastGold = 0, lastInvN = 0;
  let lootMode = +(localStorage.getItem('dpo-loot') || 0) | 0, shX = 0, shY = 0, fx = [], parts = [], shake = 0, corpses = [], amb = [];
  const NPCS = [{ n: '상인', ox: 3, oy: -2.5, hue: 35, sp: 'merchant' }, { n: '대장장이', ox: -3.5, oy: -2, hue: 5, sp: 'smith' }];
  let cam = { x: 40.5, y: 40.5, ox: 0, oy: 648 }, tNow = 0, camInit = false;
  let bossDots = [], meteors = [], rainA = 0, nightA = 0, bloodMoon = false, herbsV = [], pets = [], chs = [], shrs = [], hasMount = false, wps = [], touchMode = false, sellMode = false, stashMode = false, stash = [];
  let mouse = { x: VW / 2, y: VH / 2 }, hover = null, holding = false, lastMoveSent = 0, selSkill = 1, atkTarget = 0;
  const SKCD = [0.45, 3, 1.6, 5, 7], SKLV = [1, 3, 5, 7, 10];

  const send = (o) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); };
  const half = (v) => Math.round(v * RS) / RS; // snap to the canvas pixel grid
  const snapCam = () => { cam.ox = half((cam.x - cam.y) * TW - VW / 2) + VW / 2; cam.oy = half((cam.x + cam.y) * TH - VH / 2) + VH / 2; };
  const S = (x, y) => [half(VW / 2 - cam.ox + (x - y) * TW), half(VH / 2 - cam.oy + (x + y) * TH)];
  const W2 = (sx, sy) => { const a = (sx - VW / 2) / TW, b = (sy - VH / 2) / TH; return [(a + b) / 2 + cam.x, (b - a) / 2 + cam.y]; };
  const tileAt = (x, y) => (x < 0 || y < 0 || x >= W || y >= H) ? 2 : tiles[y * W + x];

  // ---------- login / network ----------
  let curName = '', token = '', reconnecting = false, retries = 0, retryTimer = null;
  function connect() {
    const name = $('nameIn').value.trim();
    if (!name) { $('err').textContent = '이름을 입력하세요.'; return; }
    curName = name; $('err').textContent = '접속 중...'; Snd.init(); openSocket();
  }
  function openSocket() {
    clearTimeout(retryTimer);
    const sock = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host); ws = sock;
    sock.onopen = () => { setTimeout(() => { if (lootMode) send({ t: 'loot', m: lootMode }); }, 1200); let save = null; try { save = JSON.parse(localStorage.getItem('dpo-save-' + curName)); } catch (e) {} send({ t: 'join', name: curName, save, token }); };
    sock.onerror = () => { if (!joined) $('err').textContent = '서버에 연결할 수 없습니다.'; };
    sock.onclose = () => { if (sock !== ws) return; if (joined) scheduleRetry(); };
    sock.onmessage = (e) => { if (sock === ws) onMsg(JSON.parse(e.data)); };
  }
  function scheduleRetry() {
    if (retries >= 60) { $('login').style.display = 'flex'; $('err').textContent = '연결이 끊겼습니다. 새로고침하세요.'; $('go').style.display = 'none'; return; }
    reconnecting = true; retries++; $('conn').style.display = 'block'; $('conn').textContent = `연결이 끊겼습니다. 재접속 중... (${retries})`;
    clearTimeout(retryTimer); retryTimer = setTimeout(openSocket, Math.min(4000, 800 + retries * 400));
  }
  // keep the phone screen awake while playing (re-acquired when the tab comes back)
  let wakeLock = null;
  async function keepAwake() { try { if (navigator.wakeLock && !document.hidden && joined && !wakeLock) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); } } catch (e) { wakeLock = null; } }
  addEventListener('visibilitychange', () => { if (!document.hidden) keepAwake(); });
  addEventListener('visibilitychange', () => { if (!document.hidden && joined && (!ws || ws.readyState > 1)) { retries = 0; openSocket(); } });
  $('go').onclick = connect;
  $('nameIn').addEventListener('keydown', (e) => { if (e.key === 'Enter') connect(); });
  $('nameIn').value = localStorage.getItem('dpo-name') || '';

  function onMsg(m) {
    switch (m.t) {
      case 'err': if (reconnecting && m.dup) { try { ws.close(); } catch (e) {} break; } $('err').textContent = m.text; try { ws.close(); } catch (e) {} break;
      case 'init': {
        achDefs = m.achDefs || [];
        joined = true; keepAwake(); reconnecting = false; retries = 0; $('conn').style.display = 'none'; token = m.token || token; players.clear(); monsters.clear(); camInit = false; myId = m.id; W = m.w; H = m.h; WHc = m.wh || H; DGPc = m.dgp || 68; dgsInfo = m.dgs || []; town = m.town; tiles = Uint8Array.from(m.map, Number);
        zone = new Uint8Array(W * H); variant = new Uint8Array(W * H);
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
          const d = Math.hypot(x + .5 - town.x, y + .5 - town.y);
          zone[y * W + x] = y >= WHc ? ((dgsInfo[Math.max(0, Math.floor((y - WHc - 6) / DGPc)) % 4] || {}).zone || 5) : d < town.r ? 0 : d < 20 ? 1 : d < 30 ? 2 : d < 38 ? 3 : d < 43 ? 4 : 5; variant[y * W + x] = Sprites.hash(x, y) % 3;
        }
        Terrain.init({ W, H, WH: WHc, tiles, zone, town }); if ($('btnAtk') && matchMedia('(pointer:coarse)').matches) addLog('화면을 탭해 이동·공격하고, 아래 버튼으로 스킬을 쓰세요.', '#aaddff'); buildMini(); localStorage.setItem('dpo-name', $('nameIn').value.trim()); $('login').style.display = 'none'; break;
      }
      case 's': onState(m); break;
      case 'save': try { localStorage.setItem('dpo-save-' + $('nameIn').value.trim().slice(0, 14), JSON.stringify({ data: m.data, sig: m.sig })); } catch (e) {} break;
      case 'trade': trade = m.end ? null : m; renderTrade(); break;
      case 'fate': showFate(m.opts || []); break;
      case 'ah': showAH(m); break;
      case 'qb': showQB(m); break;
      case 'inv': krItems(m.inv); krItems(m.stash); if (m.equip) for (const k in m.equip) if (m.equip[k]) m.equip[k].name = kr(m.equip[k].name); if ((m.cls | 0) !== pcls) { pcls = m.cls | 0; applyCls(); } hasMount = !!m.mount; if (m.wp) { wps = m.wp; renderWp(); } psets = m.sets || []; stash = m.stash || []; stashCap = 30 + 6 * (m.sx | 0); ach = m.ach || ach; inv = m.inv; equip = m.equip; gold = m.gold; pdmg = m.dmg; pdef = m.def; pcrit = m.crit; pls = m.ls; pmf = m.mf | 0; pstats = m.stats || {}; ppts = m.pts || 0; pskills = m.skills || {}; pspts = m.spts || 0; if (m.gold > lastGold || m.inv.length > lastInvN) Snd.pick(); lastGold = m.gold; lastInvN = m.inv.length; renderPanel(); break;
      case 'log': addLog(kr(m.text), m.color); break;
      case 'rank': showRank(m); break;
      case 'chat': if (!m.from) m.text = kr(m.text); addChat(m.from, m.text); if (m.bub && players.get(m.bub.id)) players.get(m.bub.id).bubble = { text: m.bub.text, until: performance.now() + 3500 }; if (m.id && players.get(m.id)) players.get(m.id).bubble = { text: m.text.length > 34 ? m.text.slice(0, 33) + '…' : m.text, until: performance.now() + 5000 }; break;
    }
  }
  const gone = []; // monsters that left the view in this snapshot, so a death can reuse their look and facing
  function onState(m) {
    Object.assign(me, m.me); bloodMoon = !!m.bm;
    const seen = new Set();
    for (const p of m.p) { seen.add(p.id); let o = players.get(p.id); if (!o) { o = { dx: p.x, dy: p.y }; players.set(p.id, o); } if (p.hp < o.hp) o.hitT = tNow + 0.09; Object.assign(o, p); }
    for (const id of players.keys()) if (!seen.has(id)) players.delete(id);
    seen.clear();
    for (const q of m.m) { seen.add(q.id); let o = monsters.get(q.id); if (!o) { o = { dx: q.x, dy: q.y, pdx: q.x, pdy: q.y, mv: 0 }; monsters.set(q.id, o); } if (q.hp < o.hp) o.hitT = tNow + 0.09; Object.assign(o, q); o.n = kr(o.n); }
    gone.length = 0; for (const [id, o] of monsters) if (!seen.has(id)) { gone.push(o); monsters.delete(id); }
    drops = m.d; for (const d of drops) d.n = kr(d.n); shrs = m.sh || []; chs = m.ch || []; pets = m.pt || []; herbsV = m.hb || []; meteors = m.mz || []; bossDots = m.bz || []; projs = m.pr; projT = performance.now();
    for (const e of m.ev) onEvent(e);
    if (monsters.size && [...monsters.values()].some((q) => q.aggro)) hint('fight', '몬스터를 탭하면 공격합니다. 아래 스킬 버튼도 써 보세요!');
    if (drops.length) hint('loot', '바닥의 아이템을 탭하면 주울 수 있습니다. (골드는 가까이 가면 자동)');
    if (me.hp < me.maxhp * 0.35 && me.maxhp > 1) hint('lowhp', '체력이 낮습니다! 🍷 포션을 쓰거나 🏠로 마을에 귀환하세요.');
    if (me.lvl > 1) hint('lvl', '레벨 업! 🎒를 열어 능력치·스킬 포인트를 분배하세요.');
    updateHud();
  }
  function hint(key, text) {
    try { const seenH = JSON.parse(localStorage.getItem('dpo-hints') || '{}'); if (seenH[key] || $('hint').dataset.busy) return; seenH[key] = 1; localStorage.setItem('dpo-hints', JSON.stringify(seenH)); } catch (e) { return; }
    const h = $('hint'); h.textContent = '💡 ' + text; h.style.opacity = 1; h.dataset.busy = '1'; setTimeout(() => { h.style.opacity = 0; delete h.dataset.busy; }, 6000);
  }
  function onEvent(e) {
    if (Math.hypot(e.x - me.x, e.y - me.y) < 14) Snd.ev(e);
    switch (e.t) {
      case 'dmg': if (e.k === 'p' && Math.hypot(e.x - me.x, e.y - me.y) < 1.5) { shake = Math.max(shake, Math.min(5, 1.5 + e.v / Math.max(1, me.maxhp) * 12)); if (navigator.vibrate) try { navigator.vibrate(30); } catch (er) {} } fx.push({ k: 'txt', x: e.x, y: e.y, t: 0, life: 0.9, ox: (Math.random() - .5) * 26, text: String(e.v), col: e.k === 'p' ? '#ff4a4a' : e.crit ? '#ffe14a' : '#ffffff', big: e.crit }); burst(e.x, e.y, 5, e.k === 'p' ? '#c02020' : '#d8d0b0', 8); break;
      case 'nova': { const c = e.f ? RGB.fire : [RGB.ice, RGB.gold, RGB.ice, RGB.green, RGB.holy][casterCls(e)]; fx.push({ k: 'nova', x: e.x, y: e.y, t: 0, life: 0.6, col: c, lit: c, lr: 110 }); break; }
      case 'warn': fx.push({ k: 'warn', x: e.x, y: e.y, r: e.r, t: 0, life: e.d }); break;
      case 'slam': burst(e.x, e.y, 46, '#a8703a', 30, 6); fx.push({ k: 'boom', x: e.x, y: e.y, t: 0, life: 0.5, r: 2.4, col: RGB.fire, lit: RGB.fire, lr: 130 }); shake = 6; break;
      case 'blink': burst(e.x, e.y, 18, '#c8a0ff', 14, 10, 1); fx.push({ k: 'boom', x: e.x, y: e.y, t: 0, life: 0.35, r: 0.8, col: RGB.violet, lit: RGB.violet, lr: 60 }); break;
      case 'cleave': { const c = [RGB.gold, [255, 150, 90], RGB.ice, RGB.green, RGB.holy][casterCls(e)]; fx.push({ k: 'cleave', x: e.x, y: e.y, t: 0, life: 0.36, a0: Math.random() * 6, col: c, lit: c, lr: 80 }); break; }
      case 'bolt': fx.push({ k: 'bolt', x: e.x, y: e.y, x2: e.x2, y2: e.y2, t: 0, life: 0.32 }); break;
      case 'boom': burst(e.x, e.y, e.m ? 40 : 14, '#ffa030', e.m ? 28 : 14, 6, 1); if (e.m) { fx.push({ k: 'meteor', x: e.x, y: e.y, t: 0, life: 0.2 }); shake = Math.max(shake, 4); } fx.push({ k: 'boom', x: e.x, y: e.y, t: 0, life: e.m ? 0.7 : 0.4, r: e.m ? 2.6 : 1, col: RGB.fire, lit: RGB.fire, lr: e.m ? 150 : 70 }); break;
      case 'die': {
        let g = null, bd = 2; for (const q of gone) { const d = Math.hypot(q.x - e.x, q.y - e.y); if (q.ty === e.type && d < bd) { bd = d; g = q; } }
        const kind = Sprites.monKind(g || { ty: e.type }), blood = { skeleton: '#8a8470', archer: '#8a8470', boss: '#8a8470', wraith: '#3a5a8a', boss3: '#3a6a9a', zombie: '#3a4a1c', spider: '#4a7a1c', necro: '#3a1a4a' }[kind] || '#6a0f14';
        corpses.push({ x: g ? g.dx : e.x, y: g ? g.dy : e.y, kind, dir: g && g.dir !== undefined ? g.dir : 0.7, t: 0, blood, r: Sprites.monSize({ ty: kind }).w * 0.7 }); if (corpses.length > 40) corpses.shift(); burst(e.x, e.y, 24, blood, 16, 6); burst(e.x, e.y, 8, e.type === 'demon' || e.type === 'boss' ? '#ff5a2a' : '#d8d4c0', 16, 6); if (e.type === 'boss') { shake = 7; fx.push({ k: 'boom', x: e.x, y: e.y, t: 0, life: 0.9, r: 3, col: RGB.gold, lit: RGB.gold, lr: 180 }); } break;
      }
      case 'lvl': fx.push({ k: 'lvl', x: e.x, y: e.y, t: 0, life: 1.6, col: RGB.gold, lit: RGB.gold, lr: 130 }); burst(e.x, e.y, 34, '#ffd24a', 30, 14, 1); break;
      case 'heal': { const c = e.k === 'hp' ? RGB.green : RGB.blue; fx.push({ k: 'heal', x: e.x, y: e.y, t: 0, life: 0.7, col: c, lit: c, lr: 60 }); burst(e.x, e.y, 14, e.k === 'hp' ? '#5adf6a' : '#5a8aff', 20, 12, 1); break; }
    }
  }
  const casterCls = (e) => { for (const p of players.values()) if (Math.hypot(p.x - e.x, p.y - e.y) < 0.5) return p.c | 0; return 0; };
  function burst(x, y, n, col, spd = 10, z = 4, g = 0) {
    if (parts.length > 500) return;
    for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, s = Math.random() * spd; parts.push({ x, y, z: z + Math.random() * 6, vx: Math.cos(a) * s / 16, vy: Math.sin(a) * s / 16, vz: 10 + Math.random() * 24, t: 0, life: 0.4 + Math.random() * 0.5, col, sz: Math.random() < 0.3 ? 1.5 : 1, g }); }
  }

  // ---------- HUD ----------
  function addLog(text, col) {
    const d = document.createElement('div'); d.textContent = text; d.style.color = col || '#e8dcc0'; $('log').appendChild(d);
    while ($('log').children.length > 6) $('log').firstChild.remove();
    setTimeout(() => d.remove(), 9000);
  }
  function addChat(from, text) {
    const d = document.createElement('div');
    if (from) { const b = document.createElement('b'); b.textContent = from + ': '; b.style.color = '#8fd0ff'; d.appendChild(b); d.appendChild(document.createTextNode(text)); }
    else { d.textContent = '★ ' + text; d.style.color = '#ffd24a'; }
    $('chatlog').appendChild(d); while ($('chatlog').children.length > 8) $('chatlog').firstChild.remove();
  }
  function updateHud() {
    $('hpFill').style.height = (100 * me.hp / me.maxhp) + '%'; $('mpFill').style.height = (100 * me.mp / me.maxmp) + '%';
    $('hpTxt').textContent = me.hp + '/' + me.maxhp; $('mpTxt').textContent = me.mp + '/' + me.maxmp;
    $('xpFill').style.width = (100 * me.xp / me.xpn) + '%';
    const mine = players.get(myId);
    const QN = { skeleton: '해골', zombie: '좀비', fallen: '타락한 자', archer: '뼈 궁수', any: '몬스터', demon: '피의 악마', necro: '강령술사', boss: '뼈의 군주', imp: '임프', spider: '독거미', ogre: '오우거', wraith: '망령' };
    { let bx = document.getElementById('buffs'); if (!bx) { bx = document.createElement('div'); bx.id = 'buffs'; bx.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:112px;display:flex;gap:4px;pointer-events:none;z-index:5'; document.body.appendChild(bx); }
      const bu = me.bu || [], key = bu.map((b) => b[0] + b[2]).join('|'); if (bx.dataset.k !== key) { bx.dataset.k = key; bx.innerHTML = ''; for (const [ic, nm, sec, bad] of bu) { const d = document.createElement('div'); d.style.cssText = `min-width:34px;text-align:center;background:#000a;border:2px solid ${bad ? '#a33' : '#5a8a3a'};border-radius:4px;padding:1px 3px;font-size:11px;line-height:1.1;color:#fff`; d.textContent = ic + ' ' + nm; const t = document.createElement('div'); t.style.cssText = 'font-size:10px;color:' + (sec <= 5 ? '#ff8' : '#bbb'); t.textContent = sec >= 60 ? Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0') : sec + '초'; d.appendChild(t); bx.appendChild(d); } } }
    $('top').textContent = `${mine ? mine.n : ''}  Lv.${me.lvl}${pcls ? ' ' + CLSK[pcls].n : ''}  ·  근처 ${players.size}명` + (me.df ? '  🔥악몽' : '') + (autoAtk ? '  ⚔' : '') + (bloodMoon ? '  🌑×2' : nightA > 0.18 ? '  🌙' : '') + (rainA > 0.3 ? '  🌧' : '') + (me.hbn > 0 ? `  🌿${me.hbn}` : '') + (me.rs > 0 ? `\n💤 휴식 경험치 +${me.rs}` : '') + (me.bf ? `\n✨ ${{ power: '힘의 제단', haste: '신속의 제단', wisdom: '지혜의 제단' }[me.bf[0]] || ''} ${me.bf[1]}초` : '') + (me.rp ? `\n🏅 명성: ${['낯선 사람', '우호', '존경', '숭배'][me.rp[0]]} (${me.rp[1]}${me.rp[2] ? '/' + me.rp[2] : ''})` : '') + (me.dq !== undefined ? `\n🌅 일일: ${me.dq < 0 ? '완료 ✔' : me.dq + '/40'}` : '') + (me.q ? `\n📜 ${QN[me.q[0]] || me.q[0]} 처치 ${me.q[1]}/${me.q[2]}` : '') + (lootMode ? `\n📦 자동습득 ${lootMode === 1 ? '(중요템)' : '(전부)'}` : '') + (me.ql && me.ql.length ? me.ql.slice(0, 3).map(([i, pr]) => `\n📋 ${QBN[i][0]} ${pr}/${QBN[i][1]}`).join('') : '') + (me.du ? `\n⚔ 결투: ${me.du[0]} ${me.du[1]}%` : '') + (me.ft ? `\n🃏 ${me.ft[0]} ${Math.floor(me.ft[1] / 60)}:${String(me.ft[1] % 60).padStart(2, '0')}` : '') + (me.dg ? `\n🏰 ${(dgsInfo[me.dg[0]] || {}).n || '던전'}${me.dg[4] ? '(악몽)' : ''} ${Math.floor(me.dg[1] / 60)}:${String(me.dg[1] % 60).padStart(2, '0')}\n${me.dg[3] ? '✔ 클리어 (곧 귀환)' : '남은 몬스터 ' + me.dg[2]}` : '') + (me.pm && me.pm.length ? '\n👥 ' + me.pm.map((q) => `${q.n} Lv${q.l} ${Math.round(100 * q.hp / q.mh)}%`).join(' · ') : '');
    document.querySelectorAll('.slot[data-s]').forEach((el, i) => { el.querySelector('.cdm').style.height = Math.min(100, 100 * me.cd[i] / SKCD[i]) + '%'; el.classList.toggle('sel', selSkill === i + 1); });
    document.querySelectorAll('.slot[data-s]').forEach((el, i) => { el.style.opacity = me.lvl >= SKLV[i] ? 1 : 0.35; el.dataset.lock = me.lvl >= SKLV[i] ? '' : 'Lv' + SKLV[i]; });
    $('pHp').querySelector('.cnt').textContent = inv.filter((i) => i.type === 'potion' && i.kind === 'hp').length;
    $('pMp').querySelector('.cnt').textContent = inv.filter((i) => i.type === 'potion' && i.kind === 'mp').length;
    { const bt = $('btnTown'), back = inTown(me) && me.bk; if (bt.dataset.b !== (back ? '1' : '0')) { bt.dataset.b = back ? '1' : '0'; bt.textContent = back ? '↩' : '🏠'; bt.title = back ? '이전 장소로 돌아가기 (3초)' : '마을로 귀환 (3초)'; } }
    $('death').style.display = me.dead > 0 ? 'flex' : 'none'; $('deathT').textContent = '마을에서 부활까지 ' + me.dead + '초';
    const tm = hover && hover.mon ? hover.mon : monsters.get(atkTarget);
    if (tm) { $('target').style.display = 'block'; $('tname').textContent = `${tm.n} (Lv.${tm.l})`; $('thp').style.width = (100 * tm.hp / tm.mh) + '%'; } else $('target').style.display = 'none';
  }
  const ICON = { charm: '🔮', weapon: '🗡️', helm: '⛑️', armor: '🦺', boots: '🥾', ring: '💍' };
  const SLOTN = { charm: '부적(인벤토리 보관 시 효과, 앞 3개)', weapon: '무기', helm: '투구', armor: '갑옷', boots: '신발', ring: '반지' };
  const RCOL = { normal: '#e0e0e0', magic: '#7f9fff', rare: '#ffe066', unique: '#ff9a2a' };
  let tapSel = null;
  const score = (it) => (it.dmg || 0) * 2 + (it.def || 0) * 1.5 + (it.hp || 0) / 5 + (it.mp || 0) / 8 + (it.crit || 0) * 1.5 + (it.ls || 0) * 2 + (it.mf || 0) * 0.5;
  const isUpgrade = (it) => it && it.type === 'gear' && (!equip[it.slot] || score(it) > score(equip[it.slot]) + 0.5);
  function tipFor(it) {
    const t = $('tip'); t.textContent = '';
    const add = (txt, col) => { const d = document.createElement('div'); d.textContent = txt; if (col) d.style.color = col; t.appendChild(d); };
    add(it.name, RCOL[it.rarity]);
    if (it.type === 'potion') add((it.kind === 'hp' ? '체력' : it.kind === 'rv' ? '체력·마나' : '마나') + ' ' + it.amt + ' 회복', '#9ad');
    else {
      add(SLOTN[it.slot] + ' · 아이템 레벨 ' + it.ilvl, '#998');
      const eq = equip[it.slot] && equip[it.slot] !== it ? equip[it.slot] : null;
      for (const [k, nm, suf] of [['dmg', '공격력', ''], ['def', '방어력', ''], ['hp', '체력', ''], ['mp', '마나', ''], ['crit', '치명타 확률', '%'], ['ls', '생명력 흡수', '%'], ['mf', '마법 발견', '%']]) {
        const v = it[k] || 0, o = eq ? (eq[k] || 0) : 0; if (!v && !o) continue;
        const d = document.createElement('div'); d.textContent = `${nm} +${v}${suf}`; d.style.color = '#9d9';
        if (eq && v !== o) { const c = document.createElement('span'); c.textContent = `  ${v > o ? '▲' : '▼'}${Math.abs(v - o)}`; c.style.color = v > o ? '#5f5' : '#f66'; d.appendChild(c); }
        t.appendChild(d);
      }
      if (eq) add('— 착용 중: ' + eq.name, '#8a7a5a');
    }
    return t;
  }
  function itemEl(it, onclick, oncontext) {
    const d = document.createElement('div'); d.className = 'it ' + (it ? it.rarity : 'empty');
    if (it) {
      const ic = Sprites.dropIcon(it.type === 'potion' ? 'potion-' + it.kind : it.slot || 'gear', it.rarity), cp = Sprites.mk(38, 34, (g) => g.drawImage(ic, -7, -6)); d.appendChild(cp);
      d.onclick = (e) => { // touch: first tap previews (tooltip with comparison), second tap equips/uses
        if (document.body.classList.contains('touch') && !sellMode && tapSel !== it.id) { tapSel = it.id; const t = tipFor(it); t.style.display = 'block'; const r = d.getBoundingClientRect(); t.style.left = Math.max(4, Math.min(innerWidth - 240, r.left - 60)) + 'px'; t.style.top = Math.max(4, r.top - t.offsetHeight - 6) + 'px'; return; }
        tapSel = null; onclick(e);
      }; d.oncontextmenu = (e) => { e.preventDefault(); oncontext && oncontext(); };
      d.onmouseenter = () => { const t = tipFor(it); t.style.display = 'block'; };
      d.onmousemove = (e) => { const t = $('tip'); t.style.left = Math.min(innerWidth - 240, e.clientX + 14) + 'px'; t.style.top = Math.max(4, e.clientY - 10) + 'px'; };
      d.onmouseleave = () => { if (tapSel !== it.id) $('tip').style.display = 'none'; };
    }
    return d;
  }
  function renderPanel() {
    $('tip').style.display = 'none'; tapSel = null;
    $('gold').textContent = '💰 ' + gold;
    const eq = $('equip'); eq.textContent = '';
    for (const s of ['weapon', 'helm', 'armor', 'boots', 'ring']) {
      const it = equip[s], el = itemEl(it, () => send({ t: 'unequip', slot: s })); if (!it) { el.textContent = SLOTN[s]; } eq.appendChild(el);
    }
    const iv = $('inv'); iv.textContent = '';
    for (let i = 0; i < 24; i++) { const it = inv[i]; iv.appendChild(itemEl(it, () => trade ? send({ t: 'tradeadd', id: it.id }) : stashMode ? send({ t: 'stash', idx: i }) : sellMode ? send({ t: inTown(me) ? 'sell' : 'drop', idx: i }) : send({ t: 'equip', idx: i }), () => send({ t: inTown(me) ? 'sell' : 'drop', idx: i }))); if (!it) iv.lastChild.textContent = ''; else if (isUpgrade(it)) { const u = document.createElement('span'); u.textContent = '▲'; u.style.cssText = 'position:absolute;top:0;right:2px;color:#5f5;font-size:12px;font-weight:bold;text-shadow:1px 1px #000'; iv.lastChild.appendChild(u); } }
    const sr = $('statrows'); sr.textContent = ''; $('pts').textContent = ppts > 0 ? `남은 포인트 ${ppts}` : ''; $('btnInv').classList.toggle('badge', ppts > 0 || pspts > 0);
    for (const [k, nm, ds] of [['str', '힘', '공격력'], ['dex', '민첩', '방어·치명·공속'], ['vit', '체력', '최대 체력'], ['ene', '에너지', '최대 마나']]) {
      const r = document.createElement('div'); r.className = 'statrow'; const b = document.createElement('b'); b.textContent = nm; const v = document.createElement('span'); v.textContent = pstats[k] || 0; v.style.width = '28px'; const i = document.createElement('i'); i.textContent = ds; r.append(b, v, i);
      if (ppts > 0) { const bt = document.createElement('button'); bt.textContent = '+'; bt.onclick = () => send({ t: 'stat', k }); r.appendChild(bt); } sr.appendChild(r);
    }
    const st = $('stash'); if (st) { st.textContent = ''; $('stashc').textContent = stash.length + '/' + stashCap; for (let i = 0; i < Math.max(6, Math.min(stashCap, stash.length + (stash.length % 6 ? 6 - stash.length % 6 : 0))); i++) { const it = stash[i]; const el = itemEl(it, () => send({ t: 'unstash', idx: i })); if (!it) el.textContent = ''; st.appendChild(el); } }
    const ar = $('achrows'); if (ar) { ar.textContent = ''; $('achc').textContent = ach.ids.length + '/' + achDefs.length + ' · 처치 ' + (ach.kills || 0);
      for (const a of achDefs) { const done = ach.ids.includes(a.id), r = document.createElement('div'); r.className = 'statrow'; r.style.opacity = done ? 1 : 0.5; const b = document.createElement('b'); b.style.width = '112px'; b.textContent = (done ? '🏆 ' : '🔒 ') + a.n; const i = document.createElement('i'); i.textContent = a.d + ' (+' + a.g + 'G)'; r.append(b, i); ar.append(r); } }
    const sk = $('skrows'); sk.textContent = ''; $('spts').textContent = pspts > 0 ? `남은 포인트 ${pspts}` : '';
    for (const [n, ic, nm, ds] of [1, 2, 3, 4, 5].map((k) => [k, ...skInfo(k - 1)])) {
      const r = document.createElement('div'); r.className = 'statrow'; const b = document.createElement('b'); b.textContent = ic + ' ' + nm; b.style.width = '104px'; const v = document.createElement('span'); v.textContent = 'Lv.' + (pskills[n] || 1) + (me.lvl < SKLV[n - 1] ? ` 🔒${SKLV[n - 1]}` : ''); v.style.width = '60px'; v.style.whiteSpace = 'nowrap'; const i = document.createElement('i'); i.textContent = ds; r.append(b, v, i);
      if (pspts > 0 && (pskills[n] || 1) < 10) { const bt = document.createElement('button'); bt.textContent = '+'; bt.onclick = () => send({ t: 'skup', n }); r.appendChild(bt); } sk.appendChild(r);
    }
    $('stats').textContent = `공격력 ${pdmg} · 방어력 ${pdef} · 체력 ${me.maxhp} · 마나 ${me.maxmp} · 치명타 ${pcrit}% · 흡혈 ${pls}%` + (pmf ? ` · 마법발견 ${pmf}%` : '') + psets.map((s) => `\n🧩 ${s.n} 세트 ${s.c}/3 — ${s.c >= 2 ? '✔' : '✘'}2세트: ${s.t2} · ${s.c >= 3 ? '✔' : '✘'}3세트: ${s.t3}`).join('');
  }
  const inTown = (e) => Math.hypot(e.x - town.x, e.y - town.y) < town.r;
  const togglePanel = () => { const p = $('panel'); p.style.display = p.style.display === 'block' ? 'none' : 'block'; if (p.style.display === 'none') $('tip').style.display = 'none'; document.body.classList.toggle('panelopen', p.style.display === 'block'); };
  $('btnInv').onclick = togglePanel;
  document.querySelectorAll('.slot[data-s]').forEach((el) => {
    el.onclick = () => { selSkill = +el.dataset.s; };
    el.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch' && !me.dead) { e.preventDefault(); selSkill = +el.dataset.s; castAuto(selSkill); } });
  });
  // Touch skill button: aim at the nearest monster, otherwise in the facing direction.
  function castAuto(n) {
    if (n === 4) { const [bx, by] = W2(mouse.x, mouse.y); send({ t: 'skill', n, x: bx, y: by }); return; }
    let best = null, bd = 12; for (const m of monsters.values()) { const d = Math.hypot(m.x - me.x, m.y - me.y); if (d < bd) { bd = d; best = m; } }
    const mine = players.get(myId), f = mine && mine.f < 0 ? -1 : 1;
    send({ t: 'skill', n, x: best ? best.x : me.x + 3 * f, y: best ? best.y : me.y - 3 * f });
  }
  function showRank(m) {
    const r = $('rank'); r.textContent = ''; const h = document.createElement('h3'); h.textContent = '🏆 랭킹 (레벨 상위 10)'; r.appendChild(h);
    m.list.forEach((e, i) => { const d = document.createElement('div'); d.textContent = `${i + 1}. ${e.n}  Lv.${e.l}${e.on ? '  ● 접속중' : ''}`; if (e.on) d.style.color = '#8fe08f'; r.appendChild(d); });
    const o = document.createElement('div'); o.style.cssText = 'margin-top:8px;color:#8fd0ff'; o.textContent = `접속자 ${m.online.length}명: ` + m.online.map((e) => `${e.n}(Lv.${e.l})`).join(', '); r.appendChild(o);
    const c = document.createElement('div'); c.style.cssText = 'margin-top:8px;color:#8a7a5a;font-size:11px'; c.textContent = '(탭하여 닫기)'; r.appendChild(c); r.style.display = 'block';
  }
  $('rank').onclick = () => { $('rank').style.display = 'none'; }; $('btnRank').onclick = () => send({ t: 'rank' });
  $('btnSellAll').onclick = () => send({ t: 'sellall' });
  $('btnTown').onclick = () => send({ t: 'town' }); $('btnBuyGear').onclick = () => send({ t: 'buygear' });
  $('btnBuyHp').onclick = () => send({ t: 'buy', kind: 'hp' }); const buyN = (k, n) => { for (let i = 0; i < n; i++) send({ t: 'buy', kind: k }); }; $('btnBuyHp5').onclick = () => buyN('hp', 5); $('btnBuyMp5').onclick = () => buyN('mp', 5); $('btnBuyMp').onclick = () => send({ t: 'buy', kind: 'mp' });
  $('btnAtk').addEventListener('pointerdown', (e) => { e.preventDefault(); if (me.dead) return; if (me.du) { atkTarget = me.du[2]; send({ t: 'attack', id: me.du[2] }); return; } let best = null, bd = 9; for (const m of monsters.values()) { const d = Math.hypot(m.x - me.x, m.y - me.y); if (d < bd) { bd = d; best = m; } } if (best) { atkTarget = best.id; send({ t: 'attack', id: best.id }); } });
  // zone banner
  let curZone = -1;
  function updateZone() {
    const z = zone[Math.min(H - 1, Math.max(0, Math.floor(me.y))) * W + Math.min(W - 1, Math.max(0, Math.floor(me.x)))];
    const key = me.y >= WHc ? 10 + Math.floor((me.y - WHc - 6) / DGPc) : z; if (key === curZone) return; curZone = key;
    const b = $('banner'); b.textContent = me.y >= WHc ? (dgsInfo[Math.max(0, Math.floor((me.y - WHc - 6) / DGPc)) % 4] || {}).n || '던전' : ['마을 · 모닥불 광장', '어둠의 숲', '메마른 황야', '잿빛 지옥 (위험!)', '얼어붙은 땅 (위험!)', '불타는 지옥 (매우 위험!)'][z]; b.style.opacity = 1; clearTimeout(updateZone.t); updateZone.t = setTimeout(() => { b.style.opacity = 0; }, 2800);
  }
  $('btnChat').onclick = () => { const ci = $('chatin'); ci.style.display = ci.style.display === 'block' ? 'none' : 'block'; if (ci.style.display === 'block') ci.focus(); };
  function renderTrade() {
    const el = $('trade'); document.body.classList.toggle('trading', !!trade);
    if (!trade) { el.style.display = 'none'; return; }
    { const pn = $('panel'); if (pn.style.display !== 'block') { pn.style.display = 'block'; document.body.classList.add('panelopen'); renderPanel(); } }
    el.style.display = 'block'; $('trWith').textContent = trade.with;
    const fill = (id, items, mine) => { const g = $(id); g.textContent = ''; for (const it of items) g.appendChild(itemEl(it, () => mine && send({ t: 'tradedel', id: it.id }))); };
    fill('trMine', trade.mine.items, true); fill('trTheirs', trade.theirs.items, false);
    $('trMyOk').textContent = trade.mine.ok ? '✔ 확인함' : ''; $('trTheirOk').textContent = trade.theirs.ok ? '✔ 상대가 확인함' : '';
    if (document.activeElement !== $('trGold')) $('trGold').value = trade.mine.gold; $('trTheirGold').textContent = trade.theirs.gold;
    $('trOk').textContent = trade.mine.ok ? '확인 취소' : '✔ 확인';
  }
  $('trGold').onchange = () => send({ t: 'tradegold', gold: Math.max(0, parseInt($('trGold').value, 10) || 0) });
  $('trOk').onclick = () => { if (trade) send({ t: 'tradeok', ok: !trade.mine.ok }); };
  $('trCancel').onclick = () => send({ t: 'tradecancel' });
  function renderWp() { const nm = { 2: '🌲 황무지', 3: '🔥 잿빛', 4: '❄ 얼음', 5: '🌋 지옥' }; const el = $('wprow'); el.innerHTML = '🌀 웨이포인트(마을에서): '; for (const z of [2, 3, 4, 5]) { const b = document.createElement('button'); b.className = 'sb'; b.textContent = nm[z]; b.disabled = !wps.includes(z); b.onclick = () => send({ t: 'wp', z }); el.appendChild(b); } }
  { const slots = ['무기', '투구', '갑옷', '신발', '반지'];
    const TABS = [
      ['ℹ️정보', [['새 소식', '/새소식'], ['도움말', '/도움말'], ['내 정보', '/정보'], ['통계', '/통계'], ['랭킹', '/랭킹'], ['처치랭킹', '/랭킹 처치'], ['위치', '/위치'], ['이벤트', '/이벤트'], ['특성', '/특성'], ['칭호', '/칭호'], ['다른 사람 정보', '/정보 ', '플레이어 이름']]],
      ['🏘마을', [['📜 퀘스트 게시판', '@qb'], ['🏪 경매장·우편', '@ah'], ['📦 자동 습득', '@loot'], ['🃏 운명 카드', '@fate'], ['⚔ 결투 신청/수락', '@duel'], ['🏳 결투 포기', '@duelx'], ['낚시', '/낚시'], ['영약', '/영약'], ['가방 정렬', '/정렬'], ['일반 장비 판매', '/정리 일반'], ['마법 이하 판매', '/정리 마법'], ['능력치 초기화', '/초기화'], ['초기화 확인', '/초기화 확인'], ['스킬 초기화', '/스킬초기화'], ['스킬 초기화 확인', '/스킬초기화 확인'], ['창고 확장', '/창고확장'], ['창고 확장 확인', '/창고확장 확인'], ['탈것 강화', '/탈것강화'], ['난이도 보통', '/난이도 보통'], ['난이도 악몽', '/난이도 악몽']]],
      ['⚔전투', [['자동물약', '/자동물약'], ['균열 열기', '/균열'], ['조제 1', '/조제 1'], ['조제 3', '/조제 3']].concat(slots.map((s) => ['강화 ' + s, '/강화 ' + s]))],
      ['⚗합성', slots.map((s) => ['합성 ' + s, '/합성 ' + s])],
      ['💰금융', [['잔액', '/잔액'], ['저금', '/저금 ', '저금할 금액 (또는 전부)'], ['출금', '/출금 ', '출금할 금액 (또는 전부)'], ['송금', '/송금 ', '받는 사람 이름과 금액 (예: 철수 500)'], ['내기 신청', '/내기 ', '상대 이름과 금액 (예: 철수 300)'], ['내기 수락', '/내기수락'], ['거래 신청', '/거래 ', '거래할 플레이어 이름'], ['거래 수락', '/거래수락']]],
      ['🎓직업', [['전사 (체력↑ 방어+20%)', '@cls1'], ['마법사 (마나↑ 마나재생x2)', '@cls2'], ['궁수 (치명타+10%)', '@cls3'], ['성직자 (체력재생x2.5)', '@cls4']]],
      ['🏰던전', [['💀 묘지 (Lv4+)', '@dg0'], ['🕷 거미 소굴 (Lv9+)', '@dg1'], ['❄ 얼음 요새 (Lv15+)', '@dg2'], ['🌋 용암 지옥 (Lv21+)', '@dg3'], ['📢 묘지 모집', '@lfg0'], ['📢 거미 모집', '@lfg1'], ['📢 요새 모집', '@lfg2'], ['📢 용암 모집', '@lfg3'], ['💀 묘지 악몽 (Lv9+)', '@dg4'], ['🕷 거미 악몽 (Lv14+)', '@dg5'], ['❄ 요새 악몽 (Lv20+)', '@dg6'], ['🌋 용암 악몽 (Lv26+)', '@dg7']]],
      ['👥소셜', [['파티 초대', '/파티 ', '초대할 플레이어 이름'], ['파티 수락', '/수락'], ['파티 탈퇴', '/탈퇴'], ['길드', '/길드 ', '길드 이름'], ['길드 탈퇴', '/길드탈퇴'], ['귓속말', '/귓 ', '받는 사람 이름과 메시지 (예: 철수 안녕)'], ['답장', '/답 ', '답장할 메시지'], ['주사위', '/주사위'], ['춤', '/춤'], ['인사', '/인사'], ['웃음', '/웃음'], ['박수', '/박수'], ['도발', '/도발']]]
    ];
    const el = $('cmdrow'); const tabBar = document.createElement('div'); tabBar.style.cssText = 'display:flex;flex-wrap:wrap;gap:3px;margin-top:4px'; const body = document.createElement('div'); body.style.cssText = 'display:flex;flex-wrap:wrap;gap:3px;margin-top:4px';
    const show = (k) => { body.innerHTML = ''; [...tabBar.children].forEach((b, j) => { b.style.outline = j === k ? '2px solid #ffd24a' : 'none'; }); for (const [t, cmd, ask] of TABS[k][1]) { const b = document.createElement('button'); b.className = 'sb'; b.style.cssText = 'white-space:nowrap;flex:0 0 auto;padding:6px 9px'; b.textContent = t; b.onclick = () => { if (cmd === '@qb') { send({ t: 'qb', k: 'open' }); return; } if (cmd === '@ah') { send({ t: 'ah', k: 'open' }); return; } if (cmd === '@loot') { lootMode = (lootMode + 1) % 3; localStorage.setItem('dpo-loot', lootMode); send({ t: 'loot', m: lootMode }); addLog('📦 자동 습득: ' + ['꺼짐', '물약·마법 이상 장비만', '전부'][lootMode] + ' (골드는 항상 자동)', '#aaddff'); return; } if (cmd === '@fate') { send({ t: 'fate' }); return; } if (cmd === '@duel') { send({ t: 'duel' }); return; } if (cmd === '@duelx') { send({ t: 'duelx' }); return; } if (cmd.startsWith('@lfg')) { const k = +cmd.slice(4); send({ t: 'lfg', k: k % 4, h: k >= 4 ? 1 : 0 }); return; } if (cmd.startsWith('@dg')) { const k = +cmd.slice(3); send({ t: 'dg', k: k % 4, h: k >= 4 ? 1 : 0 }); return; } if (cmd.startsWith('@cls')) { send({ t: 'cls', c: +cmd.slice(4) }); return; } if (ask) { const v = window.prompt(t + ': ' + ask); if (v === null || !v.trim()) return; send({ t: 'chat', text: cmd + v.trim() }); } else send({ t: 'chat', text: cmd }); }; body.appendChild(b); } };
    TABS.forEach((tb, k) => { const b = document.createElement('button'); b.className = 'sb'; b.style.cssText = 'white-space:nowrap;flex:0 0 auto;padding:6px 9px'; b.textContent = tb[0]; b.onclick = () => show(k); tabBar.appendChild(b); });
    el.appendChild(tabBar); el.appendChild(body); show(0); }
  renderWp(); $('btnPet').onclick = () => send({ t: 'pet' }); $('btnMount').onclick = () => send({ t: 'mount' });
  $('btnStash').onclick = () => { stashMode = !stashMode; if (stashMode && sellMode) $('btnSell').click(); $('btnStash').style.background = stashMode ? '#1a4a2a' : ''; };
  $('btnSell').onclick = () => { sellMode = !sellMode; if (sellMode && stashMode) $('btnStash').click(); $('btnSell').style.background = sellMode ? '#6a2018' : ''; $('btnSell').textContent = sellMode ? '판매/버리기 모드 켜짐 (탭하면 판매)' : '판매/버리기 모드'; };
  $('pHp').onclick = () => send({ t: 'potion', kind: 'hp' }); $('pMp').onclick = () => send({ t: 'potion', kind: 'mp' });

  function buildMini() {
    miniBase = document.createElement('canvas'); miniBase.width = W; miniBase.height = H; const g = miniBase.getContext('2d');
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const t = tiles[y * W + x]; const z = zone[y * W + x], dg = y >= WHc; g.fillStyle = t && dg ? (Terrain.wallAt(y * W + x) ? '#6a6472' : '#0c0a10') : t === 1 ? ['#24452a', '#24452a', '#4a3c2a', '#2c2228', '#3a6470', '#3a1a16'][z] : t === 2 ? ['#5c5a62', '#5c5a62', '#6a5a48', '#4c4048', '#7a98b0', '#52302a'][z] : dg ? ['#4a4452', '#4a4452', '#4a4452', '#4a3c30', '#5c7c94', '#4a2420'][z] : ['#9a8c78', '#3e6034', '#6a5238', '#4c3e42', '#b4ccdc', '#5c2820'][z]; g.fillRect(x, y, 1, 1); }
  }

  // ---------- input ----------
  function setMouse(e) { const r = cv.getBoundingClientRect(); mouse.x = (e.clientX - r.left) / scale; mouse.y = (e.clientY - r.top) / scale; }
  cv.addEventListener('pointermove', setMouse);
  cv.addEventListener('contextmenu', (e) => e.preventDefault());
  cv.addEventListener('pointerdown', (e) => {
    touchMode = e.pointerType === 'touch'; setMouse(e); $('chatin').blur(); $('chatin').style.display = 'none';
    if (me.dead) return;
    if (e.button === 2) { castAtMouse(selSkill); return; }
    if (e.button !== 0) return;
    holding = true; doClick(true);
  });
  addEventListener('pointerup', () => { holding = false; }); addEventListener('pointercancel', () => { holding = false; });
  function doClick(first) {
    updateHover();
    if (hover && hover.mon) { if (first) { atkTarget = hover.mon.id; send({ t: 'attack', id: hover.mon.id }); } return; }
    if (hover && hover.npc) { if (first) { addLog(`${hover.npc.n}: 어서 오세요! 포션과 장비를 팔고, 안 쓰는 물건은 사 드립니다.`, '#9fe0a0'); if ($('panel').style.display !== 'block') togglePanel(); } return; }
    if (hover && hover.drop) { if (first) send({ t: 'pickup', id: hover.drop.id }); return; }
    const now = performance.now(); if (!first && now - lastMoveSent < 120) return; lastMoveSent = now;
    atkTarget = 0; const [wx, wy] = W2(mouse.x, mouse.y); send({ t: 'move', x: wx, y: wy });
  }
  function castAtMouse(n) {
    updateHover(); let [wx, wy] = W2(mouse.x, mouse.y);
    if (hover && hover.mon) { wx = hover.mon.x; wy = hover.mon.y; }
    send({ t: 'skill', n, x: wx, y: wy });
  }
  addEventListener('keydown', (e) => {
    const ci = $('chatin');
    if (document.activeElement === ci) { if (e.key === 'Enter') { const v = ci.value.trim(); if (v) send({ t: 'chat', text: v }); ci.value = ''; ci.style.display = 'none'; ci.blur(); } else if (e.key === 'Escape') { ci.value = ''; ci.style.display = 'none'; ci.blur(); } return; }
    if (!joined || document.activeElement === $('nameIn')) return;
    if (e.key === 'Enter') { ci.style.display = 'block'; ci.focus(); e.preventDefault(); }
    else if (e.key >= '1' && e.key <= '3') { selSkill = +e.key; castAtMouse(selSkill); }
    else if (e.key === '6') { selSkill = 4; castAtMouse(4); }
    else if (e.key === '7') { selSkill = 5; castAtMouse(5); }
    else if (e.key === '4') send({ t: 'potion', kind: 'hp' });
    else if (e.key === '5') send({ t: 'potion', kind: 'mp' });
    else if (e.key === 'i' || e.key === 'I') togglePanel();
    else if (e.key === 'Escape') { $('panel').style.display = 'none'; document.body.classList.remove('panelopen'); }
  });

  function updateHover() {
    hover = null; let best = 1e9;
    for (const m of monsters.values()) {
      const [sx, sy] = S(m.dx, m.dy), { w, h } = Sprites.monSize(m);
      const pad = touchMode ? 8 : 0; if (mouse.x > sx - w / 2 - pad && mouse.x < sx + w / 2 + pad && mouse.y > sy - h - pad && mouse.y < sy + 4 + pad) { const d = Math.hypot(mouse.x - sx, mouse.y - (sy - h / 2)); if (d < best) { best = d; hover = { mon: m }; } }
    }
    if (!hover && me.du) { const q = players.get(me.du[2]); if (q) { const [sx, sy] = S(q.dx, q.dy), pad = touchMode ? 10 : 0; if (Math.abs(mouse.x - sx) < 12 + pad && mouse.y > sy - 40 - pad && mouse.y < sy + 6 + pad) hover = { mon: { id: q.id, x: q.x, y: q.y }, duel: 1 }; } }
    if (hover) return;
    for (const n of NPCS) { const [nx, ny] = S(town.x + n.ox, town.y + n.oy); if (Math.abs(mouse.x - nx) < 14 + (touchMode ? 8 : 0) && mouse.y > ny - 36 && mouse.y < ny + 6) { hover = { npc: n }; return; } }
    for (const d of drops) { const [sx, sy] = S(d.x, d.y); if (Math.abs(mouse.x - sx) < (touchMode ? 20 : 14) && mouse.y > sy - 16 && mouse.y < sy + 6) { hover = { drop: d }; return; } }
  }

  // ---------- rendering ----------
  const DUR = 0.09; // seconds per attack / death frame
  const monH = (m) => Sprites.monSize(m).h;
  const dropKind = (d) => d.ty === 'gold' ? 'gold' : d.ty === 'potion' ? 'potion-' + d.sl : ['weapon', 'helm', 'armor', 'boots', 'ring'].includes(d.sl) ? d.sl : 'gear';
  // facing angle for a movement in world space: 0 = towards the viewer, PI/2 = right on screen
  const faceTo = (dx, dy) => Math.atan2(dx - dy, dx + dy);
  const angDiff = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
  function turn(o, a) { if (o.dir === undefined || angDiff(a, Math.round(o.dir / (Math.PI / 4)) * Math.PI / 4) > 0.5) o.dir = a; }
  function animate(o, k, dt, foes, range) {
    const ox = o.dx, oy = o.dy, far = Math.hypot(o.x - ox, o.y - oy) > 6; o.dx = far ? o.x : ox + (o.x - ox) * k; o.dy = far ? o.y : oy + (o.y - oy) * k;
    const mvx = o.dx - ox, mvy = o.dy - oy, dist = far ? 0 : Math.hypot(mvx, mvy), going = dist > dt * 0.35;
    if (o.dir === undefined) o.dir = o.f < 0 ? -Math.PI / 4 : Math.PI / 4;
    if (going) turn(o, faceTo(mvx, mvy));
    o.wd = (o.wd || 0) + dist; if (going) o.goT = tNow;
    if (o.a && !o.wasA) { o.at = tNow; o.fresh = true; } o.wasA = o.a;
    if (o.a || tNow - (o.at || -9) < DUR * 4) { let b = null, bd = range; for (const q of foes) { const d = q.dead ? 99 : Math.hypot(q.dx - o.dx, q.dy - o.dy); if (d < bd) { bd = d; b = q; } } if (b && bd > 0.1) turn(o, faceTo(b.dx - o.dx, b.dy - o.dy)); }
  }
  // current animation [name, frame]
  function pose(o) {
    const t = tNow - (o.at || -9); if (o.a || t < DUR * 4) return ['a', Math.min(3, Math.floor(t / DUR))];
    if (tNow - (o.goT || -9) < 0.12) return ['w', Math.floor(o.wd * 3.6) % 6];
    return ['i', Math.floor(tNow * 1.6 + (o.id || 0) * 0.37) % 2];
  }
  function text(t, x, y, col, size = 8, align = 'center') {
    const m = ctx.getTransform(), kx = tcv.width / cv.width; tctx.setTransform(m.a * kx, m.b * kx, m.c * kx, m.d * kx, m.e * kx, m.f * kx);
    tctx.globalAlpha = ctx.globalAlpha; tctx.font = `bold ${Math.round(size * 1.15)}px ${TFONT}`; tctx.textAlign = align; tctx.lineJoin = 'round'; tctx.lineWidth = 2.6; tctx.strokeStyle = '#000'; tctx.strokeText(t, x, y + 1); tctx.fillStyle = col; tctx.fillText(t, x, y + 1);
  }
  const blit = (im, sx, sy) => ctx.drawImage(im, sx - im.ax, sy - im.ay, im.lw, im.lh);
  const shade = (sx, sy, r) => ctx.drawImage(Sprites.shadow(), sx - r, sy - r / 2, r * 2, r);
  const glowAt = (rgb, sx, sy, r, a) => { ctx.globalAlpha = Math.max(0, Math.min(1, a)); ctx.drawImage(Sprites.glow(...rgb), sx - r, sy - r, r * 2, r * 2); };
  const RGB = { fire: [255, 130, 40], ice: [110, 200, 255], gold: [255, 205, 90], holy: [255, 240, 190], green: [110, 255, 120], violet: [190, 110, 255], red: [255, 60, 40], blue: [90, 130, 255] };
  const RARE = { magic: RGB.blue, rare: RGB.gold, unique: RGB.fire };
  function hpBar(sx, sy, frac, w = 18, col = '#d0382e') { ctx.fillStyle = '#0a0608'; ctx.fillRect(sx - w / 2 - 1, sy - 1, w + 2, 4); ctx.fillStyle = '#3a1014'; ctx.fillRect(sx - w / 2, sy, w, 2); const f = Math.max(0, Math.min(1, frac)) * w; ctx.fillStyle = col; ctx.fillRect(sx - w / 2, sy, f, 2); ctx.fillStyle = '#ffffff55'; ctx.fillRect(sx - w / 2, sy, f, 0.5); }
  // a flickering pixel flame; pal = [outer, middle, core]
  const FLAME = [['#c8381a', '#ff8a26', '#ffe48a'], ['#2f7a3a', '#6ad85a', '#e4ffb0'], ['#2a62b8', '#5ab8ff', '#e0f8ff']];
  function flame(sx, sy, w, h, seed, pal = FLAME[0], g = ctx) {
    for (const [c, k] of [[pal[0], 1], [pal[1], 0.7], [pal[2], 0.4]]) { g.fillStyle = c; const ww = w * (0.45 + k * 0.55); for (let i = -ww; i < ww; i += 0.5) { const u = i / ww, hh = h * k * (1 - u * u) * (0.78 + 0.2 * Math.sin(tNow * 11 + i * 1.9 + seed) + 0.16 * Math.sin(tNow * 17 - i * 2.7 + seed * 3)); if (hh > 0.5) g.fillRect(sx + i + Math.sin(tNow * 6 + seed) * 0.4, sy - Math.round(hh * 2) / 2, 0.5, Math.round(hh * 2) / 2); } }
  }
  let lamp = null, vig = null;
  const DARK = [[12, 8, 24, 0.5], [6, 9, 26, 0.62], [14, 8, 16, 0.62], [14, 6, 12, 0.64], [8, 14, 36, 0.5], [22, 4, 10, 0.6]];
  const TOWNP = [['stall', 4.6, -4], ['anvil', -2.5, -2.6], ['forge', -5, -3], ['crate', 6, -1.6], ['crate', -4.4, 4.2], ['pillar', -3, -6.3], ['pillar', 3, -6.6], ['pillar', -6.4, 3], ['pillar', 3.4, 6.2]];
  const ellipse = (x, y, r) => { ctx.beginPath(); ctx.ellipse(x, y, r * 22.6, r * 11.3, 0, 0, 6.3); };
  // crescent between two arcs, used for weapon swings
  function crescent(x, y, r, a0, a1, th, col) { ctx.fillStyle = col; ctx.beginPath(); for (let i = 0; i <= 14; i++) { const a = a0 + (a1 - a0) * i / 14; ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r * 0.55); } for (let i = 14; i >= 0; i--) { const a = a0 + (a1 - a0) * i / 14, q = r - th * Math.sin(i / 14 * Math.PI) * (0.4 + 0.6 * i / 14); ctx.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q * 0.55); } ctx.fill(); }

  function drawPlayer(p, sx, sy) {
    const [an, f] = p.dead ? ['d', 3] : pose(p), hit = tNow < (p.hitT || 0); let y = sy;
    if (p.mt && !p.dead) { const b = Sprites.beast(p.mt === 2 ? 'gold' : 'horse', p.dir, an === 'w' ? 'w' : 'i', an === 'w' ? f : Math.floor(tNow * 1.6) % 2); shade(sx, sy, 17); blit(b, sx, sy); y = sy - 6; } else shade(sx, sy, p.dead ? 13 : 9);
    let im = Sprites.hero({ hue: p.hue, w: p.w || '', ar: p.ar || '', hr: p.hr || '', c: p.c | 0, sit: !!p.mt && !p.dead }, p.dir, p.mt && an === 'w' ? 'i' : an, p.mt && an === 'w' ? 0 : f); if (hit) im = Sprites.flash(im); blit(im, sx, y);
  }
  function drawMonster(m, sx, sy) {
    const kind = Sprites.monKind(m), size = Sprites.monSize(m), [an, f] = pose(m), fl = m.ty === 'wraith' ? Math.sin(tNow * 3 + m.id) * 1.5 - 1 : 0;
    if (m.e) { ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.45 + 0.2 * Math.sin(tNow * 5); ctx.drawImage(Sprites.glow(...RGB.blue), sx - size.w * 1.5, sy - size.w * 0.75, size.w * 3, size.w * 1.5); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = 'rgba(130,170,255,0.8)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.ellipse(sx, sy, size.w * 0.75, size.w * 0.375, 0, tNow * 2, tNow * 2 + 4.6); ctx.stroke(); }
    shade(sx, sy, size.w * 0.6 + 2); let im = Sprites.mon(kind, m.dir, an, f); if (tNow < (m.hitT || 0)) im = Sprites.flash(im); blit(im, sx, sy + fl);
    if (m.sl) for (let i = 0; i < 5; i++) { const a = i * 1.256 + tNow * 0.8; ctx.fillStyle = i % 2 ? '#dff6ff' : '#8fd4ff'; ctx.fillRect(sx + Math.cos(a) * size.w * 0.5, sy - 2 + Math.sin(a) * size.w * 0.22, 1.5, 3); }
  }

  function frame(ts) {
    const dt = Math.min(0.1, (ts - (frame.last || ts)) / 1000); frame.last = ts; tNow = ts / 1000;
    requestAnimationFrame(frame);
    if (!joined || !tiles) return;
    Sprites.setBudget(frame.n < 3 ? 40 : 1);
    tctx.setTransform(1, 0, 0, 1, 0, 0); tctx.clearRect(0, 0, tcv.width, tcv.height);
    ctx.setTransform(RS, 0, 0, RS, 0, 0); ctx.imageSmoothingEnabled = false; ctx.globalAlpha = 1;
    // smoothing and facing
    const k = 1 - Math.exp(-dt * 16), pl = [...players.values()], mo = [...monsters.values()];
    for (const p of pl) { animate(p, k, dt, mo, p.c === 3 || p.c === 2 ? 8 : 3.5); if (p.fresh) { p.fresh = false; if (p.c !== 2 && p.c !== 3) fx.push({ k: 'sl', who: p, x: p.dx, y: p.dy, t: 0, life: 0.26, col: p.c === 4 ? RGB.holy : RARE[p.w] || [220, 230, 255] }); } }
    for (const m of mo) animate(m, k, dt, pl, 12);
    const mine = players.get(myId); const tx = mine ? mine.dx : me.x, ty = mine ? mine.dy : me.y;
    if (!camInit || Math.hypot(tx - cam.x, ty - cam.y) > 12) { cam.x = tx; cam.y = ty; camInit = true; } else { cam.x += (tx - cam.x) * (1 - Math.exp(-dt * 12)); cam.y += (ty - cam.y) * (1 - Math.exp(-dt * 12)); }
    snapCam();
    if (holding && !me.dead) doClick(false);
    updateHover();
    ctx.save(); shX = shY = 0; if (shake > 0.2) { shX = Math.round((Math.random() - .5) * shake); shY = Math.round((Math.random() - .5) * shake); ctx.translate(shX, shY); shake *= 0.88; } else shake = 0;
    ctx.fillStyle = '#060408'; ctx.fillRect(-8, -8, VW + 16, VH + 16);
    const az = zone[Math.min(H - 1, Math.max(0, Math.floor(cam.y))) * W + Math.min(W - 1, Math.max(0, Math.floor(cam.x)))], inDg = cam.y >= WHc; snowy = az === 4;
    Terrain.draw(ctx, cam.ox - VW / 2, cam.oy - VH / 2, VW, VH, frame.n < 3 ? 160 : 5);
    const cx = Math.floor(cam.x), cy = Math.floor(cam.y), R = Math.ceil(Math.max(VW / 32 + VH / 32, 10)) + 4;
    const objs = [], lights = [], [psx, psy] = S(tx, ty);
    for (let y = Math.max(0, cy - R); y <= Math.min(H - 1, cy + R); y++) for (let x = Math.max(0, cx - R); x <= Math.min(W - 1, cx + R); x++) {
      const i = y * W + x, t = tiles[i]; if (!t) continue;
      const [sx, sy] = S(x + .5, y + .5); if (sx < -34 || sx > VW + 34 || sy < -20 || sy > VH + 78) continue;
      if (y >= WHc) { const wk = Terrain.wallAt(i); if (wk) objs.push({ d: x + y + 1, sx, sy, wall: wk, th: Math.max(0, zone[i] - 2), v: variant[i], x, y }); }
      else objs.push({ d: x + y + 1, sx, sy, t, v: variant[i], zn: zone[i] || 1, x, y });
    }
    // floor layer: tree shadows, corpses, plants, chests, shrines, drops
    for (const o of objs) if (o.t) shade(o.sx + 5, o.sy + 1, o.t === 1 ? 20 : 23);
    for (let i = corpses.length - 1; i >= 0; i--) { const c = corpses[i]; c.t += dt; if (c.t > 9) { corpses.splice(i, 1); continue; } const [sx, sy] = S(c.x, c.y); if (sx < -60 || sx > VW + 60 || sy < -40 || sy > VH + 60) continue; ctx.globalAlpha = Math.min(1, (9 - c.t) / 3) * 0.55; ctx.fillStyle = c.blood; const u = Math.min(1, c.t * 1.6) * c.r; ctx.beginPath(); ctx.ellipse(sx, sy, u, u * 0.45, 0, 0, 6.3); ctx.ellipse(sx + u * 0.8, sy + u * 0.25, u * 0.4, u * 0.2, 0, 0, 6.3); ctx.fill(); ctx.globalAlpha = Math.min(1, (9 - c.t) / 3); blit(Sprites.mon(c.kind, c.dir, 'd', Math.min(3, Math.floor(c.t / DUR))), sx, sy); ctx.globalAlpha = 1; }
    for (const h of herbsV) { const [sx, sy] = S(h.x, h.y); objs.push({ d: h.x + h.y, sx, sy, prop: 'herb', sh: 7 }); }
    for (const c of chs) { const [sx, sy] = S(c.x, c.y); objs.push({ d: c.x + c.y, sx, sy, prop: 'chest', sh: 11 }); if (Math.random() < 0.03) parts.push({ x: c.x + (Math.random() - .5) * .6, y: c.y + (Math.random() - .5) * .6, z: 6, vx: 0, vy: 0, vz: 12, t: 0, life: 0.7, col: '#ffe88a', sz: 1, g: 1 }); }
    for (const h of shrs) { const [sx, sy] = S(h.x, h.y), c = [RGB.fire, RGB.ice, RGB.violet, RGB.green][h.k]; objs.push({ d: h.x + h.y, sx, sy, prop: 'shrine', pv: h.k, sh: 13 }); lights.push({ sx, sy: sy - 20, r: 62 + 5 * Math.sin(tNow * 3), a: 0.9, c, g: 0.5 }); if (Math.random() < 0.12) parts.push({ x: h.x + (Math.random() - .5) * .5, y: h.y + (Math.random() - .5) * .5, z: 20, vx: 0, vy: 0, vz: 16, t: 0, life: 0.9, col: `rgb(${c})`, sz: 1, g: 1 }); }
    for (const d of drops) { const [sx, sy] = S(d.x, d.y), bob = Math.sin(tNow * 3 + d.id) * 0.8 - 1; shade(sx, sy, 7); const im = Sprites.dropIcon(dropKind(d), d.r), hv = hover && hover.drop === d; blit(hv ? Sprites.flash(im) : im, sx, sy + bob); if (RARE[d.r]) lights.push({ sx, sy: sy - 4, r: d.r === 'unique' ? 46 : 30, a: 0.7, c: RARE[d.r], g: 0.42, beam: d.r === 'magic' ? 0 : d.r === 'unique' ? 1 : 0.6 }); }
    for (const m of mo) objs.push({ d: m.dx + m.dy, mon: m });
    updateZone();
    pets.forEach((e, i) => { let q = petV[i]; if (!q || Math.hypot(q.dx - e.x, q.dy - e.y) > 5) q = petV[i] = { dx: e.x, dy: e.y, f: e.f, id: i }; q.x = e.x; q.y = e.y; q.a = e.a; animate(q, k, dt, mo, 3); objs.push({ d: q.dx + q.dy, pet: q }); }); petV.length = pets.length;
    for (const p of pl) objs.push({ d: p.dx + p.dy, pl: p });
    const [fx0, fy0] = S(town.x, town.y);
    if (!inDg && Math.hypot(cam.x - town.x, cam.y - town.y) < 34) {
      objs.push({ d: town.x + town.y, fire: true });
      for (const n of NPCS) objs.push({ d: town.x + n.ox + town.y + n.oy, npc: n });
      for (const [ox, oy] of TORCHES) { const [sx, sy] = S(town.x + ox, town.y + oy); objs.push({ d: town.x + ox + town.y + oy, sx, sy, torch: 1 }); lights.push({ sx, sy: sy - 27, r: 78 + Math.sin(tNow * 8 + ox * 3 + oy) * 3, a: 0.85, c: RGB.fire, g: 0.42 }); }
      for (const [p, ox, oy] of TOWNP) { const [sx, sy] = S(town.x + ox, town.y + oy); objs.push({ d: town.x + ox + town.y + oy, sx, sy, prop: p, pv: p === 'pillar' ? (ox < 0 ? 0 : 1) : 0, sh: p === 'stall' ? 24 : 16 }); if (p === 'forge') lights.push({ sx, sy: sy - 4, r: 48, a: 0.7, c: RGB.fire, g: 0.45 }); }
      lights.push({ sx: fx0, sy: fy0 - 8, r: 140 + Math.sin(tNow * 9) * 4, a: 0.95, c: RGB.fire, g: 0.5 });
      if (Math.random() < 0.35) parts.push({ x: town.x + (Math.random() - .5) * .5, y: town.y + (Math.random() - .5) * .5, z: 14, vx: (Math.random() - .5) * .2, vy: (Math.random() - .5) * .2, vz: 34, t: 0, life: 0.6 + Math.random() * .6, col: '#ffa040', sz: 1, g: 1, up: 1 });
    }
    objs.sort((a, b) => a.d - b.d);
    for (const o of objs) {
      if (o.t) { // trees and boulders in front of the hero turn translucent
        const im = o.t === 1 ? Sprites.tree(o.zn, (o.v + (o.x * 3 + o.y)) % 6) : Sprites.rock(o.zn, o.v, inner(o.x, o.y)), cover = o.sy > psy + 2 && o.sy - psy < (o.t === 1 ? 62 : 26) && Math.abs(o.sx - psx) < 24;
        if (cover) ctx.globalAlpha = 0.38; blit(im, o.sx, o.sy + 2); ctx.globalAlpha = 1;
      } else if (o.wall) {
        blit(Sprites.wall(o.th, o.wall === 2, o.v), o.sx, o.sy);
        if (o.wall === 1 && Sprites.hash(o.x * 5, o.y * 3) % 6 === 0) { const l = tiles[(o.y + 1) * W + o.x] === 0, r = tiles[o.y * W + o.x + 1] === 0; if (l || r) { const fxx = o.sx + (l ? -8 : 8), fyy = o.sy - 9, pi = o.th === 1 ? 1 : o.th === 2 ? 2 : 0; ctx.fillStyle = '#17121a'; ctx.fillRect(fxx - 1.5, fyy - 1, 3, 6); ctx.fillStyle = '#6a6472'; ctx.fillRect(fxx - 2.5, fyy - 2, 5, 1.5); flame(fxx, fyy - 2, 2.2, 8, o.x + o.y, FLAME[pi]); lights.push({ sx: fxx, sy: fyy - 4, r: 74 + Math.sin(tNow * 8 + o.x) * 3, a: 0.85, c: [RGB.fire, RGB.green, RGB.ice][pi], g: 0.4 }); } }
      } else if (o.prop) { if (o.sh) shade(o.sx + 1, o.sy, o.sh); blit(Sprites.prop(o.prop, o.pv || 0), o.sx, o.sy); }
      else if (o.npc) { const n = o.npc, [nx, ny] = S(town.x + n.ox, town.y + n.oy), im = Sprites.hero({ hue: n.hue, npc: n.sp }, n.ox > 0 ? -0.3 : 0.3, 'i', Math.floor(tNow * 1.4 + n.hue) % 2); shade(nx, ny, 10); blit(hover && hover.npc === n ? Sprites.flash(im) : im, nx, ny); text(n.n, nx, ny - 38, hover && hover.npc === n ? '#ffffff' : '#9fe0a0'); }
      else if (o.fire) drawFire(fx0, fy0);
      else if (o.torch) { shade(o.sx, o.sy, 6); blit(Sprites.prop('torch'), o.sx, o.sy); flame(o.sx, o.sy - 21, 2.6, 10, o.sx * 0.1); }
      else if (o.mon) { const [sx, sy] = S(o.mon.dx, o.mon.dy); drawMonster(o.mon, sx, sy); }
      else if (o.pet) { const [sx, sy] = S(o.pet.dx, o.pet.dy), [an, f] = pose(o.pet); shade(sx, sy, 9); blit(Sprites.beast('wolf', o.pet.dir, an, f), sx, sy); }
      else if (o.pl) { const [sx, sy] = S(o.pl.dx, o.pl.dy); drawPlayer(o.pl, sx, sy); }
    }
    // darkness with holes cut out by the lights
    if (!lamp) lamp = Sprites.mk(128, 128, (g) => { const q = g.createRadialGradient(64, 64, 0, 64, 64, 64); q.addColorStop(0, 'rgba(0,0,0,1)'); q.addColorStop(0.35, 'rgba(0,0,0,0.88)'); q.addColorStop(0.7, 'rgba(0,0,0,0.4)'); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.fillRect(0, 0, 128, 128); });
    const pdt = Math.min(0.1, (performance.now() - projT) / 1000), PC = (pr) => pr.h ? (pr.c ? RGB.violet : null) : [RGB.fire, RGB.fire, RGB.fire, null, RGB.holy][pr.c | 0];
    for (const pr of projs) { const c = PC(pr), [sx, sy] = S(pr.x + pr.vx * pdt, pr.y + pr.vy * pdt); if (c) lights.push({ sx, sy: sy - 10, r: 58, a: 0.9, c, g: 0.5 }); }
    for (const f of fx) if (f.lit) { const [sx, sy] = S(f.x, f.y); lights.push({ sx, sy: sy - 8, r: f.lr || 90, a: 0.8 * (1 - f.t / f.life), c: f.lit, g: (snowy ? 0.25 : 0.42) * (1 - f.t / f.life) }); }
    const D = inDg ? [8, 5, 16, 0.76] : DARK[az] || DARK[1];
    lctx.globalCompositeOperation = 'source-over'; lctx.globalAlpha = 1; lctx.clearRect(0, 0, VW, VH); lctx.fillStyle = `rgba(${D[0]},${D[1]},${D[2]},${D[3]})`; lctx.fillRect(0, 0, VW, VH); lctx.globalCompositeOperation = 'destination-out';
    const hole = (x, y, r, a) => { if (x < -r || y < -r || x > VW + r || y > VH + r) return; lctx.globalAlpha = a; lctx.drawImage(lamp, x - r, y - r, r * 2, r * 2); };
    hole(psx, psy - 12, inDg ? 170 : 215, 1); for (const l of lights) hole(l.sx, l.sy, l.r, l.a);
    ctx.imageSmoothingEnabled = true; ctx.drawImage(light, 0, 0, VW, VH);
    ctx.globalCompositeOperation = 'lighter';
    for (const l of lights) { if (l.sx < -l.r || l.sy < -l.r - 40 || l.sx > VW + l.r || l.sy > VH + l.r + 40) continue; if (!lowFx) glowAt(l.c, l.sx, l.sy, l.r * 0.72, l.g * 0.62); if (l.beam) { ctx.globalAlpha = l.beam * (0.6 + 0.15 * Math.sin(tNow * 4 + l.sx)); ctx.drawImage(Sprites.glow(...l.c), 32, 0, 1, 32, l.sx - 2.5, l.sy - 58, 5, 62); ctx.drawImage(Sprites.glow(...l.c), 32, 0, 1, 32, l.sx - 1, l.sy - 58, 2, 62); } }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.imageSmoothingEnabled = false;
    // projectiles
    for (const pr of projs) {
      const x = pr.x + pr.vx * pdt, y = pr.y + pr.vy * pdt, [sx, sy] = S(x, y), c = PC(pr); let ux = (pr.vx - pr.vy) * 16, uy = (pr.vx + pr.vy) * 8; const L = Math.hypot(ux, uy) || 1; ux /= L; uy /= L;
      if (!c) { ctx.lineCap = 'butt'; for (const [col, w] of [['#140d0a', 2.4], ['#c8a878', 1.2]]) { ctx.strokeStyle = col; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(sx - ux * 7, sy - 11 - uy * 7); ctx.lineTo(sx + ux * 6, sy - 11 + uy * 6); ctx.stroke(); } ctx.fillStyle = '#e8eef8'; ctx.fillRect(sx + ux * 6 - 1, sy - 12 + uy * 6, 2, 2); ctx.fillStyle = pr.h ? '#c83a34' : '#f0ead8'; ctx.fillRect(sx - ux * 7 - 1, sy - 12 - uy * 7, 2, 2); if (!pr.h && Math.random() < 0.5) parts.push({ x, y, z: 11, vx: 0, vy: 0, vz: 2, t: 0, life: 0.2, col: '#d8f0c0', sz: 0.5, g: 1 }); continue; }
      ctx.globalCompositeOperation = 'lighter'; for (let i = 5; i >= 0; i--) glowAt(c, sx - ux * i * 3.4, sy - 10 - uy * i * 3.4, 8 - i, 0.9 - i * 0.13); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = '#fff6d8'; ctx.fillRect(sx - 1.5, sy - 11.5, 3, 3); ctx.fillRect(sx - 1, sy - 12, 2, 4);
      if (Math.random() < 0.8 && parts.length < 500) parts.push({ x, y, z: 9 + Math.random() * 3, vx: (Math.random() - .5) * .3, vy: (Math.random() - .5) * .3, vz: 8, t: 0, life: 0.35, col: `rgb(${c})`, sz: 1, g: 1 });
    }
    drawFx(dt);
    for (let i = parts.length - 1; i >= 0; i--) {
      const q = parts[i]; q.t += dt; if (q.t >= q.life) { parts.splice(i, 1); continue; }
      q.x += q.vx * dt * 4; q.y += q.vy * dt * 4; if (!q.up) q.vz -= 60 * dt; q.z = Math.max(0, q.z + q.vz * dt);
      const [sx, sy] = S(q.x, q.y); ctx.globalAlpha = Math.min(1, 1.6 * (1 - q.t / q.life)); ctx.fillStyle = q.col; ctx.fillRect(sx, Math.round((sy - q.z) * 2) / 2, q.sz, q.sz);
      if (q.g) { ctx.globalAlpha *= 0.3; ctx.fillRect(sx - q.sz, Math.round((sy - q.z) * 2) / 2 - q.sz, q.sz * 3, q.sz * 3); }
    }
    ctx.globalAlpha = 1;
    // ambient motes: fireflies in the forest, dust on the wastes, snow in the ice fields, embers in hell
    Snd.ambient(az);
    if (az > 0 && amb.length < (az === 4 && !inDg ? 70 : 30) && Math.random() < 0.7) { const snow = az === 4 && !inDg; amb.push({ x: cam.x + (Math.random() - .5) * 22, y: cam.y + (Math.random() - .5) * 22, z: snow ? 30 + Math.random() * 40 : Math.random() * 18 + 2, vx: (Math.random() - .5) * 0.5 + (snow ? 0.6 : 0), vy: (Math.random() - .5) * 0.5, vz: snow ? -10 - Math.random() * 6 : az >= 3 ? 6 + Math.random() * 8 : (Math.random() - .5) * 3, t: 0, life: 3 + Math.random() * 4, z0: az, ph: Math.random() * 6 }); }
    for (let i = amb.length - 1; i >= 0; i--) {
      const a = amb[i]; a.t += dt; if (a.t > a.life || a.z < 0 || Math.hypot(a.x - cam.x, a.y - cam.y) > 16) { amb.splice(i, 1); continue; }
      a.x += a.vx * dt; a.y += a.vy * dt; a.z += a.vz * dt; const [sx, sy] = S(a.x, a.y), u = a.t / a.life, al = Math.sin(u * Math.PI) * (a.z0 === 1 ? 0.5 + 0.5 * Math.sin(tNow * 4 + a.ph) : 0.75), y = Math.round((sy - a.z) * 2) / 2;
      ctx.fillStyle = a.z0 === 4 ? '#eaf6ff' : a.z0 === 5 ? '#ff7a2a' : a.z0 === 1 ? '#d8ff7a' : a.z0 === 2 ? '#d9c79a' : (a.ph > 3 ? '#ff7a2a' : '#8a8088'); ctx.globalAlpha = Math.max(0, al); ctx.fillRect(sx, y, 1, 1); if (a.z0 === 1 || a.z0 === 5 || (a.z0 === 3 && a.ph > 3)) { ctx.globalAlpha *= 0.28; ctx.fillRect(sx - 1, y - 1, 3, 3); }
    }
    ctx.globalAlpha = 1; ctx.restore();
    // screen tints: vignette, night, rain, blood moon, low health
    if (!vig || vig.width !== VW || vig.height !== VH) vig = Sprites.mk(VW, VH, (g) => { g.scale(1, VH / VW); const q = g.createRadialGradient(VW / 2, VW / 2, VW * 0.42, VW / 2, VW / 2, VW * 0.76); q.addColorStop(0, 'rgba(4,2,8,0)'); q.addColorStop(1, 'rgba(4,2,8,0.62)'); g.fillStyle = q; g.fillRect(0, 0, VW, VW); });
    if (!lowFx) ctx.drawImage(vig, 0, 0);
    { const ph = (Date.now() / 1000 % 480) / 480, k = Math.max(0, Math.sin(ph * Math.PI * 2)); nightA = me.y >= WHc ? 0 : 0.3 * Math.pow(k, 0.8); if (nightA > 0.01) { ctx.fillStyle = `rgba(8,16,60,${nightA.toFixed(3)})`; ctx.fillRect(0, 0, VW, VH); } }
    { const cyc = Date.now() / 1000 % 720, rain = cyc > 540 ? Math.min(1, (cyc - 540) / 15, (720 - cyc) / 15) : 0; rainA = rain; if (rain > 0.02 && az < 4 && me.y < WHc) { ctx.strokeStyle = `rgba(170,200,255,${(0.35 * rain).toFixed(2)})`; ctx.lineWidth = 0.8; ctx.beginPath(); const tt = performance.now() / 1000; for (let i = 0; i < 90; i++) { const x = ((i * 97.13 + tt * 40) % (VW + 40)) - 20, y = ((i * 53.77 + tt * 520 + i * i * 7) % (VH + 60)) - 30; ctx.moveTo(x, y); ctx.lineTo(x - 4, y + 13); } ctx.stroke(); for (let i = 0; i < 18; i++) { const u = (tt * 3 + i * 0.37) % 1, s = Math.floor(tt * 3 + i * 0.37), x = Sprites.hash(i, s) % VW, y = Sprites.hash(s, i + 50) % VH; ctx.strokeStyle = `rgba(180,210,255,${(0.4 * rain * (1 - u)).toFixed(2)})`; ctx.beginPath(); ctx.ellipse(x, y, 1 + u * 4, 0.5 + u * 2, 0, 0, 6.3); ctx.stroke(); } ctx.fillStyle = `rgba(30,50,90,${(0.1 * rain).toFixed(3)})`; ctx.fillRect(0, 0, VW, VH); } }
    if (bloodMoon) { ctx.fillStyle = `rgba(110,0,20,${0.14 + 0.04 * Math.sin(tNow * 2)})`; ctx.fillRect(0, 0, VW, VH); }
    if (me.maxhp > 1 && me.hp > 0 && me.hp < me.maxhp * 0.3) {
      const pu = 0.35 + 0.15 * Math.sin(tNow * 6), g = ctx.createRadialGradient(VW / 2, VH / 2, Math.min(VW, VH) * 0.35, VW / 2, VH / 2, Math.max(VW, VH) * 0.75);
      g.addColorStop(0, 'rgba(160,0,0,0)'); g.addColorStop(1, `rgba(160,0,0,${pu})`); ctx.fillStyle = g; ctx.fillRect(0, 0, VW, VH);
    }
    // overlays: names, hp bars, damage text (shake together with the world)
    ctx.save(); ctx.translate(shX, shY);
    for (const m of mo) {
      const [sx, sy] = S(m.dx, m.dy), h = monH(m), isH = hover && hover.mon === m;
      if (m.hp < m.mh || isH || m.ty === 'boss' || m.e) hpBar(sx, sy - h - 5, m.hp / m.mh, m.ty === 'boss' ? 34 : 18, m.ty === 'boss' ? '#e8842a' : undefined);
      if (isH || m.e || m.ty === 'boss') text(m.n, sx, sy - h - 8, m.e ? '#8fb0ff' : m.ty === 'boss' ? '#ffcf5a' : '#ffb0a0');
    }
    for (const p of pl) { const [sx, s0] = S(p.dx, p.dy), sy = p.mt ? s0 - 8 : s0; if (p.bubble && performance.now() < p.bubble.until) { tctx.font = `bold 9px ${TFONT}`; tctx.setTransform(1, 0, 0, 1, 0, 0); const bw = tctx.measureText(p.bubble.text).width + 10; ctx.fillStyle = '#120c10ee'; ctx.fillRect(sx - bw / 2, sy - 65, bw, 13); ctx.strokeStyle = '#d8b45a'; ctx.lineWidth = 1; ctx.strokeRect(sx - bw / 2 + .5, sy - 64.5, bw - 1, 12); text(p.bubble.text, sx, sy - 56, '#ffffff'); } text((p.c ? ['', '🛡', '🔮', '🏹', '✝'][p.c] + ' ' : '') + (p.ti ? '[' + p.ti + '] ' : '') + (p.g ? '<' + p.g + '> ' : '') + p.n, sx, sy - 40, p.id === myId ? '#ffd24a' : '#9fd0ff'); if (p.id !== myId) hpBar(sx, sy - 37, p.hp / p.mh, 18, '#3cc050'); }
    for (const d of drops) { const [sx, sy] = S(d.x, d.y); if (d.r !== 'normal' || (hover && hover.drop === d) || d.ty === 'potion') text(d.n, sx, sy - 16, RCOL[d.r] || '#fff', 7); }
    for (const f of fx) if (f.k === 'txt') { const [sx, sy] = S(f.x, f.y), u = f.t / f.life, pop = u < 0.15 ? 1 + (0.15 - u) * 4 : 1; ctx.globalAlpha = 1 - u * u * u; text(f.text, sx + f.ox * u, sy - 30 - (1 - (1 - u) * (1 - u)) * 24, f.col, (f.big ? 13 : 9) * pop); ctx.globalAlpha = 1; } else if (f.k === 'lvl') { const [sx, sy] = S(f.x, f.y); text('LEVEL UP!', sx, sy - 44 - f.t / f.life * 24, '#ffd24a', 11); }
    ctx.restore();
    // minimap
    drawMini();
    if (frame.n % 12 === 5) Sprites.prewarm();
    // slow device: drop the coloured light pass (checked once things have settled after joining)
    if (frame.n > 180 && !lowFx) { slow += (dt - slow) * 0.02; if (slow > 0.036) lowFx = true; }
    if (frame.n++ % 6 === 0) updateHud();
  }
  let lowFx = false, slow = 0.016;
  frame.n = 0; const petV = [];
  const inner = (x, y) => { for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) if (tileAt(x + a, y + b) !== 2) return false; return true; };
  let snowy = false;
  function drawFx(dt) {
    for (let i = fx.length - 1; i >= 0; i--) {
      const f = fx[i]; f.t += dt; if (f.t >= f.life) { fx.splice(i, 1); continue; }
      const u = f.t / f.life, e = 1 - (1 - u) * (1 - u), [sx, sy] = S(f.x, f.y), rgba = (a, c = f.col) => `rgba(${c[0]},${c[1]},${c[2]},${Math.max(0, a).toFixed(3)})`;
      if (f.k === 'warn') { ctx.fillStyle = `rgba(220,40,30,${0.14 + 0.2 * u})`; ellipse(sx, sy, f.r); ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(255,100,60,0.95)'; ctx.stroke(); ellipse(sx, sy, f.r * u); ctx.stroke(); ctx.lineWidth = 1; for (let q = 0; q < 8; q++) { const a = q * 0.785 + tNow; ctx.fillStyle = '#ffb060'; ctx.fillRect(sx + Math.cos(a) * f.r * 22.6 - 1, sy + Math.sin(a) * f.r * 11.3 - 1, 2, 2); } continue; }
      ctx.globalCompositeOperation = 'lighter'; const dim = snowy ? 0.5 : 0.8; // additive light burns out on snow
      if (f.k === 'nova') { // expanding ring with shards
        const r = e * (f.r || 3.6); ctx.fillStyle = rgba(0.16 * dim * (1 - u)); ellipse(sx, sy, r); ctx.fill(); for (const [w, a] of [[6, 0.25], [3, 0.5], [1, 1]]) { ctx.lineWidth = w; ctx.strokeStyle = rgba(a * (1 - u)); ellipse(sx, sy, r); ctx.stroke(); }
        for (let q = 0; q < 18; q++) { const a = q * 0.349 + f.x, x = sx + Math.cos(a) * r * 22.6, y = sy + Math.sin(a) * r * 11.3, h = (4 + (q * 7) % 6) * (1 - u); ctx.fillStyle = rgba(1 - u, q % 3 ? f.col : [255, 255, 255]); ctx.beginPath(); ctx.moveTo(x - 1.5, y); ctx.lineTo(x + Math.cos(a) * 2, y - h); ctx.lineTo(x + 1.5, y); ctx.fill(); }
      } else if (f.k === 'cleave') { const a = f.a0 + e * 6.6; for (const [d, al] of [[0, 0.85 * dim], [0.3, 0.3 * dim], [0.6, 0.15 * dim]]) crescent(sx, sy - 8, 46 * (0.75 + e * 0.35), a - 2.6 - d, a - d, 14, rgba(al * (1 - u * u))); }
      else if (f.k === 'sl') { const p = f.who, [px, py] = S(p.dx, p.dy), d = p.dir || 0, a = Math.atan2(Math.cos(d), Math.sin(d)), q = Math.min(1, u * 2); if (u > 0.2) crescent(px, py - 14, 25, a - 1.5, a - 1.5 + 2.7 * q, 9, rgba(0.75 * (1 - u))); }
      else if (f.k === 'boom') { const r = f.r || 1; glowAt([255, 240, 200], sx, sy - 8, 16 * r * (1 - u) + 4, 1 - u); glowAt(f.col, sx, sy - 8, 30 * r * (0.5 + e * 0.5), 0.9 * (1 - u)); ctx.globalAlpha = 1; ctx.lineWidth = 2; ctx.strokeStyle = rgba(0.8 * (1 - u)); ellipse(sx, sy, e * 1.3 * r); ctx.stroke(); }
      else if (f.k === 'meteor') { const q = Math.min(1, u * 1.15), x = sx + (1 - q) * 60, y = sy - (1 - q) * 190; for (let n = 7; n >= 0; n--) glowAt(n < 2 ? [255, 230, 150] : RGB.fire, x + n * 5, y - n * 16, 16 - n, 0.95 - n * 0.11); }
      else if (f.k === 'bolt') { const [x2, y2] = S(f.x2, f.y2), L = Math.hypot(x2 - sx, y2 - sy), n = Math.max(3, Math.round(L / 9)), s = Math.floor(tNow * 24); for (const [w, a, c] of [[5, 0.3, [110, 160, 255]], [2, 0.8, [150, 200, 255]], [0.8, 1, [255, 255, 255]]]) { ctx.lineWidth = w; ctx.strokeStyle = rgba(a * (1 - u), c); ctx.beginPath(); ctx.moveTo(sx, sy - 14); for (let q = 1; q < n; q++) ctx.lineTo(sx + (x2 - sx) * q / n + Sprites.hash(q, s) % 11 - 5, sy - 14 + (y2 - sy) * q / n + Sprites.hash(s, q) % 11 - 5); ctx.lineTo(x2, y2 - 14); ctx.stroke(); } }
      else if (f.k === 'lvl' || f.k === 'heal') { const w = f.k === 'lvl' ? 26 : 16, h = (f.k === 'lvl' ? 130 : 60) * Math.min(1, u * 4), a = 1 - u, g = Sprites.glow(...f.col); ctx.globalAlpha = 0.85 * a; ctx.drawImage(g, 0, 0, 64, 32, sx - w / 2, sy - h, w, h + 4); ctx.globalAlpha = a; ctx.drawImage(g, 0, 0, 64, 32, sx - w / 5, sy - h, w / 2.5, h + 4); ctx.globalAlpha = 1; for (let q = 0; q < 2; q++) { ctx.lineWidth = 1.5; ctx.strokeStyle = rgba(a); ellipse(sx, sy, ((u * 1.5 + q * 0.5) % 1) * (f.k === 'lvl' ? 1.6 : 0.9)); ctx.stroke(); } }
      ctx.globalAlpha = 1; ctx.lineWidth = 1; ctx.globalCompositeOperation = 'source-over';
    }
  }
  const TORCHES = [[-6, -6], [6, -6], [-6, 6], [6, 6], [0, -7], [0, 7], [-7, 0], [7, 0]];
  function drawFire(sx, sy) {
    shade(sx, sy, 16); blit(Sprites.prop('fire'), sx, sy); flame(sx - 2.5, sy, 3.6, 13, 1); flame(sx + 3, sy + 0.5, 3.4, 11, 5); flame(sx, sy + 1, 4.6, 20, 9);
    { const near = Math.hypot(sx - S(cam.x, cam.y)[0], sy - S(cam.x, cam.y)[1]) < 36, ga = ctx.globalAlpha; ctx.globalAlpha = near ? 0.25 : 1; text('모닥불 (안전 지대)', sx, sy + 20, '#caa66a', 7); ctx.globalAlpha = ga; }
  }
  const mini = $('mini'), mg = mini.getContext('2d');
  function drawMini() {
    if (!miniBase) return;
    const inDg = me.y >= WHc, sw = inDg ? 40 : 80, sx = inDg ? 20 : 0, sy = inDg ? Math.floor((me.y - WHc - 6) / DGPc) * DGPc + WHc + 20 : 0, k = 80 / sw;
    const X = (v) => (v - sx) * k, Y = (v) => (v - sy) * k;
    mg.clearRect(0, 0, 80, 80); mg.drawImage(miniBase, sx, sy, sw, sw, 0, 0, 80, 80);
    mg.fillStyle = '#ff3030'; for (const m of monsters.values()) mg.fillRect(Math.floor(X(m.x)), Math.floor(Y(m.y)), (m.ty === 'boss' ? 3 : 1) * (inDg ? 2 : 1), (m.ty === 'boss' ? 3 : 1) * (inDg ? 2 : 1));
    if (!inDg) {
      mg.fillStyle = '#ffe14a'; for (const [mx, my] of meteors) mg.fillRect(mx - 1, my - 1, 3, 3);
      for (const [bx, by, bv] of bossDots) { mg.fillStyle = ['#ff3030', '#ff40a0', '#60c0ff', '#ff9a30'][bv] || '#ff3030'; mg.fillRect(bx - 2, by - 2, 5, 5); mg.strokeStyle = '#fff'; mg.lineWidth = 1; mg.strokeRect(bx - 2.5, by - 2.5, 6, 6); }
    }
    if (inDg && me.dg && me.dg[5]) { const bx = X(me.dg[5][0]), by = Y(me.dg[5][1]); mg.fillStyle = '#ff40a0'; mg.fillRect(bx - 3, by - 3, 7, 7); mg.strokeStyle = '#fff'; mg.lineWidth = 1; mg.strokeRect(bx - 3.5, by - 3.5, 8, 8); }
    mg.fillStyle = '#5ac8ff'; for (const p of players.values()) if (p.id !== myId) mg.fillRect(Math.floor(X(p.x)) - 1, Math.floor(Y(p.y)) - 1, 3, 3);
    mg.fillStyle = '#ffd24a'; mg.fillRect(Math.floor(X(me.x)) - 1, Math.floor(Y(me.y)) - 1, 3, 3);
  }
  requestAnimationFrame(frame);
  // login screen: the four classes resting at a campfire
  { const lc = $('scene'), g = lc.getContext('2d'); let lw = 0, lh = 0, last = 0; const sparks = [];
    const draw = (ts) => {
      if (joined) { lc.remove(); return; } requestAnimationFrame(draw); if (ts - last < 45) return; last = ts; tNow = ts / 1000; Sprites.prewarm();
      const w = Math.ceil(lc.clientWidth / 4), h = Math.ceil(lc.clientHeight / 4); if (!w || !h) return; if (w !== lw || h !== lh) { lw = w; lh = h; lc.width = w * RS; lc.height = h * RS; }
      g.setTransform(RS, 0, 0, RS, 0, 0); g.imageSmoothingEnabled = false; g.clearRect(0, 0, w, h); const cx = Math.round(w / 2), cy = h - 27, put = (im, x, y) => g.drawImage(im, x - im.ax, y - im.ay, im.lw, im.lh);
      for (let i = 0; i < Math.ceil(w / 26) + 1; i++) { const x = i * 26 + (i * 7) % 9 - 6, y = cy - 16 + (i * 5) % 7; put(Sprites.tree(1, 2 + (i % 2) * 3 === 2 ? 2 : i % 6), x, y); }
      g.fillStyle = 'rgba(8,4,10,0.72)'; g.fillRect(0, 0, w, h);
      g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.5 + 0.05 * Math.sin(tNow * 9); g.drawImage(Sprites.glow(...RGB.fire), cx - 90, cy - 50, 180, 90); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
      const H = [[-22, -8, 4, 45, 1], [22, -8, 2, 225, -1], [-37, 7, 1, 210, 1], [37, 7, 3, 105, -1]], f = Math.floor(tNow * 1.4);
      for (const [x, y, c, hue, d] of H.slice(0, 2)) { g.drawImage(Sprites.shadow(), cx + x - 9, cy + y - 4, 18, 9); put(Sprites.hero({ hue, c, w: 'magic', ar: 'rare', hr: '' }, d * 0.7, 'i', (f + c) % 2), cx + x, cy + y); }
      put(Sprites.prop('fire'), cx, cy + 4); flame(cx - 2.5, cy + 4, 3.6, 13, 1, FLAME[0], g); flame(cx + 3, cy + 4.5, 3.4, 11, 5, FLAME[0], g); flame(cx, cy + 5, 4.6, 20, 9, FLAME[0], g);
      for (const [x, y, c, hue, d] of H.slice(2)) { g.drawImage(Sprites.shadow(), cx + x - 9, cy + y - 4, 18, 9); put(Sprites.hero({ hue, c, w: 'rare', ar: 'magic', hr: '' }, d * 1.5, 'i', (f + c) % 2), cx + x, cy + y); }
      if (sparks.length < 24) sparks.push({ x: cx + Math.random() * 8 - 4, y: cy - 8, v: 12 + Math.random() * 16, s: Math.random() * 6, t: 0 });
      for (let i = sparks.length - 1; i >= 0; i--) { const q = sparks[i]; q.t += 0.05; q.y -= q.v * 0.05; q.x += Math.sin(q.t * 3 + q.s) * 0.35; if (q.t > 3) { sparks.splice(i, 1); continue; } g.globalAlpha = 1 - q.t / 3; g.fillStyle = q.t < 0.8 ? '#ffd27a' : '#ff7a2a'; g.fillRect(Math.round(q.x * 2) / 2, Math.round(q.y * 2) / 2, 1, 1); } g.globalAlpha = 1;
    }; requestAnimationFrame(draw); }

  let autoAtk = false;
  { const row = document.createElement('div'); row.style.cssText = 'margin-top:3px;display:flex;gap:3px;align-items:center'; row.append('⚔ '); const b = document.createElement('button'); b.className = 'sb'; b.id = 'btnAutoAtk'; b.textContent = '자동 공격: 꺼짐'; b.onclick = () => { autoAtk = !autoAtk; b.textContent = '자동 공격: ' + (autoAtk ? '켜짐' : '꺼짐'); b.style.background = autoAtk ? '#1a4a2a' : ''; addLog(autoAtk ? '자동 공격 켜짐 (근처 적을 자동으로 공격, 이동하면 해제 없이 계속)' : '자동 공격 꺼짐', '#9ad'); }; row.appendChild(b); $('cmdrow').prepend(row); }
  // auto skill: while the toggle is on, cast the most useful ready skill at nearby monsters (needs auto attack or manual aiming)
  let autoSk = false; const SKMANA = [6, 16, 9, 12, 28];
  { const row = document.createElement('div'); row.style.cssText = 'margin-top:3px;display:flex;gap:3px;align-items:center'; row.append('✨ '); const b = document.createElement('button'); b.className = 'sb'; b.id = 'btnAutoSk'; b.textContent = '자동 스킬: 꺼짐'; b.onclick = () => { autoSk = !autoSk; b.textContent = '자동 스킬: ' + (autoSk ? '켜짐' : '꺼짐'); b.style.background = autoSk ? '#1a4a2a' : ''; addLog(autoSk ? '자동 스킬 켜짐 (적이 가까우면 알맞은 스킬을 자동 사용, 마나가 모자라면 쉽니다)' : '자동 스킬 꺼짐', '#9ad'); }; row.appendChild(b); const c = $('cmdrow'); c.insertBefore(row, c.children[1] || null); }
  setInterval(() => {
    if (!autoSk || !joined || me.dead > 0 || inTown(me) || !me.cd) return;
    let tgt = null, td = 8, close3 = 0, close2 = 0; for (const m of monsters.values()) { const d = Math.hypot(m.x - me.x, m.y - me.y); if (d < td) { td = d; tgt = m; } if (d < 3.4) close3++; if (d < 2.2) close2++; }
    if (!tgt) return; const ready = (n) => me.lvl >= SKLV[n - 1] && me.cd[n - 1] <= 0 && me.mp >= SKMANA[n - 1];
    let n = 0; const big = tgt.ty === 'boss' || tgt.e;
    if (ready(5) && (close3 >= 3 || (big && td < 8))) n = 5; else if (ready(2) && close3 >= 3) n = 2; else if (ready(3) && close2 >= 1) n = 3; else if (ready(1) && td < 7 && me.mp > me.maxmp * 0.35) n = 1;
    if (n) send({ t: 'skill', n, x: tgt.x, y: tgt.y });
  }, 450);
  setInterval(() => { if (!autoAtk || !joined || me.dead > 0 || inTown(me)) return; const cur = monsters.get(atkTarget); if (cur && Math.hypot(cur.x - me.x, cur.y - me.y) < 9) return; let best = null, bd = 7; for (const m of monsters.values()) { const d = Math.hypot(m.x - me.x, m.y - me.y); if (d < bd) { bd = d; best = m; } } if (best) { atkTarget = best.id; send({ t: 'attack', id: best.id }); } }, 400);
  let autoPot = localStorage.getItem('dpo-autopot') === '1', lastPot = 0;
  $('btnAuto').classList.toggle('on', autoPot);
  $('btnAuto').onclick = () => { autoPot = !autoPot; localStorage.setItem('dpo-autopot', autoPot ? '1' : '0'); $('btnAuto').classList.toggle('on', autoPot); addLog(autoPot ? '자동 포션 켜짐 (체력 35% 미만 시)' : '자동 포션 꺼짐', '#9ad'); };
  setInterval(() => { if (autoPot && joined && me.maxhp > 1 && me.dead <= 0 && me.hp < me.maxhp * 0.35 && inv.some((i) => i.type === 'potion' && i.kind === 'hp') && Date.now() - lastPot > 1500) { lastPot = Date.now(); send({ t: 'potion', kind: 'hp' }); } }, 300);
  $('btnSnd').onclick = () => { Snd.muted = !Snd.muted; $('btnSnd').textContent = Snd.muted ? '🔇' : '🔊'; };
  window.__game = { dropWs: () => ws.close(), rankClick: () => $('btnRank').click(), get state() { return { joined, me, players: players.size, monsters: monsters.size, drops: drops.length, inv, equip, gold, hover }; }, send, S, W2, monsters, players, setSel: (n) => { selSkill = n; } };
})();
