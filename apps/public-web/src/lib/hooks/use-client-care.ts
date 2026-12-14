'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  CarePlanDraft,
  DraftQuestion,
  DraftQuestionsInput,
  GenerateCarePlanDraftInput,
  ClientBookingProposal,
  CaregiverRelation,
  ClientCareRequest,
  CreateCareRequestBody,
  SavedCaregiverItem,
  ClientBooking,
  ClientInvoice,
  CreateIssueReportBody,
  MyIssueReport,
  PayhereCheckout,
  CareChecklistShift,
  CareRecordInput,
  ClientCareDay,
  ClientRequestDetailsInput,
  CareLocation,
  ClientLive,
  CareLocationInput,
  CareLocationUpdate,
} from '@care-platform/shared';
import { api } from '../api/client';
import { useAuth } from '../api/auth-context';
import { useTranslation } from '../i18n';

/**
 * The signed-in client's requests and shortlist (/me/... on the API).
 *
 * Everything is keyed under ['client', patientId] so signing out and in as
 * someone else on the same browser can never show the previous person's list
 * from cache, and one invalidation refreshes the lot.
 */
export function useIsClient() {
  const { user } = useAuth();
  return user?.role === 'PATIENT_GUARDIAN' ? user : null;
}

function useClientKey() {
  const client = useIsClient();
  return ['client', client?.patientId ?? null] as const;
}

function useInvalidateClient() {
  const queryClient = useQueryClient();
  const key = useClientKey();
  return () => queryClient.invalidateQueries({ queryKey: key });
}

export function useMyRequests() {
  const client = useIsClient();
  const { locale } = useTranslation();
  const key = useClientKey();
  return useQuery({
    // Locale in the key: the caregiver summaries name places in the visitor's language.
    queryKey: [...key, 'requests', locale],
    queryFn: () => api.get<ClientCareRequest[]>('/me/care-requests'),
    enabled: Boolean(client),
  });
}

export function useSavedCaregivers() {
  const client = useIsClient();
  const { locale } = useTranslation();
  const key = useClientKey();
  return useQuery({
    queryKey: [...key, 'saved', locale],
    queryFn: () => api.get<SavedCaregiverItem[]>('/me/saved-caregivers'),
    enabled: Boolean(client),
  });
}

/** Saved / open-request state for the caregivers currently on screen. */
export function useCaregiverRelations(publicIds: string[]) {
  const client = useIsClient();
  const key = useClientKey();
  const ids = [...new Set(publicIds)].sort();
  const query = useQuery({
    queryKey: [...key, 'relations', ids.join(',')],
    queryFn: () => api.get<CaregiverRelation[]>(`/me/caregiver-relations?publicIds=${encodeURIComponent(ids.join(','))}`),
    enabled: Boolean(client) && ids.length > 0,
  });
  const byId = new Map((query.data ?? []).map((r) => [r.caregiverPublicId, r]));
  return { ...query, byId };
}

export function useSendRequest() {
  const invalidate = useInvalidateClient();
  return useMutation({
    mutationFn: (body: CreateCareRequestBody) => api.post<ClientCareRequest>('/me/care-requests', body),
    onSuccess: () => invalidate(),
  });
}

export function useCancelRequest() {
  const invalidate = useInvalidateClient();
  return useMutation({
    mutationFn: (id: string) => api.post<ClientCareRequest>(`/me/care-requests/${id}/cancel`, {}),
    onSuccess: () => invalidate(),
  });
}

/** Fill in what the intake agent asked for on an open request. */
export function useAddRequestDetails() {
  const invalidate = useInvalidateClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: ClientRequestDetailsInput }) => api.patch<ClientCareRequest>(`/me/care-requests/${id}/details`, body),
    onSuccess: () => invalidate(),
  });
}

export function useToggleSaved() {
  const invalidate = useInvalidateClient();
  return useMutation({
    mutationFn: ({ publicId, save }: { publicId: string; save: boolean }) =>
      save ? api.put<{ saved: boolean }>(`/me/saved-caregivers/${publicId}`, {}) : api.delete<{ saved: boolean }>(`/me/saved-caregivers/${publicId}`),
    onSuccess: () => invalidate(),
  });
}

