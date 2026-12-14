import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  CarePlanDraft,
  CarePlanDraftContext,
  CarePlanRule,
  CarePlanRuleFields,
  DraftQuestion,
  DraftQuestionsInput,
  GenerateCarePlanDraftInput,
  UpdateCarePlanDraftInput,
} from '@care-platform/shared';
import { api } from '../api/client';

/** GET /care-requests/:id/care-plan-draft: the draft, or where to start one from. */
export interface StaffDraftView {
  draft: CarePlanDraft | null;
  suggestedContext: CarePlanDraftContext;
}

const draftKey = (requestId: string) => ['care-plan-draft', requestId] as const;

export function useRequestDraft(requestId: string) {
  return useQuery({ queryKey: draftKey(requestId), queryFn: () => api.get<StaffDraftView>(`/care-requests/${requestId}/care-plan-draft`) });
}

export function useStaffDraftQuestions(requestId: string) {
  return useMutation({
    mutationFn: (body: DraftQuestionsInput) => api.post<DraftQuestion[]>(`/care-requests/${requestId}/care-plan-draft/questions`, body),
  });
}

function useSetDraft(requestId: string) {
  const queryClient = useQueryClient();
  return (draft: CarePlanDraft) =>
    queryClient.setQueryData<StaffDraftView>(draftKey(requestId), (old) => ({ draft, suggestedContext: old?.suggestedContext ?? draft.context }));
}

/** The questions answered (on the phone with the client) -> a new draft, rules then AI. */
export function useStaffGenerateDraft(requestId: string) {
  const setDraft = useSetDraft(requestId);
  return useMutation({
    mutationFn: (body: GenerateCarePlanDraftInput) => api.post<CarePlanDraft>(`/care-requests/${requestId}/care-plan-draft/generate`, body),
    onSuccess: setDraft,
  });
}

/** Staff edits: the list as it should be. */
export function useUpdateDraft(requestId: string) {
  const setDraft = useSetDraft(requestId);
  return useMutation({
    mutationFn: (body: UpdateCarePlanDraftInput) => api.put<CarePlanDraft>(`/care-requests/${requestId}/care-plan-draft`, body),
    onSuccess: setDraft,
  });
}

// --- Drafting rules (Settings > Care plans) ----------------------------------

export function useCarePlanRules(enabled = true) {
  return useQuery({ queryKey: ['care-plan-rules'], queryFn: () => api.get<CarePlanRule[]>('/care-plan-rules'), enabled });
}

export function useSaveCarePlanRule() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string | null; body: CarePlanRuleFields & { sortOrder?: number } }) =>
      id ? api.put<CarePlanRule>(`/care-plan-rules/${id}`, body) : api.post<CarePlanRule>('/care-plan-rules', body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['care-plan-rules'] }),
  });
}

export function useDeleteCarePlanRule() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete<{ ok: true }>(`/care-plan-rules/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['care-plan-rules'] }),
  });
}
