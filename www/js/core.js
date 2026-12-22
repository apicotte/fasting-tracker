// Pure logic: no DOM, no storage. Everything here is covered by tests/core.test.js.

export const H = 3600e3, DAY = 864e5, WEEK = 7 * DAY, KG = 2.20462;
export const PLANS = [12, 13, 14, 16, 18, 20, 23, 36];
export const planName = h => h === 23 ? 'OMAD' : h === 36 ? '36h' : h + ':' + (24 - h);
export const pad = n => String(n).padStart(2, '0');
export const dayKey = t => { const d = new Date(t); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) };
export const keyToTime = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d).getTime() };
export const toMin = t => { const [h, m] = (t || '0:0').split(':').map(Number); return h * 60 + m };

// A fast counts as won when it lasted its goal and was not reported broken.
// Automatic fasts only count once you confirm them (check-in), so stats stay honest.
export const met = f => f.status !== 'broken' && !(f.auto && !f.status) && f.end - f.start >= f.goalH * H * 0.999;

/* ---------- body and plan ---------- */

export function body(p) {
  const lb = p.unit === 'lb';
  const kg = lb ? p.w / KG : +p.w, gkg = lb ? p.gw / KG : +p.gw;
  const cm = lb ? ((+p.ft || 0) * 12 + (+p.inch || 0)) * 2.54 : +p.cm;
  return { kg, gkg, cm, bmi: kg / ((cm / 100) ** 2) };
}

// Eating window for a plan of h fasting hours, in minutes from midnight.
// e can pass 1440 when the window ends after midnight.
export function windowFor(p, h) {
  const eat = (24 - h) * 60, wake = toMin(p.wake);
  let bed = toMin(p.bed); if (bed <= wake) bed += 1440;
  const r30 = x => Math.round(x / 30) * 30;
  let s;
  if (p.pref === 'd') s = r30(wake + 60);                         // skip dinner: eat from 1h after waking
  else if (p.pref === 'm') s = r30((wake + 60 + bed - 180) / 2 - eat / 2); // centred in the day
  else s = r30(bed - 180 - eat);                                  // skip breakfast: last meal 3h before bed
  return { s, e: s + eat };
}

// The rule table behind the questionnaire. `why` holds dictionary keys, not text.
export function recommend(p) {
  const b = body(p), hs = p.health || [], age = +p.age, act = +p.act || 1.2;
  const stop = age < 18 || hs.includes('preg') || hs.includes('ed') || b.bmi < 18.5;
  const caution = !stop && (hs.includes('diab') || hs.includes('meds') || hs.includes('heart') || age >= 65);
  const why = []; let ramp, top = 16;
  if (stop) { ramp = [12, 12, 12, 12]; why.push('stop') }
  else if (caution) { ramp = [12, 13, 13, 13]; why.push('caution') }
  else {
    const loss = p.goal === 'lose' || p.goal === 'habits';
    if (p.exp === 'reg' && loss && b.bmi >= 25 && act < 1.7) { top = 18; why.push('top18') }
    if (act >= 1.725) why.push('active');
    if (p.exp === 'new') { ramp = p.hunger === 'hard' ? [12, 13, 14, 16] : [13, 14, 16, 16]; why.push('new') }
    else if (p.exp === 'some') { ramp = p.hunger === 'hard' ? [13, 14, 16, 16] : [14, 16, 16, top]; why.push('some') }
    else { ramp = [16, 16, top, top]; why.push('reg') }
    if (p.hunger === 'hard') why.push('hungry');
    if (!loss) why.push('maintain');
    ramp = ramp.map(h => Math.min(h, top));
  }
  why.push('pref_' + (p.pref || 'b'));
  why.push('adaptive');
  const base = 10 * b.kg + 6.25 * b.cm - 5 * age + (p.sex === 'm' ? 5 : p.sex === 'f' ? -161 : -78);
  const tdee = base * act, maint = p.goal === 'maintain';
  const kcal = Math.round(Math.max(maint ? 0 : (p.sex === 'm' ? 1500 : 1200), tdee - (maint ? 0 : 500)) / 10) * 10;
  const perWk = b.bmi >= 30 ? 0.7 : 0.5, toLose = Math.max(0, b.kg - b.gkg);
  const weeks = maint ? 0 : Math.ceil(toLose / perWk);
  const protein = Math.round(1.4 * (b.gkg > 0 ? Math.min(b.kg, b.gkg) : b.kg) / 5) * 5;
  return { ramp, stop, caution, why, kcal, tdee: Math.round(tdee / 10) * 10, weeks, protein, bmi: b.bmi, toLose };
}

