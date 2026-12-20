'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Archive, ArrowLeft, Inbox as InboxIcon, Mail, MailOpen, Paperclip, PenSquare, RefreshCw, Reply, ReplyAll, Search, Trash2, X } from 'lucide-react';
import {
  INBOX_ATTACHMENTS_MAX,
  INBOX_ATTACHMENTS_MAX_BYTES,
  INBOX_BODY_MAX,
  INBOX_SUBJECT_MAX,
  type InboxFolder,
  type InboxMessage,
  type InboxMessageSummary,
} from '@care-platform/shared';
import { useAuth } from '@/lib/api/auth-context';
import { ApiError } from '@/lib/api/client';
import { useTranslation } from '@/lib/i18n/provider';
import { fmtDateTime } from '@/lib/colombo-time';
import { cn } from '@/lib/utils';
import {
  downloadAttachment,
  useCheckInbox,
  useDeleteInboxMessage,
  useInboxMessage,
  useInboxMessages,
  useInboxSummary,
  useSendInboxMessage,
  useUpdateInboxMessage,
  type InboxDraft,
} from '@/lib/hooks/use-inbox';
import { Button } from '@/components/ui/button';
import { Input, Label, Textarea } from '@/components/ui/input';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { ListPagination } from '@/components/ui/list-pagination';
import { tabClass, tabStripClass } from '@/components/ui/tabs';
import { HelpHint } from '@/components/help/help-button';

const FOLDERS: { key: InboxFolder; label: string }[] = [
  { key: 'INBOX', label: 'inbox.folders.inbox' },
  { key: 'SENT', label: 'inbox.folders.sent' },
  { key: 'ARCHIVE', label: 'inbox.folders.archive' },
];

const errorText = (err: unknown, fallback: string) => (err instanceof ApiError && err.message ? String(err.message) : fallback);

const nameOf = (a: { name: string | null; address: string } | null) => (a ? a.name || a.address : '');

