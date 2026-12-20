'use client';

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { InboxFolder, InboxMessage, InboxMessageSummary, InboxPage, InboxSummary } from '@care-platform/shared';
import { api } from '../api/client';

const KEY = ['inbox'] as const;

/** ADMIN + STAFF: unread count and whether mail is being sent and read. Drives the menu badge. */
export function useInboxSummary(enabled = true) {
  return useQuery({
    queryKey: [...KEY, 'summary'],
    queryFn: () => api.get<InboxSummary>('/inbox/summary'),
    enabled,
    refetchInterval: 60_000,
  });
}

export function useInboxMessages(folder: InboxFolder, q: string, page: number) {
  return useQuery({
    queryKey: [...KEY, 'list', folder, q, page],
    queryFn: () => api.get<InboxPage>('/inbox/messages', { folder, q: q || undefined, page }),
    placeholderData: keepPreviousData,
    // New mail is copied in every two minutes on the server.
    refetchInterval: 60_000,
  });
}

/** Opening a message marks it read, so the list and badge are refreshed after it loads. */
export function useInboxMessage(id: string | null) {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: [...KEY, 'message', id],
    queryFn: async () => {
      const m = await api.get<InboxMessage>(`/inbox/messages/${id}`);
      queryClient.invalidateQueries({ queryKey: [...KEY, 'list'] });
      queryClient.invalidateQueries({ queryKey: [...KEY, 'summary'] });
      return m;
    },
    enabled: Boolean(id),
  });
}

function useInvalidate() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: KEY });
}

export function useUpdateInboxMessage() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string; isRead?: boolean; archived?: boolean }) => api.patch<InboxMessageSummary>(`/inbox/messages/${id}`, body),
    onSuccess: () => invalidate(),
  });
}

export function useDeleteInboxMessage() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (id: string) => api.delete<void>(`/inbox/messages/${id}`), onSuccess: () => invalidate() });
}

export interface InboxDraft {
  to: string;
  cc: string;
  subject: string;
  body: string;
  replyToId?: string;
  files: File[];
}

export function useSendInboxMessage() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (d: InboxDraft) => {
      const form = new FormData();
      form.append('to', d.to);
      if (d.cc.trim()) form.append('cc', d.cc);
      form.append('subject', d.subject);
      form.append('body', d.body);
      if (d.replyToId) form.append('replyToId', d.replyToId);
      for (const f of d.files) form.append('files', f, f.name);
      return api.upload<InboxMessageSummary>('/inbox/send', form);
    },
    onSuccess: () => invalidate(),
  });
}

export function useCheckInbox() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: () => api.post<{ imported: number; busy?: boolean }>('/inbox/sync'), onSettled: () => invalidate() });
}

/** Attachments come with the staff member's sign-in, so they are fetched and saved rather than linked. */
export async function downloadAttachment(messageId: string, attachmentId: string, filename: string) {
  const blob = await api.download(`/inbox/messages/${messageId}/attachments/${attachmentId}`);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
