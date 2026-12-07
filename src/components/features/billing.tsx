"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, ArrowDownLeft, ArrowUpRight, Clock, Coins, MessageSquare, PlusCircle, SlidersHorizontal, Wallet as WalletIcon } from "lucide-react";
import { ApiError, billingApi, supportApi } from "@/lib/api/client";
import { useT } from "@/i18n/use-t";
import { useFormatters } from "@/i18n/use-formatters";
import { useApiResource } from "@/hooks/use-api-resource";
import { useDebounced } from "@/hooks/use-debounced";
import { useSessionStore, useViewRole } from "@/stores/session-store";
import { useBillingStore } from "@/stores/billing-store";
import { useUiStore } from "@/stores/ui-store";
import { useAuthStore } from "@/stores/auth-store";
import { formatAmount, toISODate } from "@/lib/utils/format";
import { TRANSACTION_KINDS, type BillingReport, type CompanyBalance, type ReportBucket, type Transaction } from "@/types/domain";
import { PageHeader } from "@/components/shell/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { DateRangeFilter, type DateRange } from "@/components/ui/date-picker";
import { Input, SearchInput } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Pagination } from "@/components/ui/pagination";
import { Select } from "@/components/ui/select";
import { StatCard } from "@/components/ui/stat-card";
import { EmptyState, ErrorState, LoadingState, TableSkeleton } from "@/components/ui/states";
import { Switch } from "@/components/ui/switch";
import { TabChips } from "@/components/ui/tab-chips";
import { DataTable } from "@/components/ui/table";
import { BillingGuide } from "@/components/features/billing-guide";

const kindTone: Record<string, "success" | "warning" | "ai" | "neutral"> = {
  topup: "success",
  charge: "warning",
  refund: "ai",
  adjustment: "neutral",
};

/** Signed amount, green for money in. */
function SignedAmount({ value }: { value: number }) {
  const positive = value > 0;
  return (
    <span className={`font-medium tabular-nums ${positive ? "text-emerald-600 dark:text-emerald-400" : value < 0 ? "text-foreground" : "text-muted-foreground"}`}>
      {positive ? "+" : ""}
      {formatAmount(value)}
    </span>
  );
}

function rangeQuery(range: DateRange | null) {
  return range ? { date_from: toISODate(range.from), date_to: toISODate(range.to) } : {};
}

/* -------------------------------------------------------------------------- */
/*                               Company billing                              */
/* -------------------------------------------------------------------------- */

export function BillingPage() {
  const t = useT();
  const router = useRouter();
  const { formatMoney } = useFormatters();
  const user = useSessionStore((state) => state.user);
  // A superadmin inside a company sees that company's balance as its admin would.
  const viewRole = useViewRole();
  const { wallet, loadWallet } = useBillingStore();
  const [tab, setTab] = useState("transactions");
  const [walletLoading, setWalletLoading] = useState(!wallet);

  // Superadmins have no wallet of their own; their view is the companies list.
  useEffect(() => {
    if (viewRole === "superadmin") router.replace("/billing/companies");
  }, [router, viewRole]);

  useEffect(() => {
    if (!user || viewRole === "superadmin") return;
    let alive = true;
    void loadWallet().finally(() => alive && setWalletLoading(false));
    return () => {
      alive = false;
    };
  }, [loadWallet, user, viewRole]);

  if (!user) return <LoadingState />;
  if (viewRole === "superadmin") return <LoadingState />;
  const isAdmin = viewRole === "admin";
  const awaiting = wallet?.awaiting_payment;

  return (
    <>
      <PageHeader title={t("billing.title")} description={t("billing.description")} />

      <div className="grid gap-4 md:grid-cols-3">
        <StatCard label={t("billing.balance")} icon={WalletIcon} loading={walletLoading && !wallet} value={wallet ? formatMoney(wallet.balance) : "—"} tone={awaiting && awaiting.calls > 0 ? "warning" : "neutral"} />
        <StatCard label={t("billing.pricePerMinute")} icon={Coins} loading={walletLoading && !wallet} value={wallet ? formatMoney(wallet.price_per_minute) : "—"} />
        <StatCard label={t("billing.affordableMinutes")} icon={Clock} loading={walletLoading && !wallet} value={wallet ? `${formatAmount(wallet.affordable_minutes)} ${t("billing.minutesShort")}` : "—"} />
      </div>

      {awaiting && awaiting.calls > 0 ? (
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <div className="flex-1">
            <p className="font-medium">{t("billing.awaitingBanner", { count: awaiting.calls })}</p>
            <p className="mt-0.5 text-xs opacity-80">
              {formatAmount(awaiting.minutes)} {t("billing.minutesShort")} · {formatMoney(awaiting.amount)}
              {awaiting.shortfall > 0 ? ` · ${t("billing.shortfall", { amount: formatMoney(awaiting.shortfall) })}` : ""}
            </p>
          </div>
          {isAdmin ? (
            <Link href="/support">
              <Button size="sm" variant="warning" icon={<MessageSquare className="h-4 w-4" />}>
                {t("billing.contactSupport")}
              </Button>
            </Link>
          ) : null}
        </div>
      ) : null}

      {wallet ? <BillingGuide balance={wallet.balance} price={wallet.price_per_minute} isAdmin={isAdmin} /> : null}

      <div className="mt-6">
        {isAdmin ? (
          <>
            <TabChips
              tabs={[
                { key: "transactions", label: t("billing.transactions") },
                { key: "report", label: t("billing.report") },
              ]}
              active={tab}
              onChange={setTab}
            />
            {tab === "transactions" ? <TransactionsSection /> : <ReportSection />}
          </>
        ) : (
          <Card className="px-5 py-4 text-sm text-muted-foreground">{t("billing.adminOnly")}</Card>
        )}
      </div>
    </>
  );
}

