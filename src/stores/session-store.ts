"use client";

import { create } from "zustand";
import { usersApi } from "@/lib/api/client";
import type { User, UserRole } from "@/types/domain";
import { useScopeStore } from "./scope-store";

type SessionState = {
  user: User | null;
  loading: boolean;
  load: () => Promise<void>;
  clear: () => void;
};

/**
 * The signed-in user. `role` drives what the UI offers: an operator only ever
 * sees their own leads and calls, and shared config is read-only for them.
 * The API enforces all of it too — hiding is only there to avoid dead ends.
 */
export const useSessionStore = create<SessionState>((set, get) => ({
  user: null,
  loading: false,
  load: async () => {
    if (get().loading) return;
    set({ loading: true });
    try {
      set({ user: await usersApi.me(), loading: false });
    } catch {
      // A failure here must not block the app: the API stays the source of truth.
      set({ user: null, loading: false });
    }
  },
  clear: () => set({ user: null, loading: false }),
}));

/**
 * Admin-only controls stay hidden until we know who is signed in. The server
 * defaults an unset role to admin, but showing admin actions to an operator for
 * the moment before /users/me/ lands is worse than showing them a beat late.
 */
export function useIsAdmin() {
  const user = useSessionStore((state) => state.user);
  if (!user) return false;
  return user.role !== "operator";
}

/**
 * The role the UI should behave as. A superadmin who has entered a company
 * works it exactly like that company's admin; without one they get the
 * platform view. The real role still decides platform-only items.
 */
export function useViewRole(): UserRole | null {
  const role = useSessionStore((state) => (state.user?.role ?? null) as UserRole | null);
  const scoped = useScopeStore((state) => state.company !== null);
  if (role === "superadmin" && scoped) return "admin";
  return role;
}