/** The client's confirmed bookings and their shifts (GET /me/bookings). */
export function useMyBookings() {
  const client = useIsClient();
  const { locale } = useTranslation();
  const key = useClientKey();
  return useQuery({
    queryKey: [...key, 'bookings', locale],
    queryFn: () => api.get<ClientBooking[]>('/me/bookings'),
    enabled: Boolean(client),
    // A visit starts within two hours: look again every minute, so "on the way" and the arrival code show up by themselves.
    refetchInterval: (q) => (visitSoon(q.state.data) ? 60_000 : false),
  });
}

/** Show (or stop showing) the caregivers on a booking where the care is (PUT /me/bookings/:id/location-sharing). */
export function useShareLocation() {
  const invalidate = useInvalidateClient();
  return useMutation({
    mutationFn: ({ bookingId, share }: { bookingId: string; share: boolean }) =>
      api.put<{ shared: boolean }>(`/me/bookings/${bookingId}/location-sharing`, { share }),
    onSuccess: invalidate,
  });
}

/** Draft bookings the office has asked this client to check (GET /me/booking-proposals). */
export function useBookingProposals() {
  const client = useIsClient();
  const { locale } = useTranslation();
  const key = useClientKey();
  return useQuery({
    queryKey: [...key, 'booking-proposals', locale],
    queryFn: () => api.get<ClientBookingProposal[]>('/me/booking-proposals'),
    enabled: Boolean(client),
  });
}

/** Accept a draft as it is, or say what should change. Either way the list comes back. */
export function useAnswerBookingProposal() {
  const invalidate = useInvalidateClient();
  return useMutation({
    mutationFn: ({ id, note }: { id: string; note?: string }) =>
      note === undefined
        ? api.post<ClientBookingProposal[]>(`/me/booking-proposals/${id}/accept`, {})
        : api.post<ClientBookingProposal[]>(`/me/booking-proposals/${id}/request-changes`, { note }),
    // Also on failure: "no longer waiting for your answer" means the list on screen is out of date.
    onSettled: () => invalidate(),
  });
}

/** The client's own problem reports and staff's answers (GET /me/issues). */
export function useMyIssueReports() {
  const client = useIsClient();
  const key = useClientKey();
  return useQuery({
    queryKey: [...key, 'issues'],
    queryFn: () => api.get<MyIssueReport[]>('/me/issues'),
    enabled: Boolean(client),
  });
}

/** Tell staff something on a booking is wrong. The client never changes the booking themselves. */
export function useReportBookingIssue(bookingId: string) {
  const invalidate = useInvalidateClient();
  return useMutation({
    mutationFn: (body: CreateIssueReportBody) => api.post<MyIssueReport>(`/me/bookings/${bookingId}/issues`, body),
    onSuccess: () => invalidate(),
  });
}

/** The client's issued invoices (GET /me/invoices). Drafts never appear. */
export function useMyInvoices() {
  const client = useIsClient();
  const key = useClientKey();
  return useQuery({
    queryKey: [...key, 'invoices'],
    queryFn: () => api.get<ClientInvoice[]>('/me/invoices'),
    enabled: Boolean(client),
  });
}

/**
 * One invoice. `poll` re-reads it every few seconds - used right after the
 * client comes back from PayHere, while PayHere's confirmation is on its way
 * to the API (the browser's return proves nothing; that notification does).
 */
export function useMyInvoice(id: string, poll = false) {
  const client = useIsClient();
  const key = useClientKey();
  return useQuery({
    queryKey: [...key, 'invoices', id],
    queryFn: () => api.get<ClientInvoice>(`/me/invoices/${id}`),
    enabled: Boolean(client) && Boolean(id),
    refetchInterval: (q) => (poll && q.state.data?.status === 'ISSUED' ? 3000 : false),
  });
}

/** Starts a PayHere checkout for the balance; the caller posts the returned form to PayHere. */
export function useStartOnlinePayment(id: string) {
  return useMutation({
    mutationFn: (email?: string) => api.post<PayhereCheckout>(`/me/invoices/${id}/payhere`, email ? { email } : {}),
  });
}

// --- care plan: the daily checklist ------------------------------------------------------

/** One day's care-plan checklist across the client's bookings (GET /me/care?date=). Today when no date. */
export function useMyCareDay(date: string | null) {
  const client = useIsClient();
  const { locale } = useTranslation();
  const key = useClientKey();
  return useQuery({
    queryKey: [...key, 'care', date ?? 'today', locale],
    queryFn: () => api.get<ClientCareDay>(`/me/care${date ? `?date=${date}` : ''}`),
    enabled: Boolean(client),
  });
}

