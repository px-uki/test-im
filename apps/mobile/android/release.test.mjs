import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');

test('standalone release uses a test signature without enabling developer support', () => {
  const gradle = read('./app/build.gradle');
  assert.match(gradle, /release\s*\{[^}]*signingConfig signingConfigs\.debug/);
  assert.match(gradle, /release\s*\{[^}]*debuggable false/);
  assert.match(gradle, /abiFilters 'arm64-v8a', 'x86_64'/);
  assert.doesNotMatch(gradle, /debuggableVariants\s*=/);
  assert.match(read('./app/src/main/java/com/zmail/mobile/MainApplication.java'),
    /getUseDeveloperSupport\(\) \{ return BuildConfig.DEBUG; \}/);
});

test('default mobile checks include both existing suites and packaging guards', () => {
  const { scripts } = JSON.parse(read('../package.json'));
  assert.match(scripts.test, /tests\/auth\/\*\.test\.ts/);
  assert.match(scripts.test, /tests\/mailbox\/\*\.test\.ts/);
  assert.match(scripts.test, /android\/release\.test\.mjs/);
});
