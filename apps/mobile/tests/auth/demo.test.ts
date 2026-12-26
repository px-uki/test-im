import assert from 'node:assert/strict';
import { test } from 'node:test';
import { demoMailbox } from '../../src/demo/mailbox.ts';

test('isolated snapshot preserves the six Web demo messages and initial read state', async () => {
  const page = await demoMailbox.listInbox();
  assert.deepEqual(page.items.map(item => [item.id, item.subject, item.read]), [
    [6, 'Re: The autumn release', false],
    [5, 'Your November invoice is ready', false],
    [4, 'Onboarding checklist', false],
    [3, 'New sign-in to your account', true],
    [2, 'Broadcast schedule', true],
    [1, 'Your export is ready', true],
  ]);
  assert.equal(page.has_more, false); assert.equal(page.next_cursor, null);
  const maya = await demoMailbox.getMessage(6);
  assert.equal(maya.from, 'Maya Chen <maya@atlas.example>');
  assert.equal(maya.text_body, 'Love the new reports. Can I export last month’s numbers? We need them for Thursday’s board review, ideally as a CSV.\n\nThanks, Maya');
  assert.equal(maya.html_body, '');
  await assert.rejects(demoMailbox.getMessage(999), /not-found/);
});

test('readers receive independent objects and cannot mutate the packaged snapshot', async () => {
  const page = await demoMailbox.listInbox(); page.items[0]!.subject = 'changed';
  const message = await demoMailbox.getMessage(6); message.to.push('real@example.com');
  assert.equal((await demoMailbox.getMessage(6)).subject, 'Re: The autumn release');
  assert.deepEqual((await demoMailbox.getMessage(6)).to, ['admin@example.com']);
  assert.deepEqual((await demoMailbox.listInbox(true)).items.map(item => item.id), [6, 5, 4]);
});
