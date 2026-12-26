import { type PropsWithChildren } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { mailboxKeys } from '@/features/mailbox/hooks/mailbox-keys';
import { mailboxService } from '@/features/mailbox/services/mailbox-service';
import type { InboxFilters, InboxItem } from '@/features/mailbox/types';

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
afterEach(() => vi.restoreAllMocks());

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
