# Fasting tracker

A personal intermittent-fasting app. Plain HTML, CSS and JavaScript: no framework, no build step.
All data stays on the phone (localStorage). Backups move it to a new phone.

## Files

| File | What it does |
|---|---|
| `index.html` | The whole app: styles, markup and script |
| `manifest.webmanifest` | Lets Chrome install it with its own name and icon |
| `sw.js` | Service worker: caches the app so it opens offline |
| `icon-192.png`, `icon-512.png`, `icon-maskable.png` | App icons |

## Put it online (one time)

It has to be served over HTTPS so it can be installed. The easiest way:

1. On your computer, go to https://app.netlify.com/drop and sign up (free).
2. Drag the whole `fasting-app` folder onto the page.
3. Netlify gives you a link like `https://something.netlify.app`. Rename it in Site settings if you like.
4. Open that link in Chrome on your phone, tap ⋮, then **Install app** (or **Add to home screen**).

GitHub Pages works too: push the folder to a repo and turn on Pages in the repo settings.

## Update it

1. Edit the files.
2. In `sw.js`, bump `VERSION` (for example `fast-v2`) so phones fetch the new version.
3. Drag the folder onto Netlify again (Deploys → drag and drop).
4. Close and reopen the app on your phone, twice if needed.

Data is not touched by updates. Keep the localStorage key `fastapp.v1` and the record shapes,
or write a conversion, so saved data still loads.

## Code map (`index.html`)

| Section | What's in it |
|---|---|
| `<style>` | Mainframe theme. Colours are CSS variables in `:root` (`--g` is the main green) |
| `<header>` / `<main>` | Timer ring, plan card, stats, body stages, 7-day chart, weight, backup |
| `#quiz` | Full-screen questionnaire overlay |
| `storage` | `S` (settings, profile, manual fast), `fasts[]`, `weights[]`; saved to localStorage. The `db` branch only runs in the claude.ai version |
| `helpers` | Time formatting, kg/lb conversion, toast |
| `render` | `PLANS`, `STAGES`, the ring, stats, streak, week chart, weight chart (SVG) |
| `automatic schedule` | `sched()` builds each day's fast from the profile; `autoCur()` / `autoNext()`; `autoLog()` saves finished fasts on its own |
| `actions` | Start/end buttons, edit start time, plan picker, delete, weight form |
| `personal plan` | `recommend()`: safety checks, weekly ramp, calories (Mifflin-St Jeor), protein, goal date; `windowFor()` places the eating window |
| `phone alerts` | `.ics` file with alarms (8 weeks), Google Calendar links, `saveFile()`, backup export/import |
| `questionnaire` | `Q[]` (the questions), `drawQ()`, `resultHTML()`, `finishQuiz()` |
| `boot` | Loads data, registers the service worker, opens the quiz the first time |

## Data shapes

```js
S = { plan: 16, auto: true, unit: 'kg', goal: 82 /* kg */, active: null | {start, goalH},
      profile: {goal, sex, age, cm | ft+inch, w, gw, act, exp, hunger, wake, bed, pref, health[], at} }
fasts   = [{ id: String(start), start, end, goalH, auto? }]   // times in ms
weights = [{ id: 'YYYY-MM-DD', kg }]
```
