// Слова на тарілці: Telegram Mini App. Levels come from levels.json (tools/build-levels.mjs).
{
const $ = id => document.getElementById(id);
const tg = window.Telegram?.WebApp;
const inTg = !!(tg && tg.initData);
const ver = v => inTg && tg.isVersionAtLeast?.(v);

// ---------- state & storage ----------
const KEY = 'slova-v2';
const blank = () => ({ found: [], bonus: [], hints: [], order: null });
const fresh = () => ({ t: 0, lv: 0, max: 0, done: [], g: blank(), daily: null, streak: 0, lastDaily: '', fs: 1, snd: true, vib: true });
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

// ---------- dates ----------
const pad = n => String(n).padStart(2, '0');
const dayStr = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const today = () => dayStr(new Date());
const yesterday = () => { const d = new Date(); return dayStr(new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1)); };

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
let LEVELS = [], mode = 'main';
const cur = () => mode === 'daily' ? S.daily : S.g;
const lvlIndex = () => mode === 'daily' ? S.daily.idx : S.lv;
let L, letters, cells = {}, cellEls = {}, sel = [], drag = null, ptr = null;

function cellsOf(p) { const [w, r, c, d] = p, a = []; for (let i = 0; i < w.length; i++) a.push(d ? (r + i) + ',' + c : r + ',' + (c + i)); return a; }
const done = () => L.words.every(w => cur().found.includes(w));

function dailyIdx() {
  const d = new Date(), n = Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5);
  const pool = LEVELS.map((l, i) => i).filter(i => l(i) >= 6 && l(i) <= 7);
  function l(i) { return LEVELS[i].letters.length; }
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
  $('title').innerHTML = mode === 'daily' ? 'Слово дня<small>' + new Date().toLocaleDateString('uk-UA', { day: 'numeric', month: 'long' }) + '</small>'
    : 'Рівень ' + (S.lv + 1) + '<small>з ' + LEVELS.length + '</small>';
  const grid = $('grid'); grid.innerHTML = ''; cellEls = {}; cells = {};
  for (const p of L.grid) cellsOf(p).forEach((k, i) => {
    if (cellEls[k]) return;
    const el = document.createElement('div'); el.className = 'cell'; grid.appendChild(el);
    cellEls[k] = el; cells[k] = p[0][i];
  });
  sel = []; drag = null;
  sizeGrid(); buildLetters(); paint(); drawSel(); save();
  if (ver('6.1')) tg.BackButton.hide();
}
function sizeGrid() {
  if (!L) return;
  const b = $('board'), s = Math.max(20, Math.min(64, Math.floor(Math.min(b.clientWidth / L.cols, b.clientHeight / L.rows))));
  const gap = Math.max(3, Math.round(s * .09)), g = $('grid');
  g.style.width = s * L.cols + 'px'; g.style.height = s * L.rows + 'px';
  for (const k in cellEls) {
    const [r, c] = k.split(',').map(Number);
    Object.assign(cellEls[k].style, { left: c * s + gap / 2 + 'px', top: r * s + gap / 2 + 'px', width: s - gap + 'px', height: s - gap + 'px', fontSize: Math.round(s * .6) + 'px' });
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
  }
  pop.forEach((k, i) => { const el = cellEls[k]; void el.offsetWidth; el.classList.add('pop'); el.style.animationDelay = i * 60 + 'ms'; });
  flash.forEach(k => { const el = cellEls[k]; void el.offsetWidth; el.classList.add('flash'); });
  $('bonusN').textContent = cur().bonus.length;
  $('hintL').disabled = $('hintW').disabled = done();
  tip();
}

// ---------- the plate ----------
const letterSize = () => { const n = letters.length; return n <= 4 ? 23 : n <= 5 ? 21 : n <= 6 ? 19.5 : n <= 7 ? 18 : 16.5; };
function pos(slot) { const n = letters.length, a = -Math.PI / 2 + slot * 2 * Math.PI / n, R = n <= 4 ? 25 : n <= 6 ? 27.5 : 29.5; return [50 + R * Math.cos(a), 50 + R * Math.sin(a)]; }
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
    el.style.left = x + '%'; el.style.top = y + '%'; el.style.fontSize = Math.round(w * d / 100 * .7) + 'px';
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
  $('lines').innerHTML = pts.length > 1 ? `<polyline points="${pts.map(p => p.join(',')).join(' ')}" fill="none" stroke="#e0372b" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" opacity=".85"/>` : '';
  if (sel.length) { clearTimeout(pvT); $('preview').className = ''; $('pw').textContent = word(); $('clr').hidden = !!drag; }
  $('ok').hidden = !!drag || sel.length < 2;
  tip();
}
// how-to line over the plate for the first levels, until the first words are found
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

