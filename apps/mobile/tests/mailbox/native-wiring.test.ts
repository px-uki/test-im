import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { URL } from 'node:url';

// These are wiring guards, not substitutes for Android layout/device checks.
const app = readFileSync(new URL('../../src/App.tsx', import.meta.url), 'utf8');
test('native page and system back use the tested controller and remove the listener', () => {
  assert.match(app, /createMailboxController\(controller\)/);
  assert.match(app, /useSyncExternalStore\(mailbox.subscribe, mailbox.getSnapshot\)/);
  assert.match(app, /function close\(\)[\s\S]*?return mailbox.back\(\)/);
  assert.match(app, /addEventListener\('hardwareBackPress', close\)/);
  assert.match(app, /title="返回收件箱" onPress=\{close\}/);
  assert.match(app, /listener.remove\(\); mailbox.dispose\(\)/);
});
test('the mounted list retains its native offset and hides touch/accessibility behind details', () => {
  assert.match(app, /pointerEvents=\{detailOpen \? 'none' : 'auto'\}/);
  assert.match(app, /importantForAccessibility=\{detailOpen \? 'no-hide-descendants' : 'auto'\}/);
  assert.match(app, /scrollToOffset\(\{ offset: state.position.offset, animated: false \}\)/);
  assert.match(app, /mailbox.recordPosition\(firstVisible.current \?\? item.id, offset.current\)/);
  assert.match(app, /onViewableItemsChanged=\{viewability\}/);
  assert.match(app, /\{item.preview \|\| '（无正文）'\}/);
  assert.match(app, /accessibilityState=\{\{ selected: state.filter === filter \}\}/);
});
