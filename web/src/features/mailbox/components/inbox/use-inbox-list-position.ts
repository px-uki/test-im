'use client';

import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';

/** Where the list stood: the first visible row and its distance from the top of the pane. */
interface ListPosition {
  anchor: number;
  offset: number;
  /** The row ids in list order, to find the nearest row still listed when the anchor left. */
  order: number[];
}

const top = (element: Element) => element.getBoundingClientRect().top;
const rowId = (row: HTMLElement) => Number(row.dataset.rowId);

function scrollPane(listId: string) {
  return document.getElementById(listId)?.querySelector<HTMLElement>('[data-scroll-pane]') ?? null;
}

function listedRows(pane: HTMLElement) {
  return Array.from(pane.querySelectorAll<HTMLElement>('[data-row-id]'));
}

/**
 * Keeps the scroll position of the inbox list across a trip to the open mail on a narrow screen,
 * where the list is hidden and the browser forgets its scroll offset.
 *
 * Only one position is held, for the list being shown: changing the organization, mailbox, or any
 * filter drops it and shows the new list from the top. The position is taken from the scroll pane
 * as it scrolls and as a mail opens (a hidden pane sends no scroll events and has no rows in view)
 * and put back, anchored on the row that was at the top, once the list shows again; focus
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

  const save = useCallback(() => {
    const pane = scrollPane(listId);
    if (!pane) return;
    const rows = listedRows(pane);
    // The first row that reaches into the pane.
    const anchor = rows.find(row => row.getBoundingClientRect().bottom > top(pane));
    if (anchor) {
      position.current = {
        anchor: rowId(anchor),
        offset: top(anchor) - top(pane),
        order: rows.map(rowId),
      };
    }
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
    // The anchor, or if it left the list the row that took its place, else the one before it.
    const at = held.order.indexOf(held.anchor);
    const near = [...held.order.slice(at), ...held.order.slice(0, at).reverse()];
    for (const id of near) {
      const target = pane.querySelector(`[data-row-id="${String(id)}"]`);
      if (target) {
        pane.scrollTop += top(target) - top(pane) - held.offset;
        return;
      }
    }
  }, [hidden, listId]);

  // A new listing starts at the top, whatever the previous one had scrolled to.
  useLayoutEffect(() => {
    position.current = null;
    const pane = scrollPane(listId);
    if (pane) pane.scrollTop = 0;
  }, [scope, listId]);

  return save;
}
