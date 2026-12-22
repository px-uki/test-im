'use client';

import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';

import { OPEN_PARAM } from '@/features/mailbox/components/inbox/inbox-url';

/** Below the 1024px (`lg`) breakpoint the list and the open mail take turns on one screen. */
export const NARROW_QUERY = '(width < 1024px)';

const narrowQuery = () => window.matchMedia(NARROW_QUERY);

/** Whether the viewport is narrow; the server and the first render answer wide. */
export function useNarrowViewport() {
  return useSyncExternalStore(
    onChange => {
      const query = narrowQuery();
      query.addEventListener('change', onChange);
      return () => query.removeEventListener('change', onChange);
    },
    () => narrowQuery().matches,
    () => false
  );
}

/** How long a tap lock may outlive its push if no signal ever ends it. */
const PUSH_LOCK_MS = 1000;

type ChangeParams = (change: (next: URLSearchParams) => void, options?: { push?: boolean }) => void;

/**
 * History for opening and closing a mail. Opening one from the list on a narrow screen adds a
 * history entry, so the browser's and the system's Back return to the list; everything else about
 * the open mail (the previous/next mail, the next row after an archive) replaces the entry. The
 * page's own Back button goes back through that entry instead of adding another one, and falls
 * back to removing the open mail from the address when the page was entered on the mail itself.
 */
export function useInboxMobileNavigation({
  openId,
  narrow,
  scope,
  changeParams,
  savePosition,
}: {
  openId: number | null;
  narrow: boolean;
  /** Identifies the list; a change replaces the address and cancels a push still on its way. */
  scope: string;
  changeParams: ChangeParams;
  /** Takes the list's scroll position just before the list hides. */
  savePosition: () => void;
}) {
  const router = useRouter();
  /** The open mail was reached from the list by adding a history entry that Back removes. */
  const added = useRef(false);
  /** A push is on its way and the address has not shown it yet; a second tap must not add another. */
  const pushing = useRef(false);
  const lockTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /**
   * Ends the push's tap lock. The router gives no signal when a replace cancels a push, so every
   * way the push can end calls this: it committed (address or scope changed), or any replace of
   * the address was made (a replace always supersedes a push still on its way), or the timeout.
   */
  const unlock = useCallback(() => {
    pushing.current = false;
    if (lockTimer.current !== null) clearTimeout(lockTimer.current);
    lockTimer.current = null;
  }, []);
  useEffect(() => unlock, [unlock]);

  // Back, or any other way to the list, ends it. A new list scope does too: its replace cancels a
  // push that has not committed, so `openId` never changes and the tap lock would stay set.
  useEffect(() => {
    added.current &&= openId !== null;
    unlock();
  }, [openId, scope, unlock]);

  const openRow = (id: number) => {
    // A second navigation sent before the first commits supersedes it, and a replace then
    // overwrites the entry the push was adding; the first tap wins.
    if (pushing.current) return;
    const push = narrow && openId === null;
    if (push) savePosition();
    added.current ||= push;
    if (push) {
      pushing.current = true;
      lockTimer.current ??= setTimeout(unlock, PUSH_LOCK_MS);
    }
    changeParams(next => next.set(OPEN_PARAM, String(id)), { push });
  };

  const closeRow = () => {
    if (!added.current) return changeParams(next => next.delete(OPEN_PARAM));
    added.current = false;
    router.back();
  };

  return { openRow, closeRow, unlock };
}