function TransactionsSection() {
  const t = useT();
  const { formatDate, formatMoney } = useFormatters();
  const [kind, setKind] = useState("");
  const [range, setRange] = useState<DateRange | null>(null);
  const transactions = useApiResource<Transaction>(billingApi.transactions, [], { kind: kind || undefined, ...rangeQuery(range) });

  return (
    <Card>
      <div className="flex flex-wrap items-center gap-2 border-b border-border p-4">
        <Select
          label={t("billing.kind")}
          value={kind}
          onChange={setKind}
          options={[{ label: t("common.all"), value: "" }, ...TRANSACTION_KINDS.map((value) => ({ label: t(`billing.kinds.${value}`), value }))]}
        />
        <DateRangeFilter value={range} onChange={setRange} />
      </div>
      {transactions.loading ? (
        <TableSkeleton />
      ) : transactions.error ? (
        <ErrorState description={transactions.error} onRetry={transactions.reload} />
      ) : transactions.data.length === 0 ? (
        <EmptyState title={t("billing.emptyTransactions")} description={t("billing.emptyTransactionsDescription")} />
      ) : (
        <DataTable
          data={transactions.data}
          rowKey={(row) => String(row.id)}
          columns={[
            { header: t("billing.date"), cell: (row) => <span className="whitespace-nowrap">{formatDate(row.created_at, "datetime")}</span> },
            {
              header: t("billing.kind"),
              cell: (row) => <Badge tone={kindTone[row.kind] ?? "neutral"}>{(TRANSACTION_KINDS as readonly string[]).includes(row.kind) ? t(`billing.kinds.${row.kind}`) : row.kind_label ?? row.kind}</Badge>,
            },
            { header: t("billing.amount"), cell: (row) => <SignedAmount value={row.amount} />, className: "text-right" },
            { header: t("billing.balanceAfter"), cell: (row) => <span className="tabular-nums">{formatMoney(row.balance_after)}</span>, className: "text-right" },
            {
              header: t("billing.call"),
              cell: (row) =>
                row.call ? (
                  <Link href={`/calls/${row.call}`} className="text-primary hover:underline" onClick={(event) => event.stopPropagation()}>
                    {row.call_file_name || `#${row.call}`}
                  </Link>
                ) : (
                  <span className="text-muted-foreground">—</span>
                ),
            },
            { header: t("billing.minutes"), cell: (row) => (row.minutes ? formatAmount(row.minutes) : "—"), className: "text-right" },
            { header: t("billing.note"), cell: (row) => <span className="line-clamp-2 max-w-xs text-muted-foreground">{row.note || "—"}</span> },
            { header: t("billing.by"), cell: (row) => <span className="text-muted-foreground">{row.created_by_name || "—"}</span> },
          ]}
        />
      )}
      {!transactions.loading && !transactions.error && transactions.data.length > 0 ? (
        <Pagination page={transactions.meta.page} count={transactions.count} pageSize={transactions.meta.pageSize} onPageChange={transactions.setPage} />
      ) : null}
    </Card>
  );
}

