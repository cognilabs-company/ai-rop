"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { AlertTriangle, Building2, Check, ChevronDown, Globe2, Search } from "lucide-react";
import { useT } from "@/i18n/use-t";
import { useFormatters } from "@/i18n/use-formatters";
import { billingApi } from "@/lib/api/client";
import { useScopeStore, type ScopedCompany } from "@/stores/scope-store";
import type { CompanyBalance } from "@/types/domain";

function rows(payload: unknown): CompanyBalance[] {
  if (Array.isArray(payload)) return payload as CompanyBalance[];
  const results = (payload as { results?: CompanyBalance[] } | null)?.results;
  return Array.isArray(results) ? results : [];
}

/** Pages that only exist in the platform view: leaving a company from them is a no-op. */
const PLATFORM_ONLY = ["/platform", "/billing/companies", "/support"];

/**
 * Superadmin company picker in the header. Choosing a company turns the whole
 * app into that company's admin view; "All companies" returns to the platform.
 * The list carries balance and blocked calls, so trouble is visible while picking.
 */
export function CompanySwitcher() {
  const t = useT();
  const router = useRouter();
  const pathname = usePathname();
  const { formatMoney } = useFormatters();
  const company = useScopeStore((state) => state.company);
  const enter = useScopeStore((state) => state.enter);
  const leave = useScopeStore((state) => state.leave);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [companies, setCompanies] = useState<CompanyBalance[] | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    billingApi
      .companies()
      .then((payload) => alive && setCompanies(rows(payload)))
      .catch(() => alive && setCompanies([]));
    const frame = requestAnimationFrame(() => inputRef.current?.focus());
    function onDown(event: MouseEvent) {
      if (!boxRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      alive = false;
      cancelAnimationFrame(frame);
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = companies ?? [];
    return q ? list.filter((c) => `${c.name ?? ""} ${c.slug ?? ""} ${c.admin_contact?.name ?? ""} ${c.admin_contact?.phone ?? ""}`.toLowerCase().includes(q)) : list;
  }, [companies, query]);

  function choose(next: ScopedCompany | null) {
    setOpen(false);
    setQuery("");
    if (next) {
      enter(next);
      // Platform-only pages have no company version: land on its dashboard.
      if (PLATFORM_ONLY.some((p) => pathname === p || pathname.startsWith(`${p}/`))) router.push("/dashboard");
    } else {
      leave();
      router.push("/platform");
    }
  }

  return (
    <div ref={boxRef} className="relative min-w-0">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className={`inline-flex h-10 max-w-[18rem] items-center gap-2 rounded-md border px-3 text-sm font-medium transition ${
          company
            ? "border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-100"
            : "border-violet-300 bg-violet-50 text-violet-800 hover:bg-violet-100 dark:border-violet-500/40 dark:bg-violet-500/10 dark:text-violet-200"
        }`}
        aria-haspopup="listbox"
        aria-expanded={open}
        title={t("scope.pick")}
      >
        {company ? <Building2 className="h-4 w-4 shrink-0" /> : <Globe2 className="h-4 w-4 shrink-0" />}
        <span className="truncate">{company ? company.name : t("scope.allCompanies")}</span>
        <ChevronDown className={`h-4 w-4 shrink-0 opacity-70 transition ${open ? "rotate-180" : ""}`} />
      </button>

      {open ? (
        <div className="absolute left-0 top-12 z-50 w-[22rem] max-w-[calc(100vw-2rem)] overflow-hidden rounded-lg border border-border bg-card shadow-xl">
          <div className="border-b border-border p-2">
            <label className="flex items-center gap-2 rounded-md border border-border px-2.5">
              <Search className="h-4 w-4 text-muted-foreground" />
              <input
                ref={inputRef}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={t("scope.search")}
                className="h-9 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
              />
            </label>
          </div>
          <ul className="max-h-80 overflow-y-auto p-1" role="listbox">
            <li>
              <button
                type="button"
                onClick={() => choose(null)}
                className="flex w-full items-center gap-3 rounded-md px-2.5 py-2 text-left text-sm hover:bg-muted"
              >
                <Globe2 className="h-4 w-4 shrink-0 text-violet-600" />
                <span className="flex-1">
                  <span className="block font-medium text-foreground">{t("scope.allCompanies")}</span>
                  <span className="block text-xs text-muted-foreground">{t("scope.allCompaniesHint")}</span>
                </span>
                {!company ? <Check className="h-4 w-4 text-violet-600" /> : null}
              </button>
            </li>
            <li className="my-1 h-px bg-border" />
            {companies === null ? (
              <li className="px-3 py-4 text-center text-sm text-muted-foreground">{t("common.loading")}</li>
            ) : shown.length === 0 ? (
              <li className="px-3 py-4 text-center text-sm text-muted-foreground">{t("scope.nothing")}</li>
            ) : (
              shown.map((c) => {
                const selected = company && String(company.id) === String(c.id);
                return (
                  <li key={c.id}>
                    <button
                      type="button"
                      onClick={() => choose({ id: c.id, name: c.name ?? `#${c.id}` })}
                      className={`flex w-full items-center gap-3 rounded-md px-2.5 py-2 text-left text-sm hover:bg-muted ${selected ? "bg-muted" : ""}`}
                    >
                      <Building2 className="h-4 w-4 shrink-0 text-muted-foreground" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium text-foreground">{c.name}</span>
                        <span className="block truncate text-xs text-muted-foreground">{c.admin_contact?.name ?? c.slug ?? "—"}</span>
                      </span>
                      {c.awaiting_calls > 0 ? (
                        <span className="inline-flex items-center gap-1 rounded bg-amber-500/10 px-1.5 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300" title={t("scope.awaiting")}>
                          <AlertTriangle className="h-3 w-3" />
                          {c.awaiting_calls}
                        </span>
                      ) : null}
                      <span className={`whitespace-nowrap text-xs tabular-nums ${c.balance <= 0 ? "text-red-600 dark:text-red-400" : "text-muted-foreground"}`}>{formatMoney(c.balance)}</span>
                      {selected ? <Check className="h-4 w-4 shrink-0 text-amber-600" /> : null}
                    </button>
                  </li>
                );
              })
            )}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
