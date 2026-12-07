"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { LucideIcon } from "lucide-react";
import {
  AlertTriangle,
  ArrowUpRight,
  Building2,
  Clock,
  Eye,
  ClipboardList,
  Coins,
  Landmark,
  LifeBuoy,
  PhoneCall,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Users,
  Wallet,
} from "lucide-react";
import { useT } from "@/i18n/use-t";
import { useFormatters } from "@/i18n/use-formatters";
import { analysesApi, billingApi, callsApi, leadsApi, statsApi } from "@/lib/api/client";
import { useApiResource } from "@/hooks/use-api-resource";
import { useStats } from "@/hooks/use-stats";
import { useSessionStore } from "@/stores/session-store";
import { useBillingStore } from "@/stores/billing-store";
import { useScopeStore } from "@/stores/scope-store";
import type { ApiList, CompanyBalance } from "@/types/domain";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { StatCard } from "@/components/ui/stat-card";
import { ErrorState, LoadingState } from "@/components/ui/states";

const DAY = 24 * 60 * 60 * 1000;

function countOf(list: ApiList<unknown>) {
  return Array.isArray(list) ? list.length : list.count ?? list.results?.length ?? 0;
}

type Usage = { calls: number; analyzed: number; leads: number };

/**
 * Raw platform volume. /api/stats/overview/ only counts calls attributed to an
 * operator (it is an operator report), so uploads and unassigned calls would
 * be missing — list counts are the honest totals. One row per request.
 */
function usePlatformUsage(since: string, enabled: boolean) {
  const [usage, setUsage] = useState<Usage | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    const one = { page_size: 1 };
    Promise.all([
      callsApi.list(null, { ...one, started_after: since }),
      analysesApi.list(null, { ...one, started_after: since }),
      leadsApi.list(null, one),
    ])
      .then(([calls, analyses, leads]) => {
        if (alive) setUsage({ calls: countOf(calls), analyzed: countOf(analyses), leads: countOf(leads) });
      })
      .catch(() => {
        if (alive) setUsage({ calls: 0, analyzed: 0, leads: 0 });
      });
    return () => {
      alive = false;
    };
  }, [enabled, since]);
  return usage;
}

function QuickLink({ href, icon: Icon, label, hint, badge }: { href: string; icon: LucideIcon; label: string; hint: string; badge?: number }) {
  return (
    <Link href={href} className="group flex items-center gap-3 rounded-md border border-border p-3 transition hover:border-violet-300 hover:bg-violet-50/60 dark:hover:border-violet-500/40 dark:hover:bg-violet-500/10">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-violet-500/10 text-violet-600 dark:text-violet-300">
        <Icon className="h-4 w-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-foreground">{label}</span>
        <span className="block truncate text-xs text-muted-foreground">{hint}</span>
      </span>
      {badge ? <span className="min-w-5 rounded-full bg-red-600 px-1.5 text-center text-[11px] font-semibold leading-5 text-white">{badge > 99 ? "99+" : badge}</span> : null}
      <ArrowUpRight className="h-4 w-4 shrink-0 text-muted-foreground transition group-hover:text-violet-600" />
    </Link>
  );
}

/**
 * /platform — the superadmin's home. Platform-wide money and usage first,
 * then the companies that need a human (blocked on payment, empty wallet),
 * then who signed up lately. Everything a company admin never sees.
 */
