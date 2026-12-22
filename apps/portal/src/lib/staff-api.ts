import { useQuery } from '@tanstack/react-query';
import type {
  AuditPage,
  ChangePasswordInput,
  StaffMember,
  StaffMemberInput,
  StaffMemberSaved,
  ResponseFileType,
  StaffNotificationItem,
  ConfirmPaymentInput,
  Institution,
  StaffLoginChallenge,
  StaffLoginInput,
  StaffLoginResult,
  StaffMe,
  StaffQueueResponse,
  StaffRequestDetail,
  TranslationInput,
  TranslationRow,
  TranslationsResponse,
} from '@arkiva/shared';
import { ApiError, json, queryClient, request } from './api';

export const staffApi = {
  me: () => request<StaffMe>('/staff/auth/me'),
  login: (data: StaffLoginInput) => request<StaffLoginResult>('/staff/auth/login', json('POST', data)),
  verifyLogin: (code: string) => request<StaffMe>('/staff/auth/verify', json('POST', { code })),
  resendLoginCode: () => request<StaffLoginChallenge>('/staff/auth/resend', json('POST')),
  logout: () => request<void>('/staff/auth/logout', { method: 'POST' }),
  changePassword: (data: ChangePasswordInput) => request<StaffMe>('/staff/auth/password', json('POST', data)),

  translations: () => request<TranslationsResponse>('/staff/translations'),
  saveTranslation: (data: TranslationInput) => request<TranslationRow>('/staff/translations', json('PUT', data)),

  members: () => request<StaffMember[]>('/staff/members'),
  createMember: (data: StaffMemberInput) => request<StaffMemberSaved>('/staff/members', json('POST', data)),
  updateMember: (id: string, data: StaffMemberInput) =>
    request<StaffMemberSaved>(`/staff/members/${id}`, json('POST', data)),
  setMemberActive: (id: string, active: boolean) =>
    request<StaffMemberSaved>(`/staff/members/${id}/active`, json('POST', { active })),
  resetMemberPassword: (id: string) => request<StaffMemberSaved>(`/staff/members/${id}/reset-password`, json('POST')),

  queue: (tab: string, q: string) => {
    const params = new URLSearchParams();
    if (tab) params.set('tab', tab);
    if (q.trim()) params.set('q', q.trim());
    return request<StaffQueueResponse>(`/staff/requests?${params}`);
  },
  get: (id: string) => request<StaffRequestDetail>(`/staff/requests/${id}`),
  confirmPayment: (id: string, data: ConfirmPaymentInput) =>
    request<StaffRequestDetail>(`/staff/requests/${id}/confirm-payment`, json('POST', data)),
  rejectSlip: (id: string, message: string) =>
    request<StaffRequestDetail>(`/staff/requests/${id}/reject-slip`, json('POST', { message })),
  confirmPagesPayment: (id: string, data: ConfirmPaymentInput) =>
    request<StaffRequestDetail>(`/staff/requests/${id}/pages/confirm-payment`, json('POST', data)),
  rejectPagesSlip: (id: string, message: string) =>
    request<StaffRequestDetail>(`/staff/requests/${id}/pages/reject-slip`, json('POST', { message })),
  pagesInvoiceUrl: (id: string, lang: 'sq' | 'en' = 'sq') =>
    `/api/staff/requests/${id}/pages/invoice.pdf${lang === 'en' ? '?lang=en' : ''}`,
  returnRequest: (id: string, message: string) =>
    request<StaffRequestDetail>(`/staff/requests/${id}/return`, json('POST', { message })),
  /** Përgjegjësi i sektorit ua shpërndan kërkesën specialistëve të institucioneve të zgjedhura */
  forward: (id: string, institutions: Institution[]) =>
    request<StaffRequestDetail>(`/staff/requests/${id}/forward`, json('POST', { institutions })),
  /** Specialisti: përgjigjja e institucionit të vet (superadmini jep institucionin) */
  uploadAssignmentFile: (id: string, file: File, institution?: Institution) => {
    const form = new FormData();
    if (institution) form.append('institution', institution);
    form.append('file', file);
    return request<StaffRequestDetail>(`/staff/requests/${id}/assignment/files`, { method: 'POST', body: form });
  },
  removeAssignmentFile: (id: string, docId: string, institution?: Institution) =>
    request<StaffRequestDetail>(
      `/staff/requests/${id}/assignment/files/${docId}${institution ? `?institution=${institution}` : ''}`,
      { method: 'DELETE' },
    ),
  submitAssignment: (id: string, pages: number, institution?: Institution) =>
    request<StaffRequestDetail>(`/staff/requests/${id}/assignment/submit`, json('POST', { pages, institution })),
  reopenAssignment: (id: string, institution?: Institution) =>
    request<StaffRequestDetail>(`/staff/requests/${id}/assignment/reopen`, json('POST', { institution })),
  uploadResponseFile: (id: string, type: ResponseFileType, file: File) => {
    const form = new FormData();
    form.append('type', type);
    form.append('file', file);
    return request<StaffRequestDetail>(`/staff/requests/${id}/response/files`, { method: 'POST', body: form });
  },
  removeResponseFile: (id: string, docId: string) =>
    request<StaffRequestDetail>(`/staff/requests/${id}/response/files/${docId}`, { method: 'DELETE' }),
  sendResponse: (id: string) => request<StaffRequestDetail>(`/staff/requests/${id}/response/send`, json('POST')),
  rejectAppeal: (id: string, message: string) =>
    request<StaffRequestDetail>(`/staff/requests/${id}/appeal/reject`, json('POST', { message })),
  escalateAppeal: (id: string) => request<StaffRequestDetail>(`/staff/requests/${id}/appeal/escalate`, json('POST')),
  forwardAppeal: (id: string, institutions?: Institution[]) =>
    request<StaffRequestDetail>(`/staff/requests/${id}/appeal/forward`, json('POST', { institutions })),
  reject: (id: string, message: string) =>
    request<StaffRequestDetail>(`/staff/requests/${id}/reject`, json('POST', { message })),
  addNote: (id: string, text: string) =>
    request<StaffRequestDetail>(`/staff/requests/${id}/notes`, json('POST', { text })),
  documentUrl: (docId: string) => `/api/staff/documents/${docId}`,
  dossierUrl: (id: string) => `/api/staff/requests/${id}/dossier.pdf`,

  notifications: () => request<StaffNotificationItem[]>('/staff/notifications'),
  readNotification: (id: string) => request<void>(`/staff/notifications/${id}/read`, json('POST')),
  readAllNotifications: () => request<void>('/staff/notifications/read-all', json('POST')),

  audit: (f: { staffId?: string; action?: string; q?: string; cursor?: string }) => {
    const params = new URLSearchParams(Object.entries(f).filter((e): e is [string, string] => !!e[1]));
    return request<AuditPage>(`/staff/audit?${params}`);
  },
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
    staleTime: 20_000,
    // Numri i njoftimeve të palexuara rifreskohet vetë
    refetchInterval: 20_000,
    refetchOnWindowFocus: true,
  });
}

export const setStaffMe = (me: StaffMe | null) => queryClient.setQueryData(['staff-me'], me);

export const errorText = (e: unknown) => (e instanceof ApiError ? e.message : 'Ndodhi një gabim. Provoni përsëri.');
