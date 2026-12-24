import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Fragment, useId, useLayoutEffect, useSyncExternalStore } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { NextIntlClientProvider, type AbstractIntlMessages } from 'next-intl';

import { InboxReadingSection } from '@/features/mailbox/components/inbox/inbox-reading-section';
import { InboxList } from '@/features/mailbox/components/inbox-list';
import { inboxItemSchema } from '@/features/mailbox/schemas';
import { messages } from '@/i18n/modules';
import type { InboxReaderNavigation } from '@/features/mailbox/components/inbox-reading-pane';
import { InboxWorkspace } from '@/features/mailbox/components/inbox-workspace';
import { mailboxService } from '@/features/mailbox/services/mailbox-service';
import type { InboxCounts, InboxItem, MailMessage, Mailbox } from '@/features/mailbox/types';

// The hooks are loaded on demand, so the whole-inbox tests below, which use only what the
// inbox already offered, run and judge behavior on a tree that lacks these modules.
type PositionModule = typeof import('@/features/mailbox/components/inbox/use-inbox-list-position');
type NavigationModule =
  typeof import('@/features/mailbox/components/inbox/use-inbox-mobile-navigation');
let useInboxListPosition: PositionModule['useInboxListPosition'];
let useInboxMobileNavigation: NavigationModule['useInboxMobileNavigation'];
let useNarrowViewport: NavigationModule['useNarrowViewport'];

const ROW_HEIGHT = 50;
const ROW_INSET = 12;
const PANE_HEIGHT = 600;

/** A history stack behind a router whose push, replace, and back stay apart, as in Next.js. */
const history = vi.hoisted(() => {
  const listeners = new Set<() => void>();
  const stack = { entries: [] as string[], index: 0 };
  const show = () => {
    window.history.replaceState(null, '', stack.entries[stack.index]);
    for (const listener of listeners) listener();
  };
  /** While set, a push waits uncommitted and any later replace cancels it, as in Next.js. */
  const pending = { hold: false, url: null as string | null };
  return {
    listeners,
    stack,
    pending,
    push: vi.fn((url: string) => {
      if (pending.hold) {
        pending.url = url;
        return;
      }
      stack.entries = [...stack.entries.slice(0, stack.index + 1), url];
      stack.index += 1;
      show();
    }),
    replace: vi.fn((url: string) => {
      pending.url = null;
      stack.entries[stack.index] = url;
      show();
    }),
    /** What the router's `back` and the browser's or system's Back both do. */
    back: vi.fn(() => {
      stack.index = Math.max(0, stack.index - 1);
      show();
    }),
    reset(url: string) {
      pending.hold = false;
      pending.url = null;
      stack.entries = [url];
      stack.index = 0;
      window.history.replaceState(null, '', url);
    },
  };
});

vi.mock('next/navigation', async () => {
  const { useSyncExternalStore: useStore } = await import('react');
  const router = { push: history.push, replace: history.replace, back: history.back };
  const subscribe = (listener: () => void) => {
    history.listeners.add(listener);
    return () => history.listeners.delete(listener);
  };
  return {
    useRouter: () => router,
    usePathname: () => window.location.pathname,
    useSearchParams: () =>
      new URLSearchParams(
        useStore(
          subscribe,
          () => window.location.search,
          () => ''
        )
      ),
  };
});
/**
 * Holds the reading pane's first render while `readerGate.promise` is set, so a test decides when
 * the reader "finishes loading" instead of depending on whether the lazy chunk was already cached.
 */
