import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Card } from "./card";

const toneClass = {
  neutral: "text-indigo-500",
  success: "text-emerald-500",
  warning: "text-amber-500",
  danger: "text-red-500",
};

/** A labelled figure with an optional second line, as on the dashboard. */
export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  tone = "neutral",
  loading = false,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon?: LucideIcon;
  tone?: keyof typeof toneClass;
  loading?: boolean;
}) {
  return (
    <Card className="p-5">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">{label}</p>
        {Icon ? <Icon className={`h-4 w-4 shrink-0 ${toneClass[tone]}`} /> : null}
      </div>
      {loading ? (
        <span className="mt-4 block h-8 w-24 animate-pulse rounded-md bg-muted" />
      ) : (
        <p className="mt-4 text-2xl font-semibold leading-none tabular-nums text-foreground">{value}</p>
      )}
      {hint && !loading ? <p className="mt-2 text-xs text-muted-foreground">{hint}</p> : null}
    </Card>
  );
}
