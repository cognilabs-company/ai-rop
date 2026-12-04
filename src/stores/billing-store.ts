"use client";

import { create } from "zustand";
import { billingApi, supportApi } from "@/lib/api/client";
import type { Wallet } from "@/types/domain";

type BillingState = {
  /** The signed-in company's wallet; null for superadmins (no company) or before load. */
  wallet: Wallet | null;
  /** Unread support messages on my side of the chat. */
  unread: number;
  loadWallet: () => Promise<void>;
  loadUnread: () => Promise<void>;
  setWallet: (wallet: Wallet) => void;
  setUnread: (unread: number) => void;
  clear: () => void;
};

/**
 * Shell-wide billing state: the header balance, the awaiting-payment banner
 * and the support badge all read from here, and pages that change them
 * (sending a message, reading a thread) refresh it.
 */
export const useBillingStore = create<BillingState>((set) => ({
  wallet: null,
  unread: 0,
  loadWallet: async () => {
    try {
      set({ wallet: await billingApi.wallet() });
    } catch {
      // A failed wallet read only hides the pill; it must not break the shell.
    }
  },
  loadUnread: async () => {
    try {
      const { unread } = await supportApi.unread();
      set({ unread });
    } catch {
      // Operators get a 403 here; they never see the chat.
    }
  },
  setWallet: (wallet) => set({ wallet }),
  setUnread: (unread) => set({ unread }),
  clear: () => set({ wallet: null, unread: 0 }),
}));
