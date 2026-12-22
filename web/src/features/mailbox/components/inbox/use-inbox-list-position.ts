'use client';

import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';

/** Where the list stood: the scroll offset, and the first visible row with its offset in the pane. */
interface ListPosition {
  scrollTop: number;
  anchor: number | null;
  offset: number;
}

/** Distances below the pane's top edge probed for the first visible row, past any gap between rows. */
const PROBES = [1, 8, 24, 48];

const top = (element: Element) => element.getBoundingClientRect().top;

function scrollPane(listId: string) {
  return document.getElementById(listId)?.querySelector<HTMLElement>('[data-scroll-pane]') ?? null;
}

/**
 * Keeps the scroll position of the inbox list across a trip to the open mail on a narrow screen,
 * where the list is hidden and the browser forgets its scroll offset.
 *
 * Only one position is held, for the list being shown: changing the organization, mailbox, or any
 * filter drops it and shows the new list from the top. The position is taken from the scroll pane
 * as it scrolls and as a mail opens (a hidden pane sends no scroll events and has no rows in view)
 * and put back, anchored on the row that was at the top (else at the same offset), once the list shows again; focus
 * restoration and `scrollIntoView` run later and leave it alone.
 */
export function useInboxListPosition({
  listId,
  scope,
  hidden,
}: {
  listId: string;
  /** Identifies the listing; a different one never inherits the position. */
  scope: string;
  /** Whether the list is hidden by the open mail, as on a narrow screen. */
  hidden: boolean;
}) {
  const position = useRef<ListPosition | null>(null);

  // Costs a few measurements however many rows are loaded: the row under the pane's top edge is
  // found by hit testing, not by walking the list.
  const save = useCallback(() => {
    const pane = scrollPane(listId);
    if (!pane) return;
    const box = pane.getBoundingClientRect();
    let anchor: HTMLElement | null = null;
    for (const probe of PROBES) {
      anchor =
        document.elementFromPoint(box.left + box.width / 2, box.top + probe)?.closest<HTMLElement>(
          '[data-row-id]'
        ) ?? null;
      if (anchor && pane.contains(anchor)) break;
      anchor = null;
    }
    position.current = {
      scrollTop: pane.scrollTop,
      anchor: anchor ? Number(anchor.dataset.rowId) : null,
      offset: anchor ? top(anchor) - box.top : 0,
    };
  }, [listId]);

  // The list also hides when the window narrows with a mail open, and by then its offset is gone
  // (reading it already shows the hidden layout), so the position follows the scrolling instead.
  useEffect(() => {
    // Scroll events do not bubble; capturing reaches the pane even before it exists. They come at
    // most once a frame.
    const onScroll = (event: Event) => {
      if (event.target === scrollPane(listId)) save();
    };
    document.addEventListener('scroll', onScroll, true);
    return () => document.removeEventListener('scroll', onScroll, true);
  }, [listId, save]);

  // Showing again after a visit to the open mail puts the list back where it was.
  useLayoutEffect(() => {
    const held = position.current;
    const pane = scrollPane(listId);
    if (hidden || !held || !pane) return;
    // The anchor row keeps its place; when it left the list, the old offset stands.
    const target =
      held.anchor === null ? null : pane.querySelector(`[data-row-id="${String(held.anchor)}"]`);
    if (target) pane.scrollTop += top(target) - top(pane) - held.offset;
    else pane.scrollTop = held.scrollTop; // the browser keeps it within the list's current height
  }, [hidden, listId]);

  // A new listing starts at the top, whatever the previous one had scrolled to.
  useLayoutEffect(() => {
    position.current = null;
    const pane = scrollPane(listId);
    if (pane) pane.scrollTop = 0;
  }, [scope, listId]);

  return save;
}
