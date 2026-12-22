# Fasting (Jeûne)

A personal intermittent-fasting app for Android, in French and English. A questionnaire builds the plan, the plan
decides when each fast starts and ends, and the phone says so: one alert when a fast starts, and "Did you hold?"
with Yes / No buttons the minute it ends.

All data stays on the phone. The app goes online for one thing only: asking this repository whether a newer version exists,
and downloading it. The screens are blocked from the internet. A backup file moves the data to a new phone.

**The rune** joins two old ones on a single stave: ᚾ *Nauthiz*, need and the endurance it forges, and
ᛜ *Ingwaz*, the seed, growth that happens quietly inside.

## How it is built

The screens are plain HTML, CSS and JavaScript modules in `www/`: no framework, no bundler.
[Capacitor](https://capacitorjs.com) packs them inside a normal Android app and gives JavaScript access to the
phone's features (notifications, back button, share sheet).

| Path | What it does |
|---|---|
| `www/index.html` | Markup: tab bar, one section per tab, dialog, questionnaire. Text comes from `data-i18n="key"` |
| `www/css/style.css` | Viking theme. Colours are CSS variables in `:root` |
| `www/js/core.js` | Pure logic, no screen: plan, schedule, which alerts to send, streaks, ranks, trophies, weight average |
| `www/js/i18n.js` | Every word of the app in `en` and `fr`, plus `t('key', {vars})` |
| `www/js/native.js` | The only script that talks to Android |
| `www/js/app.js` | Storage, tabs, buttons, dialogs, questionnaire, backups |
| `android/app/src/main/java/.../UpdaterPlugin.java` | The only code that goes online: finds, downloads, checks and opens an update |
| `android/` | The Android project: icon, splash screen, permissions, app name (`res/values`, `res/values-fr`) |
| `capacitor.config.json` | App id, background colour, notification icon |
| `tools/vendor.mjs` | Copies the fonts and the Capacitor script into `www/vendor/`, and adds `timeoutAfter` to the notification plugin |
| `tools/apk.mjs` | Builds the signed APK |
| `tools/publish.mjs` | Publishes the APK for the Update button |
| `release-notes.json` | What changed in each version, in both languages. Shown in the app next to the Update button |
| `tests/core.test.js` | Tests for `core.js` |

## Set up a computer

Needs [Node](https://nodejs.org) 22 or newer and [Android Studio](https://developer.android.com/studio) (it brings Java and the Android SDK).

```
npm install
```

## Change the app

1. Edit the files in `www/`.
2. `npm test`
3. Raise `version` in `package.json` (for example `1.0.0` to `1.1.0`). Android refuses to go back to an older version.
4. Say what changed, in `en` and `fr`, in `release-notes.json`.
5. Commit and push to `main`.
6. `npm run release` tests, builds and publishes. On the phone, tap **Update**. The data stays.

`npm run apk` only builds `release/Fasting-<version>.apk`, to install by hand.

To look at the screens on a computer, serve `www/` with any static server after `npm run sync`. Notifications only work on Android.

To open the project in Android Studio: `npx cap open android`.

Do not change the app id `io.github.apicotte.fasting`, the localStorage key `fastapp.v1`, or the shapes below without a conversion:
the phone would lose sight of its saved data.

## Signing key

Android only updates an app when the new APK is signed with the same key. The key is **not** in this repository. By default it lives next to it.
If it is anywhere else, write the folder's full path in a file named `signing.path` (ignored by git):

```
fasting-signing/
  fasting.keystore
  key.properties     storeFile, storePassword, keyAlias, keyPassword
```

Keep a copy somewhere safe and never commit it. Without it, the only way forward is: export a backup, uninstall, install, import.
`npm run apk` stops when it cannot find the key.

## Updates

`npm run release` adds the APK and `latest.json` to the `releases` branch, which holds only published versions.
The app reads `latest.json` once a day (or when asked) and offers the version if it is newer. It downloads the APK, checks its
SHA-256, app id and version, then opens Android's own install screen. Android refuses any APK not signed with the same key.

GitHub caches files for up to 5 minutes, so a new version can take that long to show up. Google Play Protect may offer to
scan each new version, because it has never seen it: choose *Scan app*, then *Install*.

The address is written in `UpdaterPlugin.java`. If this repository is renamed, made private or deleted, updates stop
and the next APK has to be installed by hand. The app itself keeps working.

## Notifications

`alertPlan()` in `core.js` lists the alerts for the next 30 days. `setAlerts()` in `native.js` hands them to Android each time
the app opens or something changes. Android then fires them by itself, with the app closed or after a restart.
If the app is not opened for 30 days, they run out.

Each alert removes itself just before the next one (`ttl`). Two alerts from one app get folded together, which hides the Yes / No buttons.

## Code map

**`www/js/core.js`**

| Function | What it does |
|---|---|
| `recommend(profile)` | Safety checks, weekly ramp, calories (Mifflin-St Jeor minus 500), protein, BMI, weeks to goal, and the reasons (`why` keys) |
| `windowFor(profile, h)` | Places the eating window from wake/bed time and the meal to skip |
| `makePlanner(profile, fasts)` | Adapts the ramp: a hard week (under half won) repeats a step, an easy week (90%+ won) skips one. Only reported fasts count |
| `sched(profile, planner, from, to)` | Each day's automatic fast. Built from calendar dates, so clock times hold across daylight saving |
| `alertPlan({...})` | The start, end and goal alerts to schedule |
| `met`, `streak`, `bestStreak` | A fast is won when it reached its goal and was not reported broken. Automatic fasts count once confirmed |
| `rankOf`, `trophies`, `movingAvg` | Ranks (Thrall to Konungr), trophies, 7-day weight average |

## Data shapes

```js
S = { plan: 16, auto: true, unit: 'kg', goal: 82 /* kg */, lang: 'fr' | 'en', active: null | {start, goalH},
      nStart: true, nEnd: true /* notification switches */, nUpd: true /* daily update check */,
      profile: {goal, sex, age, cm | ft+inch, w, gw, act, exp, hunger, wake, bed, pref, health[], at},
      water: {'YYYY-MM-DD': glasses}, firstUse, lastBackup, rankSeen, seenTro: [], skip: [] }
fasts   = [{ id: String(start), start, end, goalH, auto?, status?: 'ok' | 'broken', hunger?: 1-5, energy?: 1-5 }]   // times in ms
weights = [{ id: 'YYYY-MM-DD', kg }]
```

This is an estimate-based personal tool, not medical advice.