const readerGate = vi.hoisted(() => ({ promise: null as Promise<void> | null }));
vi.mock('@/features/mailbox/components/inbox-reading-pane', async importOriginal => {
  const original =
    await importOriginal<typeof import('@/features/mailbox/components/inbox-reading-pane')>();
  const { createElement, use } = await import('react');
  const Gated = (props: React.ComponentProps<typeof original.InboxReadingPane>) => {
    if (readerGate.promise) use(readerGate.promise);
    return createElement(original.InboxReadingPane, props);
  };
  return { ...original, InboxReadingPane: Gated };
});
vi.mock('sonner', () => ({
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock('@/features/organization/hooks/use-organizations', () => ({
  useOrganizations: () => ({
    data: {
      items: [{ id: 10, name: 'Acme', slug: 'acme', role: 'owner' }],
      meta: { page: 1, per_page: 20, total: 1, total_pages: 1 },
    },
    isPending: false,
    error: null,
    refetch: vi.fn(),
  }),
  useOrganizationMembers: () => ({
    data: { items: [], meta: { page: 1, per_page: 20, total: 0, total_pages: 1 } },
    isPending: false,
    error: null,
    refetch: vi.fn(),
  }),
  useCreateOrganization: () => ({ mutate: vi.fn(), reset: vi.fn(), isPending: false, error: null }),
}));
vi.mock('@/config/features', async importOriginal => {
  const original = await importOriginal<typeof import('@/config/features')>();
  return {
    ...original,
    isWebFeatureEnabled: (feature: Parameters<typeof original.isWebFeatureEnabled>[0]) =>
      feature === 'setting' || feature === 'notification'
        ? false
        : original.isWebFeatureEnabled(feature),
  };
});
vi.mock('@/features/mailbox/hooks/use-external-mail', () => ({
  useExternalMailConnectors: () => ({ data: [], isPending: false, isError: false }),
  useExternalMailConnections: () => ({ data: [], isPending: false, isError: false }),
}));
vi.mock('@/features/mailbox/hooks/use-mail-drafts', () => ({
  useMailDrafts: () => ({ data: [], isPending: false }),
  useOpenMailDraft: () => ({ mutate: vi.fn(), isPending: false }),
}));
vi.mock('@/features/mailbox/hooks/use-thread-assignment', () => ({
  useThreadAssignment: () => ({ data: undefined, isSuccess: false }),
  useSaveThreadAssignment: () => ({ mutate: vi.fn(), isPending: false, isError: false }),
}));
vi.mock('@/features/mailbox/hooks/use-thread-notes', () => ({
  useThreadNotes: () => ({ data: undefined, isSuccess: false }),
  useAddThreadNote: () => ({ mutate: vi.fn(), isPending: false, isError: false }),
  useDeleteThreadNote: () => ({ mutate: vi.fn(), isPending: false, isError: false }),
}));

/** Media queries the test flips; the width decides which layout the page is in. */
const media = {
  narrow: true,
  listeners: new Set<() => void>(),
  set(narrow: boolean) {
    media.narrow = narrow;
    act(() => {
      for (const listener of media.listeners) listener();
    });
  },
};

const useSearch = () =>
  new URLSearchParams(useSyncExternalStore(subscribe, () => window.location.search));
function subscribe(listener: () => void) {
  history.listeners.add(listener);
  return () => history.listeners.delete(listener);
}

/**
 * The inbox's list and reader as far as navigation and scrolling go. jsdom has no layout, so the
 * rows sit 50px apart and a hidden list loses its offset, as a `display: none` pane does.
 */
function Harness({
  ids,
  scope = 'a',
  slots = false,
}: {
  ids: number[];
  scope?: string;
  /** Rows in `li` slots with a controls strip below, as on a phone. */
  slots?: boolean;
}) {
  const listId = useId();
  const params = useSearch();
  const narrow = useNarrowViewport();
  const rawOpen = params.get('open');
  const openId = rawOpen === null ? null : Number(rawOpen);
  const open = openId !== null;
  // Declared before the hooks so that it runs first, as the browser's own change does.
  useLayoutEffect(() => {
    const pane = document.getElementById(listId)?.querySelector<HTMLElement>('[data-scroll-pane]');
    if (!pane) return;
    pane.dataset.hidden = narrow && open ? 'true' : '';
    if (narrow && open) pane.scrollTop = 0;
  });
  const savePosition = useInboxListPosition({ listId, scope, hidden: narrow && open });
  const { openRow, closeRow } = useInboxMobileNavigation({
    openId,
    narrow,
    scope,
    savePosition,
    changeParams: (change, { push = false } = {}) => {
      const next = new URLSearchParams(window.location.search);
      change(next);
      const query = next.toString();
      const url = query ? `/inbox?${query}` : '/inbox';
      if (push) history.push(url);
      else history.replace(url);
    },
  });
  return (
    <div>
      <section id={listId}>
        <div
          data-scroll-pane=""
          ref={pane => {
            if (!pane || Object.getOwnPropertyDescriptor(pane, 'clientHeight')) return;
            let top = 0;
            Object.defineProperty(pane, 'scrollTop', {
              configurable: true,
              get: () => top,
              set: (value: number) => {
                top = Math.max(0, value);
              },
            });
            Object.defineProperty(pane, 'clientHeight', {
              configurable: true,
              get: () => (pane.dataset.hidden ? 0 : PANE_HEIGHT),
            });
          }}
        >
          {ids.map(id => {
            const row = (
              <div role="option" aria-selected={id === openId} data-row-id={id}>
                <button type="button" onClick={() => openRow(id)}>
                  open {id}
                </button>
              </div>
            );
            return slots ? (
              <li key={id} data-slot="">
                {row}
                <div data-controls="">controls {id}</div>
              </li>
            ) : (
              <Fragment key={id}>{row}</Fragment>
            );
          })}
        </div>
      </section>
      {open ? (
        <article>
          <button type="button" onClick={closeRow}>
            back
          </button>
          <button type="button" onClick={() => openRow(openId + 1)}>
            next
          </button>
        </article>
      ) : null}
    </div>
  );
}

function mailRow() {
  return inboxItemSchema.parse({
    id: 5,
    mailbox_id: 1,
    direction: 'inbound',
    status: 'received',
    from: { address: 'bob@example.com', name: 'Bob' },
    to: ['me@example.com'],
    cc: [],
    subject: 'Subject 5',
    read: true,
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
    thread_id: 5,
    trashed_at: null,
    mailbox_address: 'me@example.com',
    role_id: null,
    snippet: 'Snippet 5',
  });
}

function pane() {
  return document.querySelector<HTMLElement>('[data-scroll-pane]')!;
}
function scrollTo(top: number) {
  act(() => {
    pane().scrollTop = top;
    fireEvent.scroll(pane());
  });
}
function browserBack() {
  act(() => history.back());
}
const rowIds = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, index) => from + index);

describe('inbox mobile navigation', () => {
  beforeAll(async () => {
    const dir = '@/features/mailbox/components/inbox/';
    // Named at run time: a missing module fails these tests, not the loading of the whole file.
    ({ useInboxListPosition } = (await import(
      /* @vite-ignore */ `${dir}use-inbox-list-position`
    )) as PositionModule);
    ({ useInboxMobileNavigation, useNarrowViewport } = (await import(
      /* @vite-ignore */ `${dir}use-inbox-mobile-navigation`
    )) as NavigationModule);
  });
  beforeEach(() => {
    history.push.mockClear();
    history.replace.mockClear();
    history.back.mockClear();
    history.reset('/inbox?view=unread&q=invoice');
    media.narrow = true;
    media.listeners.clear();
    vi.mocked(window.matchMedia).mockImplementation(
      query =>
        ({
          get matches() {
            return media.narrow;
          },
          media: query,
          addEventListener: (_type: string, listener: () => void) => media.listeners.add(listener),
          removeEventListener: (_type: string, listener: () => void) =>
            media.listeners.delete(listener),
        }) as unknown as MediaQueryList
    );
    // Rows 50px apart, the pane at the top of the page.
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: HTMLElement
    ) {
      // The pane is 400px wide and its rows sit inside the list's 12px side padding.
      const box = (top: number, height: number, inset = 0) =>
        ({
          top,
          bottom: top + height,
          height,
          left: inset,
          right: 400 - inset,
          width: 400 - 2 * inset,
          x: inset,
          y: top,
        }) as DOMRect;
      const container = this.closest<HTMLElement>('[data-scroll-pane]');
      if (this.dataset.slot !== undefined && container) {
        const index = Array.from(container.querySelectorAll('[data-slot]')).indexOf(this);
        return box(index * 2 * ROW_HEIGHT - container.scrollTop, 2 * ROW_HEIGHT, ROW_INSET);
      }
      if (this.dataset.rowId !== undefined && container) {
        const index = Array.from(container.querySelectorAll('[data-row-id]')).indexOf(this);
        return box(index * ROW_HEIGHT - container.scrollTop, ROW_HEIGHT, ROW_INSET);
      }
      return box(0, this.dataset.scrollPane === undefined ? 0 : PANE_HEIGHT);
    });
  });
  // jsdom has no hit testing: the row under a point, at the rows' 50px spacing.
  beforeEach(() => {
    Object.defineProperty(document, 'elementFromPoint', {
      configurable: true,
      value: (x: number, y: number) => {
        // Only the rows are hit; the list's side padding is not a row.
        if (x < ROW_INSET || x > 400 - ROW_INSET) return null;
        const container = document.querySelector<HTMLElement>('[data-scroll-pane]');
        const at = y + (container?.scrollTop ?? 0);
        const slots = container ? Array.from(container.querySelectorAll('[data-slot]')) : [];
        if (slots.length > 0) {
          // A slot is the row (top half) and its controls strip (bottom half).
          const slot = slots[Math.floor(at / (2 * ROW_HEIGHT))];
          const lower = at % (2 * ROW_HEIGHT) >= ROW_HEIGHT;
          return slot?.querySelector(lower ? '[data-controls]' : '[data-row-id]') ?? null;
        }
        const rows = container ? Array.from(container.querySelectorAll('[data-row-id]')) : [];
        return rows[Math.floor(at / ROW_HEIGHT)] ?? null;
      },
    });
  });
  afterEach(() => {
    Reflect.deleteProperty(document, 'elementFromPoint');
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('opens a mail from the list with one history entry; the page button and the browser both return', () => {
    render(<Harness ids={rowIds(1, 40)} />);
    for (let trip = 0; trip < 3; trip += 1) {
      scrollTo(500);
      fireEvent.click(screen.getByRole('button', { name: 'open 12' }));
      expect(history.push).toHaveBeenCalledTimes(trip + 1);
      expect(window.location.search).toBe('?view=unread&q=invoice&open=12');
      expect(history.stack.entries).toHaveLength(2);
      expect(pane().scrollTop).toBe(0);

      if (trip % 2 === 0) fireEvent.click(screen.getByRole('button', { name: 'back' }));
      else browserBack();
      expect(window.location.search).toBe('?view=unread&q=invoice');
      expect(history.stack.index).toBe(0);
      expect(Math.abs(pane().scrollTop - 500)).toBeLessThanOrEqual(1);
    }
    // Neither return left the page: no replace, and the address kept its search and filters.
    expect(history.replace).not.toHaveBeenCalled();
  });

  it('keeps the first row and one history entry when another row is tapped before the address commits', () => {
    render(<Harness ids={rowIds(1, 40)} />);
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'open 3' }));
      fireEvent.click(screen.getByRole('button', { name: 'open 4' }));
    });
    expect(history.push).toHaveBeenCalledTimes(1);
    // A real router lets a later replace supersede the pending push and loses the entry.
    expect(history.replace).not.toHaveBeenCalled();
    expect(history.stack.entries).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'back' }));
    expect(history.stack.index).toBe(0);
  });

  it('sends no second navigation when the same row is double-tapped before the address commits', () => {
    render(<Harness ids={rowIds(1, 40)} />);
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'open 3' }));
      fireEvent.click(screen.getByRole('button', { name: 'open 3' }));
    });
    expect(history.push).toHaveBeenCalledTimes(1);
    expect(history.replace).not.toHaveBeenCalled();
    expect(history.stack.entries).toHaveLength(2);
  });

  it.each([
    ['search', '/inbox?view=unread&q=other'],
    ['filter', '/inbox?view=unread&q=invoice&unread=1'],
  ])('opens a mail again after a %s change cancelled the first open', (_name, url) => {
    const { rerender } = render(<Harness ids={rowIds(1, 40)} />);
    history.pending.hold = true;
    fireEvent.click(screen.getByRole('button', { name: 'open 3' }));
    expect(history.push).toHaveBeenCalledTimes(1);
    // The list scope changes before the push commits: the router drops the push.
    act(() => history.replace(url));
    rerender(<Harness ids={rowIds(1, 40)} scope="b" />);
    history.pending.hold = false;
    fireEvent.click(screen.getByRole('button', { name: 'open 4' }));
    expect(history.push).toHaveBeenCalledTimes(2);
    expect(window.location.search).toContain('open=4');
    fireEvent.click(screen.getByRole('button', { name: 'back' }));
    expect(window.location.search).not.toContain('open=');
  });

  it('keeps stepping between mails inside the one entry', () => {
    render(<Harness ids={rowIds(1, 40)} />);
    scrollTo(300);
    fireEvent.click(screen.getByRole('button', { name: 'open 7' }));
    fireEvent.click(screen.getByRole('button', { name: 'next' }));
    fireEvent.click(screen.getByRole('button', { name: 'next' }));
    expect(window.location.search).toContain('open=9');
    expect(history.push).toHaveBeenCalledTimes(1);
    expect(history.stack.entries).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'back' }));
    expect(history.stack.index).toBe(0);
    expect(Math.abs(pane().scrollTop - 300)).toBeLessThanOrEqual(1);
  });

  it('keeps the visible row in place when mail arrives or leaves during the visit', () => {
    const { rerender } = render(<Harness ids={rowIds(10, 49)} />);
    scrollTo(520);
    fireEvent.click(screen.getByRole('button', { name: 'open 25' }));
    // Two new mails on top: the row that was first in view is now two rows lower.
    rerender(<Harness ids={[101, 102, ...rowIds(10, 49)]} />);
    fireEvent.click(screen.getByRole('button', { name: 'back' }));
    expect(Math.abs(pane().scrollTop - (520 + 2 * ROW_HEIGHT))).toBeLessThanOrEqual(1);

    // The row that was first in view leaves: the one that took its place is.
    const anchor = Math.floor(pane().scrollTop / ROW_HEIGHT);
    const ids = [101, 102, ...rowIds(10, 49)];
    const gone = ids[anchor];
    const before = pane().scrollTop;
    fireEvent.click(screen.getByRole('button', { name: `open ${String(ids[anchor + 5])}` }));
    rerender(<Harness ids={ids.filter(id => id !== gone)} />);
    fireEvent.click(screen.getByRole('button', { name: 'back' }));
    expect(Math.abs(pane().scrollTop - before)).toBeLessThanOrEqual(1);
  });

  it('keeps the row in place when the list stood on a row controls strip and mail arrived', () => {
    const { rerender } = render(<Harness ids={rowIds(10, 49)} slots />);
    // 570 = row 5 of 100px slots at 70px: the pane's top edge is on its controls strip.
    scrollTo(570);
    fireEvent.click(screen.getByRole('button', { name: 'open 20' }));
    rerender(<Harness ids={[101, 102, ...rowIds(10, 49)]} slots />);
    fireEvent.click(screen.getByRole('button', { name: 'back' }));
    expect(Math.abs(pane().scrollTop - (570 + 2 * 2 * ROW_HEIGHT))).toBeLessThanOrEqual(1);
  });

  it('does not let a scroll event from the hidden list replace the saved position', () => {
    render(<Harness ids={rowIds(1, 40)} />);
    scrollTo(500);
    fireEvent.click(screen.getByRole('button', { name: 'open 12' }));
    // The event that was pending when the mail opened, and one after the list lost its size.
    fireEvent.scroll(pane());
    fireEvent.click(screen.getByRole('button', { name: 'back' }));
    expect(Math.abs(pane().scrollTop - 500)).toBeLessThanOrEqual(1);
  });

  it('shows a different listing from the top and never reuses the previous position', () => {
    const { rerender } = render(<Harness ids={rowIds(1, 40)} scope="inbox" />);
    scrollTo(400);
    fireEvent.click(screen.getByRole('button', { name: 'open 9' }));
    fireEvent.click(screen.getByRole('button', { name: 'back' }));
    expect(pane().scrollTop).toBe(400);
    rerender(<Harness ids={rowIds(1, 40)} scope="inbox:other-mailbox" />);
    expect(pane().scrollTop).toBe(0);
    // The old position is gone too: coming back to the first listing finds no stored offset.
    scrollTo(0);
    fireEvent.click(screen.getByRole('button', { name: 'open 3' }));
    rerender(<Harness ids={rowIds(1, 40)} scope="inbox" />);
    fireEvent.click(screen.getByRole('button', { name: 'back' }));
    expect(pane().scrollTop).toBe(0);
  });

  it('returns to the scroll offset when every listed row was replaced during the visit', () => {
    const { rerender } = render(<Harness ids={rowIds(1, 60)} />);
    scrollTo(500);
    fireEvent.click(screen.getByRole('button', { name: 'open 12' }));
    rerender(<Harness ids={rowIds(101, 160)} />);
    fireEvent.click(screen.getByRole('button', { name: 'back' }));
    expect(Math.abs(pane().scrollTop - 500)).toBeLessThanOrEqual(1);
  });

  it('records only a few measurements per scroll, however many rows are loaded', () => {
    render(<Harness ids={rowIds(1, 500)} />);
    const measure = vi.mocked(HTMLElement.prototype.getBoundingClientRect);
    measure.mockClear();
    scrollTo(5000);
    expect(measure.mock.calls.length).toBeLessThanOrEqual(4);
  });

  it('replaces the address on a wide screen and closes without leaving the page entry', () => {
    media.narrow = false;
    render(<Harness ids={rowIds(1, 40)} />);
    fireEvent.click(screen.getByRole('button', { name: 'open 4' }));
    expect(history.push).not.toHaveBeenCalled();
    expect(history.replace).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'back' }));
    expect(history.back).not.toHaveBeenCalled();
    expect(history.stack.entries).toEqual(['/inbox?view=unread&q=invoice']);
  });

  it('closes a mail the page was entered on without leaving the mailbox', () => {
    history.reset('/inbox?view=unread&q=invoice&open=5');
    render(<Harness ids={rowIds(1, 40)} />);
    fireEvent.click(screen.getByRole('button', { name: 'back' }));
    expect(history.back).not.toHaveBeenCalled();
    expect(history.stack.entries).toEqual(['/inbox?view=unread&q=invoice']);
  });

  it('keeps the position when the window widens and narrows with a mail open', () => {
    media.narrow = false;
    render(<Harness ids={rowIds(1, 40)} />);
    scrollTo(350);
    fireEvent.click(screen.getByRole('button', { name: 'open 8' }));
    expect(history.push).not.toHaveBeenCalled();
    // Narrow: the list hides and loses its offset; wide again: it is where it was.
    media.set(true);
    expect(pane().scrollTop).toBe(0);
    media.set(false);
    expect(Math.abs(pane().scrollTop - 350)).toBeLessThanOrEqual(1);
    expect(window.location.search).toContain('open=8');
    // Narrow again: the same mail is open, and Back (page-closed, nothing added) returns.
    media.set(true);
    expect(window.location.search).toContain('open=8');
    fireEvent.click(screen.getByRole('button', { name: 'back' }));
    expect(history.stack.index).toBe(0);
    expect(Math.abs(pane().scrollTop - 350)).toBeLessThanOrEqual(1);
  });
});

