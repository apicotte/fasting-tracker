// Builds the signed APK into release/. Uses the Java that ships with Android Studio.
import { execFileSync } from 'node:child_process';
import { mkdirSync, copyFileSync, readFileSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
const env = { ...process.env };
env.JAVA_HOME ||= 'C:/Program Files/Android/Android Studio/jbr';
env.ANDROID_HOME ||= process.env.LOCALAPPDATA + '/Android/Sdk';
// Java opens its internal sockets in the temp folder, and Windows refuses that in some of them. Use a plain one.
const tmp = homedir().replaceAll('\\', '/') + '/.gradle/tmp';
mkdirSync(tmp, { recursive: true });
env.JAVA_TOOL_OPTIONS ||= '-Djdk.net.unixdomain.tmpdir=' + tmp;
// signing.path (never committed) says where the key folder is on this computer.
const keys = existsSync('signing.path') ? readFileSync('signing.path', 'utf8').trim() : '../fasting-signing';
if (!existsSync(keys + '/key.properties')) {
  console.error(`Not built: no signing key in ${keys}. If the folder moved, write its new place in signing.path. An APK signed with another key cannot update the app.`);
  process.exit(1);
}
execFileSync(process.platform === 'win32' ? '.\\gradlew.bat' : './gradlew', ['assembleRelease', '--console=plain', '-q'], { cwd: 'android', env, stdio: 'inherit', shell: process.platform === 'win32' });
mkdirSync('release', { recursive: true });
const out = `release/Fasting-${version}.apk`;
copyFileSync('android/app/build/outputs/apk/release/app-release.apk', out);
console.log('Built ' + out);
