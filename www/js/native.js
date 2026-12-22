// The bridge to Android: notifications, back button, sharing files.
// In a plain browser (used to test the screens on a computer) `native` is false and nothing here runs.
export const native = !!window.Capacitor?.isNativePlatform?.();

const P = {};
if (native) {
  const { registerPlugin } = await import('../vendor/capacitor-core.js');
  for (const n of ['LocalNotifications', 'App', 'Filesystem', 'Share', 'Updater']) P[n] = registerPlugin(n);
}
const CHANNEL = 'fasts', TEST_ID = 4;

/* ---------- notifications ---------- */

// 'granted', 'denied' or 'prompt' ('none' in a browser).
export async function notifStatus() {
  if (!native) return 'none';
  const s = (await P.LocalNotifications.checkPermissions()).display;
  return s === 'granted' || s === 'denied' ? s : 'prompt';
}
export async function askNotif() {
  if (!native) return 'none';
  return (await P.LocalNotifications.requestPermissions()).display === 'granted' ? 'granted' : 'denied';
}

// Channel and Yes/No buttons. Called again when the language changes.
async function setup(words) {
  await P.LocalNotifications.createChannel({ id: CHANNEL, name: words.channel, description: words.channelD, importance: 4, visibility: 1, vibration: true });
  await P.LocalNotifications.registerActionTypes({ types: [{ id: 'report', actions: [{ id: 'yes', title: words.yes }, { id: 'no', title: words.no }] }] });
}
const card = (id, at, title, body, extra, buttons, ttl = 0) => ({
  id, title, body, largeBody: body, channelId: CHANNEL, extra, ...(buttons ? { actionTypeId: 'report' } : {}), timeoutAfter: ttl, schedule: { at: new Date(at), allowWhileIdle: true }, // timeoutAfter: added by tools/vendor.mjs
});

// Replaces everything that is scheduled with `list` ([{id, at, kind, title, body, fast}]).
let last = '', queue = Promise.resolve();
export function setAlerts(list, words) {
  if (!native) return Promise.resolve();
  const sig = JSON.stringify([list, words]); if (sig === last) return queue;
  last = sig;
  queue = queue.then(async () => {
    if (await notifStatus() !== 'granted') { last = ''; return }
    await setup(words);
    await P.LocalNotifications.cancelAll();
    if (list.length) await P.LocalNotifications.schedule({ notifications: list.map(a => card(a.id, a.at, a.title, a.body, { kind: a.kind, fast: a.fast }, a.kind === 'end', a.ttl)) });
  }).catch(e => { last = ''; console.error('alerts', e) });
  return queue;
}
export async function testAlert(words) {
  await setup(words);
  await P.LocalNotifications.schedule({ notifications: [card(TEST_ID, Date.now() + 5000, words.testT, words.testB, { kind: 'test' }, true, 10 * 60e3)] });
}
// Takes the "did you hold?" card off the screen once the fast was reported inside the app.
export const clearAlerts = ids => native && P.LocalNotifications.removeDeliveredNotificationsById({ ids }).catch(() => { });

// cb({action: 'tap' | 'yes' | 'no', kind, fast}). Also fires for the tap that opened the app.
export const onAlert = cb => native && P.LocalNotifications.addListener('localNotificationActionPerformed', e =>
  cb({ action: e.actionId, ...(e.notification?.extra || {}) }));

/* ---------- back button and files ---------- */

export const onBack = cb => native && P.App.addListener('backButton', cb);
export const leave = () => native && P.App.minimizeApp();
export const version = async () => native ? (await P.App.getInfo()).version : 'test';

// Opens Android's share sheet (Drive, My Files, email...). Resolves to false if the person backs out.
export async function shareFile(name, data) {
  if (!native) {
    const u = URL.createObjectURL(new Blob([data], { type: 'application/json' })), a = document.createElement('a');
    a.href = u; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 4000); return true;
  }
  const { uri } = await P.Filesystem.writeFile({ path: name, data, directory: 'CACHE', encoding: 'utf8' });
  try { await P.Share.share({ title: name, files: [uri] }); return true } catch (e) { if (/cancel/i.test(e?.message || '')) return false; throw e }
}

/* ---------- updates (android/.../UpdaterPlugin.java) ---------- */

export const latestVersion = () => P.Updater.check(); // {version, file, sha256, notes: {en, fr}}
export const canInstall = async () => (await P.Updater.canInstall()).ok;
export const installUpdate = u => P.Updater.install({ file: u.file, sha256: u.sha256 });
export const onProgress = cb => native && P.Updater.addListener('progress', e => cb(e.percent));