describe('inbox reading section while the reader loads', () => {
  afterEach(() => {
    readerGate.promise = null;
  });

  it('already offers the page Back button', async () => {
    const onClose = vi.fn();
    let release = () => undefined as void;
    readerGate.promise = new Promise<void>(resolve => {
      release = resolve;
    });
    render(
      <NextIntlClientProvider
        locale="en-US"
        timeZone="UTC"
        messages={messages as unknown as AbstractIntlMessages}
      >
        <InboxReadingSection
          openItem={mailRow()}
          openMailbox={null}
          timeZone="UTC"
          externalProvider={null}
          roleName={null}
          navigation={{ onClose } as unknown as InboxReaderNavigation}
          onUnavailable={() => undefined}
          actionsRef={{ current: null }}
          triageEnabled={false}
          triageMenuOpen={false}
          onTriageMenuOpenChange={() => undefined}
          onUseTriageDraft={() => undefined}
        />
      </NextIntlClientProvider>
    );
    const back = screen.getByRole('button', { name: 'Back to list' });
    // A phone's main touch target is at least 44 CSS px (min-h-11 = 2.75rem).
    expect(back.className).toContain('min-h-11');
    fireEvent.click(back);
    expect(onClose).toHaveBeenCalledTimes(1);
    // The reader itself has not rendered; once it does, its own Back replaces the placeholder.
    expect(screen.queryByRole('toolbar')).toBeNull();
    readerGate.promise = null;
    release();
    await waitFor(() =>
      expect(screen.getAllByRole('button', { name: 'Back to list' })).toHaveLength(1)
    );
  });
});

