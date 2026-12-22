// The app: storage, screens and buttons. Rules live in core.js, words in i18n.js, Android in native.js.
import { H, DAY, KG, PLANS, planName, pad, dayKey, keyToTime, met, body, windowFor, recommend, makePlanner, sched, streak, rankOf, RANKS, RANK_NAMES, TROPHIES, trophies, movingAvg, alertPlan, alertId, newer } from './core.js';
import { t, setLang, getLang, defaultLang, loc } from './i18n.js';
import { native, notifStatus, askNotif, setAlerts, testAlert, clearAlerts, onAlert, onBack, leave, version, shareFile, latestVersion, canInstall, installUpdate, onProgress } from './native.js';

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const STAGE_H = [0, 4, 8, 12, 18, 24, 36];
const RUNES = ['ᚦ', 'ᚲ', 'ᛏ', 'ᛉ', 'ᛟ', 'ᚱ'];

/* ---------- state and storage (this phone only) ---------- */
// S: settings, plan profile, manual fast, water, backup and rank bookkeeping.
// fasts: [{id, start, end, goalH, auto?, status?: 'ok'|'broken', hunger?, energy?}]
// weights: [{id: 'YYYY-MM-DD', kg}]
const LS = 'fastapp.v1';
let S = { plan: 16, active: null, goal: null, unit: 'kg', water: {} };
let fasts = [], weights = [];
function load() { try { const d = JSON.parse(localStorage.getItem(LS)); if (d) { S = { ...S, ...d.S }; fasts = d.fasts || []; weights = d.weights || [] } } catch (e) { } }
function save() { bump(); refreshAlerts(); try { localStorage.setItem(LS, JSON.stringify({ S, fasts, weights })) } catch (e) { toast('Storage full?') } }

// The planner is rebuilt only when data changes, not on every clock tick.
let PL = null;
const bump = () => { PL = null };
const pl = () => S.profile ? (PL || (PL = makePlanner(S.profile, fasts))) : null;

/* ---------- formatting ---------- */
const hms = ms => { ms = Math.max(0, ms); const s = Math.floor(ms / 1e3); return pad(Math.floor(s / 3600)) + ':' + pad(Math.floor(s / 60) % 60) + ':' + pad(s % 60) };
const hrs = ms => { const h = ms / H; return (h >= 10 ? Math.round(h) : Math.round(h * 10) / 10).toLocaleString(loc()) + 'h' };
const fmtT = ms => new Date(ms).toLocaleTimeString(loc(), { hour: 'numeric', minute: '2-digit' }).replace(/\s/g, '\u00a0');
const fmtD = (ms, o) => new Date(ms).toLocaleDateString(loc(), o || { weekday: 'short', month: 'short', day: 'numeric' });
const fmtDT = ms => { const k = dayKey(ms); return (k === dayKey(Date.now()) ? t('today') : k === dayKey(Date.now() - DAY) ? t('yesterday') : fmtD(ms)) + ', ' + fmtT(ms) };
const fmtMin = m => { m = ((Math.round(m) % 1440) + 1440) % 1440; return fmtT(new Date(2000, 0, 1, Math.floor(m / 60), m % 60).getTime()) };
const fmtWin = (p, h) => { const w = windowFor(p, h); return fmtMin(w.s) + ' – ' + fmtMin(w.e) };
const num = n => (+n).toLocaleString(loc());
const toLocalInput = ms => { const d = new Date(ms); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes()) };
const fromLocalInput = v => { const [a, b] = v.split('T'), [y, m, d] = a.split('-').map(Number), [hh, mm] = b.split(':').map(Number); return new Date(y, m - 1, d, hh, mm).getTime() };
const show = kg => Math.round((S.unit === 'lb' ? kg * KG : kg) * 10) / 10;
const toKg = v => S.unit === 'lb' ? v / KG : v;
let tt; function toast(m) { const e = $('toast'); e.textContent = m; e.classList.add('show'); clearTimeout(tt); tt = setTimeout(() => e.classList.remove('show'), 2600) }

/* ---------- language ---------- */
function applyStatic() {
  document.querySelectorAll('[data-i18n]').forEach(e => e.textContent = t(e.dataset.i18n));
  document.querySelectorAll('[data-i18n-aria]').forEach(e => e.setAttribute('aria-label', t(e.dataset.i18nAria)));
  $('quiz').setAttribute('aria-label', t('q.aria')); $('wchart').setAttribute('aria-label', t('w.chartAria'));
  $('title').textContent = t('title.' + tab);
}
function changeLang(l) { S.lang = l; setLang(l); save(); applyStatic(); renderAll(); renderUpdate(); if (qOpen) drawQ() }

/* ---------- navigation: tabs, sub-tabs, Android's back button ---------- */
let tab = 'battle';
const seg = { glory: 'rank', body: 'weight' };
function go(name) {
  const same = name === tab; tab = name;
  document.querySelectorAll('.view').forEach(v => v.hidden = v.id !== 'v-' + name);
  document.querySelectorAll('#tabs button').forEach(b => b.dataset.tab === name ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  $('title').textContent = t('title.' + name);
  if (same) $('v-' + name).scrollTop = 0;
  if (name === 'settings') renderSettings();
}
function pickSeg(group, s) {
  seg[group] = s; const v = $('v-' + group);
  v.querySelectorAll('.seg button').forEach(b => b.setAttribute('aria-pressed', b.dataset.s === s));
  v.querySelectorAll('[data-p]').forEach(p => p.hidden = p.dataset.p !== s);
  v.scrollTop = 0;
}
$('tabs').addEventListener('click', e => { const b = e.target.closest('button'); if (b) go(b.dataset.tab) });
document.querySelectorAll('[data-seg]').forEach(g => g.addEventListener('click', e => { const b = e.target.closest('button'); if (b) pickSeg(g.dataset.seg, b.dataset.s) }));
document.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => { pickSeg('glory', 'rank'); go(b.dataset.go) }));
onBack(() => {
  if (settle) settle(-1);
  else if (qOpen) { if (qi > 0) { qi--; drawQ() } else closeQuiz() }
  else if (tab !== 'battle') go('battle');
  else leave();
});

