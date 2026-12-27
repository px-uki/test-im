import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createMailboxController } from '../../src/mailbox/controller.ts';
import { demoMailbox } from '../../src/demo/mailbox.ts';
import type { MailMessageDetail } from '../../src/contracts.ts';
import { createAuthController } from '../../src/auth/controller.ts';

test('only a return restores its snapshot once; ordinary relayouts never restore stale offsets', async () => {
  const mailbox = createMailboxController(demoMailbox);
  await mailbox.loadList();
  assert.equal(mailbox.takeReturnPosition(), null);
  mailbox.recordPosition(5, 173.25);
  assert.equal(mailbox.takeReturnPosition(), null);
  for (const back of ['page', 'android']) {
    await mailbox.open(5);
    assert.equal(mailbox.takeReturnPosition(), null, `${back}: hidden layout`);
    assert.equal(mailbox.back(), true);
    assert.deepEqual(mailbox.takeReturnPosition(), { firstVisibleId: 5, offset: 173.25 }, back);
    assert.equal(mailbox.takeReturnPosition(), null, `${back}: rotation after further scrolling`);
    assert.equal(mailbox.back(), false);
    assert.equal(mailbox.takeReturnPosition(), null, `${back}: back from list`);
  }
});

test('all/unread projections preserve packaged state and derive readable previews', async () => {
  const mailbox = createMailboxController(demoMailbox);
  await mailbox.loadList();
  assert.deepEqual(mailbox.getSnapshot().items.map(item => item.id), [6, 5, 4, 3, 2, 1]);
  assert.match(mailbox.getSnapshot().items[0]!.preview, /Love the new reports/);
  await mailbox.filter('unread');
  assert.deepEqual(mailbox.getSnapshot().items.map(item => item.id), [6, 5, 4]);
  assert.ok(mailbox.getSnapshot().items.every(item => !item.read));
  mailbox.recordPosition(5, 173.25);
  await mailbox.open(5);
  assert.equal(mailbox.getSnapshot().detail?.subject, 'Your November invoice is ready');
  assert.equal(mailbox.back(), true);
  assert.deepEqual(mailbox.getSnapshot().position, { firstVisibleId: 5, offset: 173.25 });
  await mailbox.filter('unread');
  assert.equal(mailbox.getSnapshot().position.offset, 173.25);
  await mailbox.filter('all');
  assert.equal(mailbox.getSnapshot().items.length, 6);
  assert.equal(mailbox.getSnapshot().position.offset, 0);
});

test('single detail, loading back, stale reads and repeated round trips share one transition', async () => {
  let resolve!: (value: MailMessageDetail) => void;
  let reads = 0;
  const mailbox = createMailboxController({ ...demoMailbox, getMessage: () => {
    reads++; return new Promise<MailMessageDetail>(done => { resolve = done; });
  } });
  // Supply previews through the real adapter before deferring detail reads.
  const ready = createMailboxController(demoMailbox);
  await ready.loadList();
  const first = mailbox.open(6);
  await mailbox.open(5);
  assert.equal(reads, 1);
  assert.equal(mailbox.getSnapshot().selectedId, 6);
  assert.equal(mailbox.getSnapshot().detailStatus, 'loading');
  assert.equal(mailbox.back(), true);
  resolve(await demoMailbox.getMessage(6));
  await first;
  assert.equal(mailbox.getSnapshot().detail, null);
  assert.equal(mailbox.back(), false);
  for (let index = 0; index < 5; index++) {
    await ready.open(4); assert.equal(ready.back(), true); assert.equal(ready.back(), false);
  }
});

test('empty lists and failed list/detail reads can retry without losing filter or back', async () => {
  let fail = true;
  const mailbox = createMailboxController({
    listInbox: async () => { if (fail) throw Error('read'); return { items: [], has_more: false, next_cursor: null }; },
    getMessage: async id => { if (fail) throw Error('read'); return demoMailbox.getMessage(id); },
  });
  const pending = mailbox.filter('unread');
  assert.equal(mailbox.getSnapshot().listStatus, 'loading');
  await pending;
  assert.equal(mailbox.getSnapshot().listStatus, 'error');
  fail = false; await mailbox.loadList();
  assert.equal(mailbox.getSnapshot().filter, 'unread');
  assert.deepEqual(mailbox.getSnapshot().items, []);
  fail = true; await mailbox.open(6);
  assert.equal(mailbox.getSnapshot().detailStatus, 'error');
  fail = false; await mailbox.retryDetail();
  assert.equal(mailbox.getSnapshot().detail?.id, 6);
  assert.equal(mailbox.back(), true);
  fail = true; await mailbox.open(6);
  assert.equal(mailbox.back(), true);
});

test('dispose invalidates pending reads and removes observers', async () => {
  let finish!: (value: MailMessageDetail) => void;
  const mailbox = createMailboxController({ ...demoMailbox, getMessage: () => new Promise(done => { finish = done; }) });
  let updates = 0;
  mailbox.subscribe(() => updates++);
  const pending = mailbox.open(6);
  const beforeDispose = updates;
  mailbox.dispose();
  finish(await demoMailbox.getMessage(6)); await pending;
  assert.equal(updates, beforeDispose);
  assert.equal(mailbox.getSnapshot().detail, null);
});

test('a late list read cannot overwrite a newer filter', async () => {
  let finish!: (value: Awaited<ReturnType<typeof demoMailbox.listInbox>>) => void;
  const mailbox = createMailboxController({ ...demoMailbox,
    listInbox: unread => unread ? demoMailbox.listInbox(true) : new Promise(done => { finish = done; }),
  });
  const old = mailbox.loadList();
  await mailbox.filter('unread');
  finish(await demoMailbox.listInbox()); await old;
  assert.deepEqual(mailbox.getSnapshot().items.map(item => item.id), [6, 5, 4]);
});

test('the App reader uses authorization for previews, details and logout races', async () => {
  const auth = createAuthController({ read: async () => null, write: async () => {}, clear: async () => {} },
    () => Date.parse('2026-12-26T12:00:00Z'), demoMailbox);
  const mailbox = createMailboxController(auth);
  await mailbox.loadList();
  assert.equal(mailbox.getSnapshot().listStatus, 'error');
  await auth.restore(); await auth.login('admin@example.com', 'admin123');
  await mailbox.loadList();
  assert.equal(mailbox.getSnapshot().items.length, 6);
  await mailbox.filter('unread');
  await mailbox.open(4);
  assert.equal(mailbox.getSnapshot().detail?.from, 'Riley Chen <riley@team.example>');
  assert.deepEqual(mailbox.getSnapshot().detail?.to, ['admin@example.com']);
  assert.equal(mailbox.getSnapshot().detail?.read, false);
  mailbox.back();
  const pending = mailbox.open(5);
  mailbox.dispose(); await auth.logout(); await pending;
  assert.equal(mailbox.getSnapshot().detail, null);
  assert.equal(auth.getSnapshot().phase, 'signedOut');
});
