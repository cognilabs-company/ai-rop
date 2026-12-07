"use client";

import { FormEvent, KeyboardEvent, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Building2, Download, FileText, Headset, Loader2, MessageSquarePlus, Paperclip, Send, Wallet, X } from "lucide-react";
import { ApiError, apiBlob, billingApi, saveBlob, supportApi } from "@/lib/api/client";
import { useT } from "@/i18n/use-t";
import { useFormatters } from "@/i18n/use-formatters";
import { useDebounced } from "@/hooks/use-debounced";
import { useApiResource } from "@/hooks/use-api-resource";
import { useAuthStore } from "@/stores/auth-store";
import { useBillingStore } from "@/stores/billing-store";
import { useSessionStore } from "@/stores/session-store";
import { useScopeStore } from "@/stores/scope-store";
import { useUiStore } from "@/stores/ui-store";
import { formatBytes, listOf } from "@/lib/utils/format";
import type { CompanyBalance, ID, SupportMessage, SupportThread } from "@/types/domain";
import { PageHeader } from "@/components/shell/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SearchInput, Textarea } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/states";
import { Switch } from "@/components/ui/switch";

const POLL_MS = 4000;
const INBOX_POLL_MS = 15000;
const MAX_ATTACHMENT = 10 * 1024 * 1024;
const ATTACHMENT_TYPES = ["image/png", "image/jpeg", "image/webp", "application/pdf"];
const ATTACHMENT_EXTENSIONS = [".png", ".jpg", ".jpeg", ".webp", ".pdf"];

function isImage(name?: string) {
  return /\.(png|jpe?g|webp)$/i.test(name ?? "");
}

/* -------------------------------------------------------------------------- */
/*                                   Routes                                   */
/* -------------------------------------------------------------------------- */

/** /support — company admins get their thread, superadmins get the inbox. */
export function SupportPage() {
  const router = useRouter();
  const user = useSessionStore((state) => state.user);
  const role = user?.role;

  useEffect(() => {
    if (role === "operator") router.replace("/dashboard");
  }, [role, router]);

  if (!user || role === "operator") return <LoadingState />;
  if (role === "superadmin") return <Inbox selectedId={null} />;
  return <MyThread />;
}

/** /support/[id] — a superadmin with one company's thread open. */
export function SupportThreadPage({ id }: { id: ID }) {
  const router = useRouter();
  const user = useSessionStore((state) => state.user);
  const role = user?.role;

  useEffect(() => {
    if (role && role !== "superadmin") router.replace("/support");
  }, [role, router]);

  if (!user || role !== "superadmin") return <LoadingState />;
  return <Inbox selectedId={id} />;
}

/* -------------------------------------------------------------------------- */
/*                               Company admin                                */
/* -------------------------------------------------------------------------- */

function MyThread() {
  const t = useT();
  const accessToken = useAuthStore((state) => state.accessToken);
  const [thread, setThread] = useState<SupportThread | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setThread(await supportApi.mine());
    } catch (err) {
      setError(err instanceof ApiError ? err.friendlyMessage : "errors.loadData");
    }
  }, []);

  useEffect(() => {
    if (!accessToken) return;
    const frame = requestAnimationFrame(() => void load());
    return () => cancelAnimationFrame(frame);
  }, [accessToken, load]);

  return (
    <>
      <PageHeader title={t("support.title")} description={t("support.description")} />
      {error ? (
        <Card>
          <ErrorState description={error} onRetry={load} />
        </Card>
      ) : !thread ? (
        <LoadingState />
      ) : (
        <Card className="flex h-[calc(100vh-14rem)] min-h-[28rem] flex-col overflow-hidden">
          <div className="flex items-center gap-3 border-b border-border px-5 py-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-primary/10 text-primary">
              <Headset className="h-4 w-4" />
            </span>
            <div>
              <p className="text-sm font-semibold">{t("support.supportName")}</p>
              <p className="text-xs text-muted-foreground">{thread.company_name}</p>
            </div>
          </div>
          <ChatPanel threadId={thread.id} staffView={false} />
        </Card>
      )}
    </>
  );
}

/* -------------------------------------------------------------------------- */
/*                              Superadmin inbox                              */
/* -------------------------------------------------------------------------- */

