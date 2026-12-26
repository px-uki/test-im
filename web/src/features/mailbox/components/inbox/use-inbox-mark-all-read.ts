'use client';

import { createElement, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useIsMutating, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { Button } from '@/components/ui/button';
import { LOCAL_ERROR_HANDLING_META } from '@/config/query-meta';
import { liveRefresh, mailboxKeys, validId } from '@/features/mailbox/hooks/mailbox-keys';
import { invalidateMail } from '@/features/mailbox/hooks/use-mailbox';
import { mailboxService } from '@/features/mailbox/services/mailbox-service';
import { invalidResponse } from '@/features/mailbox/services/mailbox-service-shared';
import type { InboxFilters } from '@/features/mailbox/types';
import { useT } from '@/i18n';

/** Finish reading the immutable cursor range before changing any unread membership. */
async function collectUnread(organizationId: number, filters: InboxFilters, active: () => boolean) {
  const mailboxes = new Map<number, Set<number>>();
  const cursors = new Set<string>();
  let cursor: string | undefined;
  do {
    if (!active()) throw new Error('Inbox scope changed');
    const page = await mailboxService.listInbox(organizationId, filters, cursor, 100);
    if (!active()) throw new Error('Inbox scope changed');
    for (const item of page.items) {
      const ids = mailboxes.get(item.mailbox_id) ?? new Set<number>();
      ids.add(item.id);
      mailboxes.set(item.mailbox_id, ids);
    }
    const next = page.meta.next_cursor;
    if (page.meta.has_more !== (next !== null) || (next !== null && (!next || cursors.has(next)))) {
      throw invalidResponse();
    }
    if (next !== null) cursors.add(next);
    cursor = next ?? undefined;
  } while (cursor !== undefined);
  return mailboxes;
}

function unreadCount(mailboxes: Map<number, Set<number>>) {
  return [...mailboxes.values()].reduce((total, ids) => total + ids.size, 0);
}

/** Exact mobile result counts and a server-confirmed, scope-bound mark-all operation. */
export function useInboxMarkAllRead({
  organizationId,
  filters,
  enabled,
  listReady,
  operationLock: operationLockRef,
}: {
  organizationId: number;
  filters: InboxFilters;
  enabled: boolean;
  listReady: boolean;
  operationLock: { current: boolean };
}) {
  const client = useQueryClient();
  const pendingWrites = useIsMutating();
  const scope = JSON.stringify([organizationId, filters]);
  const token = useMemo(() => ({ scope }), [scope]);
  const current = useRef<typeof token | null>(null);
  useLayoutEffect(() => {
    current.current = token;
    return () => {
      current.current = null;
    };
  }, [token]);
  // The workspace lock outlives the mobile area. Observe the same pending mutation after
  // a desktop round trip, rather than resetting local busy state when this hook remounts.
  const busy =
    useIsMutating({
      predicate: mutation => mutation.options.meta?.lock === operationLockRef,
    }) > 0;
  const [feedback, setFeedback] = useState<{
    scope: string;
    incomplete: boolean;
    unknownAt?: number;
  } | null>(null);
  const unreadFilters = { ...filters, group: undefined, unread: true };
  const queryKey = mailboxKeys.resultUnread(organizationId, unreadFilters);
  const query = useQuery({
    queryKey,
    queryFn: async ({ signal }) =>
      unreadCount(await collectUnread(organizationId, unreadFilters, () => !signal.aborted)),
    enabled: enabled && validId(organizationId) && !busy,
    staleTime: 15_000,
    retry: false,
    ...liveRefresh,
    meta: LOCAL_ERROR_HANDLING_META,
  });
  const localFeedback = feedback?.scope === scope ? feedback : null;
  const unknown =
    query.isError ||
    (localFeedback?.unknownAt !== undefined && localFeedback.unknownAt === query.dataUpdatedAt);
  const count = unknown ? undefined : query.data;
  const canStart = (writes: number, locked: boolean) =>
    enabled &&
    listReady &&
    !locked &&
    writes === 0 &&
    !query.isFetching &&
    count !== undefined &&
    count > 0;
  const canRun = canStart(pendingWrites, busy);

  const operation = useMutation({
    meta: { ...LOCAL_ERROR_HANDLING_META, lock: operationLockRef },
    mutationFn: async () => {
      setFeedback({ scope, incomplete: false });
      const active = () => current.current === token;
      const touched = new Set<number>();
      let incomplete = false;
      try {
        await client.cancelQueries({ queryKey, exact: true });
        const groups = await collectUnread(organizationId, unreadFilters, active);
        for (const [mailboxId, ids] of groups) {
          const messages = [...ids];
          for (let offset = 0; offset < messages.length; offset += 100) {
            if (!active()) return;
            touched.add(mailboxId);
            try {
              const batch = messages.slice(offset, offset + 100);
              const response = await mailboxService.updateMessages(organizationId, mailboxId, {
                message_ids: batch,
                read: true,
              });
              if (response.updated !== batch.length) throw invalidResponse();
            } catch {
              incomplete = true;
              break; // Other mailboxes can still complete; committed batches stay committed.
            }
          }
        }
      } catch {
        incomplete = true;
      } finally {
        try {
          // No optimistic snapshots: invalidate the original organization, including details.
          await Promise.all(
            [...touched].map(mailboxId => invalidateMail(client, organizationId, mailboxId))
          );
          await client.invalidateQueries({ queryKey, exact: true, refetchType: 'none' });
          if (active()) {
            try {
              const confirmed = unreadCount(
                await collectUnread(organizationId, unreadFilters, active)
              );
              if (active()) {
                client.setQueryData(queryKey, confirmed);
                setFeedback({ scope, incomplete });
              }
            } catch {
              if (active())
                setFeedback({
                  scope,
                  incomplete: true,
                  unknownAt: client.getQueryState(queryKey)?.dataUpdatedAt ?? 0,
                });
            }
          }
        } finally {
          operationLockRef.current = false;
        }
      }
    },
  });

  const run = async () => {
    if (!canStart(client.isMutating(), operationLockRef.current)) return;
    operationLockRef.current = true;
    await operation.mutateAsync();
  };

  const refresh = () => {
    if (enabled && !operationLockRef.current) void query.refetch();
  };

  return {
    count,
    busy,
    canRun,
    loading: query.isFetching,
    failed: unknown,
    incomplete: localFeedback?.incomplete ?? false,
    run,
    refresh,
  };
}

/** Load the mobile-only query and operation outside the desktop's first-load graph. */
export default function InboxMarkAllRead(options: Parameters<typeof useInboxMarkAllRead>[0]) {
  const t = useT('mailbox.inbox.markAllRead');
  const state = useInboxMarkAllRead(options);
  return createElement(
    'div',
    { className: 'shrink-0 space-y-1 border-b border-border px-3 py-2 lg:hidden' },
    createElement(
      'div',
      { className: 'flex flex-wrap items-center justify-between gap-2' },
      createElement(
        'span',
        { role: 'status', className: 'text-xs text-text-secondary' },
        `${t('count')}: `,
        state.loading ? t('loading') : state.count ?? t('unknown')
      ),
      createElement(
        Button,
        {
          type: 'button',
          variant: 'outline',
          className: 'min-h-11 min-w-11',
          disabled: !state.canRun,
          'aria-busy': state.busy,
          onClick: () => void state.run(),
        },
        t(state.busy ? 'busy' : 'action')
      )
    ),
    state.incomplete || state.failed
      ? createElement(
          'p',
          { role: 'alert', className: 'text-xs text-text-secondary' },
          t(state.failed ? 'failed' : 'incomplete')
        )
      : null
  );
}
