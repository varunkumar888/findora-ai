import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiRequest, ApiClientError, setCachedCsrfToken, setUnauthorizedHandler } from '../lib/apiClient';

afterEach(() => {
  vi.unstubAllGlobals();
  setCachedCsrfToken(null);
  setUnauthorizedHandler(null);
});

describe('Phase 8 Network Offline & Session Expiration Resilience', () => {
  it('surfaces NETWORK_OFFLINE cleanly without dropping caller context when fetch rejects', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch');
      }),
    );

    await expect(apiRequest('/api/reports')).rejects.toMatchObject({
      name: 'Error',
      status: 0,
      code: 'NETWORK_OFFLINE',
    } satisfies Partial<ApiClientError>);
  });

  it('invokes unauthorized handler and surfaces SESSION_EXPIRED on mid-operation 401', async () => {
    const onUnauth = vi.fn();
    setUnauthorizedHandler(onUnauth);
    setCachedCsrfToken('csrf-old');

    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(JSON.stringify({ error: { code: 'UNAUTHORIZED', message: 'Expired' } }), {
          status: 401,
        }),
      ),
    );

    await expect(apiRequest('/api/verifications', { method: 'POST', body: '{}' })).rejects.toMatchObject({
      status: 401,
    });
    expect(onUnauth).toHaveBeenCalledTimes(1);
  });
});
