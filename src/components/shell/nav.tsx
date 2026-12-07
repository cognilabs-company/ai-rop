import { Bot, GraduationCap, ShieldCheck, Building2, ClipboardList, DatabaseZap, FileText, LayoutDashboard, LifeBuoy, Palette, PhoneCall, Upload, Users, Wallet, Landmark } from "lucide-react";
import type { UserRole } from "@/types/domain";

export type NavItem = {
  labelKey: string;
  href: string;
  icon: typeof LayoutDashboard;
  /** Roles that see this item. Omitted = everyone. Hidden until the role is known. */
  roles?: UserRole[];
  /** Shows the unread support count. */
  badge?: "support";
};

export const navGroups: { labelKey: string; items: NavItem[] }[] = [
  // Superadmin only, and first: the platform is what a superadmin runs; the
  // company sections below show every company's data mixed together.
  {
    labelKey: "nav.platform",
    items: [
      { labelKey: "nav.platformHome", href: "/platform", icon: ShieldCheck, roles: ["superadmin"] },
      { labelKey: "nav.companiesBalance", href: "/billing/companies", icon: Landmark, roles: ["superadmin"] },
      { labelKey: "nav.support", href: "/support", icon: LifeBuoy, roles: ["superadmin"], badge: "support" },
      { labelKey: "nav.allUsers", href: "/users", icon: Users, roles: ["superadmin"] },
    ],
  },
  {
    labelKey: "nav.overview",
    items: [{ labelKey: "nav.dashboard", href: "/dashboard", icon: LayoutDashboard }],
  },
  {
    labelKey: "nav.sales",
    items: [
      { labelKey: "nav.leads", href: "/leads", icon: ClipboardList },
      { labelKey: "nav.clients", href: "/clients", icon: Building2 },
    ],
  },
  {
    labelKey: "nav.intelligence",
    items: [
      { labelKey: "nav.calls", href: "/calls", icon: PhoneCall },
      { labelKey: "nav.uploads", href: "/uploads", icon: Upload },
      { labelKey: "nav.transcripts", href: "/transcripts", icon: FileText },
      { labelKey: "nav.aiReviews", href: "/ai-reviews", icon: Bot },
      { labelKey: "nav.script", href: "/settings/script", icon: GraduationCap, roles: ["admin", "operator"] },
    ],
  },
  {
    labelKey: "nav.settings",
    items: [
      { labelKey: "nav.billing", href: "/billing", icon: Wallet, roles: ["admin", "operator"] },
      { labelKey: "nav.support", href: "/support", icon: LifeBuoy, roles: ["admin"], badge: "support" },
      { labelKey: "nav.users", href: "/users", icon: Users, roles: ["admin", "operator"] },
      { labelKey: "nav.customFields", href: "/settings/custom-fields", icon: DatabaseZap },
      { labelKey: "nav.appearance", href: "/settings/appearance", icon: Palette },
    ],
  },
];
