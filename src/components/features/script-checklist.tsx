"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Check, CheckCircle2, ChevronDown, Lightbulb, MinusCircle, Quote, ThumbsUp, X, XCircle } from "lucide-react";
import { useT } from "@/i18n/use-t";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { SCRIPT_STAGES, type Analysis, type ScriptCheck, type ScriptStep } from "@/types/domain";

type Row = ScriptStep & { check?: ScriptCheck; state: "done" | "missed" | "na" };

const STATE_ICON = {
  done: <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-500" />,
  missed: <XCircle className="h-5 w-5 shrink-0 text-red-500" />,
  na: <MinusCircle className="h-5 w-5 shrink-0 text-muted-foreground/60" />,
};

function humanize(key: string) {
  return key.replace(/[_-]+/g, " ").replace(/^./, (c) => c.toUpperCase());
}

function percentTone(value: number | null | undefined) {
  if (value === null || value === undefined) return "text-muted-foreground";
  if (value >= 80) return "text-emerald-600 dark:text-emerald-400";
  if (value >= 50) return "text-amber-600 dark:text-amber-400";
  return "text-red-600 dark:text-red-400";
}

/**
 * "Did the operator follow the script?" at a glance: one % and a coloured
 * stage strip on top, then a ✓/✗ checklist in script order. Quotes and
 * "what to do instead" stay folded until a row is opened, so the card reads
 * in seconds instead of paragraphs.
 */
