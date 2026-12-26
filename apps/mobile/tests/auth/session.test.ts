import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createAuthController, SESSION_LIFETIME_MS } from '../../src/auth/controller.ts';
import { createSessionStorage } from '../../src/auth/storage.ts';
import { demoMailbox } from '../../src/demo/mailbox.ts';

const credentials = ['admin@example.com', 'admin123'] as const;
const startTime = Date.parse('2026-12-26T12:00:00Z');
function setup(initial: string | null = null) {
  let value = initial;
  let now = startTime;
  let fail: 'read' | 'write' | 'clear' | undefined;
  const calls: string[] = [];
  const bridge = {
    async read() { calls.push('read'); if (fail === 'read') throw Error(); return value; },
    async write(next: string) { calls.push('write'); if (fail === 'write') throw Error(); value = next; },
    async clear() { calls.push('clear'); if (fail === 'clear') throw Error(); value = null; },
  };
  const storage = createSessionStorage(bridge);
  const create = () => createAuthController(storage, () => now, demoMailbox);
  return { create, bridge, calls, value: () => value, fail: (next?: typeof fail) => { fail = next; }, advance: (ms: number) => { now += ms; } };
}

test('startup and signed-out states cannot read mail or open details', async () => {
  const auth = setup().create();
  assert.equal(auth.getSnapshot().phase, 'restoring');
  await assert.rejects(auth.listInbox(), /unauthorized/);
  await auth.restore();
  await assert.rejects(auth.getMessage(6), /unauthorized/);
  assert.equal(auth.getSnapshot().phase, 'signedOut');
});

test('wrong and empty credentials end submission and a valid retry works', async () => {
  const env = setup(); const auth = env.create(); await auth.restore();
  for (const [email, password] of [['', ''], [credentials[0], 'wrong'], ['other@example.com', credentials[1]]]) {
    await auth.login(email!, password!);
    assert.equal(auth.getSnapshot().phase, 'signedOut');
    assert.equal(auth.getSnapshot().error, 'credentials');
    assert.equal(env.value(), null);
  }
  await auth.login(...credentials);
  assert.equal(auth.getSnapshot().phase, 'signedIn');
  assert.equal((await auth.listInbox()).items.length, 6);
  assert.equal((await auth.getMessage(6)).subject, 'Re: The autumn release');
  assert.ok(!env.value()!.includes(credentials[1]));
});

test('successful persistence restores a fresh controller, logout survives another restart', async () => {
  const env = setup(); const first = env.create(); await first.restore(); await first.login(...credentials);
  const restarted = env.create(); await restarted.restore();
  assert.equal(restarted.getSnapshot().phase, 'signedIn');
  await restarted.getMessage(6); await restarted.logout();
  await assert.rejects(restarted.getMessage(6), /unauthorized/);
  const afterLogout = env.create(); await afterLogout.restore();
  assert.equal(afterLogout.getSnapshot().phase, 'signedOut');
  await afterLogout.login(...credentials);
  assert.equal((await afterLogout.getMessage(6)).id, 6);
});

test('save failure never opens mail and can be retried', async () => {
  const env = setup(); const auth = env.create(); await auth.restore(); env.fail('write');
  await auth.login(...credentials);
  assert.equal(auth.getSnapshot().error, 'save');
  await assert.rejects(auth.listInbox(), /unauthorized/);
  env.fail(); await auth.login(...credentials);
  assert.equal(auth.getSnapshot().phase, 'signedIn');
});

test('read failure blocks access and supports restoring again', async () => {
  const env = setup(); const auth = env.create(); env.fail('read'); await auth.restore();
  assert.equal(auth.getSnapshot().phase, 'blocked');
  assert.equal(auth.getSnapshot().error, 'restore');
  await assert.rejects(auth.listInbox(), /unauthorized/);
  env.fail(); await auth.restore(); assert.equal(auth.getSnapshot().phase, 'signedOut');
});

test('logout failure hides mail until clear succeeds; duplicate logout is harmless', async () => {
  const env = setup(); const auth = env.create(); await auth.restore(); await auth.login(...credentials);
  env.fail('clear'); await auth.logout();
  assert.equal(auth.getSnapshot().phase, 'blocked');
  assert.equal(auth.getSnapshot().error, 'logout');
  await assert.rejects(auth.listInbox(), /unauthorized/);
  env.fail(); await Promise.all([auth.logout(), auth.logout()]);
  assert.equal(auth.getSnapshot().phase, 'signedOut'); assert.equal(env.value(), null);
});

