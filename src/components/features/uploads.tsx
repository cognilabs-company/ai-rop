"use client";

import { DragEvent, FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, ArrowLeft, Ban, Bot, Coins, Download, FileArchive, FileAudio, Flame, Loader2, Sparkles, Upload, UserPlus, X } from "lucide-react";
import { ApiError, apiBlob, saveBlob, uploadsApi, usersApi } from "@/lib/api/client";
import { useT } from "@/i18n/use-t";
import { useFormatters } from "@/i18n/use-formatters";
import { useApiResource } from "@/hooks/use-api-resource";
import { useAuthStore } from "@/stores/auth-store";
import { useBillingStore } from "@/stores/billing-store";
import { useSessionStore } from "@/stores/session-store";
import { useUiStore } from "@/stores/ui-store";
import { finiteNumber, formatAmount, formatBytes, listOf } from "@/lib/utils/format";
import { UPLOAD_ACTIVE_STATUSES, UPLOAD_FILE_STATUSES, type ID, type UploadBatch, type UploadFile, type User } from "@/types/domain";
import { PageHeader } from "@/components/shell/page-header";
import { AIScore } from "@/components/ui/ai-score";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ConfirmDialog } from "@/components/ui/modal";
import { Pagination } from "@/components/ui/pagination";
import { Select } from "@/components/ui/select";
import { StatCard } from "@/components/ui/stat-card";
import { EmptyState, ErrorState, LoadingState, TableSkeleton } from "@/components/ui/states";
import { DataTable } from "@/components/ui/table";

const MAX_UPLOAD_BYTES = 500 * 1024 * 1024;
const AUDIO_EXTENSIONS = ["mp3", "wav", "ogg", "opus", "m4a", "aac", "amr", "flac", "webm", "wma", "3gp", "mp4"];
const ACCEPT = [".zip", ...AUDIO_EXTENSIONS.map((ext) => `.${ext}`)].join(",");
const POLL_MS = 4000;

type Tone = "neutral" | "ai" | "success" | "warning" | "danger";

const batchTones: Record<string, Tone> = { uploaded: "neutral", unpacking: "ai", processing: "ai", done: "success", failed: "danger" };
const fileTones: Record<string, Tone> = { awaiting_payment: "warning", queued: "neutral", transcribing: "ai", analyzing: "ai", done: "success", failed: "danger" };

function isActive(status?: string) {
  return (UPLOAD_ACTIVE_STATUSES as readonly string[]).includes(status ?? "");
}

function extensionOf(name: string) {
  const dot = name.lastIndexOf(".");
  return dot < 0 ? "" : name.slice(dot + 1).toLowerCase();
}