/* ---------- dialog, with optional ratings ---------- */
// Resolves to the index of the button pressed, or -1 when closed (back button, tap outside).
let settle = null;
function ask(title, html, acts) {
  if (settle) settle(-1);
  return new Promise(res => {
    $('dTitle').textContent = title; $('dBody').innerHTML = html;
    $('dActs').innerHTML = acts.map((a, i) => `<button type="button" class="btn ${a.ghost ? 'ghost' : ''}" data-i="${i}">${esc(a.t)}</button>`).join('');
    const d = $('dlg'); if (!d.open) d.showModal(); $('dBody').scrollTop = 0;
    settle = v => { settle = null; d.close(); res(v) };
  });
}
$('dActs').addEventListener('click', e => { const b = e.target.closest('button'); if (b && settle) settle(+b.dataset.i) });
$('dForm').addEventListener('submit', e => { e.preventDefault(); if (settle) settle($('dActs').children.length - 1) });
$('dlg').addEventListener('cancel', e => { e.preventDefault(); if (settle) settle(-1) });
$('dlg').addEventListener('click', e => { if (e.target === $('dlg') && settle) settle(-1) });
const rateHTML = () => `<p class="note" style="margin:12px 0 4px">${t('ask.rateP')}</p>` + ['hunger', 'energy'].map(k =>
  `<div class="rate" data-k="${k}"><span>${t('rate.' + k)}</span>${[1, 2, 3, 4, 5].map(n => `<button type="button" data-n="${n}" aria-pressed="false">${n}</button>`).join('')}</div>`).join('');
$('dBody').addEventListener('click', e => {
  const b = e.target.closest('.rate button'); if (!b) return;
  b.parentElement.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b));
});
const readRates = () => { const o = {}; document.querySelectorAll('#dBody .rate').forEach(r => { const p = r.querySelector('[aria-pressed=true]'); if (p) o[r.dataset.k] = +p.dataset.n }); return o };

/* ---------- automatic schedule ---------- */
const autoOn = () => !!(S.profile && S.auto !== false);
// S.skip holds automatic fasts the user deleted, so the schedule does not log them again.
const hasRec = id => fasts.some(f => f.id === id) || (S.skip || []).includes(id);
const autoCur = now => sched(S.profile, pl(), now - 2 * DAY, now).find(f => f.start <= now && now < f.end && !hasRec(f.id));
const autoNext = now => sched(S.profile, pl(), now, now + 3 * DAY).find(f => f.start > now);
let lastLog = 0;
function autoLog() {
  if (!autoOn()) return; const now = Date.now(); if (now - lastLog < 30e3) return; lastLog = now;
  const from = Math.max(S.profile.at, now - 14 * DAY); let n = 0;
  sched(S.profile, pl(), from, now).filter(f => f.end <= now && !hasRec(f.id)).forEach(f => { fasts.push(f); n++ });
  if (n) { fasts.sort((a, b) => b.end - a.end); save(); renderData(); checkProgress() }
}
const unconfirmed = () => fasts.filter(f => f.auto && !f.status && f.end > Date.now() - 7 * DAY).sort((a, b) => a.start - b.start);

/* ---------- timer ---------- */
const C = 2 * Math.PI * 88;
const stageAt = h => { let i = 0; STAGE_H.forEach((s, j) => { if (h >= s) i = j }); return i };
function drawTicks(goalH) {
  $('ticks').innerHTML = STAGE_H.filter(s => s > 0 && s < goalH).map(s => {
    const a = s / goalH * 2 * Math.PI;
    return `<circle cx="${100 + 88 * Math.cos(a)}" cy="${100 + 88 * Math.sin(a)}" r="3.2" fill="#e0a845" stroke="#000" stroke-width="1.5"/>`;
  }).join('');
}
let lastTickH = null;
function tick() {
  const now = Date.now(); autoLog();
  const auto = autoOn() && !S.active, a = S.active || (auto ? autoCur(now) : null);
  const goalH = a ? a.goalH : auto ? pl().hAt(now) : S.plan;
  if (goalH !== lastTickH) { drawTicks(goalH); lastTickH = goalH }
  $('plans').hidden = auto; $('startBtn').disabled = auto; $('go').hidden = auto && !a;
  const go = $('go'); // the big button
  if (a) {
    const el = now - a.start, goal = goalH * H, frac = Math.min(1, el / goal), over = el >= goal;
    $('arc').setAttribute('stroke-dasharray', `${frac * C} ${C}`); $('arc').style.opacity = 1; $('arc').setAttribute('stroke', 'url(#blood)');
    $('state').textContent = over ? t('st.win') : t(auto ? 'st.battle' : 'st.fast') + ' · ' + Math.floor(frac * 100) + '%';
    $('clock').textContent = hms(el);
    $('sub').textContent = over ? t('extra', { t: hms(el - goal) }) : t('toGo', { t: hms(goal - el) });
    $('stageNow').textContent = t('stages')[stageAt(el / H)][0];
    $('startTxt').textContent = fmtDT(a.start); $('goalTxt').textContent = fmtDT(a.start + goal);
    go.textContent = auto ? t('retreat') : t('endBtn'); go.classList.add('end');
  } else if (auto) {
    // Eating window: the ring fills with bronze as the next fast gets closer.
    const nx = autoNext(now), from = Math.max(fasts[0] ? fasts[0].end : 0, S.profile.at);
    const frac = nx && nx.start > from ? Math.min(1, Math.max(0, (now - from) / (nx.start - from))) : 0;
    $('arc').setAttribute('stroke-dasharray', `${frac * C} ${C}`); $('arc').style.opacity = frac ? 1 : 0; $('arc').setAttribute('stroke', 'url(#gold)');
    $('state').textContent = t('st.eat');
    $('clock').textContent = nx ? hms(nx.start - now) : '--:--:--';
    $('sub').textContent = nx ? t('untilFast') : '';
    $('stageNow').textContent = nx ? t('lastMeal', { t: fmtT(nx.start) }) : '';
    $('startTxt').textContent = nx ? fmtDT(nx.start) : '—'; $('goalTxt').textContent = nx ? fmtDT(nx.end) : '—';
  } else {
    $('arc').setAttribute('stroke-dasharray', `0 ${C}`); $('arc').style.opacity = 0;
    const last = fasts[0];
    $('state').textContent = last ? t('st.eat') : t('st.ready');
    $('clock').textContent = last ? hms(now - last.end) : pad(goalH) + ':00:00';
    $('sub').textContent = last ? t('since') : t('goalH', { h: goalH });
    $('stageNow').textContent = S.profile ? t('eatWin', { w: fmtWin(S.profile, goalH) }) : '';
    $('startTxt').textContent = t('notYet'); $('goalTxt').textContent = t('inH', { h: goalH });
    go.textContent = t('startBtn', { h: goalH }); go.classList.remove('end');
  }
}
// The body's stages, opened from the label inside the ring.
$('stageNow').addEventListener('click', () => {
  const now = Date.now(), a = S.active || (autoOn() ? autoCur(now) : null), si = a ? stageAt((now - a.start) / H) : -1;
  ask(t('h2.trial'), `<ul class="stages">${t('stages').map((s, i) => `<li class="${i === si ? 'on' : i < si ? 'done' : ''}"><span class="h">${STAGE_H[i]}h</span><div><strong data-now="${esc(t('now'))}">${s[0]}</strong><p>${s[1]}</p></div></li>`).join('')}</ul><p class="note">${t('stageNote')}</p>`, [{ t: t('ask.ok') }]);
});

