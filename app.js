// Слова: Telegram Mini App word game. Levels come from levels.json (tools/build-levels.mjs).
{
const $ = id => document.getElementById(id);
const tg = window.Telegram?.WebApp;
const inTg = !!(tg && tg.initData);
const ver = v => inTg && tg.isVersionAtLeast?.(v);
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- state & storage ----------
const KEY = 'slova-v2';
const blank = () => ({ found: [], bonus: [], hints: [], hw: 0, order: null });
const freshStats = () => ({ words: 0, bonus: 0, levels: 0, hints: 0, longest: '', best: 0, daily: 0 });
const fresh = () => ({ t: 0, lv: 0, max: 0, done: [], g: blank(), daily: null, streak: 0, lastDaily: '', fs: 1, snd: true, vib: true, st: freshStats() });
let S = fresh();
const cloud = ver('6.9') && tg.CloudStorage;

function readLocal() { try { return JSON.parse(localStorage.getItem(KEY)); } catch (e) { return null; } }
function readCloud() {
  return new Promise(res => {
    if (!cloud) return res(null);
    const timer = setTimeout(() => res(null), 2000);
    try { cloud.getItem('state', (err, v) => { clearTimeout(timer); try { res(!err && v ? JSON.parse(v) : null); } catch (e) { res(null); } }); }
    catch (e) { clearTimeout(timer); res(null); }
  });
}
let cloudT;
function save() {
  S.t = Date.now();
  const json = JSON.stringify(S);
  try { localStorage.setItem(KEY, json); } catch (e) {}
  if (cloud) { clearTimeout(cloudT); cloudT = setTimeout(() => { try { cloud.setItem('state', json); } catch (e) {} }, 600); }
}

// ---------- dates & words ----------
const pad = n => String(n).padStart(2, '0');
const dayStr = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const today = () => dayStr(new Date());
const yesterday = () => { const d = new Date(); return dayStr(new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1)); };
const plural = (n, a, b, c) => n % 10 === 1 && n % 100 !== 11 ? a : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? b : c;
const days = n => n + ' ' + plural(n, 'день', 'дні', 'днів');

// ---------- sound (generated tones, no files) ----------
let AC = null;
function ac() {
  if (!S.snd) return null;
  try { AC = AC || new (window.AudioContext || window.webkitAudioContext)(); if (AC.state === 'suspended') AC.resume(); } catch (e) { AC = null; }
  return AC;
}
function tone(f, at, dur, type = 'sine', vol = .16) {
  const a = ac(); if (!a) return;
  const t = a.currentTime + at, o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.value = f;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .015); g.gain.exponentialRampToValueAtTime(.0005, t + dur);
  o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur + .05);
}
const SCALE = [523, 587, 659, 784, 880, 1047, 1175, 1319];
const sfx = {
  pick: n => tone(SCALE[Math.min(n, 7)], 0, .18, 'triangle', .12),
  word: () => [659, 784, 1047].forEach((f, i) => tone(f, i * .09, .35)),
  bonus: () => [784, 1175].forEach((f, i) => tone(f, i * .1, .3, 'triangle')),
  same: () => tone(587, 0, .25, 'sine', .1),
  bad: () => { tone(220, 0, .18, 'triangle', .12); tone(196, .12, .25, 'triangle', .12); },
  win: () => [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, i * .11, .5)),
  hint: () => tone(1047, 0, .3, 'sine', .1),
};
const buzz = {
  pick: () => S.vib && ver('6.1') && tg.HapticFeedback.selectionChanged(),
  ok: () => S.vib && ver('6.1') && tg.HapticFeedback.notificationOccurred('success'),
  bad: () => S.vib && ver('6.1') && tg.HapticFeedback.notificationOccurred('error'),
};

// ---------- level data ----------
const CHAP = { 4: ['Розминка', '4 букви'], 5: ['Легкі слова', '5 букв'], 6: ['Середні слова', '6 букв'], 7: ['Складніші слова', '7 букв'], 8: ['Майстер', '8 букв'] };
let LEVELS = [], mode = 'main';
const cur = () => mode === 'daily' ? S.daily : S.g;
const lvlIndex = () => mode === 'daily' ? S.daily.idx : S.lv;
const chapIds = n => LEVELS.map((l, i) => i).filter(i => LEVELS[i].letters.length === n);
let L, letters, cells = {}, cellEls = {}, sel = [], drag = null, ptr = null;

