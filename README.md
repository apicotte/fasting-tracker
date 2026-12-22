# Fasting tracker

A personal intermittent-fasting app, in French and English. Plain HTML, CSS and JavaScript modules:
no framework, no build step. All data stays on the phone (localStorage). Backups move it to a new phone.

Live at https://apicotte.github.io/fasting-tracker/ (GitHub Pages, branch `main`, folder `/`).

## Files

| File | What it does |
|---|---|
| `index.html` | Markup only. Text comes from `data-i18n="key"` attributes |
| `css/style.css` | Viking theme. Colours are CSS variables in `:root` (`--g` blood red, `--g2` bronze) |
| `js/core.js` | Pure logic, no DOM: plan, schedule, adaptation, streaks, ranks, trophies, weight average |
| `js/i18n.js` | Every word of the app in `en` and `fr`, plus `t('key', {vars})` |
| `js/app.js` | Storage, screens, buttons, questionnaire, calendar file, backups |
| `sw.js` | Service worker: caches the app so it opens offline and updates itself |
| `manifest.webmanifest`, `icon-*.png` | Lets Chrome install it with its own name and icon |
| `tests/core.test.js` | Tests for `core.js` (Node's built-in test runner) |

## Update it

1. Edit the files.
2. In `sw.js`, bump `VERSION` (for example `fast-v4`). If you add a file, add it to `SHELL`.
3. `npm test`
4. Commit and push to `main`. GitHub Pages republishes in a minute or two.
5. On the phone, open the app while online. It loads the new version; close and reopen it if it still shows the old one.

Data is not touched by updates. Keep the localStorage key `fastapp.v1` and the record shapes,
or write a conversion, so saved data still loads.

## Tests

```
npm test
```

Needs Node 18 or newer, nothing to install. To check daylight-saving handling in your own zone,
the schedule test uses the machine's time zone (`TZ=America/Toronto npm test` on macOS/Linux).

## Code map

**`js/core.js`**

| Function | What it does |
|---|---|
| `recommend(profile)` | Safety checks, weekly ramp, calories (Mifflin-St Jeor minus 500), protein, BMI, weeks to goal, and the reasons (`why` keys) |
| `windowFor(profile, h)` | Places the eating window from wake/bed time and the meal to skip |
| `makePlanner(profile, fasts)` | Adapts the ramp: a hard week (under half won) repeats a step, an easy week (90%+ won) skips one. Only reported fasts count |
| `sched(profile, planner, from, to)` | Each day's automatic fast. Built from calendar dates, so clock times hold across daylight saving |
| `met`, `streak`, `bestStreak` | A fast is won when it reached its goal and was not reported broken. Automatic fasts count once confirmed |
| `rankOf`, `trophies`, `movingAvg` | Ranks (Thrall to Konungr), trophies, 7-day weight average |

**`js/app.js`**: storage, timer `tick()`, automatic logging `autoLog()`, check-in card, banners (backup due, calendar alerts out of date),
rank and trophies, water, weight chart, plan card, `.ics` export, backup export/import, questionnaire (`drawQ`, `resultHTML`, `finishQuiz`), boot.

## Data shapes

```js
S = { plan: 16, auto: true, unit: 'kg', goal: 82 /* kg */, lang: 'fr' | 'en', active: null | {start, goalH},
      profile: {goal, sex, age, cm | ft+inch, w, gw, act, exp, hunger, wake, bed, pref, health[], at},
      water: {'YYYY-MM-DD': glasses}, firstUse, lastBackup, ics: {sig, until}, rankSeen, seenTro: [], skip: [] }
fasts   = [{ id: String(start), start, end, goalH, auto?, status?: 'ok' | 'broken', hunger?: 1-5, energy?: 1-5 }]   // times in ms
weights = [{ id: 'YYYY-MM-DD', kg }]
```