/* ---------- lists and stats ---------- */
function renderPlans() {
  $('plans').innerHTML = PLANS.map(h => `<button type="button" data-h="${h}" aria-pressed="${(S.active ? S.active.goalH : S.plan) === h}">${planName(h)}</button>`).join('');
}
function renderStats() {
  $('sCount').textContent = fasts.filter(met).length;
  $('sLong').textContent = fasts.length ? hrs(Math.max(...fasts.map(f => f.end - f.start))) : '0h';
  const wk = fasts.filter(f => f.end > Date.now() - 7 * DAY);
  $('sAvg').textContent = wk.length ? hrs(wk.reduce((s, f) => s + f.end - f.start, 0) / wk.length) : '0h';
  $('sStreak').textContent = $('stStreak').textContent = streak(fasts);
}
function renderWeek() {
  const days = []; for (let i = 6; i >= 0; i--) { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - i); days.push(d) }
  const best = days.map(d => { const fs = fasts.filter(f => dayKey(f.end) === dayKey(d)); return { d, ms: fs.length ? Math.max(...fs.map(f => f.end - f.start)) : 0, g: fs.some(met) } });
  const max = Math.max(24 * H, ...best.map(b => b.ms));
  $('week').innerHTML = best.map(b => `<div><span class="v">${b.ms ? hrs(b.ms) : ''}</span><i class="${b.g ? 'hit' : ''}" style="height:${b.ms ? Math.max(4, b.ms / max * 100) : 0}%"></i><span>${esc(fmtD(b.d, { weekday: 'narrow' }))}</span></div>`).join('');
  const list = fasts.slice(0, 60);
  $('hist').innerHTML = list.length ? list.map(f => {
    const ok = met(f);
    const tag = f.status === 'broken' ? `<span class="tag bad">${t('hist.broke')}</span>` : f.auto && !f.status ? `<span class="tag q">${t('hist.unconfirmed')}</span>` : '';
    const rates = [f.hunger ? t('rate.hunger') + ' ' + f.hunger : '', f.energy ? t('rate.energy') + ' ' + f.energy : ''].filter(Boolean).join(' · ');
    return `<li><div class="d"><b>${esc(fmtDT(f.start))}</b>${tag}<small>${esc(t('hist.to', { t: fmtDT(f.end), h: f.goalH }))}${rates ? ' · ' + esc(rates) : ''}</small></div><span class="dur ${ok ? 'ok' : ''}">${hrs(f.end - f.start)}${ok ? ' ✓' : ''}</span><button class="x" data-del="${esc(f.id)}" aria-label="${esc(t('hist.delAria'))}">×</button></li>`;
  }).join('') : `<li class="empty">${t('hist.empty')}</li>`;
}
function renderRank() {
  const wins = fasts.filter(met).length, ri = rankOf(wins);
  $('rkRune').textContent = RUNES[ri]; $('rkName').textContent = $('stRank').textContent = RANK_NAMES[ri]; $('rkDesc').textContent = t('rank.d')[ri] + ' ' + t('rank.wins', { n: wins });
  const nx = RANKS[ri + 1];
  $('rkBar').style.width = nx ? ((wins - RANKS[ri]) / (nx - RANKS[ri]) * 100) + '%' : '100%';
  $('rkNext').textContent = nx ? t('rank.next', { n: nx - wins, r: RANK_NAMES[ri + 1] }) : t('rank.max');
  const got = new Set(trophies({ fasts, weights, goal: S.goal, water: S.water }));
  $('tro').innerHTML = TROPHIES.map(k => { const [n, d] = t('tr.' + k); return `<li class="${got.has(k) ? 'on' : ''}"><b>${n}</b>${got.has(k) ? d : t('rank.locked') + ' · ' + d}</li>` }).join('');
}
function renderWater() {
  const n = S.water[dayKey(Date.now())] || 0;
  $('cups').innerHTML = Array.from({ length: 8 }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('');
  $('wtN').textContent = $('stWater').textContent = n;
  const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - 6 + i); return d });
  const v = days.map(d => S.water[dayKey(d)] || 0), max = Math.max(8, ...v);
  $('wweek').innerHTML = days.map((d, i) => `<div><span class="v">${v[i] || ''}</span><i class="${v[i] >= 8 ? 'hit' : ''}" style="height:${v[i] / max * 100}%"></i><span>${esc(fmtD(d, { weekday: 'narrow' }))}</span></div>`).join('');
}
function setWater(d) {
  const k = dayKey(Date.now()); S.water[k] = Math.max(0, (S.water[k] || 0) + d);
  const cut = dayKey(Date.now() - 60 * DAY); for (const x of Object.keys(S.water)) if (x < cut) delete S.water[x];
  save(); renderWater(); toast(t('t.water', { n: S.water[k] })); checkProgress();
}
$('wPlus').addEventListener('click', () => setWater(1));
$('wMinus').addEventListener('click', () => setWater(-1));
$('stWaterBtn').addEventListener('click', () => setWater(1));