function Inbox({ selectedId }: { selectedId: ID | null }) {
  const t = useT();
  const router = useRouter();
  const { formatDate, formatTime, formatMoney } = useFormatters();
  const accessToken = useAuthStore((state) => state.accessToken);
  const unreadTotal = useBillingStore((state) => state.unread);
  const enterCompany = useScopeStore((state) => state.enter);
  const [query, setQuery] = useState("");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [threads, setThreads] = useState<SupportThread[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<SupportThread | null>(null);
  const [startOpen, setStartOpen] = useState(false);
  const search = useDebounced(query);

  const filtersKey = JSON.stringify({ q: search || undefined, unread: unreadOnly ? "true" : undefined, all: showAll ? "true" : undefined });
  const loadThreads = useCallback(async () => {
    try {
      const payload = await supportApi.threads(undefined, JSON.parse(filtersKey));
      setThreads(listOf(payload));
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.friendlyMessage : "errors.loadData");
    }
  }, [filtersKey]);

  useEffect(() => {
    if (!accessToken) return;
    const frame = requestAnimationFrame(() => void loadThreads());
    const timer = window.setInterval(() => void loadThreads(), INBOX_POLL_MS);
    return () => {
      cancelAnimationFrame(frame);
      window.clearInterval(timer);
    };
    // unreadTotal: the shell's 30 s badge poll also refreshes the list order.
  }, [accessToken, loadThreads, unreadTotal]);

  // The open thread's header (company, balance, contact).
  useEffect(() => {
    if (!accessToken || selectedId === null) return;
    let alive = true;
    supportApi
      .thread(selectedId)
      .then((thread) => alive && setSelected(thread))
      .catch(() => alive && setSelected(null));
    return () => {
      alive = false;
    };
  }, [accessToken, selectedId]);

  const current = selectedId !== null && selected && String(selected.id) === String(selectedId) ? selected : null;

  return (
    <>
      <PageHeader
        title={t("support.title")}
        description={t("support.inboxDescription")}
        actions={
          <Button variant="primary" icon={<MessageSquarePlus className="h-4 w-4" />} onClick={() => setStartOpen(true)}>
            {t("support.startChat")}
          </Button>
        }
      />
      <Card className="grid h-[calc(100vh-14rem)] min-h-[28rem] overflow-hidden lg:grid-cols-[22rem_minmax(0,1fr)]">
        <div className={`flex min-h-0 flex-col border-border lg:border-r ${selectedId !== null ? "max-lg:hidden" : ""}`}>
          <div className="space-y-3 border-b border-border p-3">
            <SearchInput value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("support.search")} />
            <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs text-muted-foreground">
              <label className="flex items-center gap-2">
                <Switch checked={unreadOnly} onCheckedChange={setUnreadOnly} label={t("support.unreadOnly")} />
                {t("support.unreadOnly")}
              </label>
              <label className="flex items-center gap-2">
                <Switch checked={showAll} onCheckedChange={setShowAll} label={t("support.showAll")} />
                {t("support.showAll")}
              </label>
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto [scrollbar-width:thin]">
            {error && !threads ? (
              <ErrorState description={error} onRetry={loadThreads} />
            ) : !threads ? (
              <LoadingState />
            ) : threads.length === 0 ? (
              <EmptyState title={t("support.emptyInbox")} description={t("support.emptyInboxDescription")} />
            ) : (
              threads.map((thread) => {
                const active = String(thread.id) === String(selectedId);
                const preview = thread.last_message?.preview || (thread.last_message ? t("support.attachment") : t("support.noMessagePreview"));
                const when = thread.last_message?.created_at ?? thread.last_message_at ?? undefined;
                return (
                  <button
                    key={thread.id}
                    type="button"
                    onClick={() => router.push(`/support/${thread.id}`)}
                    className={`block w-full border-b border-border px-4 py-3 text-left transition duration-[var(--motion-fast)] ${active ? "bg-primary/10" : "hover:bg-muted/70"}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className={`truncate text-sm ${thread.unread ? "font-semibold text-foreground" : "font-medium text-foreground"}`}>{thread.company_name}</span>
                      <span className="shrink-0 text-[11px] text-muted-foreground">{when ? (isToday(when) ? formatTime(when) : formatDate(when)) : ""}</span>
                    </div>
                    <div className="mt-1 flex items-center justify-between gap-2">
                      <span className={`line-clamp-1 text-xs ${thread.unread ? "text-foreground" : "text-muted-foreground"}`}>
                        {thread.last_message?.is_staff && thread.last_message.kind !== "system" ? `${t("support.you")}: ` : ""}
                        {preview}
                      </span>
                      {thread.unread ? <span className="min-w-5 shrink-0 rounded-full bg-red-600 px-1.5 text-center text-[11px] font-semibold leading-5 text-white">{thread.unread}</span> : null}
                    </div>
                    {thread.balance !== null && thread.balance !== undefined ? (
                      <p className="mt-1 flex items-center gap-1 text-[11px] tabular-nums text-muted-foreground">
                        <Wallet className="h-3 w-3" />
                        {formatMoney(thread.balance)}
                      </p>
                    ) : null}
                  </button>
                );
              })
            )}
          </div>
        </div>

        <div className={`flex min-h-0 flex-col ${selectedId === null ? "max-lg:hidden" : ""}`}>
          {selectedId === null ? (
            <div className="flex flex-1 items-center justify-center">
              <EmptyState title={t("support.selectThread")} description={t("support.selectThreadDescription")} />
            </div>
          ) : (
            <>
              <div className="flex items-center gap-3 border-b border-border px-4 py-3">
                <Link href="/support" className="rounded-md p-1 text-muted-foreground hover:bg-muted lg:hidden" aria-label={t("support.inbox")}>
                  <ArrowLeft className="h-4 w-4" />
                </Link>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{current?.company_name ?? "…"}</p>
                  {current?.admin_contact ? (
                    <p className="truncate text-xs text-muted-foreground">
                      {[current.admin_contact.name, current.admin_contact.email, current.admin_contact.phone].filter(Boolean).join(" · ")}
                    </p>
                  ) : null}
                </div>
                {current?.balance !== null && current?.balance !== undefined ? (
                  <Link href="/billing/companies" className="flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1 text-xs font-semibold tabular-nums hover:bg-muted" title={t("support.balance")}>
                    <Wallet className="h-3.5 w-3.5 text-muted-foreground" />
                    {formatMoney(current.balance)}
                  </Link>
                ) : null}
                {current ? (
                  <button
                    type="button"
                    onClick={() => {
                      // Look at what the customer is writing about: their own data, as their admin sees it.
                      enterCompany({ id: current.company, name: current.company_name ?? `#${current.company}` });
                      router.push("/dashboard");
                    }}
                    className="flex items-center gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200"
                    title={t("scope.openCompanyHint")}
                  >
                    <Building2 className="h-3.5 w-3.5" />
                    {t("scope.openCompany")}
                  </button>
                ) : null}
              </div>
              <ChatPanel key={String(selectedId)} threadId={selectedId} staffView onActivity={loadThreads} />
            </>
          )}
        </div>
      </Card>
      <StartChatModal open={startOpen} onOpenChange={setStartOpen} />
    </>
  );
}