/* ---------- adaptive weekly plan ---------- */

// Walks the plan week by week. After each finished week with enough reported fasts:
// fewer than half won -> repeat a step (offset -1); 90%+ won over 6+ fasts -> skip ahead (+1).
// The step is always taken from the safe ramp, so the plan never goes past its ceiling.
export function makePlanner(p, fasts, now = Date.now()) {
  const r = recommend(p);
  const weekOf = t => Math.max(0, Math.floor((t - p.at) / WEEK));
  const W = weekOf(now) + 12, offs = [0];
  let off = 0;
  for (let w = 0; w < W; w++) {
    const a = p.at + w * WEEK, b = a + WEEK;
    if (b <= now) {
      const fs = fasts.filter(f => f.start >= a && f.start < b && (!f.auto || f.status));
      const ok = fs.filter(met).length;
      if (fs.length >= 4 && ok / fs.length < 0.5) off--;
      else if (fs.length >= 6 && ok / fs.length >= 0.9) off++;
      off = Math.max(-(w + 1), Math.min(3, off));
    }
    offs.push(off);
  }
  const idx = w => Math.min(3, Math.max(0, w + (offs[Math.min(w, offs.length - 1)] || 0)));
  return { r, offs, idx, weekOf, hAt: t => r.ramp[idx(weekOf(t))] };
}

// Scheduled fasts whose start falls between `from - 2 days` and `to`.
// Times are built from local calendar dates, so daylight-saving changes keep the same clock times.
export function sched(p, planner, from, to) {
  const out = [], d = new Date(from - 2 * DAY); d.setHours(0, 0, 0, 0);
  while (d.getTime() <= to) {
    const y = d.getFullYear(), m = d.getMonth(), dd = d.getDate();
    const h = planner.hAt(new Date(y, m, dd, 12).getTime()), w = windowFor(p, h);
    const start = new Date(y, m, dd, 0, w.e).getTime();
    const end = new Date(y, m, dd, 0, w.e + h * 60).getTime();
    if (start >= p.at) out.push({ id: String(start), start, end, goalH: h, auto: true });
    d.setDate(d.getDate() + 1);
  }
  return out;
}

/* ---------- stats, ranks, trophies ---------- */

const metDays = fasts => new Set(fasts.filter(met).map(f => dayKey(f.end)));

export function streak(fasts, now = Date.now()) {
  const hit = metDays(fasts), d = new Date(now); d.setHours(12, 0, 0, 0);
  if (!hit.has(dayKey(d))) d.setDate(d.getDate() - 1);
  let n = 0; while (hit.has(dayKey(d))) { n++; d.setDate(d.getDate() - 1) }
  return n;
}

export function bestStreak(fasts) {
  const days = [...metDays(fasts)].map(keyToTime).sort((a, b) => a - b);
  let best = 0, run = 0, prev = null;
  for (const t of days) { run = prev != null && Math.round((t - prev) / DAY) === 1 ? run + 1 : 1; best = Math.max(best, run); prev = t }
  return best;
}

export const RANKS = [0, 3, 10, 25, 50, 100]; // victories needed: Thrall, Karl, Drengr, Huscarl, Jarl, Konungr
export const RANK_NAMES = ['Thrall', 'Karl', 'Drengr', 'Huscarl', 'Jarl', 'Konungr'];
export function rankOf(wins) { let i = 0; RANKS.forEach((n, j) => { if (wins >= n) i = j }); return i }