/* ---------- weight ---------- */
function renderWeight() {
  const u = S.unit, ma = movingAvg(weights);
  $('wLabel').textContent = t('w.today', { u });
  $('wIn').placeholder = t('w.ph', { n: u === 'lb' ? 180 : 82.4 });
  if (ma.length) {
    const cur = ma[ma.length - 1], ch = show(cur.avg) - show(ma[0].kg);
    $('wNow').textContent = num(show(cur.kg)) + ' ' + u; $('wAvg').textContent = num(show(cur.avg)) + ' ' + u;
    $('wChange').textContent = (ch > 0 ? '+' : '') + num(Math.round(ch * 10) / 10) + ' ' + u;
    $('wLeft').textContent = S.goal ? num(Math.max(0, Math.round((show(cur.avg) - show(S.goal)) * 10) / 10)) + ' ' + u : '—';
  } else { $('wNow').textContent = $('wAvg').textContent = $('wChange').textContent = '—'; $('wLeft').textContent = S.goal ? t('w.goalOf', { g: num(show(S.goal)) + ' ' + u }) : '—' }
  drawChart();
}
const wlistHTML = () => `<ul class="hist" style="margin:0">${movingAvg(weights).reverse().slice(0, 60).map(w => `<li><div class="d"><b>${esc(fmtD(w.t))}</b></div><span class="dur">${num(show(w.kg))} ${S.unit}</span><button type="button" class="x" data-wdel="${esc(w.id)}" aria-label="${esc(t('w.delAria'))}">×</button></li>`).join('') || `<li class="empty">${t('w.none')}</li>`}</ul>`;
$('logW').addEventListener('click', () => ask(t('w.log'), wlistHTML(), [{ t: t('ask.ok') }]));
$('goalW').addEventListener('click', async () => {
  const r = await ask(t('w.goal') + ' (' + S.unit + ')', `<input id="gIn" type="number" inputmode="decimal" step="0.1" min="20" max="900" value="${S.goal ? show(S.goal) : ''}">`, [{ t: t('ask.cancel'), ghost: 1 }, { t: t('ask.save') }]);
  const v = parseFloat($('gIn')?.value); if (r !== 1 || !(v > 0)) return;
  S.goal = Math.round(toKg(v) * 100) / 100; save(); renderAll(); toast(t('t.goalSet')); checkProgress();
});
function drawChart() {
  const svg = $('wchart'), W = svg.clientWidth || 600, Hh = 190, pl_ = 40, pr = 12, pt = 14, pb = 26, ma = movingAvg(weights);
  svg.setAttribute('viewBox', `0 0 ${W} ${Hh}`);
  if (ma.length < 2) { svg.innerHTML = `<text x="${W / 2}" y="${Hh / 2}" text-anchor="middle" fill="currentColor" opacity=".55" font-size="14">${esc(ma.length ? t('w.one') : t('w.none'))}</text>`; return }
  const v = ma.map(w => show(w.kg)), av = ma.map(w => show(w.avg)), g = S.goal ? show(S.goal) : null;
  let lo = Math.min(...v, g ?? Infinity), hi = Math.max(...v, g ?? -Infinity); const pv = Math.max(1, (hi - lo) * .15); lo -= pv; hi += pv;
  const t0 = ma[0].t, t1 = ma[ma.length - 1].t;
  const x = i => pl_ + (ma[i].t - t0) / ((t1 - t0) || 1) * (W - pl_ - pr), y = val => pt + (hi - val) / (hi - lo) * (Hh - pt - pb);
  const line = arr => arr.map((val, i) => `${x(i).toFixed(1)},${y(val).toFixed(1)}`).join(' ');
  const ticks = [hi - pv, (hi + lo) / 2, lo + pv].map(val => `<text x="${pl_ - 6}" y="${y(val) + 4}" text-anchor="end" font-size="13" fill="currentColor" opacity=".55">${Math.round(val)}</text><line x1="${pl_}" x2="${W - pr}" y1="${y(val)}" y2="${y(val)}" stroke="currentColor" opacity=".08"/>`).join('');
  const goal = g != null ? `<line x1="${pl_}" x2="${W - pr}" y1="${y(g)}" y2="${y(g)}" stroke="#c8321f" stroke-dasharray="5 5"/><text x="${W - pr}" y="${y(g) - 6}" text-anchor="end" font-size="13" fill="#e8452c">${esc(t('w.chartGoal', { g: num(g) }))}</text>` : '';
  svg.innerHTML = ticks + goal +
    `<polyline points="${line(v)}" fill="none" stroke="#7a5a36" stroke-width="1.5"/>` + v.map((val, i) => `<circle cx="${x(i)}" cy="${y(val)}" r="3" fill="#7a5a36"/>`).join('') +
    `<polyline points="${line(av)}" fill="none" stroke="#e0a845" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>` +
    `<text x="${pl_}" y="${Hh - 6}" font-size="13" fill="currentColor" opacity=".55">${esc(fmtD(t0, { month: 'short', day: 'numeric' }))}</text><text x="${W - pr}" y="${Hh - 6}" text-anchor="end" font-size="13" fill="currentColor" opacity=".55">${esc(fmtD(t1, { month: 'short', day: 'numeric' }))}</text>`;
}
const ro = new ResizeObserver(() => drawChart()); ro.observe($('wchart'));

/* ---------- plan card ---------- */
const warnHTML = r => r.stop ? `<div class="warn">${t('warnStop')}</div>` : r.caution ? `<div class="warn">${t('warnCaution')}</div>` : '';
const goalDate = w => fmtD(Date.now() + w * 7 * DAY, { month: 'short', year: 'numeric' });
function renderPlan() {
  const el = $('myplan'), p = S.profile;
  $('quizCard').hidden = !!p; $('quizCard').innerHTML = '';
  if (!p) {
    const card = `<div class="check"><b>${t('plan.findT')}</b><p>${t('plan.findP')}</p><button class="btn" type="button" data-q="1">${t('plan.take')}</button></div>`;
    el.innerHTML = $('quizCard').innerHTML = card; return;
  }
  const P = pl(), r = P.r, now = Date.now(), wk = P.weekOf(now), i = P.idx(wk), h = r.ramp[i], off = P.offs[Math.min(wk, P.offs.length - 1)];
  el.innerHTML = `<h2>${t('plan.week', { n: wk + 1 })}</h2>${warnHTML(r)}
  <div class="pgrid"><div><small>${t('plan.thisWeek')}</small><b>${planName(h)}</b></div><div><small>${t('plan.window')}</small><b>${esc(fmtWin(p, h))}</b></div>
  <div><small>${t('plan.kcal')}</small><b>${t('plan.about', { n: num(r.kcal) })}</b></div><div><small>${t('plan.goalBy')}</small><b>${r.weeks ? t('plan.about', { n: esc(goalDate(r.weeks)) }) : t('plan.now')}</b></div></div>
  <div class="ramp">${r.ramp.map((x, j) => `<div class="${j === i ? 'now' : ''}"><b>${planName(x)}</b>${t('plan.wk', { n: (j + 1) + (j === 3 ? '+' : '') })}</div>`).join('')}</div>
  ${off ? `<p class="note">${t('plan.adapted', { s: t(off > 0 ? 'plan.ahead' : 'plan.behind') })}</p>` : ''}
  <div class="auto"><div><b>${t('plan.autoT')}</b><small>${autoOn() ? t('plan.autoOn') : t('plan.autoOff')}</small></div><input type="checkbox" class="sw" id="autoSw" aria-label="${esc(t('plan.autoT'))}" ${autoOn() ? 'checked' : ''}></div>
  <div class="pacts">${!autoOn() && !S.active && S.plan !== h ? `<button class="btn" type="button" data-use="${h}">${t('plan.use', { p: planName(h) })}</button>` : ''}<button class="btn ghost" type="button" data-why="1">${t('plan.why')}</button><button class="btn ghost" type="button" data-q="1">${t('plan.retake')}</button></div>`;
}
$('myplan').addEventListener('change', e => { if (e.target.id === 'autoSw') { S.auto = e.target.checked; lastLog = 0; save(); renderAll(); toast(t(S.auto ? 't.autoOn' : 't.autoOff')) } });
$('quizCard').addEventListener('click', e => { if (e.target.closest('[data-q]')) openQuiz() });
$('myplan').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.q) openQuiz();
  if (b.dataset.why) { const r = pl().r; ask(t('plan.why'), `<ul class="why">${r.why.map(k => `<li>${t('why.' + k)}</li>`).join('')}</ul><p class="note">${t('res.note')}</p>`, [{ t: t('ask.ok') }]) }
  if (b.dataset.use) { S.plan = +b.dataset.use; save(); renderAll(); toast(t('t.plan', { p: planName(S.plan) })) }
});

