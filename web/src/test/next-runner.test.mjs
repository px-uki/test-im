import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { spawn } = vi.hoisted(() => ({ spawn: vi.fn() }));
vi.mock('node:child_process', () => ({ spawn, default: { spawn } }));
const { cookieJar } = vi.hoisted(() => ({ cookieJar: new Map() }));
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: name => cookieJar.has(name) ? { value: cookieJar.get(name) } : undefined,
    set: cookie => {
      if (cookie.maxAge === 0) cookieJar.delete(cookie.name);
      else cookieJar.set(cookie.name, cookie.value);
    },
  }),
}));

const originalArgv = process.argv;

async function launch(args) {
  process.argv = ['node', 'scripts/next-runner.mjs', ...args];
  await import('../../scripts/next-runner.mjs');
  const [, nextArgs, options] = spawn.mock.calls[0];
  const keys = ['NEXT_PUBLIC_APP_URL', 'NEXT_PUBLIC_API_URL', 'API_ADAPTER_ENABLED',
    'AUTH_ADAPTER_ENABLED', 'MOCK_BFF_ENABLED', 'MOCK_DEMO_INBOX', 'NEXT_PUBLIC_OPTIONAL_FEATURES'];
  return { args: nextArgs.slice(1), env: Object.fromEntries(keys.map(key => [key, options.env[key]])) };
}