describe('inbox list focus on return', () => {
  it('puts focus back on the row without scrolling the list', () => {
    const row = mailRow();
    const list = (selectedId: number | null) => (
      <NextIntlClientProvider
        locale="en-US"
        timeZone="UTC"
        messages={messages as unknown as AbstractIntlMessages}
      >
        <InboxList
          label="Inbox"
          pages={[{ items: [row], meta: { per_page: 20, has_more: false, next_cursor: null } }]}
          sendable={new Set()}
          timeZone="UTC"
          selectedId={selectedId}
          onOpen={() => undefined}
          onFilterMailbox={() => undefined}
          onLoadMore={() => undefined}
          hasMore={false}
          showMailbox={false}
        />
      </NextIntlClientProvider>
    );
    const { rerender } = render(list(5));
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    rerender(list(null));
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
  });
});

const mailbox: Mailbox = {
  id: 118,
  address: 'alice@external.example',
  display_name: 'Alice External',
  type: 'personal',
  origin: 'connected',
  owner_user_id: 1,
  awaiting_handover: false,
  sealed_before: null,
  webhooks_enabled: false,
  role_id: null,
  unread_count: 0,
  access: {
    view: true,
    send: true,
    organize: true,
    manage_members: false,
    administer: false,
    see_history: false,
  },
  created_at: '2026-11-20T09:00:00Z',
};

