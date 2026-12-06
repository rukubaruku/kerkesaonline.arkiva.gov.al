import { useQuery } from '@tanstack/react-query';
import type {
  ApproveIdInput,
  ConfirmPaymentInput,
  IdReview,
  StaffLoginInput,
  StaffMe,
  StaffQueueResponse,
  StaffRequestDetail,
} from '@arkiva/shared';
import { ApiError, json, queryClient, request } from './api';

export const staffApi = {
  me: () => request<StaffMe>('/staff/auth/me'),
  login: (data: StaffLoginInput) => request<StaffMe>('/staff/auth/login', json('POST', data)),
  logout: () => request<void>('/staff/auth/logout', { method: 'POST' }),

  queue: (status: string, q: string) => {
    const params = new URLSearchParams();
    if (status) params.set('status', status);
    if (q.trim()) params.set('q', q.trim());
    return request<StaffQueueResponse>(`/staff/requests?${params}`);
  },
  get: (id: string) => request<StaffRequestDetail>(`/staff/requests/${id}`),
  confirmPayment: (id: string, data: ConfirmPaymentInput) =>
    request<StaffRequestDetail>(`/staff/requests/${id}/confirm-payment`, json('POST', data)),
  rejectSlip: (id: string, message: string) => request<StaffRequestDetail>(`/staff/requests/${id}/reject-slip`, json('POST', { message })),
  returnRequest: (id: string, message: string) => request<StaffRequestDetail>(`/staff/requests/${id}/return`, json('POST', { message })),
  reject: (id: string, message: string) => request<StaffRequestDetail>(`/staff/requests/${id}/reject`, json('POST', { message })),
  addNote: (id: string, text: string) => request<StaffRequestDetail>(`/staff/requests/${id}/notes`, json('POST', { text })),
  documentUrl: (docId: string) => `/api/staff/documents/${docId}`,
  dossierUrl: (id: string) => `/api/staff/requests/${id}/dossier.pdf`,

  idReviews: () => request<IdReview[]>('/staff/id-reviews'),
  approveId: (verificationId: string, data: ApproveIdInput) =>
    request<void>(`/staff/id-reviews/${verificationId}/approve`, json('POST', data)),
  rejectId: (verificationId: string, message: string) =>
    request<void>(`/staff/id-reviews/${verificationId}/reject`, json('POST', { message })),
};

/** Punonjësi i identifikuar, ose null pa sesion */
export function useStaffMe() {
  return useQuery({
    queryKey: ['staff-me'],
    queryFn: async () => {
      try {
        return await staffApi.me();
      } catch (e) {
        if (e instanceof ApiError && (e.status === 401 || e.status === 403)) return null;
        throw e;
      }
    },
    staleTime: 60_000,
  });
}

export const setStaffMe = (me: StaffMe | null) => queryClient.setQueryData(['staff-me'], me);

export const errorText = (e: unknown) => (e instanceof ApiError ? e.message : 'Ndodhi një gabim. Provoni përsëri.');
