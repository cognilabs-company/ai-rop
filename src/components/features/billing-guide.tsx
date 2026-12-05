"use client";

import { useState, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { ChevronDown, ChevronUp, MessageSquare } from "lucide-react";
import { useT } from "@/i18n/use-t";
import { useFormatters } from "@/i18n/use-formatters";
import { formatAmount } from "@/lib/utils/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { TabChips } from "@/components/ui/tab-chips";
import { ProgressBar } from "@/components/features/uploads";

const HIDDEN_KEY = "airop.billingGuide.hidden";
const CALL_PRESETS = [10, 50, 100, 500];

/** Keep "1 600 so'm" on one line inside running text. */
const nb = (text: string) => text.replace(/ /g, " ");

function subscribeStorage(onChange: () => void) {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
}

/**
 * "How does the balance work?" — a plain-language explainer for new
 * customers: what is charged and when, how to top up, and a calculator that
 * turns "N calls of ~M minutes" into so'm against the current balance.
 * Built from the same primitives as the dashboard (Card + CardHeader with an
 * eyebrow, bordered rows with a Badge, dashed notes, TabChips).
 * Open by default; foldable (remembered per browser), but an empty wallet
 * always shows it.
 */
export function BillingGuide({ balance, price, isAdmin }: { balance: number; price: number; isAdmin: boolean }) {
  const t = useT();
  const storedHidden = useSyncExternalStore(subscribeStorage, () => window.localStorage.getItem(HIDDEN_KEY) === "1", () => false);
  const [override, setOverride] = useState<boolean | null>(null);
  const open = override ?? !(balance > 0 && storedHidden);

  function toggle() {
    const next = !open;
    setOverride(next);
    window.localStorage.setItem(HIDDEN_KEY, next ? "0" : "1");
  }

  return (
    <section className="mt-6">
      <div className="mb-4 flex items-end justify-between gap-4">
        <div>
          <p className="mb-1 text-xs font-medium uppercase tracking-[0.14em] text-indigo-500">{t("billing.guide.eyebrow")}</p>
          <h2 className="text-base font-semibold text-foreground">{t("billing.guide.title")}</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">{t("billing.guide.subtitle")}</p>
        </div>
        <Button variant="ghost" size="sm" onClick={toggle} icon={open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}>
          {open ? t("billing.guide.hide") : t("billing.guide.show")}
        </Button>
      </div>

      {open ? (
        <div className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-2">
            <HowItWorks price={price} />
            <HowToTopUp isAdmin={isAdmin} />
          </div>
          <CostCalculator balance={balance} price={price} />
        </div>
      ) : null}
    </section>
  );
}

/** Numbered steps joined by a thin rail, like a small timeline. */
function Steps({ items }: { items: { title: ReactNode; text: ReactNode }[] }) {
  return (
    <ol>
      {items.map((item, index) => (
        <li key={index} className="relative flex gap-3 pb-5 last:pb-0">
          {index < items.length - 1 ? <span className="absolute bottom-1 left-3.5 top-8 w-px bg-border" aria-hidden /> : null}
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">{index + 1}</span>
          <div className="min-w-0 pt-0.5">
            <p className="text-sm font-medium text-foreground">{item.title}</p>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{item.text}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

function Row({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-md border border-border px-3 py-2">
      <span className="text-sm text-muted-foreground">{label}</span>
      {children}
    </div>
  );
}

function DashedNote({ children }: { children: ReactNode }) {
  return <p className="rounded-md border border-dashed border-border px-3 py-2 text-xs leading-relaxed text-muted-foreground">{children}</p>;
}

function GuideCard({ eyebrow, title, children }: { eyebrow: string; title: string; children: ReactNode }) {
  return (
    <Card className="flex flex-col">
      <CardHeader eyebrow={eyebrow} title={title} />
      <CardContent className="flex flex-1 flex-col gap-5">{children}</CardContent>
    </Card>
  );
}

function HowItWorks({ price }: { price: number }) {
  const t = useT();
  const { formatMoney } = useFormatters();
  return (
    <GuideCard eyebrow={t("billing.guide.how.eyebrow")} title={t("billing.guide.how.title")}>
      <Steps
        items={[
          { title: t("billing.guide.how.s1"), text: t("billing.guide.how.s1text") },
          { title: t("billing.guide.how.s2", { price: nb(formatMoney(price)) }), text: t("billing.guide.how.s2text", { example: nb(formatMoney(price * 2)) }) },
          { title: t("billing.guide.how.s3"), text: t("billing.guide.how.s3text") },
        ]}
      />
      <div className="mt-auto space-y-3">
        <Row label={t("billing.guide.how.failed")}>
          <Badge tone="success">{t("billing.guide.how.failedBadge")}</Badge>
        </Row>
        <Row label={t("billing.guide.how.lowBalance")}>
          <Badge tone="warning">{t("billing.guide.how.lowBalanceBadge")}</Badge>
        </Row>
        <DashedNote>{t("billing.guide.how.waiting")}</DashedNote>
      </div>
    </GuideCard>
  );
}

function HowToTopUp({ isAdmin }: { isAdmin: boolean }) {
  const t = useT();
  return (
    <GuideCard eyebrow={t("billing.guide.topup.eyebrow")} title={t("billing.guide.topup.title")}>
      <Steps
        items={[
          { title: t("billing.guide.topup.s1"), text: t("billing.guide.topup.s1text") },
          { title: t("billing.guide.topup.s2"), text: t("billing.guide.topup.s2text") },
          { title: t("billing.guide.topup.s3"), text: t("billing.guide.topup.s3text") },
        ]}
      />
      <div className="mt-auto">
        {isAdmin ? (
          <Link href="/support" className="block">
            <Button variant="primary" className="w-full" icon={<MessageSquare className="h-4 w-4" />}>
              {t("billing.guide.topup.cta")}
            </Button>
          </Link>
        ) : (
          <DashedNote>{t("billing.guide.topup.operator")}</DashedNote>
        )}
      </div>
    </GuideCard>
  );
}

/** Number input with its unit inside the field ("50 ta", "3 daq"). */
function UnitInput({ label, unit, value, onChange, step = 1 }: { label: string; unit: string; value: string; onChange: (value: string) => void; step?: number }) {
  return (
    <label className="block min-w-0 text-sm font-medium">
      <span className="block">{label}</span>
      <span className="relative mt-2 block">
        <Input
          className="pr-12 tabular-nums"
          type="number"
          min={0}
          step={step}
          inputMode={step < 1 ? "decimal" : "numeric"}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
        <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground">{unit}</span>
      </span>
    </label>
  );
}

function CostCalculator({ balance, price }: { balance: number; price: number }) {
  const t = useT();
  const { formatMoney } = useFormatters();
  const [calls, setCalls] = useState("50");
  const [avg, setAvg] = useState("3");

  const nCalls = Math.max(0, Math.floor(Number(calls) || 0));
  const avgMinutes = Math.max(0, Number(avg.replace(",", ".")) || 0);
  // Every call is billed on its own, per started minute.
  const billedPerCall = avgMinutes > 0 ? Math.ceil(avgMinutes) : 0;
  const perCall = billedPerCall * price;
  const total = perCall * nCalls;
  const fits = perCall > 0 ? Math.floor(balance / perCall) : 0;
  const missing = Math.max(0, total - balance);
  const coverage = total > 0 ? (Math.min(balance, total) / total) * 100 : 0;

  const detail = (label: string, value: ReactNode) => (
    <div className="flex items-center justify-between gap-3 px-4 py-2.5">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="whitespace-nowrap tabular-nums">{value}</dd>
    </div>
  );

  // Full width under the two explainer cards: inputs left, result right, so it
  // never gets squeezed into a narrow column.
  return (
    <Card>
      <CardHeader eyebrow={t("billing.guide.calc.eyebrow")} title={t("billing.guide.calc.title")} />
      <CardContent className="grid gap-6 md:grid-cols-2">
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-2 items-end gap-3">
            <UnitInput label={t("billing.guide.calc.calls")} unit={t("billing.guide.calc.unitCalls")} value={calls} onChange={setCalls} />
            <UnitInput label={t("billing.guide.calc.avg")} unit={t("billing.guide.calc.unitMinutes")} value={avg} onChange={setAvg} step={0.5} />
          </div>
          {/* Full-width segmented presets: same TabChips as the page tabs. */}
          <div className="[&>div]:mb-0 [&>div]:flex [&>div]:w-full [&_button]:flex-1 [&_button]:justify-center [&_button]:px-2">
            <TabChips
              tabs={CALL_PRESETS.map((value) => ({ key: String(value), label: t("billing.guide.calc.preset", { count: value }) }))}
              active={String(nCalls)}
              onChange={setCalls}
            />
          </div>
          {total > 0 ? (
            <div className="mt-auto space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm text-muted-foreground">{t("billing.guide.calc.coverage")}</span>
                {missing > 0 ? (
                  <Badge tone="warning">{t("billing.guide.calc.missing", { amount: nb(formatMoney(missing)) })}</Badge>
                ) : (
                  <Badge tone="success">{t("billing.guide.calc.enough")}</Badge>
                )}
              </div>
              <ProgressBar percent={coverage} />
            </div>
          ) : null}
        </div>

        <div className="rounded-md border border-border">
          <div className="p-4">
            <p className="text-sm text-muted-foreground">{t("billing.guide.calc.total")}</p>
            <p className="mt-3 text-2xl font-semibold leading-none tabular-nums text-foreground">{formatMoney(total)}</p>
          </div>
          <dl className="divide-y divide-border border-t border-border text-sm">
            {detail(t("billing.guide.calc.perCall"), t("billing.guide.calc.perCallValue", { minutes: formatAmount(billedPerCall), amount: nb(formatMoney(perCall)) }))}
            {detail(t("billing.guide.calc.balanceNow"), formatMoney(balance))}
            {detail(t("billing.guide.calc.fits"), t("billing.guide.calc.fitsValue", { count: nb(formatAmount(fits)) }))}
          </dl>
        </div>
      </CardContent>
    </Card>
  );
}