export function PlatformPage() {
  const t = useT();
  const router = useRouter();
  const { formatMoney, formatDate } = useFormatters();
  const user = useSessionStore((state) => state.user);
  const unread = useBillingStore((state) => state.unread);
  const isSuper = user?.role === "superadmin";
  const scoped = useScopeStore((state) => state.company !== null);
  const enterCompany = useScopeStore((state) => state.enter);
  const leaveCompany = useScopeStore((state) => state.leave);

  useEffect(() => {
    if (user && !isSuper) router.replace("/dashboard");
  }, [isSuper, router, user]);

  function openCompany(company: CompanyBalance) {
    enterCompany({ id: company.id, name: company.name ?? `#${company.id}` });
    router.push("/dashboard");
  }

  const companies = useApiResource<CompanyBalance>(billingApi.companies, [], {}, isSuper && !scoped);
  // "Last 30 days", fixed when the page opens.
  const [since] = useState(() => new Date(Date.now() - 30 * DAY).toISOString());
  const overview = useStats(statsApi.overview, { started_after: since }, isSuper && !scoped);
  const volume = usePlatformUsage(since, isSuper && !scoped);

  const totals = useMemo(() => {
    const rows = companies.data;
    return {
      count: rows.length,
      active: rows.filter((c) => c.is_active !== false).length,
      balance: rows.reduce((sum, c) => sum + (c.balance || 0), 0),
      awaiting: rows.reduce((sum, c) => sum + (c.awaiting_calls || 0), 0),
      blocked: rows.filter((c) => c.awaiting_calls > 0).length,
      revenue: rows.reduce((sum, c) => sum + (c.spent_30d || 0), 0),
      newThisMonth: rows.filter((c) => c.created_at && Date.parse(c.created_at) >= Date.parse(since)).length,
    };
  }, [companies.data, since]);

  // Blocked companies first (most waiting calls), then empty wallets.
  const attention = useMemo(
    () =>
      companies.data
        .filter((c) => c.is_active !== false && (c.awaiting_calls > 0 || c.balance <= 0))
        .sort((a, b) => b.awaiting_calls - a.awaiting_calls || a.balance - b.balance)
        .slice(0, 6),
    [companies.data],
  );
  const newest = useMemo(
    () => [...companies.data].sort((a, b) => Date.parse(b.created_at ?? "") - Date.parse(a.created_at ?? "")).slice(0, 5),
    [companies.data],
  );

  if (!user || !isSuper) return <LoadingState />;
  // Platform figures are platform-wide; inside a company, offer the way out
  // instead of mixing one company's counts into them.
  if (scoped) {
    return (
      <Card className="mx-auto mt-10 max-w-lg p-8 text-center">
        <ShieldCheck className="mx-auto h-8 w-8 text-violet-600" />
        <p className="mt-4 text-sm text-muted-foreground">{t("scope.platformWhileScoped")}</p>
        <button type="button" onClick={leaveCompany} className="mt-5 inline-flex h-10 items-center gap-2 rounded-md bg-violet-600 px-4 text-sm font-semibold text-white hover:bg-violet-700">
          {t("scope.back")}
        </button>
      </Card>
    );
  }

  const loading = companies.loading;
  const usage = overview.data;

  return (
    <div className="space-y-6">
      <div className="relative overflow-hidden rounded-lg border border-violet-200 bg-gradient-to-br from-violet-600 via-violet-600 to-fuchsia-600 p-6 text-white shadow-sm dark:border-violet-500/30">
        <div className="pointer-events-none absolute -right-10 -top-16 h-56 w-56 rounded-full bg-white/10 blur-2xl" />
        <div className="relative flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.14em]">
              <ShieldCheck className="h-3.5 w-3.5" />
              {t("roles.superadmin")}
            </p>
            <h1 className="mt-3 text-2xl font-semibold">{t("platform.title")}</h1>
            <p className="mt-1 max-w-2xl text-sm text-white/80">{t("platform.description", { name: user.name || user.username || "" })}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href="/billing/companies" className="inline-flex h-10 items-center gap-2 rounded-md bg-white px-4 text-sm font-semibold text-violet-700 shadow-sm transition hover:bg-violet-50">
              <Coins className="h-4 w-4" />
              {t("platform.topupAction")}
            </Link>
            <Link href="/support" className="inline-flex h-10 items-center gap-2 rounded-md border border-white/40 px-4 text-sm font-semibold text-white transition hover:bg-white/10">
              <LifeBuoy className="h-4 w-4" />
              {t("nav.support")}
              {unread > 0 ? <span className="rounded-full bg-white px-1.5 text-[11px] leading-5 text-violet-700">{unread}</span> : null}
            </Link>
          </div>
        </div>
      </div>

      {companies.error ? <ErrorState description={companies.error} onRetry={companies.reload} /> : null}

      <section>
        <p className="mb-3 text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">{t("platform.moneySection")}</p>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard label={t("platform.companies")} value={totals.count} icon={Building2} loading={loading} hint={t("platform.companiesHint", { active: totals.active, fresh: totals.newThisMonth })} />
          <StatCard label={t("platform.totalBalance")} value={formatMoney(totals.balance)} icon={Wallet} tone="success" loading={loading} hint={t("platform.totalBalanceHint")} />
          <StatCard label={t("platform.revenue30")} value={formatMoney(totals.revenue)} icon={TrendingUp} loading={loading} hint={t("platform.revenue30Hint")} />
          <StatCard
            label={t("platform.awaiting")}
            value={totals.awaiting}
            icon={AlertTriangle}
            tone={totals.awaiting ? "warning" : "neutral"}
            loading={loading}
            hint={t("platform.awaitingHint", { count: totals.blocked })}
          />
        </div>
      </section>

      <section>
        <p className="mb-3 text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">{t("platform.usageSection")}</p>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard label={t("platform.calls")} value={volume?.calls ?? 0} icon={PhoneCall} loading={!volume} />
          <StatCard label={t("platform.analyzed")} value={volume?.analyzed ?? 0} icon={Sparkles} loading={!volume} />
          <StatCard label={t("platform.leads")} value={volume?.leads ?? 0} icon={ClipboardList} loading={!volume} hint={t("platform.leadsHint")} />
          <StatCard
            label={t("platform.avgScore")}
            value={usage?.overall_score === null || usage?.overall_score === undefined ? "—" : Math.round(usage.overall_score)}
            icon={ShieldCheck}
            loading={overview.loading}
          />
        </div>
      </section>

      <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <Card>
          <CardHeader
            eyebrow={t("platform.attentionEyebrow")}
            title={t("platform.attentionTitle")}
            action={
              <Link href="/billing/companies" className="text-xs font-medium text-violet-600 hover:underline dark:text-violet-300">
                {t("platform.allCompanies")}
              </Link>
            }
          />
          <CardContent className="p-0">
            {loading ? (
              <LoadingState />
            ) : attention.length === 0 ? (
              <p className="px-5 py-8 text-center text-sm text-muted-foreground">{t("platform.attentionEmpty")}</p>
            ) : (
              <ul className="divide-y divide-border">
                {attention.map((c) => (
                  <li key={c.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                    <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-md ${c.awaiting_calls > 0 ? "bg-amber-500/10 text-amber-600" : "bg-muted text-muted-foreground"}`}>
                      {c.awaiting_calls > 0 ? <AlertTriangle className="h-4 w-4" /> : <Wallet className="h-4 w-4" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-foreground">{c.name}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {c.admin_contact?.name ?? "—"}
                        {c.admin_contact?.phone ? ` · ${c.admin_contact.phone}` : c.admin_contact?.email ? ` · ${c.admin_contact.email}` : ""}
                      </p>
                    </div>
                    {c.awaiting_calls > 0 ? <Badge tone="warning">{t("platform.waitingCalls", { count: c.awaiting_calls })}</Badge> : null}
                    <span className={`whitespace-nowrap text-sm font-semibold tabular-nums ${c.balance <= 0 ? "text-red-600 dark:text-red-400" : "text-foreground"}`}>{formatMoney(c.balance)}</span>
                    <button type="button" onClick={() => openCompany(c)} className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1 text-xs font-semibold text-foreground transition hover:border-violet-300 hover:bg-violet-50 dark:hover:bg-violet-500/10">
                      <Eye className="h-3.5 w-3.5" />
                      {t("scope.open")}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader eyebrow={t("platform.quickEyebrow")} title={t("platform.quickTitle")} />
            <CardContent className="grid gap-2">
              <QuickLink href="/billing/companies" icon={Landmark} label={t("nav.companiesBalance")} hint={t("platform.quickBalances")} />
              <QuickLink href="/support" icon={LifeBuoy} label={t("nav.support")} hint={t("platform.quickSupport")} badge={unread} />
              <QuickLink href="/users" icon={Users} label={t("nav.allUsers")} hint={t("platform.quickUsers")} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader eyebrow={t("platform.newEyebrow")} title={t("platform.newTitle")} />
            <CardContent className="p-0">
              {loading ? (
                <LoadingState />
              ) : (
                <ul className="divide-y divide-border">
                  {newest.map((c) => (
                    <li key={c.id}>
                      <button type="button" onClick={() => openCompany(c)} className="flex w-full items-center gap-3 px-5 py-3 text-left transition hover:bg-muted/60" title={t("scope.openCompanyHint")}>
                      <Building2 className="h-4 w-4 shrink-0 text-muted-foreground" />
                      <span className="min-w-0 flex-1 truncate text-sm text-foreground">{c.name}</span>
                      <span className="inline-flex items-center gap-1 whitespace-nowrap text-xs text-muted-foreground">
                        <Clock className="h-3 w-3" />
                        {c.created_at ? formatDate(c.created_at) : "—"}
                      </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
