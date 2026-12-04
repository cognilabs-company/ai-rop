"use client";

import { useT } from "@/i18n/use-t";
import { BILLING_STATUSES } from "@/types/domain";
import { Badge } from "./badge";

const tones: Record<string, "neutral" | "ai" | "success" | "warning" | "danger"> = {
  pending: "neutral",
  awaiting_payment: "warning",
  charged: "success",
  refunded: "ai",
  free: "neutral",
  cancelled: "danger",
};

/** Call billing state: To'lov kutilmoqda / To'langan / Qaytarilgan / Bepul. */
export function BillingBadge({ status }: { status?: string | null }) {
  const t = useT();
  if (!status) return null;
  const known = (BILLING_STATUSES as readonly string[]).includes(status);
  return <Badge tone={tones[status] ?? "neutral"}>{known ? t(`billing.status.${status}`) : status}</Badge>;
}
