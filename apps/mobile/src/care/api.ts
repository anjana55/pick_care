import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  CaregiverRelation,
  CarePlanDraft,
  ClientCareRequest,
  ClientRequestDetailsInput,
  CreateCareRequestBody,
  DraftQuestion,
  DraftQuestionsInput,
  GenerateCarePlanDraftInput,
  SavedCaregiverItem,
} from '@care-platform/shared';
import { api } from '@/api';
import { useAuth } from '@/auth/AuthProvider';
import { useTranslation } from '@/i18n';

/**
 * A signed-in client's shortlist and requests (the website's /account/saved
 * and /account/requests). Keyed by the client, so signing in as someone else
 * never shows the last person's list, and by language for the caregiver
 * details inside them.
 */
export function useClient() {
  const { user } = useAuth();
  return user?.role === 'PATIENT_GUARDIAN' ? user : null;
}

const careKey = (userId: string | undefined) => ['client-care', userId ?? 'none'] as const;

function useRefresh() {
  const queryClient = useQueryClient();
  const client = useClient();
  return () => queryClient.invalidateQueries({ queryKey: careKey(client?.userId) });
}

export function useMyRequests() {
  const client = useClient();
  const { locale } = useTranslation();
  return useQuery({
    queryKey: [...careKey(client?.userId), 'requests', locale],
    queryFn: () => api.get<ClientCareRequest[]>('/me/care-requests'),
    enabled: Boolean(client),
  });
}

export function useSavedCaregivers() {
  const client = useClient();
  const { locale } = useTranslation();
  return useQuery({
    queryKey: [...careKey(client?.userId), 'saved', locale],
    queryFn: () => api.get<SavedCaregiverItem[]>('/me/saved-caregivers'),
    enabled: Boolean(client),
  });
}

/** Whether the client saved this caregiver, and any open request for them. */
export function useRelation(publicId: string | null) {
  const client = useClient();
  return useQuery({
    queryKey: [...careKey(client?.userId), 'relations', publicId],
    queryFn: async () => (await api.get<CaregiverRelation[]>('/me/caregiver-relations', { publicIds: publicId! }))[0] ?? null,
    enabled: Boolean(client && publicId),
  });
}

export function useSetSaved() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ publicId, saved }: { publicId: string; saved: boolean }) =>
      saved ? api.put(`/me/saved-caregivers/${encodeURIComponent(publicId)}`) : api.delete(`/me/saved-caregivers/${encodeURIComponent(publicId)}`),
    onSettled: refresh,
  });
}

export function useSendRequest() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (body: CreateCareRequestBody) => api.post<ClientCareRequest>('/me/care-requests', body),
    onSuccess: refresh,
  });
}

/** Fill in what the intake agent asked for on an open request. */
export function useAddRequestDetails() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: ClientRequestDetailsInput }) =>
      api.patch<ClientCareRequest>(`/me/care-requests/${encodeURIComponent(id)}/details`, body),
    onSettled: refresh,
  });
}

export function useCancelRequest() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (id: string) => api.post(`/me/care-requests/${encodeURIComponent(id)}/cancel`),
    onSettled: refresh,
  });
}

/** The draft care plan on one of the client's requests, or null. */
export function useCarePlanDraft(requestId: string | null) {
  const client = useClient();
  return useQuery({
    queryKey: [...careKey(client?.userId), 'care-plan-draft', requestId],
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
  const client = useClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: GenerateCarePlanDraftInput) => api.put<CarePlanDraft>(`/me/care-requests/${requestId}/care-plan-draft`, body),
    onSuccess: (draft) => queryClient.setQueryData([...careKey(client?.userId), 'care-plan-draft', requestId], draft),
  });
}