function BucketBars({ rows, labelOf }: { rows: (ReportBucket & Record<string, unknown>)[]; labelOf: (row: ReportBucket & Record<string, unknown>) => string }) {
  const t = useT();
  const { formatMoney } = useFormatters();
  const max = Math.max(1, ...rows.map((row) => Math.abs(row.amount ?? 0)));
  if (rows.length === 0) return <p className="px-5 py-8 text-center text-sm text-muted-foreground">{t("billing.noData")}</p>;
  return (
    <div className="divide-y divide-border">
      {rows.map((row, index) => (
        <div key={`${labelOf(row)}-${index}`} className="grid grid-cols-[minmax(0,10rem)_minmax(0,1fr)_auto] items-center gap-4 px-5 py-2.5 text-sm">
          <span className="truncate text-foreground" title={labelOf(row)}>
            {labelOf(row)}
          </span>
          <span className="h-2 overflow-hidden rounded-full bg-muted">
            <span className="block h-full rounded-full bg-primary" style={{ width: `${(Math.abs(row.amount ?? 0) / max) * 100}%` }} />
          </span>
          <span className="whitespace-nowrap text-right tabular-nums">
            <span className="font-medium">{formatMoney(row.amount ?? 0)}</span>
            <span className="ml-2 text-xs text-muted-foreground">
              {formatAmount(row.calls ?? 0)} · {formatAmount(row.minutes ?? 0)} {t("billing.minutesShort")}
            </span>
          </span>
        </div>
      ))}
    </div>
  );
}

