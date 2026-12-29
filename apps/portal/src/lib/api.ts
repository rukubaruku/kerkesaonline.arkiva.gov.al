import { QueryClient, useQuery } from '@tanstack/react-query';
import type {
  AppealInput,
  BiographicForm,
  BiographicRequestDetail,
  IdVerificationResponse,
  CitizenNotificationItem,
  MeResponse,
  PublicConfig,
  RequestDocType,
  RequestDocument,
  RequestSummary,
} from '@arkiva/shared';

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public fieldErrors: Record<string, string> = {},
  ) {
    super(message);
  }
}

export async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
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

export const json = (method: string, data?: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: data === undefined ? undefined : JSON.stringify(data),
});

export const api = {
  me: () => request<MeResponse>('/auth/me'),
  config: () => request<PublicConfig>('/config'),
  notifications: () => request<CitizenNotificationItem[]>('/notifications'),
  readNotification: (id: string) => request<void>(`/notifications/${id}/read`, json('POST')),
  readAllNotifications: () => request<void>('/notifications/read-all', json('POST')),
  register: (form: FormData) => request<MeResponse>('/auth/register', { method: 'POST', body: form }),
  verifyEmail: (code: string) => request<MeResponse>('/auth/verify-email', json('POST', { code })),
  resendCode: () => request<MeResponse>('/auth/resend-code', json('POST')),
  login: (data: unknown) => request<MeResponse>('/auth/login', json('POST', data)),
  logout: () => request<void>('/auth/logout', { method: 'POST' }),
  changePhone: (data: unknown) => request<MeResponse>('/auth/profile/phone', json('POST', data)),
  changePassword: (data: unknown) => request<MeResponse>('/auth/profile/password', json('POST', data)),
  changeEmail: (data: unknown) => request<MeResponse>('/auth/profile/email', json('POST', data)),
  confirmEmail: (code: string) => request<MeResponse>('/auth/profile/email/confirm', json('POST', { code })),
  cancelEmailChange: () => request<MeResponse>('/auth/profile/email/cancel', json('POST')),
  submitId: (form: FormData) => request<IdVerificationResponse>('/id-verification', { method: 'POST', body: form }),
  latestId: () => request<IdVerificationResponse | null>('/id-verification/latest'),

  requests: () => request<RequestSummary[]>('/requests'),
  createRequest: (serviceType: 'BIOGRAFIKE' | 'PRONESORE') =>
    request<BiographicRequestDetail>('/requests', json('POST', { serviceType })),
  getRequest: (id: string) => request<BiographicRequestDetail>(`/requests/${id}`),
  saveRequest: (id: string, form: BiographicForm) =>
    request<{ updatedAt: string }>(`/requests/${id}`, json('PUT', form)),
  deleteRequest: (id: string) => request<void>(`/requests/${id}`, { method: 'DELETE' }),
  submitRequest: (id: string) => request<BiographicRequestDetail>(`/requests/${id}/submit`, json('POST')),
  uploadDocument: (id: string, type: RequestDocType, file: File) => {
    const form = new FormData();
    form.append('type', type);
    form.append('file', file);
    return request<RequestDocument>(`/requests/${id}/documents`, { method: 'POST', body: form });
  },
  deleteDocument: (id: string, docId: string) =>
    request<void>(`/requests/${id}/documents/${docId}`, { method: 'DELETE' }),
  documentUrl: (id: string, docId: string) => `/api/requests/${id}/documents/${docId}`,
  /** Ankimi për përgjigjen */
  appeal: (id: string, input: AppealInput) =>
    request<BiographicRequestDetail>(`/requests/${id}/appeal`, json('POST', input)),
  /** Mandati i tarifës ose, me kind 'fletet', ai i fletëve të përgjigjes */
  uploadSlip: (id: string, file: File, kind: InvoiceKind = 'tarifa') => {
    const form = new FormData();
    form.append('file', file);
    return request<BiographicRequestDetail>(
      `/requests/${id}/payment-slip${kind === 'fletet' ? '?fatura=fletet' : ''}`,
      { method: 'POST', body: form },
    );
  },
  /** Shkarkon faturën; gabimet e serverit kthehen si mesazh, jo si faqe JSON */
  downloadInvoice: async (id: string, filename: string, lang: 'sq' | 'en' = 'sq', kind: InvoiceKind = 'tarifa') => {
    let res: Response;
    const query = new URLSearchParams();
    if (lang === 'en') query.set('lang', 'en');
    if (kind === 'fletet') query.set('fatura', 'fletet');
    try {
      res = await fetch(`/api/requests/${id}/invoice.pdf${query.size ? `?${query}` : ''}`, { credentials: 'include' });
    } catch {
      throw new ApiError(0, 'Nuk u lidhëm dot me serverin. Provoni përsëri.');
    }
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new ApiError(
        res.status,
        typeof body?.message === 'string' ? body.message : 'Fatura nuk u shkarkua. Provoni përsëri.',
      );
    }
    const url = URL.createObjectURL(await res.blob());
    const a = Object.assign(document.createElement('a'), { href: url, download: filename });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  },
};

/** Fatura e tarifës së kërkesës ose ajo e fletëve të përgjigjes */
export type InvoiceKind = 'tarifa' | 'fletet';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: false, refetchOnWindowFocus: false, staleTime: 30_000 },
  },
});

/** Qytetari i identifikuar, ose null kur nuk ka sesion */
/** Konfigurimi publik (ndryshon vetëm me rinisjen e API-së) */
export function usePublicConfig() {
  return useQuery({ queryKey: ['config'], queryFn: api.config, staleTime: Infinity });
}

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
    // Njoftimet e reja (p.sh. përgjigjja është gati) shfaqen pa rifreskuar faqen
    refetchInterval: (q) => (q.state.data ? 45_000 : false),
    refetchOnWindowFocus: true,
  });
}

export const setMe = (me: MeResponse | null) => queryClient.setQueryData(['me'], me);