export const TROPHIES = ['first', 'sixteen', 'eighteen', 'day', 'week', 'month', 'ten', 'fifty', 'kg5', 'kg10', 'goal', 'water', 'honest'];
export function trophies({ fasts, weights, goal, water }) {
  const won = fasts.filter(met), longest = won.reduce((m, f) => Math.max(m, f.end - f.start), 0);
  const ws = [...weights].sort((a, b) => a.id < b.id ? -1 : 1);
  const lost = ws.length > 1 ? ws[0].kg - ws[ws.length - 1].kg : 0;
  const best = bestStreak(fasts);
  const got = {
    first: won.length >= 1, sixteen: longest >= 16 * H * 0.999, eighteen: longest >= 18 * H * 0.999, day: longest >= 24 * H * 0.999,
    week: best >= 7, month: best >= 30, ten: won.length >= 10, fifty: won.length >= 50,
    kg5: lost >= 5, kg10: lost >= 10, goal: !!(goal && ws.length && ws[ws.length - 1].kg <= goal),
    water: Object.values(water || {}).some(n => n >= 8),
    honest: fasts.filter(f => f.status).length >= 10,
  };
  return TROPHIES.filter(k => got[k]);
}

// Average of the weights logged in the 7 days up to each logged day.
export function movingAvg(weights) {
  const ws = [...weights].sort((a, b) => a.id < b.id ? -1 : 1).map(w => ({ ...w, t: keyToTime(w.id) }));
  return ws.map(w => {
    const win = ws.filter(x => x.t <= w.t && x.t > w.t - 7 * DAY);
    return { id: w.id, t: w.t, kg: w.kg, avg: win.reduce((s, x) => s + x.kg, 0) / win.length };
  });
}

/* ---------- phone alerts ---------- */

// Ids are built from the fast's start hour, so the same fast always gets the same id and rescheduling
// never duplicates or steals an alert that is still on screen. The last digit is the kind.
// Android adds a button's hash to the id (yes +119527, no +3521), so the digits 3 and 9 must stay unused.
const KIND = { start: 1, end: 2, goal: 5 };
export const alertId = (start, kind) => (Math.floor(start / H) - 490000) * 10 + KIND[kind];

// Every alert to schedule for the next `days` days, oldest first.
//   start: an automatic fast begins      end: an automatic fast is over, "did you hold?"
//   goal:  a fast started by hand reaches its goal
// `isDone(id)` is true for fasts already reported, broken or deleted.
export function alertPlan({ profile, planner, auto, active, isDone, now, days = 30, wantStart = true, wantEnd = true }) {
  const out = [];
  // ttl: Android removes the alert after this long, just before the next one. Two alerts from one app get
  // folded together, which would hide the Yes / No buttons.
  const add = (kind, at, f, ttl = 0) => { if (at > now) out.push({ id: alertId(f.start, kind), kind, at, ttl, fast: { id: f.id, start: f.start, end: f.end, goalH: f.goalH } }) };
  if (active && wantEnd) add('goal', active.start + active.goalH * H, { id: String(active.start), start: active.start, end: active.start + active.goalH * H, goalH: active.goalH });
  if (auto && profile) {
    for (const f of sched(profile, planner, now, now + days * DAY)) {
      if (isDone(f.id) || (active && f.start < active.start + active.goalH * H)) continue;
      if (wantStart) add('start', f.start, f, f.goalH * H - 60e3);
      if (wantEnd) add('end', f.end, f, Math.max(H, (24 - f.goalH) * H - 60e3));
    }
  }
  return out.sort((a, b) => a.at - b.at);
}

/* ---------- versions ---------- */
// newer('1.10.0', '1.9.2') is true. Anything that is not three numbers is never newer.
export function newer(a, b) {
  const [x, y] = [a, b].map(v => /^\d+\.\d+\.\d+$/.test(v) ? v.split('.').map(Number) : null);
  if (!x || !y) return false;
  const i = x.findIndex((n, j) => n !== y[j]);
  return i >= 0 && x[i] > y[i];
}