function inboxRow(id: number): InboxItem {
  return {
    ...mailRow(),
    id,
    mailbox_id: mailbox.id,
    subject: `Subject ${String(id)}`,
    snippet: `Snippet ${String(id)}`,
    thread_id: id,
    mailbox_address: mailbox.address,
    to: [mailbox.address],
    read: true,
    thread: { message_count: 1, unread: false, starred: false, message_ids: [id], label_ids: [] },
  };
}

function message(id: number): MailMessage {
  return {
    ...inboxRow(id),
    bcc: [],
    text_body: `Body ${String(id)}`,
    html_body: '',
    message_id: `<msg-${String(id)}@example.com>`,
    in_reply_to: '',
    events: [],
    attachments: [],
  } as unknown as MailMessage;
}

const counts: InboxCounts = {
  views: { all_unread: 0, today: 0, today_unread: 0, pending: 0, sent_waiting: 0 },
  roles: [],
  ungrouped_unread: 0,
  mailboxes: [{ mailbox_id: mailbox.id, unread: 0 }],
  today_starts_at: '2026-11-20T00:00:00Z',
  today_ends_at: '2026-11-21T00:00:00Z',
  triage: null,
};

const LIST_URL = '/mail?org=10&box=118&q=invoice';

/**
 * The whole inbox, entered through `InboxWorkspace`, with only the network and the browser's
 * layout and history replaced. jsdom has no layout: rows sit 50px apart in a 600px pane, and a
 * pane whose list is covered by an open mail on a narrow screen (`display: none`) reads 0.
 */
