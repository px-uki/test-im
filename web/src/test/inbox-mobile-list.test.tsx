import { render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider, type AbstractIntlMessages } from 'next-intl';
import { describe, expect, it } from 'vitest';

import { InboxList, InboxListSkeleton } from '@/features/mailbox/components/inbox-list';
import { inboxItemSchema } from '@/features/mailbox/schemas';
import type { InboxItem } from '@/features/mailbox/types';
import { messages } from '@/i18n/modules';

function row(id: number, read: boolean): InboxItem {
  return inboxItemSchema.parse({
    id,
    mailbox_id: 1,
    direction: 'inbound',
    status: 'received',
    from: { address: 'bob@example.com', name: 'Bob' },
    to: ['me@example.com'],
    cc: [],
    subject: `Subject ${String(id)}`,
    read,
    failure_code: '',
    queued_reason: null,
    last_event: '',
    attachment_count: 0,
    template_id: null,
    created_at: '2026-11-20T09:00:00Z',
    placement: 'default',
    folder_id: null,
    label_ids: [],
    starred: false,
    thread_id: id,
    trashed_at: null,
    mailbox_address: 'me@example.com',
    role_id: null,
    snippet: `Snippet ${String(id)}`,
  });
}

function renderList(items: InboxItem[], showMailbox = false) {
  return render(
    <NextIntlClientProvider
      locale="en-US"
      timeZone="UTC"
      messages={messages as unknown as AbstractIntlMessages}
    >
      <InboxList
        label="Inbox"
        pages={[{ items, meta: { per_page: 20, has_more: false, next_cursor: null } }]}
        sendable={new Set()}
        timeZone="UTC"
        selectedId={null}
        onOpen={() => undefined}
        onFilterMailbox={() => undefined}
        onLoadMore={() => undefined}
        hasMore={false}
        onQuickAction={() => undefined}
        showMailbox={showMailbox}
      />
    </NextIntlClientProvider>
  );
}

describe('inbox mobile list rows', () => {
  it('puts subject and snippet on their own lines below the desktop breakpoint', () => {
    renderList([row(1, false)]);
    const option = screen.getByRole('option');
    const subject = within(option).getByText('Subject 1');
    const snippet = within(option).getByText('Snippet 1');
    for (const part of [subject, snippet]) {
      expect(part).toHaveClass('max-lg:block', 'max-lg:truncate');
    }
    // The desktop row keeps one line: the dash separator is hidden only on phones.
    expect(within(option).getByText('—', { exact: false })).toHaveClass('max-lg:hidden');
    expect(option.querySelector('time')).toHaveTextContent('Nov 20');
  });

  it('marks unread rows with a larger dot on phones and keeps the desktop dot size', () => {
    renderList([row(1, false), row(2, true)]);
    const unread = screen.getByRole('option', { name: /Subject 1/u });
    const dot = unread.querySelector('[data-unread-dot]');
    expect(dot).toHaveClass('bg-brand', 'max-lg:size-2', 'size-1.5');
    expect(within(unread).getByText('Unread')).toHaveClass('sr-only');
    const read = screen.getByRole('option', { name: /Subject 2/u });
    expect(read.querySelector('[data-unread-dot]')).toHaveClass('bg-transparent');
  });

  it('shows the snippet line in the loading skeleton only on phones', () => {
    const { container } = render(<InboxListSkeleton rows={1} />);
    expect(container.querySelector('[data-skeleton-snippet]')).toHaveClass('lg:hidden');
  });

  it('keeps quick actions visible and out of the time area on phones only', () => {
    renderList([row(1, false)]);
    const group = screen.getByRole('group', { name: /Subject 1/u });
    expect(group).toHaveClass('max-lg:static', 'max-lg:opacity-100', 'opacity-0');
    const time = screen.getByRole('option').querySelector('time');
    expect(time?.className).not.toMatch(/(^|\s)group-hover\/row:opacity-0/u);
    expect(time).toHaveClass('lg:group-hover/row:opacity-0');
  });

  it('gives phone quick actions 44px touch targets', () => {
    renderList([row(1, false)]);
    const group = screen.getByRole('group', { name: /Subject 1/u });
    expect(group).toHaveClass('max-lg:[&_button]:size-11');
  });

  it('keeps the mailbox filter in flow on phones so it cannot overlap the actions', () => {
    renderList([row(1, false)], true);
    const option = screen.getByRole('option');
    expect(option).toHaveClass('pb-6', 'max-lg:pb-2');
    const filter = screen.getByRole('button', { name: /me@example\.com/u });
    expect(filter).toHaveClass('absolute', 'max-lg:static', 'max-lg:min-h-11');
  });
});