/* ---------- the report: did you hold? ---------- */
function renderCheckin() {
  const el = $('checkin'), list = unconfirmed(), f = list[0];
  document.querySelector('[data-tab=battle]').classList.toggle('dot', !!f);
  el.hidden = !f; if (!f) { el.innerHTML = ''; return }
  el.innerHTML = `<div class="check"><b>${t('h2.report')}</b><p>${esc(t('checkin.p', { a: fmtDT(f.start), b: fmtDT(f.end) }))}</p>
   <div class="yn"><button class="btn" type="button" data-yes="${esc(f.id)}">${t('checkin.yes')}</button><button class="btn ghost" type="button" data-no="${esc(f.id)}">${t('checkin.no')}</button></div>
   ${list.length > 1 ? `<small>${t('checkin.more', { n: list.length - 1 })}</small>` : ''}</div>`;
}
$('checkin').addEventListener('click', e => { const b = e.target.closest('button'); if (b) report(b.dataset.yes || b.dataset.no, !!b.dataset.yes) });

// Same path for the card in the app and the Yes / No buttons on the notification.
async function report(id, held) {
  const f = fasts.find(x => x.id === id); if (!f || f.status) return;
  if (held) {
    f.status = 'ok'; save(); renderAll(); // the win counts right away, the ratings are a bonus
    const r = await ask(t('ask.heldT'), rateHTML(), [{ t: t('ask.skip'), ghost: 1 }, { t: t('ask.save') }]);
    if (r === 1) { Object.assign(f, readRates()); save(); renderWeek() }
  } else {
    const r = await ask(t('ask.brokeT'), `<p>${t('ask.brokeP')}</p><label class="note">${t('ask.ateAt')}<input id="ateIn" type="datetime-local" value="${toLocalInput(f.start + f.goalH / 2 * H)}"></label>` + rateHTML(), [{ t: t('ask.cancel'), ghost: 1 }, { t: t('ask.save') }]);
    if (r !== 1) return;
    const v = $('ateIn').value, end = Math.min(f.end, Math.max(f.start + 60e3, v ? fromLocalInput(v) : f.end));
    Object.assign(f, { status: 'broken', end }, readRates()); save(); renderAll();
  }
  clearAlerts([alertId(f.start, 'end')]);
  toast(t(held ? 't.victory' : 't.report')); checkProgress();
}

/* ---------- phone notifications ---------- */
const nextAlerts = () => alertPlan({ profile: S.profile, planner: pl(), auto: autoOn(), active: S.active, isDone: hasRec, now: Date.now(), wantStart: S.nStart !== false, wantEnd: S.nEnd !== false });
const words = () => ({ channel: t('nt.channel'), channelD: t('nt.channelD'), yes: t('nt.yes'), no: t('nt.no'), testT: t('nt.testT'), testB: t('nt.testB') });
const alertText = a => {
  const v = { p: planName(a.fast.goalH), h: a.fast.goalH, t: fmtT(a.fast.end), a: fmtT(a.fast.start), b: fmtT(a.fast.end) };
  return { ...a, title: t(`nt.${a.kind}T`, v), body: t(`nt.${a.kind}B`, v) };
};
// Reschedules the next 30 days. Runs after every change and every time the app opens.
let at_; function refreshAlerts() { if (!native) return; clearTimeout(at_); at_ = setTimeout(() => setAlerts(nextAlerts().map(alertText), words()), 300) }

onAlert(({ action, kind, fast }) => {
  if (kind === 'test') return toast(t('t.test'));
  if (qOpen) closeQuiz();
  if (settle) settle(-1);
  go('battle');
  if (kind !== 'end' || !fast) return;
  lastLog = 0; autoLog();
  if (!hasRec(fast.id)) { fasts.push({ ...fast, auto: true }); save(); renderAll() } // the plan changed after this alert was set
  if (action === 'yes' || action === 'no') report(fast.id, action === 'yes');
});

async function allowNotif() {
  if (await notifStatus() === 'prompt') await askNotif();
  refreshAlerts(); renderSettings();
}

/* ---------- settings ---------- */
const backupDays = () => (fasts.length || weights.length) ? Math.floor((Date.now() - (S.lastBackup || S.firstUse)) / DAY) : 0;
const sw = (k, title, sub, on) => `<label class="auto"><div><b>${title}</b>${sub ? `<small>${sub}</small>` : ''}</div><input type="checkbox" class="sw" data-sw="${k}" ${on ? 'checked' : ''}></label>`;
const segHTML = (k, list, cur) => `<div class="seg">${list.map(([v, l]) => `<button type="button" data-set="${k}" data-v="${v}" aria-pressed="${v === cur}">${l}</button>`).join('')}</div>`;
let VER = '';
const APP = defaultLang() === 'fr' ? 'Jeûne' : 'Fasting'; // the app's name on this phone (res/values, res/values-fr)
async function renderSettings() {
  const st = await notifStatus(), nx = nextAlerts()[0], late = backupDays() >= 14;
  const warn = st === 'prompt' || st === 'denied';
  document.querySelector('[data-tab=settings]').classList.toggle('dot', late || warn || !!update());
  if (tab !== 'settings') return;
  const notif = st === 'granted'
    ? sw('nStart', t('nt.sStart'), '', S.nStart !== false) + sw('nEnd', t('nt.sEnd'), t('nt.sEndD'), S.nEnd !== false) +
      `<p>${nx ? t('nt.next', { d: esc(fmtDT(nx.at)) }) : t('nt.none')}</p><div class="pacts"><button class="btn ghost" type="button" data-do="test">${t('nt.test')}</button></div>
       <details><summary>${t('nt.late')}</summary>${t('nt.lateP', { app: APP })}</details>`
    : st === 'prompt' ? `<div class="warn">${t('nt.off')}</div><button class="btn" type="button" data-do="allow">${t('nt.allow')}</button>`
    : st === 'denied' ? `<div class="warn">${t('nt.blocked', { app: APP })}</div>` : `<p>${t('nt.browser')}</p>`;
  $('settings').innerHTML = `${update() ? updateHTML() : ''}<div class="setg"><h2>${t('nt.h')}</h2>${notif}</div>
   <div class="setg"><h2>${t('set.lang')}</h2>${segHTML('lang', [['fr', 'Français'], ['en', 'English']], getLang())}</div>
   <div class="setg"><h2>${t('set.units')}</h2>${segHTML('unit', [['kg', 'kg'], ['lb', 'lb']], S.unit)}</div>
   <div class="setg"><h2>${t('h2.backup')}</h2>${late ? `<div class="warn">${S.lastBackup ? t('bk.ago', { n: backupDays() }) : t('bk.never')} ${t('bk.warn')}</div>` : ''}<p>${t('bk.p')}</p>
    <div class="pacts"><button class="btn" type="button" data-do="export">${t('bk.out')}</button><button class="btn ghost" type="button" data-do="import">${t('bk.in')}</button></div>
    ${S.lastBackup ? `<p>${t('bk.last', { d: esc(fmtDT(S.lastBackup)) })}</p>` : ''}</div>
   ${update() ? '' : updateHTML()}<div class="setg"><h2>${t('set.about')}</h2><div class="about">${document.querySelector('#bar .glyph').outerHTML}<p>${t('set.rune')}</p></div><p>${t('set.version', { v: VER })}</p></div>`;
}
$('settings').addEventListener('change', e => { const k = e.target.dataset.sw; if (k) { S[k] = e.target.checked; save(); renderSettings() } });
$('settings').addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return; const { set, v } = b.dataset;
  if (set === 'lang') changeLang(v);
  if (set === 'unit') { S.unit = v; save(); renderAll(); renderSettings() }
  if (b.dataset.do === 'allow') allowNotif();
  if (b.dataset.do === 'test') { await testAlert(words()); toast(t('t.testSent')) }
  if (b.dataset.do === 'update') startUpdate();
  if (b.dataset.do === 'check') checkUpdate(true);
  if (b.dataset.do === 'export') exportBackup();
  if (b.dataset.do === 'import') $('bkIn').click();
});

