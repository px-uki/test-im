import { type PropsWithChildren } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider, type AbstractIntlMessages } from 'next-intl';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { mailboxKeys } from '@/features/mailbox/hooks/mailbox-keys';
import { mailboxService } from '@/features/mailbox/services/mailbox-service';
import type { InboxFilters, InboxItem } from '@/features/mailbox/types';
import { InboxListPane } from '@/features/mailbox/components/inbox/inbox-list-pane';
import { readInboxUrl } from '@/features/mailbox/components/inbox/inbox-url';
import { messages } from '@/i18n/modules';

let useInboxMarkAllRead: typeof import('@/features/mailbox/components/inbox/use-inbox-mark-all-read').useInboxMarkAllRead;
beforeAll(async () => {
  const path = '@/features/mailbox/components/inbox/use-inbox-mark-all-read';
  try {
    ({ useInboxMarkAllRead } = await import(/* @vite-ignore */ path));
  } catch {
    // Assert the missing public hook in each behavior test on the pre-feature baseline.
  }
});

const filters: InboxFilters = {
  view: 'all', tz: 'Asia/Shanghai', mailboxId: 7, roleId: 3, q: 'invoice',
  group: 'thread', hasAttachments: true, since: '2026-12-01', until: '2026-12-27',
  triage: ['review'], assignment: 'mine',
};
const row = (id: number, mailbox_id = 7) => ({ id, mailbox_id, read: false } as InboxItem);
const page = (items: InboxItem[], cursor: string | null = null) => ({
  items, meta: { per_page: 100, has_more: cursor !== null, next_cursor: cursor },
});
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}
function setup(initialFilters = filters) {
  expect(useInboxMarkAllRead).toBeTypeOf('function');
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const operationLock = { current: false };
  const wrapper = ({ children }: PropsWithChildren) =>
    <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const hook = renderHook(({ scopeFilters, listReady }) => useInboxMarkAllRead({
    organizationId: 10, filters: scopeFilters, enabled: true, listReady, operationLock,
  }), { wrapper, initialProps: { scopeFilters: initialFilters, listReady: true } });
  return { ...hook, client, operationLock };
}
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

/** Exercise the real list-pane entry, including its lazy operation area. */
function setupPane() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const operationLock = { current: false };
  const noop = () => undefined;
  function Pane({ width = 390, listReady = true }: { width?: number; listReady?: boolean }) {
    return <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="en-US" timeZone="UTC" messages={messages as unknown as AbstractIntlMessages}>
        <InboxListPane
          markAllRead={width < 1024 ? {
            organizationId: 10, filters, enabled: true, listReady, operationLock,
          } : undefined}
          id="inbox-list" organizationId={10} title="Inbox" narrowedTo={null}
          urlState={readInboxUrl(new URLSearchParams('q=invoice'))}
          counts={undefined} triageCounts={null} assignmentTabs={false}
          zoneReady timeZone="UTC" inboxPending={false} inboxFetching={false}
          inboxHasData inboxError={null} resetting={false} pages={[page([])]} rows={[]}
          roleTags={new Map()} showMailbox={false} sendableIds={new Set()}
          openItem={null} readable={[]} isFetchingNextPage={false}
          connectionList={[]} connectors={[]} searchRef={{ current: null }}
          onRefresh={noop} onRefetchInbox={noop} onSetListing={noop} onBox={noop}
          onOpenRow={noop} onLoadMore={noop} heading="Inbox" headerActions={null}
          onReconnectWithPassword={noop} mailboxHref={() => '/mailboxes'}
        />
      </NextIntlClientProvider>
    </QueryClientProvider>;
  }
  return { ...render(<Pane />), Pane, operationLock, client };
}