export function ScriptChecklist({ analysis }: { analysis?: Analysis }) {
  const t = useT();
  const [open, setOpen] = useState<string | null>(null);
  const insights = analysis?.insights && "script" in analysis.insights ? analysis.insights : undefined;
  const checks = useMemo(() => insights?.script ?? [], [insights]);
  const used = insights?.script_used;

  const rows: Row[] = useMemo(() => {
    const byKey = new Map(checks.map((c) => [c.step, c]));
    // The script the call was judged against; older analyses only have the checks.
    const steps: ScriptStep[] = used?.steps?.length ? used.steps : checks.map((c) => ({ key: c.step, label: humanize(c.step) }));
    return steps.map((step) => {
      const check = byKey.get(step.key);
      const state = check?.applicable === false ? "na" : check?.done ? "done" : "missed";
      return { ...step, check, state };
    });
  }, [checks, used]);

  if (!rows.length) return null;

  const done = rows.filter((r) => r.state === "done").length;
  const applicable = rows.filter((r) => r.state !== "na").length;
  const missedRequired = rows.filter((r) => r.state === "missed" && r.required).length;
  const compliance = analysis?.script_compliance ?? (applicable ? Math.round((100 * done) / applicable) : null);

  const stages = SCRIPT_STAGES.map((stage) => {
    const items = rows.filter((r) => r.stage === stage && r.state !== "na");
    const ok = items.filter((r) => r.state === "done").length;
    const tone = !items.length ? "bg-muted" : ok === items.length ? "bg-emerald-500" : ok > 0 ? "bg-amber-400" : "bg-red-500";
    return { stage, tone, ok, total: items.length };
  });
  const hasStages = rows.some((r) => r.stage);

  return (
    <Card>
      <CardHeader
        eyebrow={t("scriptCheck.eyebrow")}
        title={used?.name ?? t("scriptCheck.title")}
        action={
          <Link href="/settings/script" className="text-xs font-medium text-primary hover:underline">
            {t("scriptCheck.openScript")}
          </Link>
        }
      />
      <CardContent className="space-y-5">
        <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
          <div>
            <p className={`text-4xl font-semibold leading-none tabular-nums ${percentTone(compliance)}`}>{compliance ?? "—"}%</p>
            <p className="mt-1.5 text-xs text-muted-foreground">{t("scriptCheck.compliance")}</p>
          </div>
          <div className="flex flex-wrap gap-2 pb-0.5">
            <Badge tone="success">{t("scriptCheck.doneOf", { done, total: applicable })}</Badge>
            {missedRequired ? <Badge tone="danger">{t("scriptCheck.missedRequired", { count: missedRequired })}</Badge> : null}
            {rows.length - applicable ? <Badge>{t("scriptCheck.notApplicable", { count: rows.length - applicable })}</Badge> : null}
          </div>
        </div>

        {hasStages ? (
          <div className="grid grid-cols-7 gap-1.5" aria-label={t("scriptCheck.stages")}>
            {stages.map((s) => (
              <div key={s.stage} className="min-w-0" title={`${t(`scriptStages.${s.stage}`)}: ${s.ok}/${s.total}`}>
                <div className={`h-2 rounded-full ${s.tone}`} />
                <p className="mt-1.5 hidden truncate text-[11px] text-muted-foreground md:block">{t(`scriptStages.${s.stage}`)}</p>
              </div>
            ))}
          </div>
        ) : null}

        <ul className="divide-y divide-border rounded-md border border-border">
          {rows.map((row) => {
            const detail = row.state === "done" ? row.check?.evidence : row.state === "missed" ? row.check?.comment : null;
            const isOpen = open === row.key && !!detail;
            return (
              <li key={row.key}>
                <button
                  type="button"
                  disabled={!detail}
                  onClick={() => setOpen(isOpen ? null : row.key)}
                  className="flex w-full items-center gap-3 px-3 py-2.5 text-left transition enabled:hover:bg-muted/50 disabled:cursor-default"
                  aria-expanded={detail ? isOpen : undefined}
                >
                  {STATE_ICON[row.state]}
                  <span className={`min-w-0 flex-1 text-sm ${row.state === "na" ? "text-muted-foreground" : "text-foreground"}`}>{row.label}</span>
                  {row.state === "missed" && row.required ? <Badge tone="danger">{t("scriptCheck.required")}</Badge> : null}
                  {row.state === "na" ? <span className="text-xs text-muted-foreground">{t("scriptCheck.na")}</span> : null}
                  {detail ? <ChevronDown className={`h-4 w-4 shrink-0 text-muted-foreground transition ${isOpen ? "rotate-180" : ""}`} /> : null}
                </button>
                {isOpen ? (
                  <div className="flex gap-2 px-3 pb-3 pl-11 text-sm">
                    {row.state === "done" ? (
                      <>
                        <Quote className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
                        <p className="italic text-muted-foreground">{detail}</p>
                      </>
                    ) : (
                      <>
                        <Lightbulb className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
                        <p className="text-muted-foreground">{detail}</p>
                      </>
                    )}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
}

type Evaluation = {
  need_identified?: number | null;
  operator_politeness?: number | null;
  next_step_clear?: boolean | null;
  comment?: string | null;
  strengths?: string[];
  weaknesses?: string[];
  advice?: string[];
};

function Meter({ label, value, max = 5 }: { label: string; value?: number | null; max?: number }) {
  const has = typeof value === "number" && Number.isFinite(value);
  const ratio = has ? Math.max(0, Math.min(1, value / max)) : 0;
  const color = ratio >= 0.8 ? "bg-emerald-500" : ratio >= 0.5 ? "bg-amber-400" : "bg-red-500";
  return (
    <div className="rounded-md border border-border p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-lg font-semibold tabular-nums text-foreground">
        {has ? value : "—"}
        <span className="text-sm font-normal text-muted-foreground"> / {max}</span>
      </p>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
        <div className={`h-full rounded-full ${color}`} style={{ width: `${ratio * 100}%` }} />
      </div>
    </div>
  );
}

function Bullets({ items, icon, tone }: { items: string[]; icon: React.ReactNode; tone: string }) {
  return (
    <ul className="space-y-2">
      {items.map((item, index) => (
        <li key={index} className="flex gap-2 text-sm leading-snug text-foreground">
          <span className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full ${tone}`}>{icon}</span>
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * The operator's evaluation as a coach would give it: three gauges, then
 * what went well / what went wrong / what to do next time as short bullets.
 */
export function CoachPanel({ value, nextStep }: { value: unknown; nextStep?: { agreed?: boolean; description?: string | null } }) {
  const t = useT();
  const e = (value && typeof value === "object" ? value : {}) as Evaluation;
  const strengths = Array.isArray(e.strengths) ? e.strengths : [];
  const weaknesses = Array.isArray(e.weaknesses) ? e.weaknesses : [];
  const advice = Array.isArray(e.advice) ? e.advice : [];
  if (!Object.keys(e).length) return <p className="text-sm text-muted-foreground">{t("callDetail.notExtracted")}</p>;
  const agreed = nextStep?.agreed ?? e.next_step_clear;

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-3">
        <Meter label={t("aiEvaluation.fields.need_identified")} value={e.need_identified} />
        <Meter label={t("aiEvaluation.fields.operator_politeness")} value={e.operator_politeness} />
        <div className="rounded-md border border-border p-3">
          <p className="text-xs text-muted-foreground">{t("aiEvaluation.fields.next_step_clear")}</p>
          <p className="mt-1 flex items-center gap-1.5 text-lg font-semibold text-foreground">
            {agreed ? <Check className="h-5 w-5 text-emerald-500" /> : <X className="h-5 w-5 text-red-500" />}
            {agreed ? t("common.yes") : t("common.no")}
          </p>
          {nextStep?.description ? <p className="mt-1 line-clamp-2 text-xs text-muted-foreground" title={nextStep.description}>{nextStep.description}</p> : null}
        </div>
      </div>

      {e.comment ? <p className="rounded-md border border-dashed border-border px-3 py-2 text-sm text-muted-foreground">{e.comment}</p> : null}

      {strengths.length || weaknesses.length ? (
        <div className="grid gap-5 md:grid-cols-2">
          {strengths.length ? (
            <div>
              <p className="mb-2 text-xs font-medium uppercase tracking-[0.12em] text-emerald-600 dark:text-emerald-400">{t("coach.strengths")}</p>
              <Bullets items={strengths} tone="bg-emerald-500/15 text-emerald-600" icon={<ThumbsUp className="h-2.5 w-2.5" />} />
            </div>
          ) : null}
          {weaknesses.length ? (
            <div>
              <p className="mb-2 text-xs font-medium uppercase tracking-[0.12em] text-amber-600 dark:text-amber-400">{t("coach.weaknesses")}</p>
              <Bullets items={weaknesses} tone="bg-amber-500/15 text-amber-600" icon={<AlertTriangle className="h-2.5 w-2.5" />} />
            </div>
          ) : null}
        </div>
      ) : null}

      {advice.length ? (
        <div className="rounded-md border border-indigo-200 bg-indigo-50/60 p-3 dark:border-indigo-500/30 dark:bg-indigo-500/10">
          <p className="mb-2 flex items-center gap-1.5 text-xs font-medium uppercase tracking-[0.12em] text-indigo-600 dark:text-indigo-300">
            <Lightbulb className="h-3.5 w-3.5" />
            {t("coach.advice")}
          </p>
          <ol className="space-y-1.5">
            {advice.map((item, index) => (
              <li key={index} className="flex gap-2 text-sm leading-snug text-foreground">
                <span className="font-semibold tabular-nums text-indigo-600 dark:text-indigo-300">{index + 1}.</span>
                <span>{item}</span>
              </li>
            ))}
          </ol>
        </div>
      ) : null}
    </div>
  );
}