// These render the whole inbox and one waits out the navigation lock (up to 4s), so they
// outlast Vitest's default 5s under the parallel full-suite load.
describe('inbox workspace on a phone', { timeout: 30_000 }, () => {
  const offsets = new WeakMap<Element, number>();
  const covered = (element: Element) =>
    element.hasAttribute('data-scroll-pane') &&
    media.narrow &&
    new URLSearchParams(window.location.search).has('open');
  const original = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollTop');

  beforeAll(async () => {
    await import('@/features/mailbox/components/inbox-reading-pane');
  });

  beforeEach(() => {
    history.push.mockClear();
    history.replace.mockClear();
    history.back.mockClear();
    history.reset(LIST_URL);
    media.narrow = true;
    media.listeners.clear();
    vi.mocked(window.matchMedia).mockImplementation(
      query =>
        ({
          get matches() {
            return media.narrow;
          },
          media: query,
          addEventListener: (_type: string, listener: () => void) => media.listeners.add(listener),
          removeEventListener: (_type: string, listener: () => void) =>
            media.listeners.delete(listener),
        }) as unknown as MediaQueryList
    );
    Object.defineProperty(Element.prototype, 'scrollTop', {
      configurable: true,
      get(this: Element) {
        if (covered(this)) offsets.set(this, 0);
        return offsets.get(this) ?? 0;
      },
      set(this: Element, value: number) {
        if (!covered(this)) offsets.set(this, Math.max(0, value));
      },
    });
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: HTMLElement
    ) {
      const box = (top: number, height: number, inset = 0) =>
        ({
          top,
          bottom: top + height,
          height,
          left: inset,
          right: 400 - inset,
          width: 400 - 2 * inset,
          x: inset,
          y: top,
        }) as DOMRect;
      const container = this.closest<HTMLElement>('[data-scroll-pane]');
      if (this.dataset.rowId !== undefined && container) {
        const index = Array.from(container.querySelectorAll('[data-row-id]')).indexOf(this);
        return box(index * ROW_HEIGHT - container.scrollTop, ROW_HEIGHT, ROW_INSET);
      }
      return box(0, this.hasAttribute('data-scroll-pane') ? PANE_HEIGHT : 0);
    });
    Object.defineProperty(Element.prototype, 'clientHeight', {
      configurable: true,
      get(this: Element) {
        if (!this.hasAttribute('data-scroll-pane')) return 0;
        return covered(this) ? 0 : PANE_HEIGHT;
      },
    });
    Object.defineProperty(document, 'elementFromPoint', {
      configurable: true,
      value: (x: number, y: number) => {
        if (x < ROW_INSET || x > 400 - ROW_INSET) return null;
        const container = document.querySelector<HTMLElement>('[data-scroll-pane]');
        const rows = container ? Array.from(container.querySelectorAll('[data-row-id]')) : [];
        return rows[Math.floor((y + (container?.scrollTop ?? 0)) / ROW_HEIGHT)] ?? null;
      },
    });

    const ids = rowIds(1, 40);
    vi.spyOn(mailboxService, 'list').mockResolvedValue([mailbox]);
    vi.spyOn(mailboxService, 'domains').mockResolvedValue([]);
    vi.spyOn(mailboxService, 'listRoles').mockResolvedValue([]);
    vi.spyOn(mailboxService, 'listInbox').mockResolvedValue({
      items: ids.map(inboxRow),
      meta: { per_page: 50, has_more: false, next_cursor: null },
    });
    vi.spyOn(mailboxService, 'inboxCounts').mockResolvedValue(counts);
    vi.spyOn(mailboxService, 'getThread').mockImplementation(
      async (_orgId, _mailboxId, messageId: number) => [message(messageId)]
    );
  });

  afterEach(() => {
    Reflect.deleteProperty(document, 'elementFromPoint');
    Reflect.deleteProperty(Element.prototype, 'clientHeight');
    if (original) Object.defineProperty(Element.prototype, 'scrollTop', original);
    vi.restoreAllMocks();
  });

  async function renderInbox() {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    render(
      <QueryClientProvider client={client}>
        <NextIntlClientProvider
          locale="en-US"
          timeZone="UTC"
          messages={messages as unknown as AbstractIntlMessages}
        >
          <InboxWorkspace />
        </NextIntlClientProvider>
      </QueryClientProvider>
    );
    await screen.findByRole('option', { name: /Subject 1\b/u });
  }
  const openMail = async (id: number) => {
    fireEvent.click(
      screen.getByRole('option', { name: new RegExp(`Subject ${String(id)}\\b`, 'u') })
    );
    await screen.findByText(`Body ${String(id)}`);
  };

  it('returns to the scrolled list by the page button and by the browser, one entry per visit', async () => {
    await renderInbox();
    for (let trip = 0; trip < 3; trip += 1) {
      scrollTo(500);
      await openMail(12);
      // One history entry for the mail, and the search stays in the address.
      expect(history.push).toHaveBeenCalledTimes(trip + 1);
      expect(history.stack.entries).toHaveLength(2);
      expect(window.location.search).toBe('?org=10&box=118&q=invoice&open=12');

      if (trip % 2 === 0) fireEvent.click(screen.getByRole('button', { name: 'Back to list' }));
      else browserBack();
      await waitFor(() => expect(window.location.search).toBe('?org=10&box=118&q=invoice'));
      expect(history.stack.index).toBe(0);
      expect(Math.abs(pane().scrollTop - 500)).toBeLessThanOrEqual(1);
    }
    expect(history.replace).not.toHaveBeenCalled();
  });

  it('keeps stepping between mails inside the one entry', async () => {
    await renderInbox();
    scrollTo(300);
    await openMail(7);
    fireEvent.click(screen.getByRole('button', { name: /Next/u }));
    await screen.findByText('Body 8');
    expect(history.push).toHaveBeenCalledTimes(1);
    expect(history.stack.entries).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Back to list' }));
    await waitFor(() => expect(window.location.search).not.toContain('open='));
    expect(history.stack.index).toBe(0);
    expect(Math.abs(pane().scrollTop - 300)).toBeLessThanOrEqual(1);
  });

  it('shows a different search from the top, not at the previous position', async () => {
    await renderInbox();
    scrollTo(400);
    await openMail(9);
    fireEvent.click(screen.getByRole('button', { name: 'Back to list' }));
    await waitFor(() => expect(window.location.search).not.toContain('open='));
    expect(Math.abs(pane().scrollTop - 400)).toBeLessThanOrEqual(1);
    // The search box changes the address in place, as a router replace does.
    act(() => history.replace('/mail?org=10&box=118&q=receipt'));
    await waitFor(() => expect(pane().scrollTop).toBe(0));
  });

  describe.each([
    [
      're-selecting the current All tab',
      async () => void fireEvent.click(screen.getByRole('tab', { name: /^All/u })),
    ],
    ['a search change', async () => act(() => history.replace('/mail?org=10&box=118&q=receipt'))],
    [
      'a filter change',
      async () => void fireEvent.click(screen.getByRole('tab', { name: /^Unread/u })),
    ],
    [
      'a tap on a different mail',
      async () => void fireEvent.click(screen.getByRole('option', { name: /Subject 7\b/u })),
    ],
  ])('when %s cancels a push that has not committed', (name, cancel) => {
    it('lets a later tap open a mail', async () => {
      await renderInbox();
      history.pending.hold = true;
      fireEvent.click(screen.getByRole('option', { name: /Subject 3\b/u }));
      expect(history.push).toHaveBeenCalledTimes(1);
      await cancel();
      history.pending.hold = false;
      history.pending.url = null;
      await screen.findByRole('option', { name: /Subject 9\b/u });
      const tap = () => fireEvent.click(screen.getByRole('option', { name: /Subject 9\b/u }));
      if (name === 'a tap on a different mail') {
        // Ignored while the first push is on its way; the lock's timeout frees it if that never ends.
        await waitFor(
          () => {
            tap();
            expect(window.location.search).toContain('open=9');
          },
          { timeout: 4000, interval: 100 }
        );
      } else {
        tap();
        expect(window.location.search).toContain('open=9');
      }
      await screen.findByText('Body 9');
      fireEvent.click(screen.getByRole('button', { name: 'Back to list' }));
      await waitFor(() => expect(window.location.search).not.toContain('open='));
    });
  });

  /** Opens a mail whose reader never settles or fails, then returns by each route. */
  async function returnFromStuckDetail() {
    await renderInbox();
    for (let trip = 0; trip < 2; trip += 1) {
      scrollTo(500);
      fireEvent.click(screen.getByRole('option', { name: /Subject 12\b/u }));
      await screen.findByRole('button', { name: 'Back to list' });
      expect(history.push).toHaveBeenCalledTimes(trip + 1);
      expect(history.stack.entries).toHaveLength(2);
      if (trip === 0) fireEvent.click(screen.getByRole('button', { name: 'Back to list' }));
      else browserBack();
      await waitFor(() => expect(window.location.search).toBe('?org=10&box=118&q=invoice'));
      expect(history.stack.index).toBe(0);
      expect(Math.abs(pane().scrollTop - 500)).toBeLessThanOrEqual(1);
    }
  }

  it('returns by both routes while the reader code is still loading', async () => {
    readerGate.promise = new Promise<void>(() => undefined);
    try {
      await returnFromStuckDetail();
    } finally {
      readerGate.promise = null;
    }
  });

  it('returns by both routes while the mail is still loading', async () => {
    vi.spyOn(mailboxService, 'getThread').mockReturnValue(
      new Promise<MailMessage[]>(() => undefined)
    );
    await returnFromStuckDetail();
  });

  it('returns by both routes when the mail request fails', async () => {
    vi.spyOn(mailboxService, 'getThread').mockRejectedValue(new Error('network down'));
    await returnFromStuckDetail();
  });

  it('opens and closes in place on a wide screen without touching history', async () => {
    media.narrow = false;
    await renderInbox();
    await openMail(4);
    expect(history.push).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Back to list' }));
    await waitFor(() => expect(window.location.search).not.toContain('open='));
    expect(history.back).not.toHaveBeenCalled();
    expect(history.stack.entries).toHaveLength(1);
  });
});