function cellsOf(p) { const [w, r, c, d] = p, a = []; for (let i = 0; i < w.length; i++) a.push(d ? (r + i) + ',' + c : r + ',' + (c + i)); return a; }
const done = () => L.words.every(w => cur().found.includes(w));

function dailyIdx() {
  const d = new Date(), n = Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5);
  const pool = LEVELS.map((l, i) => i).filter(i => LEVELS[i].letters.length >= 6 && LEVELS[i].letters.length <= 7);
  return pool[(n * 7919) % pool.length];
}
function ensureDaily() {
  if (!S.daily || S.daily.date !== today()) S.daily = { ...blank(), date: today(), idx: dailyIdx(), done: false };
}
function shuffled() {
  const n = letters.length, long = L.words.filter(w => w.length === n);
  const readable = o => {
    const ring = o.map(i => letters[i]).join(''), rr = [...ring].reverse().join('');
    return long.some(w => (ring + ring).includes(w) || (rr + rr).includes(w));
  };
  let o = letters.map((_, i) => i);
  for (let t = 0; t < 60; t++) {
    for (let i = n - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; }
    if (!readable(o)) break;
  }
  return o;
}
function load() {
  if (S.lv >= LEVELS.length) S.lv = LEVELS.length - 1;
  L = LEVELS[lvlIndex()];
  letters = [...L.letters];
  const g = cur();
  if (!g.order || g.order.length !== letters.length) g.order = shuffled();
  if (mode === 'daily') {
    $('title').textContent = 'Слово дня';
    $('chap').textContent = new Date().toLocaleDateString('uk-UA', { day: 'numeric', month: 'long' });
  } else {
    const n = L.letters.length, ids = chapIds(n);
    $('title').textContent = 'Рівень ' + (S.lv + 1);
    $('chap').textContent = CHAP[n][0] + ' · ' + (ids.indexOf(S.lv) + 1) + ' з ' + ids.length;
  }
  const grid = $('grid'); grid.innerHTML = ''; cellEls = {}; cells = {};
  for (const p of L.grid) cellsOf(p).forEach((k, i) => {
    if (cellEls[k]) return;
    const el = document.createElement('div'); el.className = 'cell'; grid.appendChild(el);
    cellEls[k] = el; cells[k] = p[0][i];
  });
  sel = []; drag = null;
  fitRing(); sizeGrid(); buildLetters(); paint(); drawSel(); save();
  if (ver('6.1')) tg.BackButton.hide();
}
// the ring gives up height when the crossword would get tiles smaller than MIN_CELL
const MIN_CELL = 38;
function fitRing() {
  if (!L) return;
  const w = $('wheel'), b = $('board'), max = Math.min(w.parentElement.clientWidth, innerHeight * .42, 380);
  let size = max;
  w.style.width = size + 'px';
  const need = L.rows * MIN_CELL - b.clientHeight;
  if (need > 0) { size = Math.max(Math.min(max, 200), max - need); w.style.width = size + 'px'; }
}
function sizeGrid() {
  if (!L) return;
  const b = $('board'), s = Math.max(10, Math.min(Math.round(64 * S.fs), Math.floor(Math.min(b.clientWidth / L.cols, b.clientHeight / L.rows))));
  const gap = Math.max(4, Math.round(s * .1)), g = $('grid');
  g.style.width = s * L.cols + 'px'; g.style.height = s * L.rows + 'px';
  for (const k in cellEls) {
    const [r, c] = k.split(',').map(Number);
    Object.assign(cellEls[k].style, { left: c * s + gap / 2 + 'px', top: r * s + gap / 2 + 'px', width: s - gap + 'px', height: s - gap + 'px', fontSize: Math.round(s * Math.min(.78, .58 * S.fs)) + 'px' });
  }
}
function shownCells() {
  const g = cur(), found = new Set(), hint = new Set(g.hints);
  for (const p of L.grid) if (g.found.includes(p[0])) cellsOf(p).forEach(k => found.add(k));
  return { found, hint };
}
function paint(pop = [], flash = []) {
  const { found, hint } = shownCells();
  for (const k in cellEls) {
    const el = cellEls[k], on = found.has(k) || hint.has(k);
    el.textContent = on ? cells[k] : '';
    el.className = 'cell' + (on ? ' on' : '') + (on && !found.has(k) ? ' hint' : '');
    el.style.animationDelay = '';
  }
  pop.forEach((k, i) => { const el = cellEls[k]; void el.offsetWidth; el.classList.add('pop'); el.style.animationDelay = i * 50 + 'ms'; });
  flash.forEach(k => { const el = cellEls[k]; void el.offsetWidth; el.classList.add('flash'); });
  $('bonusN').textContent = cur().bonus.length;
  $('hintL').disabled = $('hintW').disabled = done();
  $('prog').style.width = (cur().found.filter(w => L.words.includes(w)).length / L.words.length * 100) + '%';
  tip();
}