describe('mobile mark-all-read list entry', () => {
  it('disables while an existing star write is pending, then executes with one click', async () => {
    vi.spyOn(mailboxService, 'listInbox').mockResolvedValue(page([row(1)]));
    const update = vi.spyOn(mailboxService, 'updateMessages').mockResolvedValue({ updated: 1 });
    const { client } = setupPane();
    const action = await screen.findByRole('button', { name: 'Mark all as read' });
    await waitFor(() => expect(action).toBeEnabled());
    const hold = deferred<void>();
    const star = client.getMutationCache().build(client, {
      mutationFn: () => hold.promise,
    });
    let pending!: Promise<void>;
    act(() => { pending = star.execute(undefined); });
    await waitFor(() => expect(action).toBeDisabled());
    fireEvent.click(action);
    expect(update).not.toHaveBeenCalled();
    await act(async () => { hold.resolve(); await pending; });
    await waitFor(() => expect(action).toBeEnabled());
    fireEvent.click(action);
    await waitFor(() => expect(update).toHaveBeenCalledTimes(1));
  });

  it('keeps the real button busy after a desktop round trip during a pending write', async () => {
    const list = vi.spyOn(mailboxService, 'listInbox').mockResolvedValue(page([row(1)]));
    const hold = deferred<{ updated: number }>();
    const update = vi.spyOn(mailboxService, 'updateMessages').mockReturnValue(hold.promise);
    const { rerender, Pane } = setupPane();
    const action = await screen.findByRole('button', { name: 'Mark all as read' });
    await waitFor(() => expect(action).toBeEnabled());
    expect(screen.getByText('Unread in current results: 1')).toHaveAttribute('role', 'status');
    fireEvent.click(action);
    await waitFor(() => expect(update).toHaveBeenCalledTimes(1));
    expect(screen.getByRole('button', { name: 'Marking as read…' })).toBeDisabled();
    rerender(<Pane width={1024} />);
    expect(screen.queryByRole('button', { name: /Mark.*read/u })).not.toBeInTheDocument();
    expect(screen.queryByText(/Unread in current results/u)).not.toBeInTheDocument();
    rerender(<Pane width={390} />);
    const busy = await screen.findByRole('button', { name: 'Marking as read…' });
    expect(busy).toBeDisabled();
    expect(busy).toHaveAttribute('aria-busy', 'true');
    fireEvent.click(busy);
    expect(update).toHaveBeenCalledTimes(1);
    list.mockResolvedValue(page([row(2)]));
    await act(async () => { hold.resolve({ updated: 1 }); await hold.promise; });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Mark all as read' })).toBeEnabled());
    expect(screen.getByText('Unread in current results: 1')).toBeInTheDocument();
    rerender(<Pane width={1440} />);
    expect(screen.queryByText(/Unread in current results/u)).not.toBeInTheDocument();
  });

  it('connects the native focusable button to writes, reports failure and retries the real remainder', async () => {
    let remaining = [row(1)];
    vi.spyOn(mailboxService, 'listInbox').mockImplementation(async () => page(remaining));
    const update = vi.spyOn(mailboxService, 'updateMessages').mockRejectedValueOnce(new Error('offline'))
      .mockImplementation(async () => { remaining = []; return { updated: 1 }; });
    setupPane();
    const action = await screen.findByRole('button', { name: 'Mark all as read' });
    await waitFor(() => expect(action).toBeEnabled());
    expect(action.tagName).toBe('BUTTON');
    expect(action).toHaveAttribute('type', 'button');
    expect(action).toHaveClass('min-h-11', 'min-w-11', 'focus-ring');
    action.focus();
    expect(action).toHaveFocus();
    // Native buttons dispatch click for keyboard activation; browser checks cover key defaults.
    fireEvent.click(action);
    expect(await screen.findByRole('alert')).toHaveTextContent('Incomplete. Saved changes kept; retry unread messages.');
    await waitFor(() => expect(action).toBeEnabled());
    expect(screen.getByText('Unread in current results: 1')).toBeInTheDocument();
    fireEvent.click(action);
    await waitFor(() => expect(screen.getByText('Unread in current results: 0')).toBeInTheDocument());
    expect(action).toBeDisabled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(update).toHaveBeenCalledTimes(2);
    expect(update).toHaveBeenLastCalledWith(10, 7, { message_ids: [1], read: true });
  });

  it('disables the entry while either list or count is loading and reports unknown counts', async () => {
    const hold = deferred<ReturnType<typeof page>>();
    const list = vi.spyOn(mailboxService, 'listInbox').mockReturnValue(hold.promise);
    const update = vi.spyOn(mailboxService, 'updateMessages').mockResolvedValue({ updated: 1 });
    const { rerender, Pane, client } = setupPane();
    const action = await screen.findByRole('button', { name: 'Mark all as read' });
    expect(action).toBeDisabled();
    expect(screen.getByText('Unread in current results: Counting…')).toBeInTheDocument();
    rerender(<Pane listReady={false} />);
    await act(async () => { hold.resolve(page([row(1)])); await hold.promise; });
    await screen.findByText('Unread in current results: 1');
    expect(action).toBeDisabled();
    fireEvent.click(action);
    expect(update).not.toHaveBeenCalled();
    rerender(<Pane />);
    await waitFor(() => expect(action).toBeEnabled());
    list.mockRejectedValue(new Error('offline'));
    await act(() => client.invalidateQueries({ queryKey: mailboxKeys.allInboxCounts(10) }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Unread count unknown. Refresh to retry.');
    expect(screen.getByText('Unread in current results: Unknown')).toBeInTheDocument();
    expect(action).toBeDisabled();
  });
});

describe('mark every unread message in the current inbox result', () => {
  it('collects every page before writing, preserves every effective filter and chunks long threads', async () => {
    let remaining = Array.from({ length: 205 }, (_, i) => row(i + 1));
    const events: string[] = [];
    const list = vi.spyOn(mailboxService, 'listInbox').mockImplementation(async (_org, query, cursor, size) => {
      expect(query).toEqual({ ...filters, unread: true, group: undefined });
      expect(size).toBe(100);
      events.push(`list:${cursor ?? 'head'}`);
      const offset = Number(cursor ?? 0);
      return page(remaining.slice(offset, offset + 100), offset + 100 < remaining.length ? String(offset + 100) : null);
    });
    const update = vi.spyOn(mailboxService, 'updateMessages').mockImplementation(async (org, box, input) => {
      expect(org).toBe(10); expect(box).toBe(7); expect(input.read).toBe(true);
      events.push('write');
      remaining = remaining.filter(item => !input.message_ids.includes(item.id));
      return { updated: input.message_ids.length };
    });
    const { result } = setup();
    await waitFor(() => expect(result.current.count).toBe(205));
    events.length = 0;
    await act(() => result.current.run());
    expect(events.slice(0, 4)).toEqual(['list:head', 'list:100', 'list:200', 'write']);
    expect(update.mock.calls.map(call => call[2].message_ids.length)).toEqual([100, 100, 5]);
    expect(remaining).toEqual([]);
    expect(result.current.count).toBe(0);
    expect(list).toHaveBeenCalled();
  });

  it('deduplicates mailbox/message pairs without dropping equal IDs in different mailboxes', async () => {
    vi.spyOn(mailboxService, 'listInbox').mockResolvedValue(page([row(1), row(1), row(1, 8)]));
    const update = vi.spyOn(mailboxService, 'updateMessages').mockResolvedValue({ updated: 1 });
    const { result } = setup();
    await waitFor(() => expect(result.current.count).toBe(2));
    await act(() => result.current.run());
    expect(update.mock.calls.map(call => [call[1], call[2].message_ids])).toEqual([[7, [1]], [8, [1]]]);
    expect(result.current.count).toBe(2); // New or concurrent unread is never forced to zero.
  });

  it('does not write when collection fails and releases the lock for retry', async () => {
    const list = vi.spyOn(mailboxService, 'listInbox').mockResolvedValue(page([row(1)]));
    const update = vi.spyOn(mailboxService, 'updateMessages').mockResolvedValue({ updated: 1 });
    const { result, operationLock } = setup();
    await waitFor(() => expect(result.current.count).toBe(1));
    list.mockRejectedValueOnce(new Error('offline'));
    await act(() => result.current.run());
    expect(update).not.toHaveBeenCalled();
    expect(result.current.incomplete).toBe(true);
    expect(operationLock.current).toBe(false);
    await act(() => result.current.run());
    expect(update).toHaveBeenCalledTimes(1);
  });

  it.each(['repeat', 'missing', 'contradiction'])('rejects %s pagination metadata before writing', async kind => {
    const list = vi.spyOn(mailboxService, 'listInbox').mockResolvedValue(page([row(1)]));
    const update = vi.spyOn(mailboxService, 'updateMessages').mockResolvedValue({ updated: 1 });
    const { result } = setup();
    await waitFor(() => expect(result.current.count).toBe(1));
    list.mockResolvedValue(kind === 'repeat' ? page([row(1)], 'same') : {
      items: [row(1)], meta: { per_page: 100, has_more: kind === 'missing', next_cursor: kind === 'missing' ? null : 'bad' },
    });
    await act(() => result.current.run());
    expect(update).not.toHaveBeenCalled();
    expect(result.current.count).toBeUndefined();
    expect(result.current.incomplete).toBe(true);
  });

  it('keeps committed chunks, continues other mailboxes and retries only actual remaining messages', async () => {
    let remaining = [...Array.from({ length: 101 }, (_, i) => row(i + 1)), row(1, 8)];
    vi.spyOn(mailboxService, 'listInbox').mockImplementation(async (_org, _query, cursor) => {
      const offset = Number(cursor ?? 0);
      return page(remaining.slice(offset, offset + 100), offset + 100 < remaining.length ? String(offset + 100) : null);
    });
    let fail = true;
    const update = vi.spyOn(mailboxService, 'updateMessages').mockImplementation(async (_org, box, input) => {
      if (fail && box === 7 && input.message_ids.includes(101)) throw new Error('denied');
      remaining = remaining.filter(item => item.mailbox_id !== box || !input.message_ids.includes(item.id));
      return { updated: input.message_ids.length };
    });
    const { result } = setup();
    await waitFor(() => expect(result.current.count).toBe(102));
    await act(() => result.current.run());
    expect(result.current.incomplete).toBe(true);
    expect(result.current.count).toBe(1);
    expect(remaining).toEqual([row(101)]);
    fail = false; update.mockClear();
    await act(() => result.current.run());
    expect(update.mock.calls.map(call => call[2].message_ids)).toEqual([[101]]);
    expect(result.current.count).toBe(0);
    expect(result.current.incomplete).toBe(false);
  });

  it('shows unknown instead of a cached count when final confirmation fails', async () => {
    const list = vi.spyOn(mailboxService, 'listInbox').mockResolvedValue(page([row(1)]));
    vi.spyOn(mailboxService, 'updateMessages').mockImplementation(async () => {
      list.mockRejectedValue(new Error('offline'));
      return { updated: 1 };
    });
    const { result } = setup();
    await waitFor(() => expect(result.current.count).toBe(1));
    await act(() => result.current.run());
    expect(result.current.count).toBeUndefined();
    expect(result.current.incomplete).toBe(true);
    expect(result.current.canRun).toBe(false);
  });

  it('blocks loading, zero, failures, other operations and duplicate starts', async () => {
    const list = vi.spyOn(mailboxService, 'listInbox').mockResolvedValue(page([row(1)]));
    const hold = deferred<{ updated: number }>();
    const update = vi.spyOn(mailboxService, 'updateMessages').mockReturnValue(hold.promise);
    const { result, rerender, operationLock } = setup();
    await waitFor(() => expect(result.current.canRun).toBe(true));
    rerender({ scopeFilters: filters, listReady: false });
    await act(() => result.current.run());
    expect(update).not.toHaveBeenCalled();
    rerender({ scopeFilters: filters, listReady: true });
    operationLock.current = true;
    await act(() => result.current.run());
    expect(update).not.toHaveBeenCalled();
    operationLock.current = false;
    let running!: Promise<void>;
    act(() => { running = result.current.run(); });
    await waitFor(() => expect(update).toHaveBeenCalledTimes(1));
    await act(() => result.current.run());
    expect(update).toHaveBeenCalledTimes(1);
    list.mockResolvedValue(page([])); hold.resolve({ updated: 1 });
    await act(() => running);
    expect(result.current.canRun).toBe(false);
    expect(result.current.busy).toBe(false);
  });

  it('stops dispatching after scope changes and never overwrites the new result', async () => {
    vi.spyOn(mailboxService, 'listInbox').mockImplementation(async (_org, query, cursor) =>
      query.q === 'other' ? page([row(9)]) : cursor ? page([row(101)]) :
        page(Array.from({ length: 100 }, (_, i) => row(i + 1)), 'next'));
    const hold = deferred<{ updated: number }>();
    const update = vi.spyOn(mailboxService, 'updateMessages').mockReturnValue(hold.promise);
    const { result, rerender } = setup();
    await waitFor(() => expect(result.current.count).toBe(101));
    let running!: Promise<void>;
    act(() => { running = result.current.run(); });
    await waitFor(() => expect(update).toHaveBeenCalledTimes(1));
    rerender({ scopeFilters: { ...filters, q: 'other' }, listReady: true });
    hold.resolve({ updated: 100 });
    await act(() => running);
    await waitFor(() => expect(result.current.count).toBe(1));
    expect(update).toHaveBeenCalledTimes(1);
  });

  it('refreshes exact counts through the existing counts invalidation family', async () => {
    const list = vi.spyOn(mailboxService, 'listInbox').mockResolvedValue(page([]));
    const { result, client } = setup();
    await waitFor(() => expect(result.current.count).toBe(0));
    list.mockResolvedValue(page([row(2)]));
    await act(() => client.invalidateQueries({ queryKey: mailboxKeys.allInboxCounts(10) }));
    await waitFor(() => expect(result.current.count).toBe(1));
  });
});
