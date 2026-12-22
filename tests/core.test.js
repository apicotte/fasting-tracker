// Run with: npm test   (or: node --test tests/)
import test from 'node:test';
import assert from 'node:assert/strict';
import { H, DAY, WEEK, windowFor, recommend, makePlanner, sched, met, streak, bestStreak, rankOf, trophies, movingAvg, alertPlan, alertId, newer } from '../www/js/core.js';

const base = { unit: 'kg', age: 38, cm: 178, w: 95, gw: 82, sex: 'm', act: '1.2', goal: 'lose', exp: 'new', hunger: 'ok', pref: 'b', wake: '07:00', bed: '23:00', health: ['none'] };

test('beginner ramps up slowly to 16:8', () => {
  assert.deepEqual(recommend(base).ramp, [13, 14, 16, 16]);
  assert.deepEqual(recommend({ ...base, hunger: 'hard' }).ramp, [12, 13, 14, 16]);
});

test('regular faster with weight to lose reaches 18:6', () => {
  assert.deepEqual(recommend({ ...base, exp: 'reg' }).ramp, [16, 16, 18, 18]);
  assert.deepEqual(recommend({ ...base, exp: 'reg', act: '1.725' }).ramp, [16, 16, 16, 16]);
});

test('safety answers cap the plan', () => {
  assert.deepEqual(recommend({ ...base, health: ['preg'] }).ramp, [12, 12, 12, 12]);
  assert.deepEqual(recommend({ ...base, age: 16 }).ramp, [12, 12, 12, 12]);
  assert.deepEqual(recommend({ ...base, health: ['diab'] }).ramp, [12, 13, 13, 13]);
  assert.ok(recommend({ ...base, w: 50, gw: 45 }).stop, 'underweight BMI stops long fasts');
});

test('calories use Mifflin-St Jeor minus 500', () => {
  const r = recommend(base); // 10*95 + 6.25*178 - 5*38 + 5 = 1877.5, x1.2 = 2253
  assert.equal(r.tdee, 2250);
  assert.equal(r.kcal, 1750);
});

test('eating window placement', () => {
  assert.deepEqual(windowFor(base, 16), { s: 720, e: 1200 });              // 12:00 - 20:00
  assert.deepEqual(windowFor({ ...base, pref: 'd' }, 16), { s: 480, e: 960 }); // 8:00 - 16:00
});

// Build fasts for one week starting at `from`: n fasts, `won` of them met.
const weekOf = (from, n, won, goalH = 13) => Array.from({ length: n }, (_, i) => {
  const start = from + i * DAY + 20 * H;
  return { id: String(start), start, end: start + (i < won ? goalH : 2) * H, goalH, status: i < won ? 'ok' : 'broken', auto: true };
});

test('plan repeats a step after a hard week', () => {
  const at = new Date(2027, 0, 4).getTime(), p = { ...base, at };
  const pl = makePlanner(p, weekOf(at, 6, 2), at + WEEK + DAY);
  assert.equal(pl.hAt(at + WEEK + DAY), 13, 'week 2 stays at 13:11 instead of 14:10');
});

test('plan skips ahead after an easy week', () => {
  const at = new Date(2027, 0, 4).getTime(), p = { ...base, at };
  const pl = makePlanner(p, weekOf(at, 7, 7), at + WEEK + DAY);
  assert.equal(pl.hAt(at + WEEK + DAY), 16, 'week 2 jumps to 16:8');
});

test('unreported automatic fasts do not move the plan', () => {
  const at = new Date(2027, 0, 4).getTime(), p = { ...base, at };
  const fs = weekOf(at, 7, 0).map(f => ({ ...f, status: undefined }));
  assert.equal(makePlanner(p, fs, at + WEEK + DAY).hAt(at + WEEK + DAY), 14);
});

test('schedule keeps clock times across daylight saving', () => {
  // Uses the machine's time zone. In a zone with DST in March, the fast still starts at 20:00.
  const at = new Date(2027, 2, 1).getTime(), p = { ...base, at, exp: 'reg' };
  const pl = makePlanner(p, [], at);
  for (const f of sched(p, pl, new Date(2027, 2, 10).getTime(), new Date(2027, 2, 20).getTime())) {
    const s = new Date(f.start), e = new Date(f.end);
    assert.equal(s.getHours() + ':' + s.getMinutes(), '20:0');
    assert.equal(e.getHours(), (20 + f.goalH) % 24, 'ends goalH hours later on the clock');
  }
});