function ReportSection() {
  const t = useT();
  const { formatDate, formatMoney } = useFormatters();
  const accessToken = useAuthStore((state) => state.accessToken);
  const [range, setRange] = useState<DateRange | null>(null);
  const [report, setReport] = useState<BillingReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const queryKey = JSON.stringify(rangeQuery(range));

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setReport(await billingApi.report(JSON.parse(queryKey)));
    } catch (err) {
      setError(err instanceof ApiError ? err.friendlyMessage : "errors.loadData");
    } finally {
      setLoading(false);
    }
  }, [queryKey]);

  useEffect(() => {
    if (!accessToken) return;
    const frame = requestAnimationFrame(() => void load());
    return () => cancelAnimationFrame(frame);
  }, [accessToken, load]);

  const totals = report?.totals ?? {};

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <DateRangeFilter value={range} onChange={setRange} />
        {report?.date_from && report.date_to ? (
          <span className="text-sm text-muted-foreground">{t("billing.period", { from: formatDate(report.date_from), to: formatDate(report.date_to) })}</span>
        ) : null}
      </div>
      {error ? (
        <Card>
          <ErrorState description={error} onRetry={load} />
        </Card>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label={t("billing.openingBalance")} loading={loading} value={formatMoney(report?.opening_balance)} icon={WalletIcon} />
            <StatCard label={t("billing.topups")} loading={loading} value={formatMoney(totals.topups)} icon={ArrowDownLeft} tone="success" />
            <StatCard
              label={t("billing.spent")}
              loading={loading}
              value={formatMoney(totals.spent)}
              icon={ArrowUpRight}
              tone="warning"
              hint={`${t("billing.charged")} ${formatMoney(totals.charged)} · ${t("billing.refunded")} ${formatMoney(totals.refunded)}`}
            />
            <StatCard
              label={t("billing.closingBalance")}
              loading={loading}
              value={formatMoney(report?.closing_balance)}
              icon={WalletIcon}
              hint={`${t("billing.callsCharged")}: ${formatAmount(totals.calls_charged ?? 0)} · ${formatAmount(totals.minutes ?? 0)} ${t("billing.minutesShort")}`}
            />
          </div>
          {loading ? (
            <Card>
              <TableSkeleton />
            </Card>
          ) : (
            <div className="grid gap-4 xl:grid-cols-2">
              <Card className="xl:col-span-2">
                <CardHeader title={t("billing.byDay")} />
                <BucketBars rows={(report?.by_day ?? []) as (ReportBucket & Record<string, unknown>)[]} labelOf={(row) => formatDate(String(row.day ?? row.date ?? ""))} />
              </Card>
              <Card>
                <CardHeader title={t("billing.bySource")} />
                <BucketBars
                  rows={(report?.by_source ?? []) as (ReportBucket & Record<string, unknown>)[]}
                  labelOf={(row) => {
                    const source = String(row.source ?? "");
                    return source === "pbx" || source === "upload" ? t(`billing.sources.${source}`) : source || "—";
                  }}
                />
              </Card>
              <Card>
                <CardHeader title={t("billing.byOperator")} />
                <BucketBars
                  rows={(report?.by_operator ?? []) as (ReportBucket & Record<string, unknown>)[]}
                  labelOf={(row) => String(row.operator_name ?? row.name ?? (row.operator ? `#${row.operator}` : t("uploads.operatorAuto")))}
                />
              </Card>
            </div>
          )}
        </>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*                         Superadmin: company balances                       */
/* -------------------------------------------------------------------------- */

type MoneyAction = { kind: "topup" | "adjust"; company: CompanyBalance };

export function CompaniesBalancePage() {
  const t = useT();
  const router = useRouter();
  const { formatDate, formatMoney } = useFormatters();
  const user = useSessionStore((state) => state.user);
  const toast = useUiStore((state) => state.toast);
  const [query, setQuery] = useState("");
  const [awaitingOnly, setAwaitingOnly] = useState(false);
  const [action, setAction] = useState<MoneyAction | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  const search = useDebounced(query);
  const isSuper = user?.role === "superadmin";
  const companies = useApiResource<CompanyBalance>(billingApi.companies, [], { q: search || undefined, awaiting: awaitingOnly ? "true" : undefined }, isSuper);

  useEffect(() => {
    if (user && !isSuper) router.replace("/billing");
  }, [isSuper, router, user]);

  async function openChat(company: CompanyBalance) {
    setOpening(String(company.id));
    try {
      const thread = await supportApi.forCompany(company.id);
      router.push(`/support/${thread.id}`);
    } catch (error) {
      toast({ title: error instanceof ApiError ? error.friendlyMessage : t("errors.loadData"), tone: "danger" });
      setOpening(null);
    }
  }

  if (!user || !isSuper) return <LoadingState />;

  return (
    <>
      <PageHeader title={t("companiesBalance.title")} description={t("companiesBalance.description")} />
      <Card>
        <div className="flex flex-wrap items-center gap-4 border-b border-border p-4">
          <SearchInput value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("companiesBalance.search")} />
          <label className="flex items-center gap-2 text-sm text-foreground">
            <Switch checked={awaitingOnly} onCheckedChange={setAwaitingOnly} label={t("companiesBalance.awaitingOnly")} />
            {t("companiesBalance.awaitingOnly")}
          </label>
        </div>
        {companies.loading ? (
          <TableSkeleton />
        ) : companies.error ? (
          <ErrorState description={companies.error} onRetry={companies.reload} />
        ) : companies.data.length === 0 ? (
          <EmptyState title={t("companiesBalance.empty")} description={t("companiesBalance.emptyDescription")} />
        ) : (
          <DataTable
            data={companies.data}
            rowKey={(row) => String(row.id)}
            columns={[
              {
                header: t("companiesBalance.company"),
                cell: (row) => (
                  <div>
                    <p className="font-medium text-foreground">{row.name}</p>
                    {row.is_active === false ? <p className="text-xs text-muted-foreground">{t("users.inactive")}</p> : null}
                  </div>
                ),
              },
              { header: t("billing.balance"), cell: (row) => <span className="whitespace-nowrap font-semibold tabular-nums">{formatMoney(row.balance)}</span>, className: "text-right" },
              {
                header: t("companiesBalance.awaitingCalls"),
                cell: (row) => (row.awaiting_calls > 0 ? <Badge tone="warning">{row.awaiting_calls}</Badge> : <span className="text-muted-foreground">0</span>),
              },
              { header: t("companiesBalance.spent30"), cell: (row) => <span className="whitespace-nowrap tabular-nums">{formatMoney(row.spent_30d)}</span>, className: "text-right" },
              { header: t("companiesBalance.lastTopup"), cell: (row) => <span className="whitespace-nowrap text-muted-foreground">{row.last_topup_at ? formatDate(row.last_topup_at, "datetime") : t("companiesBalance.never")}</span> },
              {
                header: t("companiesBalance.admin"),
                cell: (row) =>
                  row.admin_contact ? (
                    <div className="text-xs leading-5">
                      <p className="font-medium text-foreground">{row.admin_contact.name}</p>
                      {row.admin_contact.email ? <p className="text-muted-foreground">{row.admin_contact.email}</p> : null}
                      {row.admin_contact.phone ? <p className="text-muted-foreground">{row.admin_contact.phone}</p> : null}
                    </div>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  ),
              },
              {
                header: t("common.actions"),
                className: "text-right",
                cell: (row) => (
                  <div className="flex justify-end gap-2">
                    <Button size="sm" variant="primary" icon={<PlusCircle className="h-4 w-4" />} onClick={() => setAction({ kind: "topup", company: row })}>
                      {t("companiesBalance.topup")}
                    </Button>
                    <Button size="sm" icon={<SlidersHorizontal className="h-4 w-4" />} onClick={() => setAction({ kind: "adjust", company: row })}>
                      {t("companiesBalance.adjust")}
                    </Button>
                    <Button size="sm" variant="ghost" icon={<MessageSquare className="h-4 w-4" />} loading={opening === String(row.id)} onClick={() => void openChat(row)} aria-label={t("companiesBalance.chat")} />
                  </div>
                ),
              },
            ]}
          />
        )}
        {!companies.loading && !companies.error && companies.data.length > 0 && companies.count > companies.meta.pageSize ? (
          <Pagination page={companies.meta.page} count={companies.count} pageSize={companies.meta.pageSize} onPageChange={companies.setPage} />
        ) : null}
      </Card>
      <MoneyModal
        action={action}
        onClose={() => setAction(null)}
        onDone={(balance) => {
          toast({ title: t(action?.kind === "adjust" ? "companiesBalance.adjustDone" : "companiesBalance.topupDone", { balance: formatMoney(balance) }), tone: "success" });
          setAction(null);
          void companies.reload();
        }}
      />
    </>
  );
}

function MoneyModal({ action, onClose, onDone }: { action: MoneyAction | null; onClose: () => void; onDone: (balance: number) => void }) {
  const t = useT();
  const { formatMoney } = useFormatters();
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  // A fresh form each time the modal opens for a company.
  const key = action ? `${action.kind}-${action.company.id}` : "";
  const [lastKey, setLastKey] = useState(key);
  if (key !== lastKey) {
    setLastKey(key);
    setAmount("");
    setNote("");
    setErrors({});
  }

  if (!action) return null;
  const adjust = action.kind === "adjust";

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!action) return;
    const value = Number(amount.replace(/[\s ]/g, ""));
    const nextErrors: Record<string, string> = {};
    if (!Number.isFinite(value) || !Number.isInteger(value) || value === 0 || (!adjust && value < 0)) {
      nextErrors.amount = t(adjust ? "companiesBalance.amountNonZero" : "companiesBalance.amountPositive");
    }
    if (adjust && !note.trim()) nextErrors.note = t("companiesBalance.noteRequired");
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;

    setSaving(true);
    try {
      const payload = { company: action.company.id, amount: value, note: note.trim() };
      const result = adjust ? await billingApi.adjust(payload) : await billingApi.topup(payload);
      onDone(result.wallet?.balance ?? result.transaction?.balance_after);
    } catch (error) {
      if (error instanceof ApiError) {
        const fields = error.fieldErrors;
        setErrors(Object.keys(fields).length ? { amount: fields.amount ?? "", note: fields.note ?? "", form: fields.company ?? (fields.amount || fields.note ? "" : error.friendlyMessage) } : { form: error.friendlyMessage });
      } else setErrors({ form: t("errors.loadData") });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open
      onOpenChange={(open) => !open && !saving && onClose()}
      title={t(adjust ? "companiesBalance.adjustTitle" : "companiesBalance.topupTitle")}
      description={adjust ? `${action.company.name} · ${t("companiesBalance.adjustDescription")}` : t("companiesBalance.topupDescription", { company: action.company.name ?? "", balance: formatMoney(action.company.balance) })}
    >
      <form className="space-y-4 p-5" onSubmit={submit}>
        <label className="block text-sm font-medium">
          {t("companiesBalance.amount")}
          <Input
            className="mt-2 tabular-nums"
            inputMode={adjust ? "text" : "numeric"}
            autoFocus
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            placeholder={adjust ? "-5000" : "100000"}
            aria-invalid={!!errors.amount}
          />
          {errors.amount ? <span className="mt-1 block text-xs font-normal text-red-600">{errors.amount}</span> : null}
        </label>
        <label className="block text-sm font-medium">
          {t("companiesBalance.note")}
          {adjust ? <span className="text-red-600"> *</span> : null}
          <Input className="mt-2" value={note} onChange={(event) => setNote(event.target.value)} placeholder={t("companiesBalance.notePlaceholder")} aria-invalid={!!errors.note} />
          {errors.note ? <span className="mt-1 block text-xs font-normal text-red-600">{errors.note}</span> : null}
        </label>
        {errors.form ? <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">{errors.form}</p> : null}
        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" onClick={onClose} disabled={saving}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" variant="primary" loading={saving}>
            {t(adjust ? "companiesBalance.adjust" : "companiesBalance.topup")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