function isToday(value: string) {
  const date = new Date(value);
  const now = new Date();
  return date.toDateString() === now.toDateString();
}

function StartChatModal({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const t = useT();
  const router = useRouter();
  const toast = useUiStore((state) => state.toast);
  const [company, setCompany] = useState("");
  const [busy, setBusy] = useState(false);
  const companies = useApiResource<CompanyBalance>(billingApi.companies, [], undefined, open);
  const options = useMemo(() => [{ label: t("support.pickCompany"), value: "" }, ...companies.data.map((item) => ({ label: item.name ?? `#${item.id}`, value: String(item.id) }))], [companies.data, t]);

  async function start(event: FormEvent) {
    event.preventDefault();
    if (!company) return;
    setBusy(true);
    try {
      const thread = await supportApi.forCompany(company);
      onOpenChange(false);
      setCompany("");
      router.push(`/support/${thread.id}`);
    } catch (error) {
      toast({ title: error instanceof ApiError ? error.friendlyMessage : t("errors.loadData"), tone: "danger" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onOpenChange={onOpenChange} title={t("support.startChatTitle")}>
      <form className="space-y-4 p-5" onSubmit={start}>
        {companies.loading ? <LoadingState /> : <Select label={t("support.pickCompany")} hideLabel value={company} onChange={setCompany} options={options} />}
        <div className="flex justify-end gap-2">
          <Button type="button" onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" variant="primary" loading={busy} disabled={!company}>
            {t("support.open")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/* -------------------------------------------------------------------------- */
/*                                 Chat panel                                 */
/* -------------------------------------------------------------------------- */

function mergeMessages(current: SupportMessage[], incoming: SupportMessage[]) {
  const byId = new Map(current.map((message) => [message.id, message]));
  incoming.forEach((message) => byId.set(message.id, message));
  return [...byId.values()].sort((a, b) => a.id - b.id);
}

function ChatPanel({ threadId, staffView, onActivity }: { threadId: ID; staffView: boolean; onActivity?: () => void }) {
  const t = useT();
  const toast = useUiStore((state) => state.toast);
  const loadUnread = useBillingStore((state) => state.loadUnread);
  const accessToken = useAuthStore((state) => state.accessToken);
  const [messages, setMessages] = useState<SupportMessage[] | null>(null);
  const [hasOlder, setHasOlder] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [body, setBody] = useState("");
  const [attachment, setAttachment] = useState<File | null>(null);
  const [sending, setSending] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const stickToBottom = useRef(true);
  const keepOffset = useRef<number | null>(null);
  const lastId = messages && messages.length ? messages[messages.length - 1].id : null;
  const lastIdRef = useRef<number | null>(null);
  // Held in a ref: the inbox's callback changes with its filters, and that must
  // not re-run the message load.
  const onActivityRef = useRef(onActivity);
  useEffect(() => {
    lastIdRef.current = lastId;
    onActivityRef.current = onActivity;
  });

  const markRead = useCallback(async () => {
    try {
      await supportApi.read(threadId);
      void loadUnread();
      onActivityRef.current?.();
    } catch {
      // Unread counts will catch up on the next poll.
    }
  }, [loadUnread, threadId]);

  const loadInitial = useCallback(async () => {
    setError(null);
    try {
      const page = await supportApi.messages(threadId);
      stickToBottom.current = true;
      setMessages(mergeMessages([], page.results ?? []));
      setHasOlder(!!page.has_older);
      void markRead();
    } catch (err) {
      setError(err instanceof ApiError ? err.friendlyMessage : "errors.loadData");
    }
  }, [markRead, threadId]);

  useEffect(() => {
    if (!accessToken) return;
    const frame = requestAnimationFrame(() => void loadInitial());
    return () => cancelAnimationFrame(frame);
  }, [accessToken, loadInitial]);

  // While open: fetch anything newer than the last message every 4 s.
  const ready = messages !== null;
  useEffect(() => {
    if (!ready) return;
    const timer = window.setInterval(async () => {
      if (document.hidden) return;
      try {
        const after = lastIdRef.current;
        const page = await supportApi.messages(threadId, after ? { after } : undefined);
        const fresh = page.results ?? [];
        if (fresh.length === 0) return;
        const node = scrollRef.current;
        stickToBottom.current = !node || node.scrollHeight - node.scrollTop - node.clientHeight < 80;
        setMessages((current) => mergeMessages(current ?? [], fresh));
        if (fresh.some((message) => !message.is_mine)) void markRead();
      } catch {
        // Transient: the next tick retries.
      }
    }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [markRead, ready, threadId]);

  async function loadOlder() {
    if (!messages?.length) return;
    setLoadingOlder(true);
    try {
      const page = await supportApi.messages(threadId, { before: messages[0].id });
      const node = scrollRef.current;
      keepOffset.current = node ? node.scrollHeight - node.scrollTop : null;
      stickToBottom.current = false;
      setMessages((current) => mergeMessages(current ?? [], page.results ?? []));
      setHasOlder(!!page.has_older);
    } catch (err) {
      toast({ title: err instanceof ApiError ? err.friendlyMessage : t("errors.loadData"), tone: "danger" });
    } finally {
      setLoadingOlder(false);
    }
  }

  // Scroll after render: pin to the bottom for new messages, hold position
  // when older ones are prepended above.
  useLayoutEffect(() => {
    const node = scrollRef.current;
    if (!node) return;
    if (keepOffset.current !== null) {
      node.scrollTop = node.scrollHeight - keepOffset.current;
      keepOffset.current = null;
    } else if (stickToBottom.current) {
      node.scrollTop = node.scrollHeight;
    }
  }, [messages]);

  function pickFile(file?: File | null) {
    if (!file) return;
    const lower = file.name.toLowerCase();
    if (!ATTACHMENT_TYPES.includes(file.type) && !ATTACHMENT_EXTENSIONS.some((ext) => lower.endsWith(ext))) {
      toast({ title: t("support.attachBadType"), tone: "warning" });
      return;
    }
    if (file.size > MAX_ATTACHMENT) {
      toast({ title: t("support.attachTooLarge"), tone: "warning" });
      return;
    }
    setAttachment(file);
  }

  async function send(event?: FormEvent) {
    event?.preventDefault();
    const text = body.trim();
    if ((!text && !attachment) || sending) return;
    setSending(true);
    try {
      const message = await supportApi.send(threadId, text, attachment);
      stickToBottom.current = true;
      setMessages((current) => mergeMessages(current ?? [], [message]));
      setBody("");
      setAttachment(null);
      void loadUnread();
      onActivityRef.current?.();
    } catch (err) {
      const detail = err instanceof ApiError ? err.fieldErrors.attachment ?? err.fieldErrors.body ?? err.friendlyMessage : null;
      toast({ title: detail ? `${t("support.sendError")}: ${detail}` : t("support.sendError"), tone: "danger" });
    } finally {
      setSending(false);
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void send();
    }
  }

  return (
    <>
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto bg-muted/30 px-4 py-4 [scrollbar-width:thin]">
        {error && !messages ? (
          <ErrorState description={error} onRetry={loadInitial} />
        ) : !messages ? (
          <LoadingState />
        ) : (
          <div className="mx-auto flex max-w-3xl flex-col gap-3">
            {hasOlder ? (
              <div className="flex justify-center">
                <Button size="sm" variant="ghost" loading={loadingOlder} onClick={() => void loadOlder()}>
                  {t("support.loadOlder")}
                </Button>
              </div>
            ) : null}
            {messages.length === 0 ? <EmptyState title={t("support.noMessages")} description={t("support.noMessagesDescription")} /> : null}
            {messages.map((message, index) => {
              const previous = messages[index - 1];
              const newDay = !previous || new Date(previous.created_at ?? 0).toDateString() !== new Date(message.created_at ?? 0).toDateString();
              return (
                <div key={message.id} className="flex flex-col gap-3">
                  {newDay ? <DayDivider value={message.created_at} /> : null}
                  <MessageBubble message={message} staffView={staffView} />
                </div>
              );
            })}
          </div>
        )}
      </div>

      <form onSubmit={send} className="border-t border-border bg-card p-3">
        {attachment ? (
          <div className="mb-2 flex items-center gap-2 rounded-md border border-border bg-muted/50 px-3 py-1.5 text-xs">
            <Paperclip className="h-3.5 w-3.5 text-muted-foreground" />
            <span className="min-w-0 flex-1 truncate">{attachment.name}</span>
            <span className="text-muted-foreground">{formatBytes(attachment.size)}</span>
            <button type="button" className="rounded p-0.5 hover:bg-muted" onClick={() => setAttachment(null)} aria-label={t("uploads.remove")}>
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : null}
        <div className="flex items-end gap-2">
          <Button type="button" variant="ghost" icon={<Paperclip className="h-4 w-4" />} onClick={() => fileRef.current?.click()} aria-label={t("support.attach")} title={`${t("support.attach")} · ${t("support.attachHint")}`} />
          <input
            ref={fileRef}
            type="file"
            accept={ATTACHMENT_EXTENSIONS.join(",")}
            className="hidden"
            onChange={(event) => {
              pickFile(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
          <Textarea className="!min-h-10 max-h-40 flex-1 resize-none py-2" rows={1} value={body} onChange={(event) => setBody(event.target.value)} onKeyDown={onKeyDown} placeholder={t("support.placeholder")} />
          <Button type="submit" variant="primary" icon={<Send className="h-4 w-4" />} loading={sending} disabled={!body.trim() && !attachment}>
            <span className="max-sm:hidden">{t("support.send")}</span>
          </Button>
        </div>
      </form>
    </>
  );
}

function DayDivider({ value }: { value?: string }) {
  const { formatDate } = useFormatters();
  return (
    <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
      <span className="h-px flex-1 bg-border" />
      {formatDate(value)}
      <span className="h-px flex-1 bg-border" />
    </div>
  );
}

function MessageBubble({ message, staffView }: { message: SupportMessage; staffView: boolean }) {
  const t = useT();
  const { formatTime } = useFormatters();

  if (message.kind === "system") {
    return (
      <div className="flex justify-center">
        <div className="max-w-md rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2 text-center text-sm text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200">
          <p className="whitespace-pre-wrap">{message.body}</p>
          <p className="mt-1 text-[11px] opacity-70">{formatTime(message.created_at)}</p>
        </div>
      </div>
    );
  }

  const mine = !!message.is_mine;
  // Clients never see which staff member wrote; superadmins do.
  const author = mine ? t("support.you") : message.is_staff && !staffView ? t("support.supportName") : message.sender_name;

  return (
    <div className={`flex ${mine ? "justify-end" : "justify-start"}`}>
      <div className={`max-w-[80%] rounded-2xl px-3.5 py-2 text-sm shadow-sm ${mine ? "rounded-br-sm bg-primary text-primary-foreground" : "rounded-bl-sm border border-border bg-card text-foreground"}`}>
        <p className={`mb-0.5 text-[11px] font-medium ${mine ? "text-primary-foreground/80" : "text-muted-foreground"}`}>{author}</p>
        {message.attachment_url ? <Attachment message={message} mine={mine} /> : null}
        {message.body ? <p className="whitespace-pre-wrap break-words">{message.body}</p> : null}
        <p className={`mt-1 text-right text-[10px] ${mine ? "text-primary-foreground/70" : "text-muted-foreground"}`}>{formatTime(message.created_at)}</p>
      </div>
    </div>
  );
}

/** Attachments are private: fetched with the token, shown from a blob URL. */
function Attachment({ message, mine }: { message: SupportMessage; mine: boolean }) {
  const t = useT();
  const toast = useUiStore((state) => state.toast);
  const name = message.attachment_name || "file";
  const image = isImage(name);
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    if (!image || !message.attachment_url) return;
    let url: string | null = null;
    let alive = true;
    apiBlob(message.attachment_url)
      .then(({ blob }) => {
        if (!alive) return;
        url = URL.createObjectURL(blob);
        setSrc(url);
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [image, message.attachment_url]);

  async function download() {
    if (!message.attachment_url) return;
    setDownloading(true);
    try {
      const { blob, fileName } = await apiBlob(message.attachment_url);
      saveBlob(blob, fileName ?? name);
    } catch (error) {
      toast({ title: error instanceof ApiError ? error.friendlyMessage : t("errors.loadData"), tone: "danger" });
    } finally {
      setDownloading(false);
    }
  }

  if (image && !failed) {
    return (
      <button type="button" onClick={() => void download()} className="mb-1 block overflow-hidden rounded-lg" title={`${t("support.download")} · ${name}`}>
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element -- a private blob URL; next/image cannot fetch it
          <img src={src} alt={name} className="max-h-64 max-w-full object-contain" />
        ) : (
          <span className="flex h-32 w-48 items-center justify-center bg-muted">
            <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
          </span>
        )}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={() => void download()}
      className={`mb-1 flex w-full items-center gap-2 rounded-lg border px-3 py-2 text-left ${mine ? "border-white/30 hover:bg-white/10" : "border-border hover:bg-muted"}`}
    >
      <FileText className="h-5 w-5 shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-xs font-medium">{name}</span>
        <span className={`block text-[11px] ${mine ? "text-primary-foreground/70" : "text-muted-foreground"}`}>{formatBytes(message.attachment_size)}</span>
      </span>
      {downloading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
    </button>
  );
}