test('streaks, ranks and trophies', () => {
  const now = new Date(2027, 0, 10, 15).getTime();
  const fs = Array.from({ length: 7 }, (_, i) => { const start = now - (i + 1) * DAY + 5 * H; return { start, end: start + 16 * H, goalH: 16 } });
  assert.equal(streak(fs, now), 7);
  assert.equal(bestStreak(fs), 7);
  assert.equal(rankOf(0), 0); assert.equal(rankOf(3), 1); assert.equal(rankOf(100), 5);
  const got = trophies({ fasts: fs, weights: [{ id: '2027-01-01', kg: 95 }, { id: '2027-01-09', kg: 89 }], goal: 82, water: { '2027-01-09': 8 } });
  for (const k of ['first', 'sixteen', 'week', 'kg5', 'water']) assert.ok(got.includes(k), k);
  assert.ok(!got.includes('goal'));
  assert.ok(!met({ start: 0, end: 16 * H, goalH: 16, status: 'broken' }));
});

test('7-day moving average', () => {
  const ma = movingAvg([{ id: '2027-01-01', kg: 90 }, { id: '2027-01-03', kg: 88 }, { id: '2027-01-10', kg: 86 }]);
  assert.equal(ma[1].avg, 89);
  assert.equal(ma[2].avg, 86, 'Jan 1 and 3 fall outside the 7 days before Jan 10');
});

test('automatic fasts count only once confirmed', () => {
  const f = { start: 0, end: 16 * H, goalH: 16, auto: true };
  assert.ok(!met(f));
  assert.ok(met({ ...f, status: 'ok' }));
});

const alerts = (over = {}) => {
  const now = new Date(2027, 0, 5, 12).getTime(), p = { ...base, at: new Date(2027, 0, 4, 9).getTime() };
  return { now, list: alertPlan({ profile: p, planner: makePlanner(p, [], now), auto: true, active: null, isDone: () => false, now, days: 30, ...over }) };
};

test('alerts: one at the start and one at the end of every automatic fast', () => {
  const { now, list } = alerts();
  assert.deepEqual(list.slice(0, 2).map(a => a.kind), ['start', 'end']);
  assert.equal(list[0].at, new Date(2027, 0, 5, 20).getTime(), 'fast starts at 20:00 tonight');
  assert.equal(list[1].at, new Date(2027, 0, 6, 9).getTime(), 'and 13 hours later it asks if you held');
  assert.equal(list[1].fast.id, list[0].fast.id);
  list.slice(0, 20).forEach((a, i) => assert.ok(a.at + a.ttl < list[i + 1].at, 'each alert is gone before the next one, so only one shows at a time'));
  assert.ok(list.length >= 58 && list.every(a => a.at > now));
});

test('alerts: during a fast, the end question is still scheduled; a reported fast asks nothing', () => {
  const now = new Date(2027, 0, 5, 23).getTime();
  assert.equal(alerts({ now }).list[0].kind, 'end');
  const running = String(new Date(2027, 0, 5, 20).getTime());
  assert.equal(alerts({ now, isDone: id => id === running }).list[0].kind, 'start');
});

test('alerts: fasts started by hand get a goal alert, and switches turn each kind off', () => {
  const start = new Date(2027, 0, 5, 10).getTime();
  const { list } = alerts({ auto: false, active: { start, goalH: 16 } });
  assert.deepEqual(list.map(a => [a.kind, a.at]), [['goal', start + 16 * H]]);
  assert.ok(alerts({ wantStart: false }).list.every(a => a.kind === 'end'));
  assert.equal(alerts({ wantStart: false, wantEnd: false }).list.length, 0);
});

test('alert ids are unique 32-bit numbers that never clash with the Yes/No button codes', () => {
  const { list } = alerts({ days: 400 }), ids = list.map(a => a.id), codes = ids.flatMap(i => [i + 119527, i + 3521]);
  assert.equal(new Set([...ids, ...codes]).size, ids.length * 3);
  assert.ok(ids.every(i => Number.isInteger(i) && i > 0 && i < 2 ** 31));
  // The codes above are Java's String.hashCode() of the button ids.
  const hash = s => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 0);
  assert.equal(hash('yes'), 119527); assert.equal(hash('no'), 3521);
});

test('versions compare as numbers, and nonsense is never an update', () => {
  assert.ok(newer('1.1.0', '1.0.9')); assert.ok(newer('1.10.0', '1.9.9')); assert.ok(newer('2.0.0', '1.99.99'));
  for (const [a, b] of [['1.1.0', '1.1.0'], ['1.0.9', '1.1.0'], ['1.9.0', '1.10.0'], ['x', '1.0.0'], ['1.2', '1.0.0'], [undefined, '1.0.0'], ['1.1.0', 'test'], ['1.1.0', '']]) assert.equal(newer(a, b), false);
});
