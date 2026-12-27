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

test('Android shared root handles system bars and cutouts before rendering every screen', () => {
  const activity = read('android/app/src/main/java/com/zmail/mobile/MainActivity.java');
  assert.match(activity, /findViewById\(android\.R\.id\.content\)/);
  assert.match(activity, /setOnApplyWindowInsetsListener/);
  assert.match(activity, /setDecorFitsSystemWindows\(false\)/);
  assert.match(activity, /WindowInsets\.Type\.systemBars\(\)\s*\|\s*WindowInsets\.Type\.displayCutout\(\)/);
  assert.match(activity, /Build\.VERSION\.SDK_INT >= 30/);
  assert.match(activity, /getSystemWindowInsetTop\(\)/);
  assert.match(activity, /root\.setPadding\(left, top, right, bottom\)/);
  assert.match(activity, /content\.requestApplyInsets\(\)/);
  assert.doesNotMatch(read('src/App.tsx'), /SafeAreaView/);
});

test('inbox timestamp and read state use explicit text color on the white surface', () => {
  const app = read('src/App.tsx');
  assert.match(app, /<Text style=\{styles\.body\}>\{new Date\(item\.created_at\)/);
  assert.match(app, /body:\s*\{[^}]*color: '#243b53'/);
  assert.match(app, /root:\s*\{[^}]*backgroundColor: '#ffffff'/);
});

test('light navigation bar is only configured on supported Android versions', () => {
  const base = read('android/app/src/main/res/values/styles.xml');
  assert.doesNotMatch(base, /windowLightNavigationBar/);
  assert.match(base, /name="BaseAppTheme"/);
  assert.match(base, /name="android:navigationBarColor">#172b4d</);
  const modern = read('android/app/src/main/res/values-v27/styles.xml');
  assert.match(modern, /name="AppTheme" parent="BaseAppTheme"/);
  assert.match(modern, /name="android:windowLightNavigationBar">true</);
  assert.match(modern, /name="android:navigationBarColor">#ffffff</);
});