function sizeText(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1048576).toFixed(1)} MB`;
}

/** "Re: x" once, however many times it is answered. */
const replySubject = (subject: string) => (/^re:/i.test(subject.trim()) ? subject.trim() : `Re: ${subject.trim()}`).slice(0, INBOX_SUBJECT_MAX);

/** The text below a reply: who wrote what, quoted. */
function quoted(m: InboxMessage, when: string, who: string, wrote: string) {
  const body = (m.text ?? '').trim();
  return `\n\n${wrote.replace('{when}', when).replace('{who}', who)}\n${body
    .split('\n')
    .map((l) => `> ${l}`)
    .join('\n')}`.slice(0, INBOX_BODY_MAX);
}

/**
 * Email: the mail of the address registered under Settings > Email, for the
 * office. Incoming mail is copied in from the mailbox every two minutes;
 * replies and new messages go out from the same address. Archive, delete and
 * read/unread stay here - the mailbox itself is never changed.
 */
export default function EmailPage() {
  const { t } = useTranslation();
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const office = user?.role === 'ADMIN' || user?.role === 'STAFF';

  const [folder, setFolder] = useState<InboxFolder>('INBOX');
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<string | null>(null);
  const [draft, setDraft] = useState<InboxDraft | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (!authLoading && user && !office) router.replace('/dashboard');
  }, [authLoading, user, office, router]);

  // Search as you type, a moment after the typing stops.
  useEffect(() => {
    const id = setTimeout(() => {
      setQ(search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(id);
  }, [search]);

  const { data: summary } = useInboxSummary(office);
  const { data: list, isLoading } = useInboxMessages(folder, q, page);
  const check = useCheckInbox();

  if (authLoading || !user || !office) {
    return <div className="flex min-h-[40vh] items-center justify-center text-sm text-muted">{t('common.loading')}</div>;
  }

  const totalPages = list ? Math.max(1, Math.ceil(list.total / list.pageSize)) : 1;
  const showReader = Boolean(selected || draft);

  const startNew = () => {
    setSelected(null);
    setDraft({ to: '', cc: '', subject: '', body: '', files: [] });
  };

  return (
    <div className="max-w-7xl">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-1.5">
            <h1 className="text-xl font-semibold text-ink">{t('inbox.title')}</h1>
            <HelpHint topic="email-inbox" />
          </div>
          <p className="mt-1 text-sm text-muted">{summary?.address ? t('inbox.subtitle', { address: summary.address }) : t('inbox.subtitleNoAddress')}</p>
        </div>
        <div className="flex gap-2">
          {summary?.receiving && (
            <Button
              variant="secondary"
              onClick={() =>
                check.mutate(undefined, {
                  onSuccess: (r) => setNotice({ ok: true, text: r.imported ? t('inbox.checkedNew', { count: r.imported }) : t('inbox.checkedNone') }),
                  onError: (err) => setNotice({ ok: false, text: errorText(err, t('inbox.checkFailed')) }),
                })
              }
              disabled={check.isPending}
            >
              <RefreshCw size={16} className={check.isPending ? 'animate-spin' : undefined} />
              {t('inbox.check')}
            </Button>
          )}
          <Button onClick={startNew} disabled={!summary?.canSend}>
            <PenSquare size={16} />
            {t('inbox.compose')}
          </Button>
        </div>
      </div>

      <StatusLines summary={summary} isAdmin={user.role === 'ADMIN'} />
      {notice && (
        <p role="status" className={cn('mt-3 text-sm', notice.ok ? 'text-brand-dark' : 'text-danger')}>
          {notice.text}
        </p>
      )}

      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,24rem)_minmax(0,1fr)]">
        {/* The list: hidden on small screens while a message or draft is open. */}
        <section className={cn('min-w-0', showReader && 'hidden lg:block')} aria-label={t('inbox.listLabel')}>
          <div className={tabStripClass} role="tablist">
            {FOLDERS.map((f) => (
              <button
                key={f.key}
                role="tab"
                aria-selected={folder === f.key}
                className={tabClass(folder === f.key)}
                onClick={() => {
                  setFolder(f.key);
                  setPage(1);
                  setSelected(null);
                }}
              >
                {t(f.label)}
                {f.key === 'INBOX' && (summary?.unread ?? 0) > 0 && (
                  <span className="min-w-[1.25rem] rounded-full bg-accent px-1.5 text-center text-xs font-semibold tabular-nums text-on-accent">
                    {summary!.unread}
                  </span>
                )}
              </button>
            ))}
          </div>
          <div className="relative mt-3">
            <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" aria-hidden />
            <Input
              className="pl-9"
              type="search"
              placeholder={t('inbox.search')}
              aria-label={t('inbox.search')}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <ul className="mt-3 divide-y divide-border overflow-hidden rounded-lg border border-border bg-white">
            {isLoading && <li className="p-4 text-sm text-muted">{t('common.loading')}</li>}
            {list && list.items.length === 0 && <li className="p-6 text-center text-sm text-muted">{q ? t('inbox.noMatches') : t(`inbox.empty.${folder}`)}</li>}
            {list?.items.map((m) => (
              <MessageRow
                key={m.id}
                m={m}
                folder={folder}
                active={selected === m.id}
                onOpen={() => {
                  setDraft(null);
                  setSelected(m.id);
                }}
              />
            ))}
          </ul>
          {list && <ListPagination page={list.page} totalPages={totalPages} total={list.total} noun={t('inbox.noun')} onPage={setPage} />}
        </section>

        <section className={cn('min-w-0', !showReader && 'hidden lg:block')}>
          {draft ? (
            <Compose
              key={draft.replyToId ?? 'new'}
              initial={draft}
              onClose={() => setDraft(null)}
              onSent={() => {
                setDraft(null);
                setNotice({ ok: true, text: t('inbox.sent') });
              }}
            />
          ) : selected ? (
            <Reader
              id={selected}
              ownAddress={summary?.address ?? null}
              canSend={Boolean(summary?.canSend)}
              onBack={() => setSelected(null)}
              onGone={() => setSelected(null)}
              onReply={(d) => setDraft(d)}
            />
          ) : (
            <div className="flex h-full min-h-[16rem] flex-col items-center justify-center rounded-lg border border-dashed border-border text-sm text-muted">
              <Mail size={28} className="mb-2 text-subtle" aria-hidden />
              {t('inbox.pick')}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function MessageRow({ m, folder: f, active, onOpen }: { m: InboxMessageSummary; folder: InboxFolder; active: boolean; onOpen: () => void }) {
  const { t, locale } = useTranslation();
  const unread = m.direction === 'IN' && !m.isRead;
  const who = m.direction === 'OUT' ? t('inbox.toWho', { who: m.to.map((a) => a.name || a.address).join(', ') }) : nameOf(m.from) || t('inbox.unknownSender');
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        aria-current={active ? 'true' : undefined}
        className={cn('block w-full px-4 py-3 text-left transition-colors hover:bg-paper', active && 'bg-brand-light/60 hover:bg-brand-light/60')}
      >
        <div className="flex items-baseline justify-between gap-2">
          <span className={cn('truncate text-sm', unread ? 'font-semibold text-ink' : 'text-ink')}>
            {unread && <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-brand align-middle" aria-label={t('inbox.unread')} />}
            {who}
          </span>
          <span className="shrink-0 text-xs text-muted">{fmtDateTime(m.date, locale)}</span>
        </div>
        <div className={cn('mt-0.5 flex items-center gap-1.5 truncate text-sm', unread ? 'font-medium text-ink' : 'text-muted')}>
          {f === 'ARCHIVE' && (
            <span className="shrink-0 rounded bg-paper px-1.5 text-xs text-muted">{t(m.direction === 'IN' ? 'inbox.received' : 'inbox.sentLabel')}</span>
          )}
          {m.replied && <Reply size={13} className="shrink-0 text-muted" aria-label={t('inbox.replied')} />}
          {m.hasAttachments && <Paperclip size={13} className="shrink-0 text-muted" aria-label={t('inbox.hasAttachments')} />}
          <span className="truncate">{m.subject || t('inbox.noSubject')}</span>
        </div>
        {m.snippet && <p className="mt-0.5 truncate text-xs text-muted">{m.snippet}</p>}
      </button>
    </li>
  );
}

function StatusLines({ summary, isAdmin }: { summary: ReturnType<typeof useInboxSummary>['data']; isAdmin: boolean }) {
  const { t, locale } = useTranslation();
  if (!summary) return null;
  const lines: { tone: 'warn' | 'muted'; text: string }[] = [];
  if (!summary.canSend) lines.push({ tone: 'warn', text: t('inbox.status.cannotSend') });
  if (!summary.receiving) lines.push({ tone: 'warn', text: t('inbox.status.notReceiving') });
  if (summary.receiving && summary.lastError) lines.push({ tone: 'warn', text: t('inbox.status.checkFailing', { error: summary.lastError }) });
  if (summary.receiving && !summary.lastError && summary.lastCheckedAt) {
    lines.push({ tone: 'muted', text: t('inbox.status.lastChecked', { when: fmtDateTime(summary.lastCheckedAt, locale) }) });
  }
  if (!lines.length) return null;
  const needsSetup = !summary.canSend || !summary.receiving || Boolean(summary.lastError);
  return (
    <div className="mt-3 space-y-1">
      {lines.map((l) => (
        <p
          key={l.text}
          className={cn('text-sm', l.tone === 'warn' ? 'rounded-md border border-accent/40 bg-accent-light px-3 py-2 text-ink' : 'text-xs text-muted')}
        >
          {l.text}
        </p>
      ))}
      {needsSetup && (
        <p className="text-xs text-muted">
          {isAdmin ? (
            <Link href="/settings/email" className="font-medium text-brand-dark hover:underline">
              {t('inbox.status.openSettings')}
            </Link>
          ) : (
            t('inbox.status.askAdmin')
          )}
        </p>
      )}
    </div>
  );
}

function Reader({
  id,
  ownAddress,
  canSend,
  onBack,
  onGone,
  onReply,
}: {
  id: string;
  ownAddress: string | null;
  canSend: boolean;
  onBack: () => void;
  onGone: () => void;
  onReply: (d: InboxDraft) => void;
}) {
  const { t, locale } = useTranslation();
  const { data: m, isLoading, error } = useInboxMessage(id);
  const update = useUpdateInboxMessage();
  const remove = useDeleteInboxMessage();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [formatted, setFormatted] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  useEffect(() => {
    setFormatted(false);
    setDownloadError(null);
  }, [id]);

  if (isLoading) return <p className="p-4 text-sm text-muted">{t('common.loading')}</p>;
  if (error || !m) return <p className="p-4 text-sm text-danger">{errorText(error, t('inbox.openFailed'))}</p>;

  const own = (ownAddress ?? '').toLowerCase();
  const reply = (all: boolean) => {
    const to = m.direction === 'IN' ? (m.replyTo ?? m.from?.address ?? '') : m.to.map((a) => a.address).join(', ');
    const others = all ? [...m.to, ...m.cc].map((a) => a.address).filter((a) => a !== own && a !== to) : [];
    const who = m.direction === 'IN' ? nameOf(m.from) : (ownAddress ?? '');
    onReply({
      to,
      cc: [...new Set(others)].join(', '),
      subject: replySubject(m.subject),
      body: quoted(m, fmtDateTime(m.date, locale), who, t('inbox.wrote')),
      replyToId: m.id,
      files: [],
    });
  };
  const hasOthers = [...m.to, ...m.cc].filter((a) => a.address !== own).length > (m.direction === 'IN' ? 0 : 1);
  const showHtml = Boolean(m.html) && (formatted || !m.text?.trim());

  return (
    <article className="rounded-lg border border-border bg-white">
      <div className="flex flex-wrap items-center gap-1 border-b border-border px-3 py-2">
        <Button variant="ghost" size="sm" className="lg:hidden" onClick={onBack}>
          <ArrowLeft size={16} />
          {t('common.back')}
        </Button>
        <Button variant="ghost" size="sm" onClick={() => reply(false)} disabled={!canSend}>
          <Reply size={16} />
          {t('inbox.reply')}
        </Button>
        {hasOthers && (
          <Button variant="ghost" size="sm" onClick={() => reply(true)} disabled={!canSend}>
            <ReplyAll size={16} />
            {t('inbox.replyAll')}
          </Button>
        )}
        <span className="flex-1" />
        {m.direction === 'IN' && (
          <Button variant="ghost" size="sm" onClick={() => update.mutate({ id: m.id, isRead: false }, { onSuccess: onBack })} title={t('inbox.markUnread')}>
            <MailOpen size={16} />
            <span className="hidden sm:inline">{t('inbox.markUnread')}</span>
          </Button>
        )}
        <Button variant="ghost" size="sm" onClick={() => update.mutate({ id: m.id, archived: !m.archived }, { onSuccess: onGone })}>
          {m.archived ? <InboxIcon size={16} /> : <Archive size={16} />}
          <span className="hidden sm:inline">{t(m.archived ? 'inbox.unarchive' : 'inbox.archive')}</span>
        </Button>
        <Button variant="ghost" size="sm" onClick={() => setConfirmDelete(true)} aria-label={t('inbox.delete')}>
          <Trash2 size={16} className="text-danger" />
        </Button>
      </div>

      <header className="space-y-1 px-5 pt-4">
        <h2 className="text-lg font-semibold text-ink">{m.subject || t('inbox.noSubject')}</h2>
        <p className="text-sm text-ink">
          <span className="font-medium">{m.from ? nameOf(m.from) : t('inbox.unknownSender')}</span>
          {m.from?.name && <span className="text-muted"> &lt;{m.from.address}&gt;</span>}
        </p>
        <p className="text-xs text-muted">
          {t('inbox.toLine', { list: m.to.map((a) => a.address).join(', ') || '—' })}
          {m.cc.length > 0 && <> · {t('inbox.ccLine', { list: m.cc.map((a) => a.address).join(', ') })}</>}
        </p>
        <p className="text-xs text-muted">
          {fmtDateTime(m.date, locale)}
          {m.sentByName && <> · {t('inbox.sentBy', { name: m.sentByName })}</>}
          {m.replied && <> · {t('inbox.replied')}</>}
        </p>
      </header>

      {m.attachments.length > 0 && (
        <div className="flex flex-wrap gap-2 px-5 pt-3">
          {m.attachments.map((a) => (
            <button
              key={a.id}
              type="button"
              disabled={!a.available}
              title={a.available ? undefined : t('inbox.attachmentTooLarge')}
              onClick={() => downloadAttachment(m.id, a.id, a.filename).catch((err) => setDownloadError(errorText(err, t('inbox.downloadFailed'))))}
              className="inline-flex items-center gap-1.5 rounded border border-border bg-paper px-2.5 py-1 text-xs text-ink hover:border-brand disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Paperclip size={13} aria-hidden />
              <span className="max-w-[14rem] truncate">{a.filename}</span>
              <span className="text-muted">{sizeText(a.size)}</span>
            </button>
          ))}
          {downloadError && <p className="w-full text-xs text-danger">{downloadError}</p>}
        </div>
      )}

      <div className="px-5 py-4">
        {m.html && m.text?.trim() && (
          <button type="button" className="mb-2 text-xs font-medium text-brand-dark hover:underline" onClick={() => setFormatted(!formatted)}>
            {t(formatted ? 'inbox.showPlain' : 'inbox.showFormatted')}
          </button>
        )}
        {showHtml ? (
          <HtmlBody html={m.html!} title={m.subject} />
        ) : (
          <div className="whitespace-pre-wrap break-words text-sm leading-relaxed text-ink">{m.text}</div>
        )}
        {showHtml && <p className="mt-2 text-xs text-muted">{t('inbox.imagesBlocked')}</p>}
      </div>

      {confirmDelete && (
        <ConfirmDialog
          title={t('inbox.deleteTitle')}
          message={t(m.direction === 'IN' ? 'inbox.deleteReceived' : 'inbox.deleteSent')}
          confirmLabel={t('inbox.delete')}
          tone="danger"
          pending={remove.isPending}
          error={remove.error ? errorText(remove.error, t('inbox.deleteFailed')) : null}
          onCancel={() => setConfirmDelete(false)}
          onConfirm={() =>
            remove.mutate(m.id, {
              onSuccess: () => {
                setConfirmDelete(false);
                onGone();
              },
            })
          }
        />
      )}
    </article>
  );
}

/**
 * Received HTML in a frame that can run nothing and load nothing from the
 * internet (no scripts, no images, no tracking pixels). Links open in a new tab.
 */
function HtmlBody({ html, title }: { html: string; title: string }) {
  const doc = useMemo(
    () =>
      `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:"><base target="_blank"><style>body{font-family:system-ui,sans-serif;font-size:14px;line-height:1.5;color:#1f2937;margin:0;word-wrap:break-word}img{max-width:100%;height:auto}</style></head><body>${html}</body></html>`,
    [html],
  );
  return (
    <iframe
      title={title || 'message'}
      sandbox="allow-popups allow-popups-to-escape-sandbox"
      srcDoc={doc}
      className="h-[60vh] w-full rounded border border-border"
    />
  );
}