function addLetter(i) { sel.push(i); sfx.pick(sel.length - 1); buzz.pick(); }
function submit() {
  const w = word(); sel = []; drag = null; ptr = null; drawSel();
  if (w.length < 2) { result('empty', ''); return; }
  const g = cur(), p = L.grid.find(q => q[0] === w);
  if (p) {
    if (g.found.includes(w)) { result('same', w); paint([], cellsOf(p)); sfx.same(); toast('Це слово вже є'); return; }
    g.found.push(w); result('good', w); paint(cellsOf(p)); sfx.word(); buzz.ok(); save(); checkWin(); return;
  }
  if (L.bonus.includes(w)) {
    if (g.bonus.includes(w)) { result('same', w); sfx.same(); toast('Вже знайдено'); return; }
    g.bonus.push(w); result('bonus', w); paint(); sfx.bonus(); buzz.ok(); save(); toast('Додаткове слово!'); return;
  }
  result('bad', w); sfx.bad(); buzz.bad();
}
function checkWin() {
  if (!done()) return;
  let title = 'Чудово!', text, btn = 'Далі';
  if (mode === 'daily') {
    if (!S.daily.done) { S.daily.done = true; S.streak = S.lastDaily === yesterday() ? S.streak + 1 : 1; S.lastDaily = today(); }
    title = 'Слово дня розгадано!';
    text = S.streak > 1 ? `Ви розгадуєте слово дня ${S.streak} ${plural(S.streak, 'день', 'дні', 'днів')} поспіль.` : 'Нове слово дня з’явиться завтра.';
    btn = 'До рівнів';
  } else {
    if (!S.done.includes(S.lv)) S.done.push(S.lv);
    const last = S.lv === LEVELS.length - 1;
    if (last) { title = 'Усі рівні пройдено!'; btn = 'До першого рівня'; }
    text = last ? 'Ви знайшли всі слова в грі.' : `Рівень ${S.lv + 1} пройдено.`;
  }
  save(); paint();
  setTimeout(() => {
    sfx.win();
    $('winT').textContent = title; $('winP').textContent = text; $('nextBtn').textContent = btn;
    $('winW').innerHTML = L.words.map(w => `<span>${w}</span>`).join('');
    open('winOv');
  }, 800);
}
const plural = (n, a, b, c) => n % 10 === 1 && n % 100 !== 11 ? a : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? b : c;

function goLevel(k) { mode = 'main'; S.lv = k; S.max = Math.max(S.max, k); S.g = blank(); result('empty', ''); load(); }
function goDaily() { ensureDaily(); mode = 'daily'; result('empty', ''); load(); if (S.daily.done) setTimeout(checkWin, 300); }

// ---------- hints (free) ----------
function nextWord() { const g = cur(); return [...L.grid].filter(q => !g.found.includes(q[0])).sort((a, b) => a[0].length - b[0].length)[0]; }
function autoFind() {
  const g = cur(), { found, hint } = shownCells(), got = [];
  for (const q of L.grid) if (!g.found.includes(q[0]) && cellsOf(q).every(k => found.has(k) || hint.has(k))) { g.found.push(q[0]); got.push(q); }
  return got;
}
$('hintL').addEventListener('click', () => {
  if (done()) return;
  const p = nextWord(), { found, hint } = shownCells();
  const k = cellsOf(p).find(k => !found.has(k) && !hint.has(k)); if (!k) return;
  cur().hints.push(k); autoFind(); paint([k]); sfx.hint(); save(); checkWin();
});
$('hintW').addEventListener('click', () => {
  if (done()) return;
  const p = nextWord(); cur().found.push(p[0]); autoFind();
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
$('shufBtn').addEventListener('click', () => {
  cur().order = shuffled();
  placeLetters(); drawSel(); save(); tone(440, 0, .15, 'triangle', .08);
});

// ---------- overlays ----------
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
  $('bonusP').textContent = b.length ? `Знайдено: ${b.length}. Це справжні слова, яких немає в кросворді.` : 'Тут з’являться справжні слова з цих букв, яких немає в кросворді. Спробуйте знайти!';
  $('bonusW').innerHTML = b.map(w => `<span>${w}</span>`).join('');
  open('bonusOv');
});
$('closeBonus').addEventListener('click', close);

const CHAP = [[4, 'Чотири букви'], [5, 'П’ять букв'], [6, 'Шість букв'], [7, 'Сім букв'], [8, 'Вісім букв']];
function menu() {
  ensureDaily();
  $('dayNum').textContent = new Date().getDate();
  $('dayInfo').textContent = S.daily.done ? 'Сьогодні вже розгадано' + (S.streak > 1 ? ` · ${S.streak} ${plural(S.streak, 'день', 'дні', 'днів')} поспіль` : '') : 'Нове завдання щодня';
  const open_ = i => i <= S.max || S.done.includes(i - 1) || i === 0;
  $('chapters').innerHTML = CHAP.map(([n, name]) => {
    const ids = LEVELS.map((l, i) => i).filter(i => LEVELS[i].letters.length === n);
    if (!ids.length) return '';
    return `<h3>${name}</h3><div class="lvls">` + ids.map(i => `<button data-l="${i}" class="${S.done.includes(i) ? 'done' : ''} ${mode === 'main' && i === S.lv ? 'cur' : ''}" ${open_(i) ? '' : 'disabled'}>${i + 1}</button>`).join('') + '</div>';
  }).join('');
  open('menuOv');
  const c = $('chapters').querySelector('.cur'); if (c) c.scrollIntoView({ block: 'center' });
}
$('menuBtn').addEventListener('click', menu);
$('closeMenu').addEventListener('click', close);
$('dayBtn').addEventListener('click', () => { close(); goDaily(); });
$('chapters').addEventListener('click', e => {
  const b = e.target.closest('[data-l]'); if (!b || b.disabled) return;
  close(); const k = +b.dataset.l;
  if (mode === 'main' && k === S.lv) return;
  goLevel(k);
});

