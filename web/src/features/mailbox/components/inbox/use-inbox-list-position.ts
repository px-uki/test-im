'use client';

import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';

/** Where the list stood: the scroll offset, and the first visible row's id with its offset in the pane. */
type ListPosition = [scrollTop: number, anchor: string | undefined, offset: number];

/** Distances below the pane's top edge probed for the first visible row (rows are separated by a gap). */
const PROBES = [1, 4, 8];

const top = (element: Element) => element.getBoundingClientRect().top;

/** A row's whole slot in the list: its `li` holds the row and the controls around it. */
const slot = (row: Element) => row.closest('li') ?? row;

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
  const hiddenNow = useRef(hidden);
  useLayoutEffect(() => {
    hiddenNow.current = hidden;
  }, [hidden]);

  // Costs a few measurements however many rows are loaded: the row under the pane's top edge is
  // found by hit testing, not by walking the list.
  const save = useCallback(() => {
    const pane = scrollPane(listId);
    // A hidden pane has no size and a zero offset; that is no position to keep.
    if (!pane || pane.clientHeight === 0) return;
    const box = pane.getBoundingClientRect();
    // Probe the pane's horizontal middle: the list has side padding, so its edge is no row. The
    // point may sit on the controls below a row (phone layout), which belong to its slot.
    const row = PROBES.map(dy => {
      const hit = document.elementFromPoint(box.left + box.width / 2, box.top + dy);
      return (
        hit?.closest<HTMLElement>('[data-row-id]') ??
        hit?.closest('li')?.querySelector<HTMLElement>('[data-row-id]')
      );
    }).find(Boolean);
    position.current = [pane.scrollTop, row?.dataset.rowId, row ? top(slot(row)) - box.top : 0];
  }, [listId]);

  // The list also hides when the window narrows with a mail open, and by then its offset is gone
  // (reading it already shows the hidden layout), so the position follows the scrolling instead.
  useEffect(() => {
    // Scroll events do not bubble; capturing reaches the pane even before it exists. They come at
    // most once a frame.
    const onScroll = (event: Event) => event.target === scrollPane(listId) && !hiddenNow.current && save();
    document.addEventListener('scroll', onScroll, true);
    return () => document.removeEventListener('scroll', onScroll, true);
  }, [listId, save]);

  // Showing again after a visit to the open mail puts the list back where it was.
  useLayoutEffect(() => {
    const held = position.current;
    const pane = scrollPane(listId);
    if (hidden || !held || !pane) return;
    // The anchor row keeps its place; when it left the list, the old offset stands.
    const row = held[1] && pane.querySelector(`[data-row-id="${held[1]}"]`);
    if (row) pane.scrollTop += top(slot(row)) - top(pane) - held[2];
    else pane.scrollTop = held[0]; // the browser keeps it within the list's current height
  }, [hidden, listId]);

  // A new listing starts at the top, whatever the previous one had scrolled to.
  useLayoutEffect(() => {
    position.current = null;
    const pane = scrollPane(listId);
    if (pane) pane.scrollTop = 0;
  }, [scope, listId]);

  return save;
}
