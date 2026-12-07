"use client";

import { ChangeEvent, FormEvent, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, ChevronDown, FileUp, GraduationCap, Loader2, Quote, RotateCcw, Sparkles, Wallet as WalletIcon, XCircle } from "lucide-react";
import { ApiError, scriptsApi } from "@/lib/api/client";
import { useT } from "@/i18n/use-t";
import { useFormatters } from "@/i18n/use-formatters";
import { useViewRole } from "@/stores/session-store";
import { useBillingStore } from "@/stores/billing-store";
import { useUiStore } from "@/stores/ui-store";
import { SCRIPT_STAGES, type ID, type SalesScript, type ScriptState, type ScriptStep } from "@/types/domain";
import { PageHeader } from "@/components/shell/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input, Textarea } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { ErrorState, LoadingState } from "@/components/ui/states";

const POLL_MS = 3000;

/**
 * Sales script: what the AI checks every call against.
 * Everyone starts on the platform standard; an admin can teach the AI the
 * company's own script for a flat fee (it then applies to this company only)
 * and switch between scripts for free. Operators get the same page read-only,
 * as the script they are measured against.
 */
export function ScriptPage() {
  const t = useT();
  const toast = useUiStore((state) => state.toast);
  const loadWallet = useBillingStore((state) => state.loadWallet);
  // A superadmin inside a company manages its script like the company admin.
  const isAdmin = useViewRole() === "admin";
  const [state, setState] = useState<ScriptState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [training, setTraining] = useState(false);
  const [switching, setSwitching] = useState<string | null>(null);
  const [review, setReview] = useState<SalesScript | null>(null);

  const load = useCallback(
    () =>
      scriptsApi.state().then(
        (next) => {
          setState(next);
          setError(null);
        },
        (err) => setError(err instanceof ApiError ? err.friendlyMessage : String(err)),
      ),
    [],
  );

  useEffect(() => {
    load();
  }, [load]);

  // The AI's notes on the active trained script.
  const activeId = state?.active.source === "trained" ? state.active.script_id : null;
  useEffect(() => {
    if (!activeId) return;
    let alive = true;
    scriptsApi.get(activeId).then((s) => alive && setReview(s)).catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [activeId]);

  // While a training runs, poll it; announce the outcome once.
  const pendingId = state?.pending_id ?? null;
  useEffect(() => {
    if (!pendingId) return;
    const timer = window.setInterval(async () => {
      try {
        const script = await scriptsApi.get(pendingId);
        if (script.status === "pending") return;
        window.clearInterval(timer);
        if (script.status === "ready") toast({ title: t("script.toastReady"), tone: "success" });
        else toast({ title: t("script.toastFailed"), tone: "danger" });
        await Promise.all([load(), loadWallet()]);
      } catch {
        // transient; the next tick retries
      }
    }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [pendingId, load, loadWallet, t, toast]);

  async function switchTo(target: "standard" | ID) {
    setSwitching(String(target));
    try {
      setState(target === "standard" ? await scriptsApi.useStandard() : await scriptsApi.activate(target));
      toast({ title: t("script.toastSwitched"), tone: "success" });
    } catch (err) {
      toast({ title: err instanceof ApiError ? err.friendlyMessage : String(err), tone: "danger" });
    } finally {
      setSwitching(null);
    }
  }

  if (error) return <ErrorState title={t("script.loadError")} description={error} onRetry={load} />;
  if (!state) return <LoadingState />;

  const pending = state.history.find((s) => s.id === state.pending_id) ?? null;
  const lastFailed = !pending && state.history[0]?.status === "failed" ? state.history[0] : null;

  return (
    <div>
      <PageHeader
        title={t("script.title")}
        description={t("script.description")}
        actions={
          isAdmin && state.active.source !== "standard" ? (
            <Button variant="ghost" icon={<RotateCcw className="h-4 w-4" />} loading={switching === "standard"} onClick={() => switchTo("standard")}>
              {t("script.backToStandard")}
            </Button>
          ) : null
        }
      />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-4">
          <ActiveScript state={state} />
          {review?.review?.summary && state.active.source === "trained" ? <AiReview script={review} /> : null}
        </div>

        <div className="space-y-4 lg:sticky lg:top-24 lg:self-start">
          {pending ? (
            <PendingCard script={pending} />
          ) : (
            <TrainCard state={state} isAdmin={isAdmin} lastFailed={lastFailed} onTrain={() => setTraining(true)} />
          )}
          <History state={state} isAdmin={isAdmin} switching={switching} onSwitch={switchTo} />
        </div>
      </div>

      {isAdmin ? (
        <TrainModal
          open={training}
          state={state}
          onOpenChange={setTraining}
          onStarted={async () => {
            setTraining(false);
            toast({ title: t("script.toastStarted"), tone: "info" });
            await Promise.all([load(), loadWallet()]);
          }}
        />
      ) : null}
    </div>
  );
}

// ── active script ───────────────────────────────────────────

function ActiveScript({ state }: { state: ScriptState }) {
  const t = useT();
  const steps = state.active.steps;
  const required = steps.filter((s) => s.required).length;
  const stages = SCRIPT_STAGES.map((stage) => ({ stage, steps: steps.filter((s) => s.stage === stage) })).filter((g) => g.steps.length);
  const unstaged = steps.filter((s) => !s.stage || !(SCRIPT_STAGES as readonly string[]).includes(s.stage));
  const source = state.active.source;

  return (
    <Card>
      <CardContent className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs font-medium uppercase tracking-[0.14em] text-indigo-500">{t("script.activeEyebrow")}</p>
            <h2 className="mt-1.5 text-xl font-semibold text-foreground">{state.active.name}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{t(`script.sourceHint.${source}`)}</p>
          </div>
          <Badge tone={source === "standard" ? "ai" : "success"}>{t(`script.source.${source}`)}</Badge>
        </div>
        <div className="mt-5 grid grid-cols-3 gap-3">
          <Stat value={steps.length} label={t("script.statSteps")} />
          <Stat value={required} label={t("script.statRequired")} />
          <Stat value={stages.length} label={t("script.statStages")} />
        </div>
      </CardContent>
      <div className="border-t border-border">
        {stages.map((group, index) => (
          <StageBlock key={group.stage} index={index + 1} title={t(`scriptStages.${group.stage}`)} steps={group.steps} />
        ))}
        {unstaged.length ? <StageBlock index={stages.length + 1} title={t("script.otherStage")} steps={unstaged} /> : null}
      </div>
    </Card>
  );
}

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <div className="rounded-md border border-border px-3 py-2.5">
      <p className="text-2xl font-semibold leading-none tabular-nums text-foreground">{value}</p>
      <p className="mt-1.5 text-xs text-muted-foreground">{label}</p>
    </div>
  );
}

/** One conversation stage: a numbered rail with its steps; details fold. */
function StageBlock({ index, title, steps }: { index: number; title: string; steps: ScriptStep[] }) {
  return (
    <section className="border-b border-border px-5 py-4 last:border-b-0">
      <div className="mb-2 flex items-center gap-2.5">
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">{index}</span>
        <h3 className="text-sm font-semibold text-foreground">{title}</h3>
        <span className="text-xs text-muted-foreground">· {steps.length}</span>
      </div>
      <ul className="ml-3 border-l border-border pl-5">
        {steps.map((step) => (
          <StepRow key={step.key} step={step} />
        ))}
      </ul>
    </section>
  );
}

function Weight({ value = 1 }: { value?: number }) {
  const t = useT();
  return (
    <span className="flex items-center gap-0.5" title={t("script.weight", { value })} aria-label={t("script.weight", { value })}>
      {[1, 2, 3].map((n) => (
        <span key={n} className={`h-1.5 w-1.5 rounded-full ${n <= value ? "bg-primary" : "bg-border"}`} />
      ))}
    </span>
  );
}

function StepRow({ step }: { step: ScriptStep }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const hasDetail = !!(step.description || step.example);
  return (
    <li className="py-1">
      <button
        type="button"
        disabled={!hasDetail}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-3 rounded-md px-2 py-1.5 text-left transition enabled:hover:bg-muted/60 disabled:cursor-default"
        aria-expanded={hasDetail ? open : undefined}
      >
        <CheckCircle2 className="h-4 w-4 shrink-0 text-muted-foreground/50" />
        <span className="min-w-0 flex-1 text-sm text-foreground">{step.label}</span>
        {step.required ? <Badge tone="warning">{t("script.required")}</Badge> : null}
        <Weight value={step.weight} />
        {hasDetail ? <ChevronDown className={`h-4 w-4 shrink-0 text-muted-foreground transition ${open ? "rotate-180" : ""}`} /> : null}
      </button>
      {open ? (
        <div className="space-y-2 px-2 pb-2 pl-9 text-sm">
          {step.description ? <p className="text-muted-foreground">{step.description}</p> : null}
          {step.example ? (
            <p className="flex gap-2 rounded-md bg-muted/60 px-3 py-2 italic text-foreground">
              <Quote className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
              {step.example}
            </p>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

function AiReview({ script }: { script: SalesScript }) {
  const t = useT();
  const r = script.review ?? {};
  return (
    <Card>
      <CardHeader eyebrow={t("script.reviewEyebrow")} title={t("script.reviewTitle")} />
      <CardContent className="space-y-4">
        <p className="text-sm leading-relaxed text-foreground">{r.summary}</p>
        {r.missing_stages?.length ? (
          <div>
            <p className="mb-2 text-xs text-muted-foreground">{t("script.missingStages")}</p>
            <div className="flex flex-wrap gap-2">
              {r.missing_stages.map((stage) => (
                <Badge key={stage} tone="warning">{t(`scriptStages.${stage}`)}</Badge>
              ))}
            </div>
          </div>
        ) : null}
        {r.tips?.length ? (
          <ul className="space-y-1.5">
            {r.tips.map((tip, i) => (
              <li key={i} className="flex gap-2 text-sm text-foreground">
                <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-500" />
                {tip}
              </li>
            ))}
          </ul>
        ) : null}
      </CardContent>
    </Card>
  );
}

// ── training ────────────────────────────────────────────────

function TrainCard({ state, isAdmin, lastFailed, onTrain }: { state: ScriptState; isAdmin: boolean; lastFailed: SalesScript | null; onTrain: () => void }) {
  const t = useT();
  const { formatMoney } = useFormatters();
  const enough = state.balance >= state.price;
  return (
    <Card>
      <CardHeader eyebrow={t("script.trainEyebrow")} title={t("script.trainTitle")} />
      <CardContent className="space-y-4">
        <ol className="space-y-3">
          {[1, 2, 3].map((n) => (
            <li key={n} className="flex gap-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">{n}</span>
              <p className="pt-0.5 text-sm text-foreground">{t(`script.trainStep${n}`, { price: formatMoney(state.price) })}</p>
            </li>
          ))}
        </ol>
        <div className="space-y-2">
          <div className="flex items-center justify-between rounded-md border border-border px-3 py-2 text-sm">
            <span className="text-muted-foreground">{t("script.price")}</span>
            <span className="font-semibold tabular-nums">{formatMoney(state.price)}</span>
          </div>
          <div className="flex items-center justify-between rounded-md border border-border px-3 py-2 text-sm">
            <span className="text-muted-foreground">{t("script.balance")}</span>
            <span className={`font-semibold tabular-nums ${enough ? "" : "text-amber-600 dark:text-amber-400"}`}>{formatMoney(state.balance)}</span>
          </div>
        </div>
        {lastFailed ? (
          <p className="flex gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
            <XCircle className="h-4 w-4 shrink-0" />
            <span>{t("script.lastFailed", { error: lastFailed.error || "—" })}</span>
          </p>
        ) : null}
        {isAdmin ? (
          enough ? (
            <Button variant="primary" className="w-full" icon={<GraduationCap className="h-4 w-4" />} onClick={onTrain}>
              {t("script.trainCta", { price: formatMoney(state.price) })}
            </Button>
          ) : (
            <Link href="/billing" className="block">
              <Button variant="warning" className="w-full" icon={<WalletIcon className="h-4 w-4" />}>
                {t("script.topUpFirst")}
              </Button>
            </Link>
          )
        ) : (
          <p className="rounded-md border border-dashed border-border px-3 py-2 text-xs text-muted-foreground">{t("script.adminOnly")}</p>
        )}
        <p className="text-xs leading-relaxed text-muted-foreground">{t("script.refundNote")}</p>
      </CardContent>
    </Card>
  );
}

function PendingCard({ script }: { script: SalesScript }) {
  const t = useT();
  return (
    <Card>
      <CardContent className="flex flex-col items-center gap-3 p-6 text-center">
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-primary/10">
          <Loader2 className="h-6 w-6 animate-spin text-primary" />
        </span>
        <div>
          <p className="font-semibold text-foreground">{t("script.pendingTitle")}</p>
          <p className="mt-1 text-sm text-muted-foreground">{t("script.pendingText", { name: script.name })}</p>
        </div>
      </CardContent>
    </Card>
  );
}

function TrainModal({ open, state, onOpenChange, onStarted }: { open: boolean; state: ScriptState; onOpenChange: (open: boolean) => void; onStarted: () => void }) {
  const t = useT();
  const { formatMoney } = useFormatters();
  const [name, setName] = useState("");
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const { min_chars: min, max_chars: max } = state.limits;
  const length = text.trim().length;
  const ready = file ? true : length >= min && length <= max;

  function pickFile(event: ChangeEvent<HTMLInputElement>) {
    const picked = event.target.files?.[0] ?? null;
    setFile(picked);
    if (picked && !name) setName(picked.name.replace(/\.[^.]+$/, ""));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const form = new FormData();
    form.append("name", name);
    if (file) form.append("file", file);
    else form.append("text", text);
    try {
      await scriptsApi.train(form);
      setName("");
      setText("");
      setFile(null);
      onStarted();
    } catch (err) {
      setError(err instanceof ApiError ? (err.status === 402 ? t("script.noMoney") : err.friendlyMessage) : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onOpenChange={onOpenChange} title={t("script.modalTitle")} description={t("script.modalDescription")}>
      <form className="space-y-4 p-5" onSubmit={submit}>
        <label className="block text-sm font-medium">
          {t("script.name")}
          <Input className="mt-2" value={name} maxLength={120} placeholder={t("script.namePlaceholder")} onChange={(e) => setName(e.target.value)} />
        </label>

        {file ? (
          <div className="flex items-center justify-between gap-3 rounded-md border border-border px-3 py-2.5 text-sm">
            <span className="flex min-w-0 items-center gap-2">
              <FileUp className="h-4 w-4 shrink-0 text-primary" />
              <span className="truncate">{file.name}</span>
            </span>
            <Button type="button" variant="ghost" size="sm" onClick={() => setFile(null)}>
              {t("script.removeFile")}
            </Button>
          </div>
        ) : (
          <label className="block text-sm font-medium">
            <span className="flex items-end justify-between gap-3">
              {t("script.text")}
              <span className={`text-xs font-normal tabular-nums ${length > max || (length > 0 && length < min) ? "text-amber-600" : "text-muted-foreground"}`}>
                {length} / {max}
              </span>
            </span>
            <Textarea className="mt-2 min-h-56 font-normal" value={text} placeholder={t("script.textPlaceholder")} onChange={(e) => setText(e.target.value)} />
          </label>
        )}

        {!file ? (
          <div className="flex items-center gap-3 text-xs text-muted-foreground">
            <span className="h-px flex-1 bg-border" />
            {t("script.or")}
            <span className="h-px flex-1 bg-border" />
          </div>
        ) : null}
        {!file ? (
          <>
            <input ref={fileInput} type="file" accept=".txt,.md,.docx" className="hidden" onChange={pickFile} />
            <Button type="button" variant="secondary" className="w-full" icon={<FileUp className="h-4 w-4" />} onClick={() => fileInput.current?.click()}>
              {t("script.uploadFile")}
            </Button>
          </>
        ) : null}

        {error ? (
          <p className="flex gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            {error}
          </p>
        ) : null}

        <div className="flex items-center justify-between gap-3 border-t border-border pt-4">
          <p className="text-xs text-muted-foreground">{t("script.chargeNote", { price: formatMoney(state.price), balance: formatMoney(state.balance) })}</p>
          <Button type="submit" variant="primary" loading={busy} disabled={!ready || busy} icon={<GraduationCap className="h-4 w-4" />}>
            {t("script.trainCta", { price: formatMoney(state.price) })}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

// ── history ─────────────────────────────────────────────────

function History({ state, isAdmin, switching, onSwitch }: { state: ScriptState; isAdmin: boolean; switching: string | null; onSwitch: (target: "standard" | ID) => void }) {
  const t = useT();
  const { formatDate } = useFormatters();
  const standardActive = state.active.source === "standard";
  return (
    <Card>
      <CardHeader eyebrow={t("script.historyEyebrow")} title={t("script.historyTitle")} />
      <CardContent className="space-y-2">
        <HistoryRow
          name={state.standard.name}
          meta={t("script.standardMeta", { count: state.standard.steps.length })}
          active={standardActive}
          action={isAdmin && !standardActive ? <Button size="sm" variant="ghost" loading={switching === "standard"} onClick={() => onSwitch("standard")}>{t("script.use")}</Button> : null}
        />
        {state.history.map((s) => (
          <HistoryRow
            key={s.id}
            name={s.name}
            meta={`${formatDate(s.created_at)} · ${s.origin === "suggestion" ? t("script.originSuggestion") : t("script.stepsCount", { count: s.steps_count ?? 0 })}`}
            active={s.is_active}
            status={s.status}
            action={isAdmin && s.status === "ready" && !s.is_active ? <Button size="sm" variant="ghost" loading={switching === String(s.id)} onClick={() => onSwitch(s.id)}>{t("script.use")}</Button> : null}
          />
        ))}
        <p className="pt-1 text-xs text-muted-foreground">{t("script.switchFree")}</p>
      </CardContent>
    </Card>
  );
}

function HistoryRow({ name, meta, active, status, action }: { name: string; meta: string; active: boolean; status?: SalesScript["status"]; action?: React.ReactNode }) {
  const t = useT();
  return (
    <div className={`flex items-center justify-between gap-3 rounded-md border px-3 py-2 ${active ? "border-primary/40 bg-primary/5" : "border-border"}`}>
      <div className="min-w-0">
        <p className="truncate text-sm font-medium text-foreground" title={name}>{name}</p>
        <p className="truncate text-xs text-muted-foreground">{meta}</p>
      </div>
      {active ? (
        <Badge tone="success">{t("script.active")}</Badge>
      ) : status === "pending" ? (
        <Badge tone="ai">{t("script.status.pending")}</Badge>
      ) : status === "failed" ? (
        <Badge tone="danger">{t("script.status.failed")}</Badge>
      ) : (
        action
      )}
    </div>
  );
}