function settings() {
  document.querySelectorAll('#fsSeg button').forEach(b => b.classList.toggle('on', +b.dataset.v === S.fs));
  $('sndT').setAttribute('aria-checked', S.snd); $('vibT').setAttribute('aria-checked', S.vib !== false);
  $('resetBox').innerHTML = '<button class="soft" id="resetBtn">Почати гру спочатку</button>';
  open('setOv');
}
function applyFs() { document.documentElement.style.setProperty('--fs', S.fs); }
$('setBtn').addEventListener('click', settings);
$('closeSet').addEventListener('click', close);
$('fsSeg').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; S.fs = +b.dataset.v; applyFs(); save(); settings(); requestAnimationFrame(() => { sizeGrid(); placeLetters(); }); });
$('sndT').addEventListener('click', () => { S.snd = !S.snd; save(); settings(); if (S.snd) sfx.word(); });
$('vibT').addEventListener('click', () => { S.vib = S.vib === false; save(); settings(); buzz.ok(); });
$('setOv').addEventListener('click', e => {
  if (e.target.id === 'resetBtn') { $('resetBox').innerHTML = '<p>Увесь прогрес буде скинуто. Точно?</p><div class="confirm"><button class="soft" id="rNo">Ні</button><button class="soft" id="rYes" style="background:#ffd3cd">Так, скинути</button></div>'; return; }
  if (e.target.id === 'rNo') { $('resetBox').innerHTML = '<button class="soft" id="resetBtn">Почати гру спочатку</button>'; return; }
  if (e.target.id === 'rYes') { const keep = { fs: S.fs, snd: S.snd }; S = { ...fresh(), ...keep }; close(); goLevel(0); }
});

// ---------- ornament ----------
{
  let o = ''; const N = 14;
  for (let k = 0; k < N; k++) {
    const a = k * 360 / N;
    o += `<g transform="rotate(${a})"><use href="#leaf" transform="translate(0,-73) rotate(-35) scale(.9)"/><use href="#leaf" transform="translate(0,-73) rotate(35) scale(.9)"/><use href="#berry" transform="translate(0,-90)"/></g><g transform="rotate(${a + 180 / N})"><circle cy="-84" r="2.2" fill="#ffc93c"/></g>`;
  }
  $('orn').innerHTML = o;
  let f = '';
  for (let k = 0; k < 8; k++) f += `<g transform="rotate(${k * 45})"><use href="#leaf" transform="translate(0,-12) scale(1.9)"/></g><g transform="rotate(${k * 45 + 22.5})"><use href="#berry" transform="translate(0,-44) scale(1.4)"/></g>`;
  $('flower').innerHTML = f + '<circle r="13" fill="#e0372b"/><circle r="6" fill="#ffc93c"/>';
}

// ---------- start ----------
async function start() {
  if (inTg) {
    tg.ready(); tg.expand();
    if (ver('6.1')) { tg.setHeaderColor('#14306f'); tg.setBackgroundColor('#0b1f52'); }
    if (ver('7.7')) tg.disableVerticalSwipes();
  }
  const [loc, rem, data] = await Promise.all([readLocal(), readCloud(), fetch('levels.json').then(r => r.json())]);
  LEVELS = data;
  const best = [loc, rem].filter(x => x && typeof x.lv === 'number').sort((a, b) => (b.t || 0) - (a.t || 0))[0];
  if (best) S = { ...fresh(), ...best };
  applyFs();
  $('loading').remove(); $('app').hidden = false;
  load();
  const relayout = () => { sizeGrid(); placeLetters(); drawSel(); };
  const ro = new ResizeObserver(relayout);
  ro.observe($('board')); ro.observe(wh);
  if (inTg) tg.onEvent('viewportChanged', () => requestAnimationFrame(relayout));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) requestAnimationFrame(relayout); });
  window.addEventListener('resize', () => requestAnimationFrame(relayout));
  if (done()) setTimeout(checkWin, 300);
}
start().catch(() => { $('loading').textContent = 'Не вдалося завантажити гру. Перевірте інтернет і відкрийте ще раз.'; });
}
