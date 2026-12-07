"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { ID } from "@/types/domain";

export type ScopedCompany = { id: ID; name: string };

type ScopeState = {
  /** The company a superadmin is looking at; null = the platform-wide view. */
  company: ScopedCompany | null;
  enter: (company: ScopedCompany) => void;
  leave: () => void;
};

/**
 * Superadmin "view as company". While a company is chosen every API request
 * carries `?company=<id>` (see `scopedQuery` in the API client), which the
 * backend already honours for superadmins only, so the whole app (leads,
 * calls, balance, script, users…) shows exactly what that company's admin
 * sees. Persisted so a reload keeps the context; cleared on login/logout.
 */
export const useScopeStore = create<ScopeState>()(
  persist(
    (set) => ({
      company: null,
      enter: (company) => set({ company: { id: company.id, name: company.name } }),
      leave: () => set({ company: null }),
    }),
    { name: "ai-rop-scope" },
  ),
);

/**
 * Endpoints that stay platform-wide even inside a company: identity, the
 * company pickers themselves, money moves (they name the company in the
 * body) and the superadmin support inbox.
 */
const UNSCOPED = ["/api/auth/", "/api/users/me", "/api/companies", "/api/billing/companies", "/api/billing/topups", "/api/billing/adjustments", "/api/support"];

export function scopedCompanyFor(path: string): ID | null {
  const company = useScopeStore.getState().company;
  if (!company) return null;
  const at = path.indexOf("/api/");
  const apiPath = at >= 0 ? path.slice(at) : path;
  return UNSCOPED.some((prefix) => apiPath.startsWith(prefix)) ? null : company.id;
}
