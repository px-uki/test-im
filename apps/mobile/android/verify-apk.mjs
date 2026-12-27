import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Inspect the built artifact, not just its source configuration. No device needed.
const apk = fileURLToPath(new URL('./app/build/outputs/apk/release/app-release.apk', import.meta.url));
assert.ok(process.env.ANDROID_HOME, 'ANDROID_HOME must point to the prepared SDK');
const tools = join(process.env.ANDROID_HOME, 'build-tools', '35.0.0');
function run(tool, args) {
  const result = spawnSync(join(tools, tool), args, { encoding: 'utf8' });
  if (result.error) throw result.error;
  assert.equal(result.status, 0, `${tool} failed: ${result.stderr}\n${result.stdout}`);
  return result.stdout;
}

const signature = run('apksigner', ['verify', '--verbose', '--print-certs', apk]);
assert.match(signature, /Verified using v2 scheme.*: true/);
assert.match(signature, /Signer #1 certificate DN:.*CN=Android Debug/);
const badging = run('aapt', ['dump', 'badging', apk]);
assert.match(badging, /package: name='com\.zmail\.mobile' versionCode='1' versionName='0\.1\.0'/);
assert.match(badging, /sdkVersion:'24'/);
assert.match(badging, /targetSdkVersion:'35'/);
assert.match(badging, /launchable-activity: name='com\.zmail\.mobile\.MainActivity'/);
assert.match(badging, /native-code: 'arm64-v8a' 'x86_64'/);
assert.doesNotMatch(badging, /application-debuggable/);
assert.doesNotMatch(badging, /uses-permission:.*android\.permission\.(INTERNET|ACCESS_NETWORK_STATE)/);
const manifest = run('aapt', ['dump', 'xmltree', apk, 'AndroidManifest.xml']);
assert.match(manifest, /android:allowBackup[^\n]*\(type 0x12\)0x0/);
assert.match(manifest, /android:usesCleartextTraffic[^\n]*\(type 0x12\)0x0/);
const entries = new Set(run('aapt', ['list', apk]).trim().split(/\r?\n/));
assert.ok(entries.has('assets/index.android.bundle'), 'release must embed the JS/Hermes bundle');
assert.ok(entries.has('classes.dex'), 'release must embed Android code');
for (const abi of ['arm64-v8a', 'x86_64']) {
  for (const library of ['libhermes.so', 'libreactnative.so']) {
    assert.ok(entries.has(`lib/${abi}/${library}`), `missing ${abi}/${library}`);
  }
}
run('zipalign', ['-c', '-P', '16', '4', apk]);
console.log('PASS: test signature (v2), release mode, package/SDK/ABIs, embedded runtime, offline manifest, ZIP alignment');
console.log(`APK: ${apk}`);
console.log(`Bytes: ${statSync(apk).size}`);
console.log(`SHA-256: ${createHash('sha256').update(readFileSync(apk)).digest('hex')}`);
console.log(signature.split(/\r?\n/).filter(line => /certificate SHA-256 digest/.test(line)).join('\n'));