/* ---------- updates ---------- */
// Kept apart from S so it never ends up in a backup. at: last check. latest: what GitHub had then.
const LSU = 'fastapp.update';
let U = { at: 0, latest: null }, upMsg = '', upBusy = false;
try { U = { ...U, ...JSON.parse(localStorage.getItem(LSU)) } } catch (e) { }
const update = () => U.latest && newer(U.latest.version, VER) ? U.latest : null;
function renderUpdate() {
  const u = update(); $('upd').hidden = !u;
  if (u) $('upd').innerHTML = `<span>${t('up.ready', { v: esc(u.version) })}</span><b>${t('up.go')}</b>`;
  renderSettings();
}
function updateHTML() {
  if (!native) return '';
  const u = update();
  return `<div class="setg"><h2>${t('up.h')}</h2>` + (u
    ? `<div class="upbox"><b>${t('up.ready', { v: esc(u.version) })}</b><p>${esc(u.notes?.[getLang()] || u.notes?.en || '')}</p><button class="btn" type="button" id="upGo" data-do="update" ${upBusy ? 'disabled' : ''}>${upBusy ? t('up.pct', { n: 0 }) : t('up.go')}</button></div>`
    : `<div class="pacts"><button class="btn ghost" type="button" data-do="check" ${upBusy ? 'disabled' : ''}>${t(upBusy ? 'up.checking' : 'up.check')}</button></div>`) +
    `${upMsg ? `<p role="status">${t('up.' + upMsg, { app: APP })}</p>` : ''}${sw('nUpd', t('up.auto'), t('up.autoD'), S.nUpd !== false)}</div>`;
}
// By itself at most once a day, and silent when there is no connection. `asked`: the person pressed the button.
async function checkUpdate(asked) {
  const age = Date.now() - U.at;
  if (!native || upBusy || (!asked && (S.nUpd === false || (age >= 0 && age < 20 * H)))) return;
  if (asked) { upBusy = true; upMsg = ''; renderSettings() }
  try {
    U = { at: Date.now(), latest: await latestVersion() };
    localStorage.setItem(LSU, JSON.stringify(U));
    if (asked) upMsg = update() ? '' : 'none';
  } catch (e) { if (asked) upMsg = 'offline' }
  if (asked) upBusy = false;
  renderUpdate();
}
async function startUpdate() {
  const u = update(); if (!u || upBusy) return;
  if (!await canInstall() && await ask(t('up.allowT'), `<p>${t('up.allowP', { app: APP })}</p>`, [{ t: t('ask.cancel'), ghost: 1 }, { t: t('up.allow') }]) !== 1) return;
  upBusy = true; upMsg = ''; go('settings');
  try { await installUpdate(u) }
  catch (e) { upMsg = { OFFLINE: 'offline', NOT_ALLOWED: 'denied', BAD_FILE: 'bad' }[e?.code] || 'failed' }
  upBusy = false; renderSettings();
}
onProgress(n => { const b = $('upGo'); if (b && upBusy) b.textContent = t('up.pct', { n }) });
$('upd').addEventListener('click', startUpdate);

/* ---------- ranks and trophies: celebrate what is new ---------- */
async function checkProgress() {
  const got = trophies({ fasts, weights, goal: S.goal, water: S.water });
  const fresh = got.filter(k => !(S.seenTro || []).includes(k));
  const ri = rankOf(fasts.filter(met).length), prevRank = S.rankSeen ?? 0;
  if (!fresh.length && ri === S.rankSeen) return;
  S.seenTro = got; S.rankSeen = ri; save(); renderRank();
  if (fresh.length) toast(t('t.trophy', { n: fresh.map(k => t('tr.' + k)[0]).join(', ') }));
  if (ri > prevRank) await ask(t('ask.rankT'), `<div class="rune" style="margin:0 auto 12px">${RUNES[ri]}</div><p style="text-align:center">${t('ask.rankP', { r: RANK_NAMES[ri], d: t('rank.d')[ri] })}</p>`, [{ t: 'Skål!' }]);
}

