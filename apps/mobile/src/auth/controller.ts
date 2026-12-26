import type { DemoMailbox, DemoSession, SessionStorage } from '../contracts.ts';

export const SESSION_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;
export type AuthError = 'credentials' | 'restore' | 'save' | 'logout' | 'expired' | 'invalid';
export interface AuthState {
  readonly phase: 'restoring' | 'signedOut' | 'signingIn' | 'signedIn' | 'signingOut' | 'blocked';
  readonly error?: AuthError;
}

function validSession(value: unknown, now: number): value is DemoSession {
  if (!value || typeof value !== 'object') return false;
  const s = value as Partial<DemoSession>;
  return s.schemaVersion === 1 && s.userId === 'demo-admin' &&
    Number.isSafeInteger(s.issuedAtMs) && Number.isSafeInteger(s.expiresAtMs) &&
    s.issuedAtMs! <= now && s.expiresAtMs! > now &&
    s.expiresAtMs! - s.issuedAtMs! === SESSION_LIFETIME_MS;
}

export function createAuthController(storage: SessionStorage, now: () => number, mailbox: DemoMailbox) {
  let state: AuthState = { phase: 'restoring' };
  let session: DemoSession | null = null;
  let generation = 0;
  let queue: Promise<unknown> = Promise.resolve();
  const listeners = new Set<() => void>();
  function publish(next: AuthState) {
    state = Object.freeze(next);
    for (const listener of listeners) listener();
  }
  function serial<T>(operation: () => Promise<T>): Promise<T> {
    const result = queue.then(operation);
    queue = result.catch(() => undefined);
    return result;
  }
  let logoutPending: Promise<void> | null = null;
  function logout(reason?: AuthError): Promise<void> {
    if (logoutPending) return logoutPending;
    const token = ++generation;
    session = null;
    publish({ phase: 'signingOut' });
    logoutPending = serial(() => storage.clear()).then(() => {
      if (token === generation) publish({ phase: 'signedOut', error: reason });
    }, () => {
      if (token === generation) publish({ phase: 'blocked', error: 'logout' });
    }).finally(() => { logoutPending = null; });
    return logoutPending;
  }
  function authorized(): boolean {
    if (state.phase !== 'signedIn' || !session) return false;
    if (!validSession(session, now())) { void logout('expired'); return false; }
    return true;
  }
  async function readMail<T>(read: () => Promise<T>): Promise<T> {
    if (!authorized()) throw new Error('unauthorized');
    const token = generation;
    const result = await read();
    if (token !== generation || !authorized()) throw new Error('unauthorized');
    return result;
  }
  return {
    getSnapshot: () => state,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    async restore() {
      if (state.phase !== 'restoring' && !(state.phase === 'blocked' && state.error === 'restore')) return;
      const token = ++generation;
      publish({ phase: 'restoring' });
      try {
        const raw = await serial(() => storage.read());
        if (token !== generation) return;
        let parsed: unknown;
        try { parsed = raw === null ? null : JSON.parse(raw); } catch { parsed = null; }
        if (validSession(parsed, now())) {
          session = parsed; publish({ phase: 'signedIn' });
        } else {
          if (raw !== null) await serial(() => storage.clear());
          if (token === generation) publish({ phase: 'signedOut', error: raw === null ? undefined : 'invalid' });
        }
      } catch {
        if (token === generation) publish({ phase: 'blocked', error: 'restore' });
      }
    },
    async login(email: string, password: string) {
      if (state.phase !== 'signedOut') return;
      if (email !== 'admin@example.com' || password !== 'admin123') {
        publish({ phase: 'signedOut', error: 'credentials' }); return;
      }
      const token = ++generation;
      const issuedAtMs = now();
      const next: DemoSession = { schemaVersion: 1, userId: 'demo-admin', issuedAtMs, expiresAtMs: issuedAtMs + SESSION_LIFETIME_MS };
      publish({ phase: 'signingIn' });
      try {
        await serial(() => storage.write(JSON.stringify(next)));
        if (token !== generation) return;
        if (!validSession(next, now())) { await logout('expired'); return; }
        session = next; publish({ phase: 'signedIn' });
      } catch {
        if (token === generation) publish({ phase: 'signedOut', error: 'save' });
      }
    },
    logout,
    async checkSession() {
      if (state.phase === 'signedIn' && !authorized()) await logoutPending;
    },
    listInbox: (unread = false) => readMail(() => mailbox.listInbox(unread)),
    getMessage: (id: number) => readMail(() => mailbox.getMessage(id)),
  };
}

export type AuthController = ReturnType<typeof createAuthController>;