function Compose({ initial, onClose, onSent }: { initial: InboxDraft; onClose: () => void; onSent: () => void }) {
  const { t } = useTranslation();
  const [d, setD] = useState<InboxDraft>(initial);
  const [showCc, setShowCc] = useState(Boolean(initial.cc));
  const [fileError, setFileError] = useState<string | null>(null);
  const send = useSendInboxMessage();
  const fileInput = useRef<HTMLInputElement>(null);
  const body = useRef<HTMLTextAreaElement>(null);

  // A reply starts with the cursor above the quoted text.
  useEffect(() => {
    if (initial.replyToId && body.current) {
      body.current.focus();
      body.current.setSelectionRange(0, 0);
      body.current.scrollTop = 0;
    }
  }, [initial.replyToId]);

  const set = <K extends keyof InboxDraft>(k: K, v: InboxDraft[K]) => setD((cur) => ({ ...cur, [k]: v }));
  const addFiles = (list: FileList | null) => {
    if (!list) return;
    const files = [...d.files, ...Array.from(list)];
    if (files.length > INBOX_ATTACHMENTS_MAX) return setFileError(t('inbox.tooManyFiles', { max: INBOX_ATTACHMENTS_MAX }));
    if (files.reduce((s, f) => s + f.size, 0) > INBOX_ATTACHMENTS_MAX_BYTES) {
      return setFileError(t('inbox.filesTooLarge', { max: Math.round(INBOX_ATTACHMENTS_MAX_BYTES / 1048576) }));
    }
    setFileError(null);
    set('files', files);
  };
  const ready = d.to.trim() && d.subject.trim() && d.body.trim();

  return (
    <form
      className="rounded-lg border border-border bg-white p-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (ready) send.mutate(d, { onSuccess: onSent });
      }}
    >
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-base font-semibold text-ink">{t(initial.replyToId ? 'inbox.replyTitle' : 'inbox.newTitle')}</h2>
        <Button type="button" variant="ghost" size="sm" onClick={onClose} aria-label={t('common.cancel')}>
          <X size={16} />
        </Button>
      </div>
      <div className="space-y-3">
        <div>
          <div className="flex items-baseline justify-between">
            <Label htmlFor="mail-to" required>
              {t('inbox.to')}
            </Label>
            {!showCc && (
              <button type="button" className="text-xs font-medium text-brand-dark hover:underline" onClick={() => setShowCc(true)}>
                {t('inbox.addCc')}
              </button>
            )}
          </div>
          <Input
            id="mail-to"
            type="text"
            inputMode="email"
            autoComplete="off"
            placeholder="name@example.com"
            value={d.to}
            onChange={(e) => set('to', e.target.value)}
          />
          <p className="mt-1 text-xs text-muted">{t('inbox.toHint')}</p>
        </div>
        {showCc && (
          <div>
            <Label htmlFor="mail-cc">{t('inbox.cc')}</Label>
            <Input id="mail-cc" type="text" inputMode="email" autoComplete="off" value={d.cc} onChange={(e) => set('cc', e.target.value)} />
          </div>
        )}
        <div>
          <Label htmlFor="mail-subject" required>
            {t('inbox.subject')}
          </Label>
          <Input id="mail-subject" maxLength={INBOX_SUBJECT_MAX} value={d.subject} onChange={(e) => set('subject', e.target.value.replace(/[\r\n]+/g, ' '))} />
        </div>
        <div>
          <Label htmlFor="mail-body" required>
            {t('inbox.message')}
          </Label>
          <Textarea id="mail-body" ref={body} rows={14} maxLength={INBOX_BODY_MAX} value={d.body} onChange={(e) => set('body', e.target.value)} />
        </div>
        <div>
          <input ref={fileInput} type="file" multiple className="hidden" onChange={(e) => (addFiles(e.target.files), (e.target.value = ''))} />
          <Button type="button" variant="secondary" size="sm" onClick={() => fileInput.current?.click()}>
            <Paperclip size={15} />
            {t('inbox.attach')}
          </Button>
          {d.files.length > 0 && (
            <ul className="mt-2 flex flex-wrap gap-2">
              {d.files.map((f, i) => (
                <li key={`${f.name}-${i}`} className="inline-flex items-center gap-1.5 rounded border border-border bg-paper px-2 py-1 text-xs">
                  <span className="max-w-[14rem] truncate">{f.name}</span>
                  <span className="text-muted">{sizeText(f.size)}</span>
                  <button
                    type="button"
                    aria-label={t('inbox.removeFile', { name: f.name })}
                    onClick={() =>
                      set(
                        'files',
                        d.files.filter((_, j) => j !== i),
                      )
                    }
                    className="text-muted hover:text-danger"
                  >
                    <X size={13} />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {fileError && <p className="mt-1 text-xs text-danger">{fileError}</p>}
        </div>
      </div>
      {send.error && <p className="mt-3 rounded bg-danger-light px-3 py-2 text-sm text-danger">{errorText(send.error, t('inbox.sendFailed'))}</p>}
      <div className="mt-4 flex items-center gap-2">
        <Button type="submit" disabled={!ready || send.isPending}>
          {send.isPending ? t('inbox.sending') : t('inbox.send')}
        </Button>
        <Button type="button" variant="secondary" onClick={onClose} disabled={send.isPending}>
          {t('common.cancel')}
        </Button>
      </div>
    </form>
  );
}
