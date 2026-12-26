import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { URL } from 'node:url';

const root = new URL('../../', import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), 'utf8');
function sources(path: string): string[] {
  return readdirSync(new URL(path, root), { withFileTypes: true }).flatMap(entry =>
    entry.isDirectory() ? sources(`${path}/${entry.name}`) : [read(`${path}/${entry.name}`)]);
}

test('native screens use the tested controller and no web or network runtime', () => {
  const app = read('src/App.tsx');
  assert.match(app, /createAuthController/); assert.match(app, /createSessionStorage/);
  assert.match(app, /useSyncExternalStore/); assert.match(app, /BackHandler/);
  assert.match(app, /AppState/); assert.match(app, /TextInput/); assert.match(app, /FlatList/);
  assert.match(read('index.js'), /AppRegistry.registerComponent/);
  for (const source of sources('src')) {
    assert.doesNotMatch(source, /WebView|https?:\/\/|\bfetch\s*\(|XMLHttpRequest|server-only|from ['"].*web\//);
  }
  assert.deepEqual(Object.keys(JSON.parse(read('package.json')).dependencies).sort(), ['@babel/runtime', 'react', 'react-native']);
});

test('Android release has no permissions or backup and stores one private committed session', () => {
  const manifest = read('android/app/src/main/AndroidManifest.xml');
  assert.doesNotMatch(manifest, /uses-permission/);
  assert.match(manifest, /allowBackup="false"/);
  assert.match(manifest, /usesCleartextTraffic="false"/);
  const storage = read('android/app/src/main/java/com/zmail/mobile/DemoSessionModule.java');
  assert.match(storage, /MODE_PRIVATE/); assert.match(storage, /\.commit\(\)/);
  assert.doesNotMatch(storage, /\.apply\(\)/);
  assert.match(storage, /newSingleThreadExecutor/);
  assert.match(read('android/app/src/main/java/com/zmail/mobile/MainApplication.java'), /new DemoSessionPackage/);
});
