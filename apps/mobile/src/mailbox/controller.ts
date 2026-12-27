import type { DemoMailbox, MailMessageDetail, MailMessageSummary } from '../contracts.ts';

type Status = 'loading' | 'ready' | 'error';
export type InboxRow = MailMessageSummary & { preview: string };
interface MailboxState {
  filter: 'all' | 'unread';
  items: InboxRow[];
  listStatus: Status;
  selectedId: number | null;
  detail: MailMessageDetail | null;
  detailStatus: Status;
  position: { firstVisibleId: number | null; offset: number };
}

// App consumes this same state machine for page and Android system back.
export function createMailboxController(reader: DemoMailbox) {
  let state: MailboxState = {
    filter: 'all', items: [], listStatus: 'loading', selectedId: null,
    detail: null, detailStatus: 'ready', position: { firstVisibleId: null, offset: 0 },
  };
  let listGeneration = 0;
  let detailGeneration = 0;
  let disposed = false;
  let returnPosition: MailboxState['position'] | null = null;
  const listeners = new Set<() => void>();
  function publish(patch: Partial<MailboxState>) {
    if (disposed) return;
    state = { ...state, ...patch };
    listeners.forEach(listener => listener());
  }
  async function loadList() {
    const token = ++listGeneration;
    publish({ listStatus: 'loading', items: [] });
    try {
      const page = await reader.listInbox(state.filter === 'unread');
      // The shared summary contract has no body. Read at most six offline
      // details through the authorized reader to derive plain-text previews.
      const items = await Promise.all(page.items.map(async item => ({
        ...item, preview: (await reader.getMessage(item.id)).text_body.replace(/\s+/g, ' ').trim(),
      })));
      if (token === listGeneration) publish({ items, listStatus: 'ready' });
    } catch {
      if (token === listGeneration) publish({ listStatus: 'error' });
    }
  }
  async function readDetail(id: number) {
    const token = ++detailGeneration;
    publish({ detail: null, detailStatus: 'loading' });
    try {
      const detail = await reader.getMessage(id);
      if (token === detailGeneration) publish({ detail, detailStatus: 'ready' });
    } catch {
      if (token === detailGeneration) publish({ detailStatus: 'error' });
    }
  }
  return {
    getSnapshot: () => state,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    loadList,
    async filter(filter: MailboxState['filter']) {
      if (filter === state.filter || state.selectedId !== null || disposed) return;
      returnPosition = null;
      publish({ filter, position: { firstVisibleId: null, offset: 0 } });
      await loadList();
    },
    recordPosition(firstVisibleId: number | null, offset: number) {
      if (state.selectedId !== null || disposed) return;
      state = { ...state, position: { firstVisibleId, offset: Math.max(0, offset) } };
    },
    async open(id: number) {
      if (state.selectedId !== null || disposed) return;
      returnPosition = null;
      publish({ selectedId: id });
      await readDetail(id);
    },
    retryDetail() { return state.selectedId === null ? Promise.resolve() : readDetail(state.selectedId); },
    back() {
      if (state.selectedId === null || disposed) return false;
      ++detailGeneration;
      returnPosition = state.position;
      publish({ selectedId: null, detail: null, detailStatus: 'ready' });
      return true;
    },
    takeReturnPosition() {
      const position = returnPosition;
      returnPosition = null;
      return disposed ? null : position;
    },
    dispose() { disposed = true; ++listGeneration; ++detailGeneration; listeners.clear(); },
  };
}