/* ---------- buttons ---------- */
$('plans').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; const h = +b.dataset.h;
  if (S.active) S.active = { ...S.active, goalH: h }; S.plan = h; save(); renderAll();
});
$('go').addEventListener('click', async () => {
  const now0 = Date.now(), cur = !S.active && autoOn() ? autoCur(now0) : null;
  if (!S.active && !cur) { if (autoOn()) return; S.active = { start: now0, goalH: S.plan }; save(); renderAll(); toast(t('t.started')); return }
  const A0 = S.active || cur, el = now0 - A0.start;
  const r = await ask(t('ask.endT'), `<p>${t('ask.endP', { t: hms(el), h: A0.goalH })}${cur ? t('ask.endAuto') : ''}</p><label class="note">${t('ask.endTime')}<input id="endIn" type="datetime-local" value="${toLocalInput(Date.now())}"></label>` + rateHTML(),
    [{ t: t('ask.keep'), ghost: 1 }, { t: t('ask.end') }]);
  if (r !== 1) return;
  const v = $('endIn').value; let end = v ? fromLocalInput(v) : Date.now();
  if (end <= A0.start || end > Date.now()) end = Date.now();
  const f = { id: String(A0.start), start: A0.start, end, goalH: A0.goalH, ...(cur ? { auto: true, status: 'broken' } : {}), ...readRates() };
  if (!cur && end - A0.start >= A0.goalH * H * 0.999) f.status = 'ok';
  fasts = fasts.filter(x => x.id !== f.id); fasts.unshift(f); S.active = null;
  save(); renderAll(); toast(met(f) ? t('t.victory') : t('t.saved')); checkProgress();
});
$('startBtn').addEventListener('click', async () => {
  const now = Date.now();
  const r = await ask(S.active ? t('ask.startT') : t('ask.startEarlyT'), `<p style="margin-top:0">${S.active ? t('ask.startP') : t('ask.startEarlyP')}</p><input id="stIn" type="datetime-local" value="${toLocalInput(S.active ? S.active.start : now)}">`,
    [{ t: t('ask.cancel'), ghost: 1 }, { t: t('ask.save') }]);
  if (r !== 1) return; const v = $('stIn').value; if (!v) return; let st = fromLocalInput(v); if (st > now) st = now;
  S.active = { start: st, goalH: S.active ? S.active.goalH : S.plan }; save(); renderAll();
});
$('hist').addEventListener('click', async e => {
  const b = e.target.closest('[data-del]'); if (!b) return;
  if (await ask(t('ask.delT'), `<p>${t('ask.delP')}</p>`, [{ t: t('ask.cancel'), ghost: 1 }, { t: t('ask.del') }]) !== 1) return;
  const f = fasts.find(x => x.id === b.dataset.del);
  fasts = fasts.filter(x => x.id !== b.dataset.del);
  if (f && f.auto) S.skip = (S.skip || []).concat(f.id).slice(-200);
  save(); renderAll();
});
$('dBody').addEventListener('click', e => { const b = e.target.closest('[data-wdel]'); if (!b) return; weights = weights.filter(w => w.id !== b.dataset.wdel); save(); renderAll(); $('dBody').innerHTML = wlistHTML() });
$('wform').addEventListener('submit', e => {
  e.preventDefault(); const v = parseFloat($('wIn').value); if (!(v > 0)) return toast(t('t.enterW'));
  const w = { id: dayKey(Date.now()), kg: Math.round(toKg(v) * 100) / 100 }; weights = weights.filter(x => x.id !== w.id).concat(w);
  $('wIn').value = ''; save(); renderAll(); toast(t('t.weight')); checkProgress();
});
/* ---------- backups ---------- */
async function exportBackup() {
  const now = Date.now(), data = JSON.stringify({ app: 'fasting-tracker', v: 2, saved: now, S: { ...S, lastBackup: now }, fasts, weights }, null, 1);
  try {
    if (!await shareFile('fasting-backup-' + dayKey(now) + '.json', data)) return;
    S.lastBackup = now; save(); renderSettings(); toast(t('t.backup'));
  } catch (e) { console.error(e); toast(t('t.fileFail')) }
}
$('bkIn').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  let d; try { d = JSON.parse(await f.text()) } catch (x) { return toast(t('t.notBackup')) }
  if (!d || d.app !== 'fasting-tracker' || !Array.isArray(d.fasts)) return toast(t('t.notBackup'));
  const r = await ask(t('ask.impT'), `<p>${t('ask.impP', { f: d.fasts.length, w: (d.weights || []).length, d: esc(fmtD(d.saved, { year: 'numeric', month: 'long', day: 'numeric' })) })}</p>`, [{ t: t('ask.cancel'), ghost: 1 }, { t: t('ask.imp') }]);
  if (r !== 1) return;
  const lang = S.lang; S = { ...S, ...d.S, lang, water: d.S.water || {} }; fasts = d.fasts; weights = d.weights || [];
  save(); renderAll(); toast(t('t.imported')); checkProgress();
});

