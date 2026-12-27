import { describe, expect, it, vi } from 'vitest';

import { MockMailboxStore } from '@/features/mailbox/server/mock-mailbox-store';

const viewer = { userId: 1, role: 'owner' as const };

function store(demoInbox: boolean) {
  return new MockMailboxStore({
    now: () => new Date('2026-12-19T10:00:00Z'),
    membershipOf: (_organization, userId) => (userId === 1 ? 11 : null),
    memberEmails: () => new Map([[1, 'owner@example.com']]),
    demoInbox,
  });
}

function createdId(mailboxes: MockMailboxStore, localPart = 'hello'): number {
  const created = mailboxes.create(1, viewer, {
    local_part: localPart,
    display_name: 'Hello',
    type: 'personal',
    owner_user_id: 1,
  });
  if (!created.ok) throw new Error(created.error);
  return created.mailbox.id;
}

describe('mock demo inbox', () => {
  it.each([
    { demo: 'false', adapter: 'false', nodeEnv: 'development' },
    { demo: 'true', adapter: 'true', nodeEnv: 'development' },
    { demo: 'true', adapter: 'false', nodeEnv: 'production' },
  ] as const)('does not precreate fixtures outside the mock demo: $demo / $adapter / $nodeEnv', async ({ demo, adapter, nodeEnv }) => {
    vi.resetModules();
    vi.stubEnv('MOCK_DEMO_INBOX', demo);
    vi.stubEnv('MOCK_BFF_ENABLED', 'false');
    vi.stubEnv('API_ADAPTER_ENABLED', adapter);
    vi.stubEnv('AUTH_ADAPTER_ENABLED', adapter);
    vi.stubEnv('API_UPSTREAM_URL', 'http://127.0.0.1:8025/v1');
    vi.stubEnv('NODE_ENV', nodeEnv);
    try {
      const { mockMailboxStore } = await import('@/features/mailbox/server/mock-mailbox-store');
      expect(mockMailboxStore.list(1, viewer)).toEqual([]);
      expect(mockMailboxStore.list(2, viewer)).toEqual([]);
    } finally {
      vi.unstubAllEnvs();
      vi.resetModules();
    }
  });

  it('prepares the default team and personal test inboxes only in demo mode', async () => {
    vi.resetModules();
    vi.stubEnv('MOCK_DEMO_INBOX', 'true');
    vi.stubEnv('API_ADAPTER_ENABLED', 'false');
    vi.stubEnv('AUTH_ADAPTER_ENABLED', 'false');
    try {
      const { mockMailboxStore } = await import('@/features/mailbox/server/mock-mailbox-store');
      const { mockOrganizationStore } = await import('@/features/organization/server/mock-organization-store');
      const { authenticateMockIdentity, resolveMockLoginCredentials } = await import('@/features/auth/server/mock-identity');
      const credentials = resolveMockLoginCredentials({ authMode: 'mock-session' })!;
      const user = authenticateMockIdentity(credentials.email, credentials.password)!;
      const personal = mockOrganizationStore.list(user, 1, 50).items.find(item => item.kind === 'personal');
      const { pickOrganization } = await import('@/features/organization/utils/active-organization');
      const active = pickOrganization(mockOrganizationStore.list(user, 1, 50).items, null)!;
      expect(personal).toBeDefined();
      expect(active.id).not.toBe(personal!.id);
      for (const organization of [active, personal!]) {
        const context = mockOrganizationStore.resolveContext(user, organization.id)!;
        const mailboxes = mockMailboxStore.list(organization.id, { userId: context.user_id, role: context.role });
        expect(mailboxes).toHaveLength(1);
        const page = mockMailboxStore.listMessages(organization.id, mailboxes[0].id,
          { userId: context.user_id, role: context.role }, { placement: 'default' }, 1, 50);
        expect(page.ok && page.value.items.length).toBe(6);
      }
    } finally {
      vi.unstubAllEnvs();
      vi.resetModules();
    }
  });

  it('keeps the single welcome message by default', () => {
    const mailboxes = store(false);
    const id = createdId(mailboxes);
    const page = mailboxes.listMessages(1, id, viewer, { placement: 'default' }, 1, 50);
    if (!page.ok) throw new Error(page.error);
    expect(page.value.items.map(item => item.subject)).toEqual(['Welcome to your mock mailbox']);
  });

  it('fills a new mailbox with labelled, partly read demo mail when enabled', () => {
    const mailboxes = store(true);
    const id = createdId(mailboxes);
    const page = mailboxes.listMessages(1, id, viewer, { placement: 'default' }, 1, 50);
    if (!page.ok) throw new Error(page.error);
    const items = page.value.items;
    expect(items).toHaveLength(6);
    expect(items[0]?.subject).toBe('Re: The autumn release');
    expect(items.every(item => item.direction === 'inbound')).toBe(true);
    expect(items.filter(item => !item.read)).toHaveLength(3);
    expect(items.filter(item => item.starred)).toHaveLength(1);
    // Newest first by id is also newest first by time.
    const times = items.map(item => Date.parse(item.created_at));
    expect([...times].sort((left, right) => right - left)).toEqual(times);

    const labels = mailboxes.labels(1, id, viewer);
    if (!labels.ok) throw new Error(labels.error);
    expect(labels.value.map(label => label.name).sort()).toEqual([
      'Billing',
      'Feedback',
      'Security',
      'Team',
    ]);

    const withFile = items.find(item => item.attachment_count === 1);
    if (!withFile) throw new Error('no attachment');
    const message = mailboxes.getMessage(1, id, withFile.id, viewer);
    if (!message.ok) throw new Error(message.error);
    const attachmentId = message.message.attachments[0]?.id ?? 0;
    const file = mailboxes.attachment(1, id, withFile.id, attachmentId, viewer);
    if (!file.ok) throw new Error(file.error);
    expect(file.filename).toBe('export-november.csv');
    expect(new TextDecoder().decode(file.content)).toContain('month,orders,revenue');

    // A later mailbox gets the welcome message only, so the unified inbox has no copies.
    const second = createdId(mailboxes, 'billing');
    const secondPage = mailboxes.listMessages(1, second, viewer, { placement: 'default' }, 1, 50);
    if (!secondPage.ok) throw new Error(secondPage.error);
    expect(secondPage.value.items.map(item => item.subject)).toEqual([
      'Welcome to your mock mailbox',
    ]);
  });
});