describe('Next local launch configuration', () => {
  beforeEach(() => {
    vi.resetModules();
    spawn.mockReset().mockReturnValue(new EventEmitter());
    vi.stubEnv('PORT', '');
    vi.stubEnv('HOSTNAME', 'device-hostname');
    vi.stubEnv('NEXT_PUBLIC_APP_URL', '');
    cookieJar.clear();
  });

  afterEach(() => {
    process.argv = originalArgv;
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('matches the local browser origin at a non-default CLI port', async () => {
    const result = await launch(['dev', '--demo', '--hostname', '127.0.0.1', '--port', '47879']);
    expect(result.env.NEXT_PUBLIC_APP_URL).toBe('http://127.0.0.1:47879');
    expect(result.args).toEqual(['dev', '--hostname', '127.0.0.1', '--port', '47879']);
  });

  it('keeps an explicitly configured public origin for normal development', async () => {
    vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://app.example.com');
    const result = await launch(['dev', '--hostname', '127.0.0.1', '--port', '47879']);
    expect(result.env.NEXT_PUBLIC_APP_URL).toBe('https://app.example.com');
  });

  it('uses environment ports and CLI aliases consistently', async () => {
    vi.stubEnv('PORT', '47879');
    const result = await launch(['dev', '--demo', '-H', '::1']);
    expect(result.env.NEXT_PUBLIC_APP_URL).toBe('http://[::1]:47879');
    expect(result.args).toEqual(['dev', '-H', '::1', '--port', '47879']);
  });

  it('keeps production startup configuration unchanged', async () => {
    vi.stubEnv('HOSTNAME', '');
    vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://app.example.com');
    const result = await launch(['start', '--port', '47879']);
    expect(result.args).toEqual(['start', '--port', '47879']);
    expect(result.env.NEXT_PUBLIC_APP_URL).toBe('https://app.example.com');
  });

  it('starts an isolated loopback demo even with inherited real API settings', async () => {
    vi.stubEnv('API_ADAPTER_ENABLED', 'true');
    vi.stubEnv('AUTH_ADAPTER_ENABLED', 'true');
    vi.stubEnv('NEXT_PUBLIC_API_URL', 'https://api.example.com');
    vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://app.example.com');
    const result = await launch(['dev', '--demo', '--port', '47879']);
    expect(result.env.NEXT_PUBLIC_APP_URL).toBe('http://127.0.0.1:47879');
    expect(result.args).toEqual(['dev', '--port', '47879', '--hostname', '127.0.0.1']);
    expect(result.env).toMatchObject({
      NEXT_PUBLIC_APP_URL: 'http://127.0.0.1:47879',
      NEXT_PUBLIC_API_URL: '/api',
      API_ADAPTER_ENABLED: 'false',
      AUTH_ADAPTER_ENABLED: 'false',
      MOCK_BFF_ENABLED: 'true',
      MOCK_DEMO_INBOX: 'true',
      NEXT_PUBLIC_OPTIONAL_FEATURES: 'organization,permission,notification,setting,webhook,mailbox',
    });
  });

  it('rejects a public demo listener', async () => {
    await expect(launch(['dev', '--demo', '--hostname', '0.0.0.0'])).rejects.toThrow('loopback');
    expect(spawn).not.toHaveBeenCalled();
  });

  it('never applies HTTP demo settings to a production start', async () => {
    await expect(launch(['start', '--demo'])).rejects.toThrow('development');
    expect(spawn).not.toHaveBeenCalled();
  });

  it('authenticates, restores and expires a demo session without calling an upstream', async () => {
    const result = await launch(['dev', '--demo', '--port', '47879']);
    for (const [key, value] of Object.entries(result.env)) vi.stubEnv(key, value);
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { POST: login } = await import('@/app/api/auth/login/route');
    const { GET: me } = await import('@/app/api/auth/me/route');
    const { POST: logout } = await import('@/app/api/auth/logout/route');
    const { resolveAuthBootstrap } = await import('@/features/auth/server/bootstrap');
    const { resolveMockLoginCredentials } = await import('@/features/auth/server/mock-identity');
    const { mockOrganizationStore } = await import('@/features/organization/server/mock-organization-store');
    const { listInboxMessagesRoute } = await import('@/features/mailbox/server/inbox-route');
    const credentials = resolveMockLoginCredentials({ authMode: 'mock-session' });
    const request = (path, body, origin = result.env.NEXT_PUBLIC_APP_URL, org) => {
      const request = new Request(`${result.env.NEXT_PUBLIC_APP_URL}/api/${path}`, {
        method: body ? 'POST' : 'GET',
        headers: { 'content-type': 'application/json', ...(org ? { 'Organization-ID': String(org) } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      request.headers.set('origin', origin);
      return request;
    };

    // The old default origin rejects the same browser request at the task's local port.
    const { guardSameOriginMutation } = await import('@/app/api/_shared/mock-bff');
    expect(request('auth/login', credentials).headers.get('origin')).toBe('http://127.0.0.1:47879');
    expect(guardSameOriginMutation(request('auth/login', credentials), 'http://localhost:3000')?.status).toBe(403);
    expect((await login(request('auth/login', credentials, 'https://attacker.example'))).status).toBe(403);
    expect((await login(request('auth/login', { ...credentials, password: 'wrong' }))).status).toBe(401);
    expect(cookieJar.size).toBe(0);
    expect((await login(request('auth/login', credentials))).status).toBe(200);
    const current = await me(request('auth/me'));
    expect(current.status).toBe(200);
    const { data: { user } } = await current.json();
    await expect(resolveAuthBootstrap()).resolves.toEqual({ status: 'authenticated', user });
    const { pickOrganization } = await import('@/features/organization/utils/active-organization');
    const active = pickOrganization(mockOrganizationStore.list(user, 1, 50).items, null);
    const inboxRequest = () => request('inbox-messages', undefined, undefined, active.id);
    const inbox = await listInboxMessagesRoute(inboxRequest());
    expect(inbox.status).toBe(200);
    expect((await inbox.json()).data).toHaveLength(6);
    expect((await listInboxMessagesRoute(request('inbox-messages', undefined, undefined, 9999))).status).toBe(404);

    expect((await logout(request('auth/logout', {}))).status).toBe(200);
    await expect(resolveAuthBootstrap()).resolves.toEqual({ status: 'unauthenticated' });
    expect((await listInboxMessagesRoute(inboxRequest())).status).toBe(401);
    expect((await login(request('auth/login', credentials))).status).toBe(200);
    await expect(resolveAuthBootstrap()).resolves.toMatchObject({ status: 'authenticated' });
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 8 * 24 * 60 * 60 * 1000);
    await expect(resolveAuthBootstrap()).resolves.toEqual({ status: 'unauthenticated' });
    expect((await listInboxMessagesRoute(inboxRequest())).status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
