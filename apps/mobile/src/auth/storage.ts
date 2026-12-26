import type { SessionStorage } from '../contracts.ts';

// Native code owns the single versioned key and commits before resolving.
// Never fall back to memory: that would falsely report durable login/logout.
export function createSessionStorage(bridge: SessionStorage | undefined): SessionStorage {
  function native(): SessionStorage {
    if (!bridge) throw new Error('native-storage-unavailable');
    return bridge;
  }
  return {
    async read() { return native().read(); },
    async write(value) { await native().write(value); },
    async clear() { await native().clear(); },
  };
}
