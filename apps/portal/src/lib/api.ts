import { QueryClient, useQuery } from '@tanstack/react-query';
import type { IdVerificationResponse, MeResponse } from '@arkiva/shared';

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public fieldErrors: Record<string, string> = {},
  ) {
    super(message);
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, { credentials: 'include', ...init });
  } catch {
    throw new ApiError(0, 'Nuk u lidhëm dot me serverin. Kontrolloni lidhjen me internetin dhe provoni përsëri.');
  }
  if (res.status === 204) return undefined as T;
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message =
      typeof body?.message === 'string'
        ? body.message
        : res.status === 429
          ? 'Shumë përpjekje në pak kohë. Prisni një minutë dhe provoni përsëri.'
          : 'Ndodhi një gabim. Provoni përsëri pas pak.';
    throw new ApiError(res.status, message, body?.fieldErrors ?? {});
  }
  return body as T;
}

const json = (method: string, data?: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: data === undefined ? undefined : JSON.stringify(data),
});

export const api = {
  me: () => request<MeResponse>('/auth/me'),
  register: (data: unknown) => request<MeResponse>('/auth/register', json('POST', data)),
  verifyEmail: (code: string) => request<MeResponse>('/auth/verify-email', json('POST', { code })),
  resendCode: () => request<MeResponse>('/auth/resend-code', json('POST')),
  login: (data: unknown) => request<MeResponse>('/auth/login', json('POST', data)),
  logout: () => request<void>('/auth/logout', { method: 'POST' }),
  submitId: (form: FormData) => request<IdVerificationResponse>('/id-verification', { method: 'POST', body: form }),
  latestId: () => request<IdVerificationResponse | null>('/id-verification/latest'),
};

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: false, refetchOnWindowFocus: false, staleTime: 30_000 },
  },
});

/** Qytetari i identifikuar, ose null kur nuk ka sesion */
export function useMe() {
  return useQuery({
    queryKey: ['me'],
    queryFn: async () => {
      try {
        return await api.me();
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) return null;
        throw e;
      }
    },
  });
}

export const setMe = (me: MeResponse | null) => queryClient.setQueryData(['me'], me);