test('invalid, foreign, future, expired and wrong-version sessions are cleared', async () => {
  const valid = { schemaVersion: 1, userId: 'demo-admin', issuedAtMs: startTime, expiresAtMs: startTime + SESSION_LIFETIME_MS };
  for (const raw of ['broken', 'null', '{}', JSON.stringify({...valid, schemaVersion: 2}), JSON.stringify({...valid, userId: 'real-user'}), JSON.stringify({...valid, issuedAtMs: startTime + 1}), JSON.stringify({...valid, expiresAtMs: startTime}), JSON.stringify({...valid, expiresAtMs: startTime + SESSION_LIFETIME_MS + 1})]) {
    const env = setup(raw); const auth = env.create(); await auth.restore();
    assert.equal(auth.getSnapshot().phase, 'signedOut', raw); assert.equal(env.value(), null);
  }
});

test('failure clearing a damaged record blocks rather than accepting another login', async () => {
  const env = setup('broken'); env.fail('clear'); const auth = env.create(); await auth.restore();
  assert.equal(auth.getSnapshot().phase, 'blocked');
  await auth.login(...credentials); assert.equal(env.calls.includes('write'), false);
  env.fail(); await auth.restore(); assert.equal(auth.getSnapshot().phase, 'signedOut');
});

test('foreground and read boundaries expire sessions exactly at seven days', async () => {
  for (const boundary of ['foreground', 'read']) {
    const env = setup(); const auth = env.create(); await auth.restore(); await auth.login(...credentials);
    env.advance(SESSION_LIFETIME_MS - 1); assert.equal((await auth.listInbox()).items.length, 6);
    env.advance(1);
    if (boundary === 'foreground') await auth.checkSession();
    await assert.rejects(auth.listInbox(), /unauthorized/);
    await auth.logout(); assert.equal(env.value(), null);
  }
});

test('login stays submitting until durable write; duplicate submit does not write twice', async () => {
  const env = setup(); let release!: () => void;
  const storage = createSessionStorage({...env.bridge, write: () => new Promise<void>(resolve => { release = resolve; })});
  const auth = createAuthController(storage, () => startTime, demoMailbox); await auth.restore();
  const pending = auth.login(...credentials); await Promise.resolve(); await Promise.resolve();
  assert.equal(auth.getSnapshot().phase, 'signingIn');
  await auth.login(...credentials); await assert.rejects(auth.listInbox(), /unauthorized/);
  release(); await pending; assert.equal(auth.getSnapshot().phase, 'signedIn');
});

test('logout serializes behind a pending save and invalidates its completion', async () => {
  const env = setup(); let release!: () => void;
  const storage = createSessionStorage({...env.bridge, async write(value: string) { await new Promise<void>(resolve => { release = resolve; }); await env.bridge.write(value); }});
  const auth = createAuthController(storage, () => startTime, demoMailbox); await auth.restore();
  const login = auth.login(...credentials); await Promise.resolve(); await Promise.resolve();
  const logout = auth.logout(); assert.equal(auth.getSnapshot().phase, 'signingOut');
  release(); await Promise.all([login, logout]);
  assert.equal(auth.getSnapshot().phase, 'signedOut'); assert.equal(env.value(), null);
  assert.deepEqual(env.calls.slice(-2), ['write', 'clear']);
});

test('late restore cannot resurrect a logged-out session', async () => {
  let release!: (value: string | null) => void;
  const env = setup(); const seed = env.create(); await seed.restore(); await seed.login(...credentials);
  const auth = createAuthController(createSessionStorage({...env.bridge, read: () => new Promise(resolve => { release = resolve; })}), () => startTime, demoMailbox);
  const restoring = auth.restore(); await Promise.resolve(); await Promise.resolve();
  const logout = auth.logout(); release(env.value()); await Promise.all([restoring, logout]);
  assert.equal(auth.getSnapshot().phase, 'signedOut'); assert.equal(env.value(), null);
});

test('late mail results are rejected after logout', async () => {
  const env = setup(); let release!: (value: Awaited<ReturnType<typeof demoMailbox.getMessage>>) => void;
  const auth = createAuthController(createSessionStorage(env.bridge), () => startTime, {...demoMailbox, getMessage: () => new Promise(resolve => { release = resolve; })});
  await auth.restore(); await auth.login(...credentials);
  const pending = auth.getMessage(6); await auth.logout(); release(await demoMailbox.getMessage(6));
  await assert.rejects(pending, /unauthorized/);
});

test('missing native bridge fails closed instead of using volatile storage', async () => {
  const auth = createAuthController(createSessionStorage(undefined), () => startTime, demoMailbox);
  await auth.restore(); assert.equal(auth.getSnapshot().error, 'restore');
  await assert.rejects(auth.listInbox(), /unauthorized/);
});