export function ProgressBar({ percent, active = false }: { percent: number; active?: boolean }) {
  const value = Math.max(0, Math.min(100, Math.round(percent)));
  return (
    <div className="flex items-center gap-2">
      <div className="h-2 min-w-24 flex-1 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}>
        <div className={`h-full rounded-full bg-primary transition-[width] duration-500 ${active ? "animate-pulse" : ""}`} style={{ width: `${value}%` }} />
      </div>
      <span className="w-10 text-right text-xs tabular-nums text-muted-foreground">{value}%</span>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*                                Upload list                                 */
/* -------------------------------------------------------------------------- */

export function UploadsPage() {
  const t = useT();
  const router = useRouter();
  const { formatDate } = useFormatters();
  const user = useSessionStore((state) => state.user);
  const batches = useApiResource<UploadBatch>(uploadsApi.list, []);
  const [live, setLive] = useState<UploadBatch[] | null>(null);
  const rows = live ?? batches.data;
  const anyActive = rows.some((batch) => isActive(batch.status));

  // Swap in fresh rows quietly while something is still running: no skeleton flash.
  const page = batches.meta.page;
  useEffect(() => {
    if (!anyActive) return;
    const timer = window.setInterval(() => {
      uploadsApi
        .list(undefined, { page })
        .then((payload) => setLive(listOf(payload)))
        .catch(() => undefined);
    }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [anyActive, page]);

  // A real reload (page change, after upload) supersedes the polled copy.
  const [lastData, setLastData] = useState(batches.data);
  if (lastData !== batches.data) {
    setLastData(batches.data);
    setLive(null);
  }

  return (
    <>
      <PageHeader title={t("uploads.title")} description={t("uploads.description")} />
      {user && user.role !== "superadmin" ? <UploadForm onUploaded={(batch) => router.push(`/uploads/${batch.id}`)} /> : null}
      <Card className="mt-6">
        <CardHeader title={t("uploads.batches")} action={anyActive ? <LiveDot /> : undefined} />
        {batches.loading ? (
          <TableSkeleton />
        ) : batches.error ? (
          <ErrorState description={batches.error} onRetry={batches.reload} />
        ) : rows.length === 0 ? (
          <EmptyState title={t("uploads.emptyTitle")} description={t("uploads.emptyDescription")} />
        ) : (
          <DataTable
            data={rows}
            rowKey={(row) => String(row.id)}
            onRowClick={(row) => router.push(`/uploads/${row.id}`)}
            columns={[
              {
                header: t("uploads.col.title"),
                cell: (row) => (
                  <div className="flex min-w-0 items-center gap-2">
                    <FileArchive className="h-4 w-4 shrink-0 text-muted-foreground" />
                    <span className="truncate font-medium">{row.title || `#${row.id}`}</span>
                  </div>
                ),
              },
              { header: t("uploads.col.status"), cell: (row) => <Badge tone={batchTones[row.status] ?? "neutral"}>{row.status_label ?? row.status}</Badge> },
              { header: t("uploads.progress"), className: "w-56", cell: (row) => <ProgressBar percent={row.summary?.progress_percent ?? 0} active={isActive(row.status)} /> },
              {
                header: t("uploads.files"),
                cell: (row) => {
                  const files = row.summary?.files;
                  return (
                    <span className="tabular-nums">
                      {formatAmount(files?.done ?? 0)} / {formatAmount(files?.accepted ?? row.files_accepted ?? 0)}
                      {files?.rejected ? <span className="ml-1 text-xs text-muted-foreground">(−{files.rejected})</span> : null}
                    </span>
                  );
                },
              },
              { header: t("uploads.operator"), cell: (row) => row.operator_name || <span className="text-muted-foreground">—</span> },
              { header: t("uploads.uploadedBy"), cell: (row) => <span className="text-muted-foreground">{row.uploaded_by_name || "—"}</span> },
              { header: t("uploads.created"), cell: (row) => <span className="whitespace-nowrap">{formatDate(row.created_at, "datetime")}</span> },
            ]}
          />
        )}
        {!batches.loading && !batches.error && rows.length > 0 ? (
          <Pagination page={batches.meta.page} count={batches.count} pageSize={batches.meta.pageSize} onPageChange={batches.setPage} />
        ) : null}
      </Card>
    </>
  );
}

function LiveDot() {
  const t = useT();
  return (
    <span className="inline-flex items-center gap-2 text-xs text-muted-foreground">
      <span className="relative flex h-2 w-2">
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
        <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
      </span>
      {t("uploads.live")}
    </span>
  );
}

function UploadForm({ onUploaded }: { onUploaded: (batch: UploadBatch) => void }) {
  const t = useT();
  const toast = useUiStore((state) => state.toast);
  const user = useSessionStore((state) => state.user);
  const isAdmin = user?.role === "admin";
  const inputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [operator, setOperator] = useState("");
  const [dragging, setDragging] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const users = useApiResource<User>(usersApi.list, [], { is_active: true }, isAdmin);

  function choose(candidate?: File | null) {
    setError(null);
    if (!candidate) return;
    const ext = extensionOf(candidate.name);
    if (ext !== "zip" && !AUDIO_EXTENSIONS.includes(ext)) {
      setError(t("uploads.badType"));
      return;
    }
    if (candidate.size > MAX_UPLOAD_BYTES) {
      setError(t("uploads.tooLarge"));
      return;
    }
    setFile(candidate);
  }

  function onDrop(event: DragEvent) {
    event.preventDefault();
    setDragging(false);
    if (progress !== null) return;
    choose(event.dataTransfer.files?.[0]);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!file) return;
    const form = new FormData();
    form.append("file", file);
    if (title.trim()) form.append("title", title.trim());
    if (isAdmin && operator) form.append("operator", operator);
    const controller = new AbortController();
    abortRef.current = controller;
    setProgress(0);
    setError(null);
    try {
      const batch = await uploadsApi.create(form, setProgress, controller.signal);
      toast({ title: t("uploads.uploaded"), tone: "success" });
      setFile(null);
      setTitle("");
      onUploaded(batch);
    } catch (err) {
      if (err instanceof ApiError && err.message === "aborted") return;
      setError(err instanceof ApiError ? (err.fieldErrors.file ?? err.friendlyMessage) : t("errors.loadData"));
    } finally {
      abortRef.current = null;
      setProgress(null);
    }
  }

  const uploading = progress !== null;
  const operatorOptions = useMemo(
    () => [
      { label: t("uploads.operatorAuto"), value: "" },
      ...users.data.map((member) => ({ label: member.name || member.username || `#${member.id}`, value: String(member.id) })),
    ],
    [t, users.data],
  );

  return (
    <Card>
      <form className="space-y-4 p-5" onSubmit={submit}>
        <div
          role="button"
          tabIndex={0}
          onClick={() => !uploading && inputRef.current?.click()}
          onKeyDown={(event) => {
            if ((event.key === "Enter" || event.key === " ") && !uploading) {
              event.preventDefault();
              inputRef.current?.click();
            }
          }}
          onDragOver={(event) => {
            event.preventDefault();
            if (!uploading) setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          className={`flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed px-6 py-10 text-center transition duration-[var(--motion-fast)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
            dragging ? "border-primary bg-primary/5" : "border-border hover:border-primary/50 hover:bg-muted/50"
          } ${uploading ? "cursor-default opacity-70" : ""}`}
        >
          <div className="mb-3 rounded-full bg-primary/10 p-3 text-primary">
            <Upload className="h-6 w-6" />
          </div>
          <p className="text-sm font-semibold text-foreground">{t("uploads.dropTitle")}</p>
          <p className="mt-1 text-xs text-muted-foreground">{t("uploads.dropHint")}</p>
          <input
            ref={inputRef}
            type="file"
            accept={ACCEPT}
            className="hidden"
            onChange={(event) => {
              choose(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
        </div>

        {file ? (
          <div className="flex items-center gap-3 rounded-md border border-border bg-muted/40 px-3 py-2">
            {extensionOf(file.name) === "zip" ? <FileArchive className="h-5 w-5 text-primary" /> : <FileAudio className="h-5 w-5 text-primary" />}
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{file.name}</p>
              <p className="text-xs text-muted-foreground">{formatBytes(file.size)}</p>
            </div>
            {!uploading ? (
              <button type="button" className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground" onClick={() => setFile(null)} aria-label={t("uploads.remove")}>
                <X className="h-4 w-4" />
              </button>
            ) : null}
          </div>
        ) : null}

        <div className={`grid gap-4 ${isAdmin ? "md:grid-cols-2" : ""}`}>
          <label className="block text-sm font-medium">
            {t("uploads.titleLabel")}
            <Input className="mt-2" value={title} onChange={(event) => setTitle(event.target.value)} placeholder={file?.name ?? "noyabr.zip"} disabled={uploading} />
          </label>
          {isAdmin ? (
            <div className="block text-sm font-medium">
              <span className="flex items-center gap-1">
                <UserPlus className="h-3.5 w-3.5 text-muted-foreground" />
                {t("uploads.operator")}
              </span>
              <div className="mt-2">
                <Select label={t("uploads.operator")} hideLabel value={operator} onChange={setOperator} options={operatorOptions} />
              </div>
              <span className="mt-1 block text-xs font-normal text-muted-foreground">{t("uploads.operatorHint")}</span>
            </div>
          ) : null}
        </div>

        {error ? <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">{error}</p> : null}

        {uploading ? (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-sm">
              <span className="flex items-center gap-2 text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                {t("uploads.uploading", { percent: Math.round((progress ?? 0) * 100) })}
              </span>
              <Button type="button" size="sm" variant="ghost" onClick={() => abortRef.current?.abort()}>
                {t("uploads.cancelUpload")}
              </Button>
            </div>
            <ProgressBar percent={(progress ?? 0) * 100} />
          </div>
        ) : (
          <div className="flex justify-end">
            <Button type="submit" variant="primary" icon={<Upload className="h-4 w-4" />} disabled={!file}>
              {t("uploads.submit")}
            </Button>
          </div>
        )}
      </form>
    </Card>
  );
}

/* -------------------------------------------------------------------------- */
/*                                Batch detail                                */
/* -------------------------------------------------------------------------- */

function knownLabel(t: (key: string) => string, group: string, value?: string | null) {
  if (!value) return null;
  const key = `${group}.${value.toLowerCase()}`;
  const translated = t(key);
  return translated === key ? value : translated;
}

export function UploadDetail({ id }: { id: ID }) {
  const t = useT();
  const router = useRouter();
  const { formatMoney } = useFormatters();
  const toast = useUiStore((state) => state.toast);
  const loadWallet = useBillingStore((state) => state.loadWallet);
  const accessToken = useAuthStore((state) => state.accessToken);
  const [batch, setBatch] = useState<UploadBatch | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [files, setFiles] = useState<UploadFile[]>([]);
  const [filesCount, setFilesCount] = useState(0);
  const [filesLoading, setFilesLoading] = useState(true);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [exporting, setExporting] = useState(false);

  const loadBatch = useCallback(async () => {
    try {
      setBatch(await uploadsApi.get(id));
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.friendlyMessage : "errors.loadData");
    }
  }, [id]);

  const loadFiles = useCallback(
    async (quiet = false) => {
      if (!quiet) setFilesLoading(true);
      try {
        const payload = await uploadsApi.files(id, { status: status || undefined, page });
        setFiles(listOf(payload));
        setFilesCount(Array.isArray(payload) ? payload.length : payload.count ?? 0);
      } catch {
        if (!quiet) setFiles([]);
      } finally {
        if (!quiet) setFilesLoading(false);
      }
    },
    [id, page, status],
  );

  useEffect(() => {
    if (!accessToken) return;
    const frame = requestAnimationFrame(() => void loadBatch());
    return () => cancelAnimationFrame(frame);
  }, [accessToken, loadBatch]);

  useEffect(() => {
    if (!accessToken) return;
    const frame = requestAnimationFrame(() => void loadFiles());
    return () => cancelAnimationFrame(frame);
  }, [accessToken, loadFiles]);

  // Poll every 4 s while the batch is still being unpacked or analysed.
  const active = isActive(batch?.status);
  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => {
      void loadBatch();
      void loadFiles(true);
    }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [active, loadBatch, loadFiles]);

  async function exportCsv() {
    setExporting(true);
    try {
      const { blob, fileName } = await apiBlob(uploadsApi.exportPath(id));
      saveBlob(blob, fileName ?? `upload-${id}.csv`);
    } catch (err) {
      toast({ title: err instanceof ApiError ? err.friendlyMessage : t("errors.loadData"), tone: "danger" });
    } finally {
      setExporting(false);
    }
  }

  async function cancelWaiting() {
    setCancelling(true);
    try {
      const result = await uploadsApi.cancelWaiting(id);
      setBatch(result.batch);
      toast({ title: t("uploads.cancelledDone", { count: result.cancelled }), tone: "success" });
      void loadFiles(true);
      void loadWallet();
    } catch (err) {
      toast({ title: err instanceof ApiError ? err.friendlyMessage : t("errors.loadData"), tone: "danger" });
    } finally {
      setCancelling(false);
      setConfirmCancel(false);
    }
  }

  if (error && !batch) {
    return (
      <Card>
        <ErrorState description={error} onRetry={loadBatch} />
      </Card>
    );
  }
  if (!batch) return <LoadingState />;

  const summary = batch.summary ?? {};
  const fileCounts = summary.files ?? {};
  const money = summary.money ?? {};
  const results = summary.results ?? {};
  const waiting = fileCounts.awaiting_payment ?? 0;
  const avgScore = finiteNumber(results.avg_score);

  return (
    <>
      <Link href="/uploads" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" />
        {t("uploads.back")}
      </Link>
      <PageHeader
        title={batch.title || `#${batch.id}`}
        description={[batch.operator_name, batch.uploaded_by_name].filter(Boolean).join(" · ") || undefined}
        actions={
          <>
            {active ? <LiveDot /> : null}
            <Badge tone={batchTones[batch.status] ?? "neutral"}>{batch.status_label ?? batch.status}</Badge>
            <Button icon={<Download className="h-4 w-4" />} loading={exporting} onClick={() => void exportCsv()}>
              {t("uploads.export")}
            </Button>
            {waiting > 0 ? (
              <Button variant="danger" icon={<Ban className="h-4 w-4" />} onClick={() => setConfirmCancel(true)}>
                {t("uploads.cancelWaiting")}
              </Button>
            ) : null}
          </>
        }
      />

      <div className="mb-4">
        <ProgressBar percent={summary.progress_percent ?? 0} active={active} />
      </div>

      {batch.status === "failed" && batch.error ? (
        <div className="mb-4 flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-medium">{t("uploads.failedBatch")}</p>
            <p className="mt-0.5">{batch.error}</p>
          </div>
        </div>
      ) : null}

      {waiting > 0 ? (
        <div className="mb-4 flex items-center gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{t("uploads.awaitingNotice", { count: waiting, amount: formatMoney(money.waiting_amount ?? 0) })}</span>
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-6">
        <StatCard
          label={t("uploads.summaryFiles")}
          icon={FileArchive}
          value={formatAmount(fileCounts.in_archive ?? 0)}
          hint={t("uploads.summaryFilesDetail", { accepted: fileCounts.accepted ?? 0, rejected: fileCounts.rejected ?? 0, done: fileCounts.done ?? 0 })}
        />
        <StatCard
          label={t("uploads.charged")}
          icon={Coins}
          value={formatMoney(money.charged ?? 0)}
          hint={`${formatAmount(money.billed_minutes ?? 0)} ${t("billing.minutesShort")}${money.waiting_amount ? ` · ${t("uploads.waitingAmount", { amount: formatMoney(money.waiting_amount) })}` : ""}`}
          tone={money.waiting_amount ? "warning" : "neutral"}
        />
        <StatCard label={t("uploads.avgScore")} icon={Sparkles} value={avgScore === null ? "—" : <AIScore score={Math.round(avgScore)} size="sm" />} />
        <StatCard label={t("uploads.leadsCreated")} icon={UserPlus} value={formatAmount(results.leads_created ?? 0)} tone="success" />
        <StatCard label={t("uploads.needsAttention")} icon={AlertTriangle} value={formatAmount(results.needs_attention ?? 0)} tone={results.needs_attention ? "danger" : "neutral"} />
        <StatCard label={t("uploads.hotLeads")} icon={Flame} value={formatAmount(results.hot_leads ?? 0)} tone={results.hot_leads ? "warning" : "neutral"} />
      </div>

      <Card className="mt-6">
        <div className="flex flex-wrap gap-1 border-b border-border p-3">
          {["", ...UPLOAD_FILE_STATUSES].map((value) => {
            const selected = value === status;
            return (
              <button
                key={value || "all"}
                type="button"
                onClick={() => {
                  setStatus(value);
                  setPage(1);
                }}
                className={`rounded-md px-3 py-1.5 text-sm font-medium transition duration-[var(--motion-fast)] ${selected ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}
              >
                {value ? t(`uploads.fileStatus.${value}`) : t("uploads.all")}
              </button>
            );
          })}
        </div>
        {filesLoading ? (
          <TableSkeleton />
        ) : files.length === 0 ? (
          <EmptyState title={t("uploads.noFiles")} description={t("uploads.noFilesDescription")} />
        ) : (
          <DataTable
            data={files}
            rowKey={(row) => String(row.id)}
            onRowClick={(row) => router.push(`/calls/${row.id}`)}
            columns={[
              { header: t("uploads.col.index"), cell: (row) => <span className="tabular-nums text-muted-foreground">{row.index ?? "—"}</span>, className: "w-12" },
              { header: t("uploads.col.folder"), cell: (row) => <span className="text-muted-foreground">{row.folder || "—"}</span> },
              {
                header: t("uploads.col.name"),
                cell: (row) => (
                  <div className="max-w-56">
                    <p className="truncate font-medium" title={row.file_name ?? row.name}>
                      {row.name || row.file_name}
                    </p>
                    {row.client_phone ? <p className="text-xs text-muted-foreground">{row.client_phone}</p> : null}
                  </div>
                ),
              },
              {
                header: t("uploads.col.status"),
                cell: (row) => (
                  <span title={row.status === "failed" ? row.error ?? undefined : undefined}>
                    <Badge tone={fileTones[row.status ?? ""] ?? "neutral"}>{row.status_label ?? row.status}</Badge>
                  </span>
                ),
              },
              { header: t("uploads.col.minutes"), cell: (row) => <span className="tabular-nums">{row.minutes ?? "—"}</span>, className: "text-right" },
              { header: t("uploads.col.cost"), cell: (row) => <span className="whitespace-nowrap tabular-nums">{row.cost ? formatMoney(row.cost) : "—"}</span>, className: "text-right" },
              {
                header: t("uploads.col.score"),
                cell: (row) => (finiteNumber(row.overall_score) === null ? <span className="text-muted-foreground">—</span> : <AIScore score={row.overall_score} size="sm" />),
              },
              { header: t("uploads.col.sentiment"), cell: (row) => <span className="text-muted-foreground">{knownLabel(t, "uploads.sentiment", row.sentiment) ?? "—"}</span> },
              {
                header: t("uploads.col.temperature"),
                cell: (row) => {
                  const label = knownLabel(t, "uploads.temperature", row.lead_temperature);
                  if (!label) return <span className="text-muted-foreground">—</span>;
                  const temp = row.lead_temperature?.toLowerCase();
                  return <Badge tone={temp === "hot" ? "danger" : temp === "warm" ? "warning" : "neutral"}>{label}</Badge>;
                },
              },
              {
                header: t("uploads.col.summary"),
                cell: (row) => (
                  <div className="flex max-w-md items-start gap-1.5">
                    {row.needs_attention ? <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-500" /> : null}
                    {row.lead_created ? <Bot className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-500" /> : null}
                    <span className="line-clamp-2 text-xs text-muted-foreground" title={row.summary ?? row.error ?? undefined}>
                      {row.summary || row.error || "—"}
                    </span>
                  </div>
                ),
              },
            ]}
          />
        )}
        {!filesLoading && files.length > 0 ? <Pagination page={page} count={filesCount} onPageChange={setPage} /> : null}
      </Card>

      {batch.rejected && batch.rejected.length > 0 ? (
        <Card className="mt-6">
          <CardHeader title={`${t("uploads.rejected")} (${batch.rejected.length})`} />
          <div className="divide-y divide-border">
            {batch.rejected.map((item, index) => (
              <div key={`${item.file_name}-${index}`} className="flex flex-wrap items-center justify-between gap-2 px-5 py-2.5 text-sm">
                <span className="truncate font-medium">{item.file_name}</span>
                <span className="text-muted-foreground">{item.reason}</span>
              </div>
            ))}
          </div>
        </Card>
      ) : null}

      <ConfirmDialog
        open={confirmCancel}
        onOpenChange={(open) => !cancelling && setConfirmCancel(open)}
        title={t("uploads.cancelWaitingTitle")}
        description={t("uploads.cancelWaitingDescription", { count: waiting })}
        confirmLabel={t("uploads.cancelWaiting")}
        onConfirm={() => void cancelWaiting()}
      />
    </>
  );
}