/* ---------- questionnaire ---------- */
const Q = ['goal', 'sex', 'body', 'act', 'exp', 'hunger', 'sched', 'health', 'result'];
const ONE = ['goal', 'sex', 'act', 'exp', 'hunger'];
let A = {}, qi = 0, qOpen = false;
function openQuiz() {
  qi = 0; A = S.profile ? JSON.parse(JSON.stringify(S.profile)) : { unit: S.unit || 'kg', health: [], wake: '07:00', bed: '23:00' }; delete A.at;
  qOpen = true; $('quiz').classList.add('on'); drawQ();
}
function closeQuiz() { qOpen = false; $('quiz').classList.remove('on') }
const opt = (k, v, [label, sub], multi) => `<button type="button" class="opt" data-k="${k}" data-v="${v}"${multi ? ' data-m="1"' : ''} aria-pressed="${multi ? (A[k] || []).includes(v) : A[k] === v}"><b>${label}</b>${sub ? `<small>${sub}</small>` : ''}</button>`;
const opts = (id, k = id, multi) => `<div class="opts">${Object.entries(t('q.' + id + '.o')).map(([v, l]) => opt(k, v, l, multi)).join('')}</div>`;
const inp = (a, label, type, extra) => `<label>${label}<input id="q-${a}" data-a="${a}" type="${type}" ${extra || ''} value="${esc(A[a] ?? '')}"></label>`;
function valid() {
  const q = Q[qi];
  if (ONE.includes(q)) return A[q] != null;
  if (q === 'health') return (A.health || []).length > 0;
  if (q === 'body') return +A.age >= 10 && +A.age <= 100 && (A.unit === 'lb' ? +A.ft >= 3 : +A.cm >= 100) && +A.w > 20 && +A.gw > 20;
  if (q === 'sched') return !!(A.wake && A.bed && A.pref);
  return true;
}
function drawQ() {
  const q = Q[qi]; let h = '';
  $('qbar').style.width = (qi / (Q.length - 1) * 100) + '%'; $('qback').textContent = qi ? t('q.back') : t('langBtn'); // first question: language switch
  if (q === 'result') h = resultHTML();
  else {
    const p = t('q.' + q + '.p');
    h = `<h2 class="qh">${t('q.' + q + '.t')}</h2>${typeof p === 'string' && p !== 'q.' + q + '.p' ? `<p class="qp">${p}</p>` : ''}`;
    if (ONE.includes(q)) h += opts(q);
    if (q === 'health') h += opts('health', 'health', 1);
    if (q === 'body') {
      const lb = A.unit === 'lb', n = 'inputmode="decimal" step="0.1"', u = lb ? 'lb' : 'kg';
      h += `<label>${t('q.body.units')}<select id="q-unit"><option value="kg">${t('q.body.metric')}</option><option value="lb">${t('q.body.imperial')}</option></select></label>` + inp('age', t('q.body.age'), 'number', 'inputmode="numeric" min="10" max="100"') +
        (lb ? `<div class="qgrid">${inp('ft', t('q.body.ft'), 'number', 'inputmode="numeric" min="3" max="8"')}${inp('inch', t('q.body.inch'), 'number', 'inputmode="numeric" min="0" max="11"')}</div>` : inp('cm', t('q.body.cm'), 'number', 'inputmode="numeric" min="100" max="250"')) +
        `<div class="qgrid">${inp('w', t('q.body.w', { u }), 'number', n)}${inp('gw', t('q.body.gw', { u }), 'number', n)}</div>`;
    }
    if (q === 'sched') h += `<div class="qgrid">${inp('wake', t('q.sched.wake'), 'time')}${inp('bed', t('q.sched.bed'), 'time')}</div><p class="qp" style="margin:4px 0 10px">${t('q.sched.drop')}</p>` + opts('sched', 'pref');
  }
  $('qbody').innerHTML = h;
  const u = $('q-unit'); if (u) { u.value = A.unit; u.onchange = () => { A.unit = u.value; drawQ() } }
  $('qnext').textContent = q === 'result' ? t('q.begin') : qi === Q.length - 2 ? t('q.see') : t('q.cont');
  $('qnext').disabled = !valid();
}
function resultHTML() {
  const r = recommend(A), u = A.unit === 'lb' ? 'lb' : 'kg', lose = A.unit === 'lb' ? Math.round(r.toLose * KG) : Math.round(r.toLose * 10) / 10;
  return `<h2 class="qh">${t('res.title')}</h2>${warnHTML(r)}
  <div class="res"><small>${t('res.start')}</small><div class="big">${planName(r.ramp[0])}</div>
  <p style="margin:6px 0 0">${t('res.fastEat', { h: r.ramp[0], e: 24 - r.ramp[0], w: esc(fmtWin(A, r.ramp[0])) })}</p>
  <div class="ramp">${r.ramp.map((x, i) => `<div class="${i ? '' : 'now'}"><b>${planName(x)}</b>${t('plan.wk', { n: (i + 1) + (i === 3 ? '+' : '') })}</div>`).join('')}</div></div>
  <div class="res"><div class="qgrid">
   <div><small>${t('res.kcal')}</small><div class="mid">${t('plan.about', { n: num(r.kcal) })}</div></div>
   <div><small>${t('res.protein')}</small><div class="mid">${r.protein} g</div></div>
   <div><small>${t('res.bmi')}</small><div class="mid">${r.bmi.toLocaleString(loc(), { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</div></div>
   <div><small>${r.weeks ? t('res.loseBy', { n: num(lose), u }) : t('res.goal')}</small><div class="mid">${r.weeks ? t('plan.about', { n: esc(goalDate(r.weeks)) }) : t('res.hold')}</div></div></div>
  <p style="font-size:14px;opacity:.8;margin:12px 0 0">${t('res.burn', { n: num(r.tdee) })} ${A.goal === 'maintain' ? t('res.maint') : t('res.loss')} ${t('res.why')}</p></div>
  <p style="margin:0 0 4px;font-weight:700">${t('res.whyT')}</p><ul class="why">${r.why.map(k => `<li>${t('why.' + k)}</li>`).join('')}</ul>
  <p style="font-size:13px;opacity:.7">${t('res.note')}</p>`;
}
async function finishQuiz() {
  const r = recommend(A), b = body(A);
  S.profile = { ...A, at: Date.now() }; S.auto = true; S.unit = A.unit; S.goal = Math.round(b.gkg * 100) / 100;
  if (!S.active) S.plan = r.ramp[0];
  const w = { id: dayKey(Date.now()), kg: Math.round(b.kg * 100) / 100 }; weights = weights.filter(x => x.id !== w.id).concat(w);
  save(); closeQuiz(); renderAll(); go('battle'); toast(t('t.planSet', { p: planName(S.plan) }));
  if (await notifStatus() === 'prompt') { if (await ask(t('nt.askT'), `<p>${t('nt.askP')}</p>`, [{ t: t('nt.allow') }]) === 0) await allowNotif(); renderSettings() }
}
function nextQ() { if (!valid()) return; if (Q[qi] === 'result') return finishQuiz(); qi++; drawQ(); $('quiz').scrollTop = 0 }
$('qnext').addEventListener('click', nextQ);
$('qback').addEventListener('click', () => { if (qi > 0) { qi--; drawQ() } else changeLang(getLang() === 'fr' ? 'en' : 'fr') });
$('qclose').addEventListener('click', closeQuiz);
$('qbody').addEventListener('click', e => {
  const b = e.target.closest('.opt'); if (!b) return; const k = b.dataset.k, v = b.dataset.v;
  if (b.dataset.m) {
    const cur = A[k] || [];
    A[k] = v === 'none' ? (cur.includes('none') ? [] : ['none']) : (a => a.includes(v) ? a.filter(x => x !== v) : a.concat(v))(cur.filter(x => x !== 'none'));
    drawQ(); return;
  }
  A[k] = v; drawQ(); if (ONE.includes(Q[qi])) setTimeout(nextQ, 220);
});
$('qbody').addEventListener('input', e => { const a = e.target.dataset.a; if (!a) return; A[a] = e.target.value; $('qnext').disabled = !valid() });

/* ---------- render everything ---------- */
function renderData() { renderStats(); renderWeek(); renderRank(); renderCheckin(); renderSettings() }
function renderAll() {
  fasts.sort((a, b) => b.end - a.end);
  renderPlans(); lastTickH = null; tick(); renderPlan(); renderData(); renderWater(); renderWeight();
}

/* ---------- boot ---------- */
load();
if (!S.firstUse) S.firstUse = Date.now();
if (!S.water) S.water = {};
setLang(S.lang || defaultLang());
applyStatic(); go('battle'); pickSeg('glory', 'rank'); pickSeg('body', 'weight');
save(); renderAll();
checkProgress();
if (!S.profile) openQuiz();
document.body.classList.add('ready');
version().then(v => { VER = v; renderUpdate(); checkUpdate() });
document.addEventListener('visibilitychange', () => { if (!document.hidden) { lastLog = 0; renderAll(); refreshAlerts(); checkUpdate() } });
setInterval(tick, 1000);
