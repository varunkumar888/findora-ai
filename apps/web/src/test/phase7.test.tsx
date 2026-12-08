import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { AuthProvider } from '../context/AuthContext';
import { DemoWorkspaceProvider } from '../context/DemoWorkspaceContext';
import { DashboardPage } from '../pages/DashboardPage';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Phase 7 Dashboard Fail-Safe & Demo Removal Checks', () => {
  it('displays explicit error notices instead of silent sample data when API requests fail, and omits static Recovery Pipeline (Demo)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = typeof input === 'string' ? input : input.toString();
        if (url.includes('/api/auth/me')) {
          return new Response(JSON.stringify({ error: { code: 'UNAUTHORIZED', message: 'No session' } }), {
            status: 401,
          });
        }
        return new Response(
          JSON.stringify({ error: { code: 'SERVICE_UNAVAILABLE', message: 'API offline' } }),
          { status: 503 },
        );
      }),
    );

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <AuthProvider>
          <DemoWorkspaceProvider>
            <MemoryRouter initialEntries={['/dashboard']}>
              <DashboardPage />
            </MemoryRouter>
          </DemoWorkspaceProvider>
        </AuthProvider>
      </QueryClientProvider>,
    );

    expect(
      await screen.findByText(/Could not load candidate matches from API/i, {}, { timeout: 3500 }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Could not load latest pipeline run/i)).toBeInTheDocument();
    expect(screen.queryByText(/Recovery Pipeline \(Demo\)/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/FALLBACK SPOTLIGHT/i)).not.toBeInTheDocument();
  });
});
