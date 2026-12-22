// Copies what the app needs from node_modules into www/vendor, so the APK holds everything and works offline.
// It also adds one option to the notification plugin (see below).
import { mkdirSync, copyFileSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
const out = 'www/vendor';
rmSync(out, { recursive: true, force: true });
mkdirSync(out + '/fonts', { recursive: true });
copyFileSync('node_modules/@capacitor/core/dist/index.js', out + '/capacitor-core.js');
const fonts = {
  cinzel: ['cinzel-latin-700-normal'],
  'alegreya-sans': ['alegreya-sans-latin-400-normal', 'alegreya-sans-latin-700-normal'],
  'noto-sans-runic': ['noto-sans-runic-runic-400-normal'],
};
for (const [pkg, files] of Object.entries(fonts)) {
  for (const f of files) copyFileSync(`node_modules/@fontsource/${pkg}/files/${f}.woff2`, `${out}/fonts/${f}.woff2`);
  copyFileSync(`node_modules/@fontsource/${pkg}/LICENSE`, `${out}/fonts/${pkg}-LICENSE.txt`);
}

// The notification plugin has no way to make an alert disappear by itself. Android does: add it as `timeoutAfter` (ms).
const kt = 'node_modules/@capacitor/local-notifications/android/src/main/kotlin/com/capacitorjs/plugins/localnotifications/LocalNotificationManager.kt';
const src = readFileSync(kt, 'utf8'), at = '.setGroupSummary(localNotification.groupSummary)';
if (!src.includes('timeoutAfter')) {
  if (src.split(at).length !== 2) throw new Error('The notification plugin changed: update the timeoutAfter patch in tools/vendor.mjs');
  writeFileSync(kt, src.replace(at, at + '\n            .setTimeoutAfter(JSONObject(localNotification.source ?: "{}").optLong("timeoutAfter", 0L))'));
}
console.log('www/vendor ready');