/** Mark one item Done or Not done; the day's list is updated from the shift the API returns. */
export function useMarkCareItem(date: string | null) {
  const queryClient = useQueryClient();
  const { locale } = useTranslation();
  const key = useClientKey();
  return useMutation({
    mutationFn: (body: CareRecordInput) => api.put<CareChecklistShift>('/me/care/records', body),
    onSuccess: (shift) =>
      queryClient.setQueryData<ClientCareDay>([...key, 'care', date ?? 'today', locale], (day) =>
        day ? { ...day, shifts: day.shifts.map((s) => (s.shiftId === shift.shiftId ? shift : s)) } : day,
      ),
  });
}

/** The evening reminder about unmarked items: on or off. */
export function useSetCareReminders() {
  const queryClient = useQueryClient();
  const key = useClientKey();
  return useMutation({
    mutationFn: (enabled: boolean) => api.put<{ reminders: boolean }>('/me/care/reminders', { enabled }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [...key, 'care'] }),
  });
}

/** "Where care happens": the client's places on the map, the point check-ins are measured from. */
export function useMyCareLocations() {
  const client = useIsClient();
  const key = useClientKey();
  return useQuery({ queryKey: [...key, 'care-locations'], queryFn: () => api.get<CareLocation[]>('/me/care-locations'), enabled: Boolean(client) });
}

export function useSaveCareLocation() {
  const invalidate = useInvalidateClient();
  return useMutation({
    mutationFn: ({ id, ...body }: CareLocationUpdate & { id?: string }) =>
      id ? api.patch<CareLocation>(`/me/care-locations/${id}`, body) : api.post<CareLocation>('/me/care-locations', body as CareLocationInput),
    onSuccess: invalidate,
  });
}

export function useRemoveCareLocation() {
  const invalidate = useInvalidateClient();
  return useMutation({ mutationFn: (id: string) => api.delete<{ ok: true }>(`/me/care-locations/${id}`), onSuccess: invalidate });
}

export function visitSoon(bookings: ClientBooking[] | undefined, now = Date.now()): boolean {
  return Boolean(
    bookings?.some((b) =>
      b.shifts.some((s) => s.status === 'SCHEDULED' && !s.visit?.checkedInAt && Date.parse(s.startsAt) - now < 2 * 3_600_000 && Date.parse(s.endsAt) > now),
    ),
  );
}

/** The caregiver on their way to this booking's next visit (GPS tracking B); asked every 15 s while they are. */
export function useBookingLive(bookingId: string) {
  const client = useIsClient();
  const key = useClientKey();
  return useQuery({
    queryKey: [...key, 'live', bookingId],
    queryFn: () => api.get<ClientLive>(`/me/bookings/${bookingId}/live`),
    enabled: Boolean(client),
    refetchInterval: (q) => (q.state.data?.status === 'ON_THE_WAY' ? 15_000 : false),
  });
}

/* ------------------------------------------------------------------------ */
/* Draft care plan on a request                                             */
/* ------------------------------------------------------------------------ */

/** The draft care plan on one of the client's requests, or null (GET /me/care-requests/:id/care-plan-draft). */
export function useCarePlanDraft(requestId: string | null) {
  const client = useIsClient();
  const key = useClientKey();
  return useQuery({
    queryKey: [...key, 'care-plan-draft', requestId],
    queryFn: () => api.get<CarePlanDraft | null>(`/me/care-requests/${requestId}/care-plan-draft`),
    enabled: !!client && !!requestId,
  });
}

/** What to ask about the client's day, from what they searched for. */
export function useDraftQuestions(requestId: string) {
  return useMutation({
    mutationFn: (body: DraftQuestionsInput) => api.post<DraftQuestion[]>(`/me/care-requests/${requestId}/care-plan-draft/questions`, body),
  });
}

/** Their answers -> the draft (rules, then AI suggestions for their own words). */
export function useGenerateDraft(requestId: string) {
  const queryClient = useQueryClient();
  const key = useClientKey();
  return useMutation({
    mutationFn: (body: GenerateCarePlanDraftInput) => api.put<CarePlanDraft>(`/me/care-requests/${requestId}/care-plan-draft`, body),
    onSuccess: (draft) => queryClient.setQueryData([...key, 'care-plan-draft', requestId], draft),
  });
}