// ---------- the letter ring ----------
const letterSize = () => { const n = letters.length; return n <= 4 ? 23 : n <= 5 ? 21 : n <= 6 ? 19.5 : n <= 7 ? 18 : 16.5; };
function pos(slot) { const n = letters.length, a = -Math.PI / 2 + slot * 2 * Math.PI / n, R = n <= 4 ? 27 : n <= 6 ? 29.5 : 31.5; return [50 + R * Math.cos(a), 50 + R * Math.sin(a)]; }
const center = i => pos(cur().order.indexOf(i));
function buildLetters() {
  const d = letterSize();
  $('lets').innerHTML = letters.map((ch, i) => `<div class="let" data-i="${i}" style="width:${d}%;height:${d}%">${ch}</div>`).join('');
  placeLetters();
}
function placeLetters() {
  const w = $('wheel').clientWidth, d = letterSize();
  document.querySelectorAll('.let').forEach(el => {
    const [x, y] = center(+el.dataset.i);
    el.style.left = x + '%'; el.style.top = y + '%'; el.style.fontSize = Math.round(w * d / 100 * Math.min(.95, .72 * S.fs)) + 'px';
  });
}
function local(e) { const r = $('wheel').getBoundingClientRect(); return [(e.clientX - r.left) / r.width * 100, (e.clientY - r.top) / r.height * 100]; }
function hit(e) {
  const [x, y] = local(e), rad = letterSize() / 2 + 2;
  for (let i = 0; i < letters.length; i++) { const [cx, cy] = center(i); if (Math.hypot(x - cx, y - cy) < rad) return i; }
  return -1;
}
const word = () => sel.map(i => letters[i]).join('');
function drawSel() {
  document.querySelectorAll('.let').forEach(el => el.classList.toggle('sel', sel.includes(+el.dataset.i)));
  const pts = sel.map(center); if (drag && ptr && sel.length) pts.push(ptr);
  $('lines').innerHTML = pts.length > 1 ? `<polyline points="${pts.map(p => p.join(',')).join(' ')}" fill="none" stroke="#ffd23f" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" opacity=".9"/>` : '';
  if (sel.length) { clearTimeout(pvT); $('preview').className = ''; $('pw').textContent = word(); $('clr').hidden = !!drag; }
  $('ok').hidden = !!drag || sel.length < 2;
  tip();
}
// how-to line over the ring for the first levels, until the first words are found
function tip() {
  $('tip').hidden = !(mode === 'main' && S.lv < 3 && !sel.length && cur().found.length < 2 && $('preview').classList.contains('empty'));
}
let pvT;
function result(cls, text) {
  const pv = $('preview'); $('pw').textContent = text; $('clr').hidden = true; pv.className = cls;
  clearTimeout(pvT); tip(); pvT = setTimeout(() => { if (!sel.length) pv.className = 'empty'; tip(); }, cls === 'bad' ? 800 : 1100);
}
let toT;
function toast(t) { const el = $('toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toT); toT = setTimeout(() => el.classList.remove('show'), 1900); }

// ---------- motion: letters fly into their tiles, confetti on a finished level ----------
function fly(from, keys, after) {
  if (calm) { after(); return; }
  const fs = getComputedStyle(cellEls[keys[0]]).fontSize;
  keys.forEach((k, j) => {
    const a = from[j], b = cellEls[k].getBoundingClientRect(), el = document.createElement('div');
    el.className = 'fly'; el.textContent = cells[k];
    Object.assign(el.style, { left: b.left + 'px', top: b.top + 'px', width: b.width + 'px', height: b.height + 'px', fontSize: fs });
    document.body.appendChild(el);
    const dx = a.left + a.width / 2 - (b.left + b.width / 2), dy = a.top + a.height / 2 - (b.top + b.height / 2), sc = a.width / b.width;
    el.animate([{ transform: `translate(${dx}px,${dy}px) scale(${sc})`, borderRadius: '50%' }, { transform: 'none', borderRadius: '24%' }],
      { duration: 430, delay: j * 55, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' }).onfinish = () => el.remove();
  });
  setTimeout(after, 430 + (keys.length - 1) * 55);
}
function confetti() {
  if (calm) return;
  const c = $('fx'), x = c.getContext('2d'), W = c.width = innerWidth, H = c.height = innerHeight;
  const cols = ['#ffd23f', '#7db7ff', '#3fd99a', '#ffffff', '#ff9f6e'];
  const ps = Array.from({ length: 140 }, () => ({ x: W / 2 + (Math.random() - .5) * W * .3, y: H * .35, vx: (Math.random() - .5) * 12, vy: -Math.random() * 14 - 4,
    r: Math.random() * Math.PI, vr: (Math.random() - .5) * .3, w: 6 + Math.random() * 6, h: 4 + Math.random() * 6, c: cols[Math.floor(Math.random() * cols.length)] }));
  const t0 = performance.now();
  (function step(t) {
    x.clearRect(0, 0, W, H);
    for (const p of ps) { p.vy += .35; p.vx *= .99; p.x += p.vx; p.y += p.vy; p.r += p.vr; x.save(); x.translate(p.x, p.y); x.rotate(p.r); x.fillStyle = p.c; x.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); x.restore(); }
    if (t - t0 < 2200) requestAnimationFrame(step); else x.clearRect(0, 0, W, H);
  })(t0);
}

// ---------- words ----------
function addLetter(i) { sel.push(i); sfx.pick(sel.length - 1); buzz.pick(); }
function submit() {
  const w = word(), rects = sel.map(i => document.querySelector(`.let[data-i="${i}"]`).getBoundingClientRect());
  sel = []; drag = null; ptr = null; drawSel();
  if (w.length < 2) { result('empty', ''); return; }
  const g = cur(), p = L.grid.find(q => q[0] === w);
  if (p) {
    if (g.found.includes(w)) { result('same', w); paint([], cellsOf(p)); sfx.same(); toast('Це слово вже є'); return; }
    g.found.push(w); S.st.words++; if (w.length > S.st.longest.length) S.st.longest = w;
    result('good', w); sfx.word(); buzz.ok(); save();
    fly(rects, cellsOf(p), () => { paint(cellsOf(p)); checkWin(); });
    return;
  }
  if (L.bonus.includes(w)) {
    if (g.bonus.includes(w)) { result('same', w); sfx.same(); toast('Вже знайдено'); return; }
    g.bonus.push(w); S.st.bonus++; result('bonus', w); paint(); sfx.bonus(); buzz.ok(); save(); toast('Таке слово є, але не в кросворді'); return;
  }
  result('bad', w); sfx.bad(); buzz.bad();
}
let winShown = false;
function checkWin() {
  if (!done() || winShown) return;
  winShown = true;
  const g = cur(), kpi = (v, t) => `<div class="kpi"><b>${v}</b><span>${t}</span></div>`;
  let title = 'Чудово!', text, btn = 'Далі', extra;
  if (mode === 'daily') {
    if (!S.daily.done) { S.daily.done = true; S.streak = S.lastDaily === yesterday() ? S.streak + 1 : 1; S.lastDaily = today(); S.st.daily++; S.st.best = Math.max(S.st.best, S.streak); }
    title = 'Слово дня розгадано!'; text = 'Нове завдання з’явиться завтра.'; btn = 'До рівнів';
    extra = `<div class="lbl">Серія</div><div style="font-size:20px;font-weight:800">${days(S.streak)} поспіль</div><div class="sub" style="margin:4px 0 0">Найдовша серія: ${days(Math.max(S.st.best, S.streak))}</div>`;
  } else {
    if (!S.done.includes(S.lv)) { S.done.push(S.lv); S.st.levels++; }
    const last = S.lv === LEVELS.length - 1, n = L.letters.length, ids = chapIds(n), dn = ids.filter(i => S.done.includes(i)).length;
    if (last) { title = 'Усі рівні пройдено!'; btn = 'До першого рівня'; }
    text = last ? 'Ви знайшли всі слова в грі.' : `Рівень ${S.lv + 1} пройдено`;
    extra = `<div class="row1" style="display:flex;justify-content:space-between"><span style="font-weight:800">${CHAP[n][0]}</span><span class="sub" style="margin:0">${dn} з ${ids.length}</span></div><div class="chbar"><i style="width:${dn / ids.length * 100}%"></i></div>`;
  }
  save(); paint();
  setTimeout(() => {
    sfx.win(); confetti(); buzz.ok();
    $('winT').textContent = title; $('winP').textContent = text; $('nextBtn').textContent = btn;
    $('winW').innerHTML = L.words.map(w => `<span>${w}</span>`).join('');
    $('winK').innerHTML = kpi(L.words.length, plural(L.words.length, 'слово', 'слова', 'слів')) + kpi(g.bonus.length, 'бонусних') + kpi(g.hints.length + (g.hw || 0), 'підказок');
    $('winC').innerHTML = extra;
    open('winOv');
  }, 500);
}

function goLevel(k) { mode = 'main'; winShown = false; S.lv = k; S.max = Math.max(S.max, k); S.g = blank(); result('empty', ''); load(); }
function goDaily() { ensureDaily(); mode = 'daily'; winShown = false; result('empty', ''); load(); if (S.daily.done) setTimeout(checkWin, 300); }

// ---------- hints (free) ----------
function nextWord() { const g = cur(); return [...L.grid].filter(q => !g.found.includes(q[0])).sort((a, b) => a[0].length - b[0].length)[0]; }
function autoFind() {
  const g = cur(), { found, hint } = shownCells();
  for (const q of L.grid) if (!g.found.includes(q[0]) && cellsOf(q).every(k => found.has(k) || hint.has(k))) g.found.push(q[0]);
}
$('hintL').addEventListener('click', () => {
  if (done()) return;
  const p = nextWord(), { found, hint } = shownCells();
  const k = cellsOf(p).find(k => !found.has(k) && !hint.has(k)); if (!k) return;
  cur().hints.push(k); S.st.hints++; autoFind(); paint([k]); sfx.hint(); save(); checkWin();
});
$('hintW').addEventListener('click', () => {
  if (done()) return;
  const p = nextWord(), g = cur(); g.found.push(p[0]); g.hw = (g.hw || 0) + 1; S.st.hints++; autoFind();
  paint(cellsOf(p)); sfx.word(); save(); checkWin();
});

// ---------- input ----------
const wh = $('wheel');
wh.addEventListener('pointerdown', e => {
  if (e.target.closest('#ok')) return;
  const i = hit(e); if (i < 0) return; e.preventDefault();
  try { wh.setPointerCapture(e.pointerId); } catch (_) {}
  if (sel.length) { if (!sel.includes(i)) addLetter(i); else if (sel[sel.length - 1] === i) sel.pop(); }
  else { sel = []; addLetter(i); }
  drag = { moved: false }; ptr = local(e); drawSel();
});
wh.addEventListener('pointermove', e => {
  if (!drag) return; ptr = local(e); const i = hit(e);
  if (i >= 0) {
    if (!sel.includes(i)) { addLetter(i); drag.moved = true; }
    else if (sel.length > 1 && sel[sel.length - 2] === i) { sel.pop(); drag.moved = true; }
  }
  drawSel();
});
const up = () => { if (!drag) return; const m = drag.moved; drag = null; ptr = null; if (m && sel.length > 1) submit(); else drawSel(); };
wh.addEventListener('pointerup', up); wh.addEventListener('pointercancel', up);
$('ok').addEventListener('click', submit);
$('clr').addEventListener('click', () => { sel = []; drawSel(); result('empty', ''); });
document.addEventListener('keydown', e => {
  if (openOv) { if (e.key === 'Escape') close(); if (e.key === 'Enter' && openOv === 'winOv') $('nextBtn').click(); return; }
  if (e.key === 'Enter') { if (sel.length) submit(); return; }
  if (e.key === 'Backspace') { sel.pop(); drawSel(); if (!sel.length) result('empty', ''); return; }
  if (e.key === 'Escape') { sel = []; drawSel(); result('empty', ''); return; }
  const i = letters.findIndex((l, j) => l === e.key.toLowerCase() && !sel.includes(j));
  if (i >= 0) { addLetter(i); drawSel(); }
});
$('shufBtn').addEventListener('click', () => { cur().order = shuffled(); placeLetters(); drawSel(); save(); tone(440, 0, .15, 'triangle', .08); });

// ---------- sheets ----------
let openOv = null;
function open(id) { if (openOv) $(openOv).hidden = true; openOv = id; $(id).hidden = false; if (ver('6.1')) tg.BackButton.show(); }
function close() { if (!openOv) return; $(openOv).hidden = true; openOv = null; if (ver('6.1')) tg.BackButton.hide(); }
if (ver('6.1')) tg.BackButton.onClick(() => openOv === 'winOv' ? $('nextBtn').click() : close());
document.querySelectorAll('.ov').forEach(o => o.addEventListener('click', e => { if (e.target === o && o.id !== 'winOv') close(); }));

$('nextBtn').addEventListener('click', () => {
  close();
  if (mode === 'daily') { goLevel(S.lv); return; }
  goLevel(S.lv === LEVELS.length - 1 ? 0 : S.lv + 1);
});
$('bonusBtn').addEventListener('click', () => {
  const b = cur().bonus;
  $('bonusP').textContent = b.length ? 'Справжні слова з цих букв, яких немає в кросворді.' : 'Тут з’являться справжні слова з цих букв, яких немає в кросворді. Спробуйте знайти!';
  $('bonusW').innerHTML = b.map(w => `<span>${w}</span>`).join('');
  open('bonusOv');
});
$('closeBonus').addEventListener('click', close);

let openChap = null;
const unlocked = i => i === 0 || i <= S.max || S.done.includes(i - 1);
function chapters() {
  $('chapters').innerHTML = Object.keys(CHAP).map(Number).map(n => {
    const ids = chapIds(n); if (!ids.length) return '';
    const dn = ids.filter(i => S.done.includes(i)).length, isOpen = openChap === n;
    return `<div class="chap"><button data-c="${n}"><div class="row1"><span class="nm">${CHAP[n][0]}</span><span>${dn} з ${ids.length}</span></div>`
      + `<div class="ds">${CHAP[n][1]} · рівні ${ids[0] + 1}–${ids[ids.length - 1] + 1}</div><div class="chbar"><i style="width:${dn / ids.length * 100}%"></i></div></button>`
      + (isOpen ? '<div class="lvls">' + ids.map(i => `<button data-l="${i}" class="${S.done.includes(i) ? 'done' : ''} ${mode === 'main' && i === S.lv ? 'cur' : ''}" ${unlocked(i) ? '' : 'disabled'}>${i + 1}</button>`).join('') + '</div>' : '')
      + '</div>';
  }).join('');
}
function stats() {
  const st = S.st, t = (v, l, w) => `<div class="stat${w ? ' wide' : ''}"><b>${v}</b><span>${l}</span></div>`;
  $('stats').innerHTML = t(S.done.length + ' з ' + LEVELS.length, 'рівнів пройдено', true) + t(st.words, 'слів знайдено') + t(st.bonus, 'бонусних слів')
    + t(st.daily, 'слів дня розгадано') + t(days(S.lastDaily === today() || S.lastDaily === yesterday() ? S.streak : 0), 'поточна серія')
    + t(days(Math.max(st.best, S.streak)), 'найдовша серія') + t(st.hints, 'підказок') + t(st.longest ? st.longest.toUpperCase() : '—', 'найдовше слово', true);
}
function tab(which) {
  $('tabL').classList.toggle('on', which === 'L'); $('tabS').classList.toggle('on', which === 'S');
  $('paneL').hidden = which !== 'L'; $('paneS').hidden = which !== 'S';
  if (which === 'S') stats();
}
function menu() {
  ensureDaily();
  $('dayNum').textContent = new Date().getDate();
  $('dayInfo').textContent = S.daily.done ? 'Сьогодні розгадано' + (S.streak > 1 ? ' · ' + days(S.streak) + ' поспіль' : '') : 'Нове завдання щодня';
  openChap = LEVELS[S.lv].letters.length;
  chapters(); tab('L'); open('menuOv');
  const c = $('chapters').querySelector('.cur'); if (c) c.scrollIntoView({ block: 'center' });
}
$('menuBtn').addEventListener('click', menu);
$('closeMenu').addEventListener('click', close);
$('tabL').addEventListener('click', () => tab('L'));
$('tabS').addEventListener('click', () => tab('S'));
$('dayBtn').addEventListener('click', () => { close(); goDaily(); });
$('chapters').addEventListener('click', e => {
  const c = e.target.closest('[data-c]');
  if (c) { openChap = openChap === +c.dataset.c ? null : +c.dataset.c; chapters(); return; }
  const b = e.target.closest('[data-l]'); if (!b || b.disabled) return;
  close(); const k = +b.dataset.l;
  if (mode === 'main' && k === S.lv) return;
  goLevel(k);
});

const resetBtn = '<button class="secondary danger" id="resetBtn">Почати гру спочатку</button>';
function settings() {
  document.querySelectorAll('#fsSeg button').forEach(b => b.classList.toggle('on', +b.dataset.v === S.fs));
  $('sndT').setAttribute('aria-checked', S.snd); $('vibT').setAttribute('aria-checked', S.vib !== false);
  if (openOv !== 'setOv') { $('resetBox').innerHTML = resetBtn; open('setOv'); }
}
function applyFs() { document.documentElement.style.setProperty('--fs', S.fs); }
$('setBtn').addEventListener('click', settings);
$('closeSet').addEventListener('click', close);
$('fsSeg').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; S.fs = +b.dataset.v; applyFs(); save(); settings(); requestAnimationFrame(() => { fitRing(); sizeGrid(); placeLetters(); }); });
$('sndT').addEventListener('click', () => { S.snd = !S.snd; save(); settings(); if (S.snd) sfx.word(); });
$('vibT').addEventListener('click', () => { S.vib = S.vib === false; save(); settings(); buzz.ok(); });
$('setOv').addEventListener('click', e => {
  if (e.target.id === 'resetBtn') { $('resetBox').innerHTML = '<div class="grp"><p class="how" style="margin-bottom:10px">Увесь прогрес і статистику буде скинуто. Точно?</p><div class="confirm"><button class="secondary" id="rNo" style="margin:0">Ні</button><button class="secondary danger" id="rYes" style="margin:0">Так, скинути</button></div></div>'; return; }
  if (e.target.id === 'rNo') { $('resetBox').innerHTML = resetBtn; return; }
  if (e.target.id === 'rYes') { const keep = { fs: S.fs, snd: S.snd, vib: S.vib }; S = { ...fresh(), ...keep }; close(); goLevel(0); }
});

// ---------- start ----------
async function start() {
  if (inTg) {
    tg.ready(); tg.expand();
    if (ver('6.1')) { tg.setHeaderColor('#0e1116'); tg.setBackgroundColor('#0e1116'); }
    if (ver('7.10')) tg.setBottomBarColor?.('#0e1116');
    if (ver('7.7')) tg.disableVerticalSwipes();
  }
  const [loc, rem, data] = await Promise.all([readLocal(), readCloud(), fetch('levels.json').then(r => r.json())]);
  LEVELS = data;
  const best = [loc, rem].filter(x => x && typeof x.lv === 'number').sort((a, b) => (b.t || 0) - (a.t || 0))[0];
  if (best) S = { ...fresh(), ...best, st: { ...freshStats(), ...(best.st || {}) } };
  applyFs();
  $('loading').remove(); $('app').hidden = false;
  load();
  const relayout = () => { fitRing(); sizeGrid(); placeLetters(); drawSel(); };
  const ro = new ResizeObserver(relayout);
  ro.observe($('app'));
  if (inTg) tg.onEvent('viewportChanged', () => requestAnimationFrame(relayout));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) requestAnimationFrame(relayout); });
  window.addEventListener('resize', () => requestAnimationFrame(relayout));
  if (done()) setTimeout(checkWin, 300);
}
start().catch(() => { $('loading').textContent = 'Не вдалося завантажити гру. Перевірте інтернет і відкрийте ще раз.'; });
}
