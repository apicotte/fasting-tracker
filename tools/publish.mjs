// Publishes release/Fasting-<version>.apk so the app on the phone can update itself. Run it with: npm run release
// It adds the APK and latest.json to the `releases` branch on GitHub, without touching your files or your current branch.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, existsSync, rmSync } from 'node:fs';
import { newer } from '../www/js/core.js';

// Fingerprint of the signing key (public information). An APK signed with any other key would not install over the app.
const SIGNER = 'd8aec8a3e5ae6c26375cade77e628f8b704b0ca99d136813448e0670e827e054';
const BRANCH = 'releases', INDEX = '.git/releases-index';

const stop = why => { console.error('Not published: ' + why); process.exit(1) };
const env = { ...process.env, GIT_INDEX_FILE: INDEX };
const git = (args, opt = {}) => execFileSync('git', args, { encoding: 'utf8', ...opt }).trim();

const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
const notes = JSON.parse(readFileSync('release-notes.json', 'utf8'))[version];
const file = `Fasting-${version}.apk`, path = 'release/' + file;
if (!notes?.en || !notes?.fr) stop(`write what changed in ${version}, in en and fr, in release-notes.json`);
if (!existsSync(path)) stop(path + ' is missing, run npm run apk');
if (git(['status', '--porcelain'])) stop('commit your changes first, so GitHub has the code of this version');
git(['fetch', '-q', 'origin']);
if (git(['rev-parse', 'HEAD']) !== git(['rev-parse', 'origin/main'])) stop('push main first, so GitHub has the code of this version');

const java = process.env.JAVA_HOME || 'C:/Program Files/Android/Android Studio/jbr';
const sdk = process.env.ANDROID_HOME || process.env.LOCALAPPDATA + '/Android/Sdk';
const signer = execFileSync(java + '/bin/java', ['-jar', sdk + '/build-tools/36.0.0/lib/apksigner.jar', 'verify', '--print-certs', path], { encoding: 'utf8' });
if (!signer.includes(SIGNER)) stop('this APK is not signed with your key');

const parent = git(['ls-remote', 'origin', 'refs/heads/' + BRANCH]).split(/\s/)[0];
if (parent) {
  const now = JSON.parse(git(['show', `${parent}:latest.json`])).version;
  if (!newer(version, now)) stop(`version ${now} is already published, raise "version" in package.json`);
}

const apk = readFileSync(path);
const latest = { version, file, sha256: createHash('sha256').update(apk).digest('hex'), size: apk.length, notes };
const readme = '# Published versions\n\nThe app on the phone reads `latest.json` to find updates. Written by `tools/publish.mjs` on the `main` branch.\n';
rmSync(INDEX, { force: true });
try {
  if (parent) git(['read-tree', parent], { env });
  for (const [name, data] of [[file, apk], ['latest.json', JSON.stringify(latest, null, 2) + '\n'], ['README.md', readme]]) {
    const blob = git(['hash-object', '-w', '--stdin', '--no-filters'], { input: data });
    git(['update-index', '--add', '--cacheinfo', `100644,${blob},${name}`], { env });
  }
  const commit = git(['commit-tree', git(['write-tree'], { env }), ...(parent ? ['-p', parent] : []), '-m', 'Version ' + version]);
  git(['push', '-q', 'origin', `${commit}:refs/heads/${BRANCH}`]);
} finally { rmSync(INDEX, { force: true }) }
console.log(`Published ${version}. The phone sees it within a few minutes.`);
