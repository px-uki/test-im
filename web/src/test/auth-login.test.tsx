import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useLogin } from '@/features/auth/hooks/use-auth';
import { ApiErrorCode, ClientErrorCode } from '@/http/codes';
import { ApiError } from '@/http/request';

const mocks = vi.hoisted(() => ({ login: vi.fn(), replace: vi.fn(), success: vi.fn() }));
vi.mock('@/features/auth/services/auth-service', () => ({ authService: { login: mocks.login } }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: mocks.replace }),
  useSearchParams: () => new URLSearchParams('returnUrl=%2Fconsole%2Fmailboxes'),
}));
vi.mock('@/i18n', () => ({ useT: () => (key: string) => key }));
vi.mock('sonner', () => ({ toast: { success: mocks.success } }));

const credentials = { email: 'admin@example.com', password: 'admin123' };

describe('login mutation recovery', () => {
  beforeEach(() => vi.clearAllMocks());

  it.each([
    new ApiError('Invalid credentials', ApiErrorCode.AUTH_INVALID_CREDENTIALS, 401),
    new ApiError('Network unavailable', ClientErrorCode.NETWORK_ERROR),
    new ApiError('Invalid success payload', ClientErrorCode.INVALID_RESPONSE),
  ])('ends submission and permits retry after $errorCode', async error => {
    let rejectLogin!: (error: Error) => void;
    mocks.login.mockImplementationOnce(() => new Promise((_resolve, reject) => { rejectLogin = reject; }));
    const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(() => useLogin(), { wrapper });

    act(() => result.current.mutate(credentials));
    await waitFor(() => expect(result.current.isPending).toBe(true));
    act(() => rejectLogin(error));
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.isPending).toBe(false);
    expect(result.current.error).toBe(error);
    expect(mocks.success).not.toHaveBeenCalled();
    expect(mocks.replace).not.toHaveBeenCalled();
    expect(mocks.login).toHaveBeenCalledTimes(1);

    mocks.login.mockResolvedValueOnce({ user: { id: 'demo-admin', email: credentials.email, name: 'Admin User' } });
    act(() => result.current.mutate(credentials));
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mocks.replace).toHaveBeenCalledWith('/console/mailboxes');
    expect(mocks.success).toHaveBeenCalledTimes(1);
    expect(mocks.login).toHaveBeenCalledTimes(2);
    client.clear();
  });
});
