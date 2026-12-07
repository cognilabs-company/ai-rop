"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { MouseEvent, useEffect, useState } from "react";
import { flushSync } from "react-dom";
import { AlertTriangle, ArrowLeft, Building2, LogOut, Menu, Moon, RefreshCw, ShieldAlert, ShieldCheck, Sun, Wallet, X } from "lucide-react";
import { useT } from "@/i18n/use-t";
import { useAuthStore } from "@/stores/auth-store";
import { useSessionStore, useViewRole } from "@/stores/session-store";
import { useScopeStore } from "@/stores/scope-store";
import { palettes, useAppearanceStore } from "@/stores/appearance-store";
import { useUiStore } from "@/stores/ui-store";
import { useBillingStore } from "@/stores/billing-store";
import { useFormatters } from "@/i18n/use-formatters";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/modal";
import { LanguageSwitcher } from "@/components/ui/language-switcher";
import { navGroups } from "./nav";
import { CompanySwitcher } from "./company-switcher";

/** Routes that render without the shell and without a session. */
const PUBLIC_ROUTES = ["/login", "/register"];

function Sidebar({ mobile = false }: { mobile?: boolean }) {
  const pathname = usePathname();
  const { setMobileNavOpen } = useUiStore();
  const t = useT();
  const user = useSessionStore((state) => state.user);
  const unread = useBillingStore((state) => state.unread);
  const role = user?.role ?? null;
  const viewRole = useViewRole();
  const scoped = useScopeStore((state) => state.company);
  const leaveScope = useScopeStore((state) => state.leave);
  const operator = role === "operator";
  const superadmin = role === "superadmin";
  // Gated items wait for the role: showing then hiding them is worse than a beat late.
  // A superadmin inside a company gets that company's admin menu on top of the
  // platform group; one link per page (the platform group wins).
  const seen = new Set<string>();
  const visible = (roles?: string[]) =>
    !roles || (viewRole !== null && roles.includes(viewRole)) || (superadmin && roles.includes("superadmin"));
  const groups = navGroups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => {
        if (!visible(item.roles) || seen.has(item.href)) return false;
        seen.add(item.href);
        return true;
      }),
    }))
    .filter((group) => group.items.length > 0);
  return (
    <aside
      className={`${mobile ? "flex w-full" : "fixed inset-y-0 left-0 z-40 hidden w-68 border-r border-border bg-sidebar lg:flex"} shrink-0 flex-col ${
        superadmin && !mobile ? "border-t-[3px] border-t-violet-600" : ""
      }`}
    >
      {superadmin ? (
        <div className="flex h-16 items-center gap-3 border-b border-border px-5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br from-violet-600 to-fuchsia-600 text-white shadow-sm shadow-violet-500/30">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-foreground">{t("app.name")}</p>
            <p className="text-xs font-medium text-violet-600 dark:text-violet-300">{t("shell.superPanel")}</p>
          </div>
        </div>
      ) : (
        <div className="flex h-16 items-center gap-3 border-b border-border px-5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-sm font-semibold text-primary-foreground">AI</div>
          <div>
            <p className="text-sm font-semibold text-foreground">{t("app.name")}</p>
            <p className="text-xs text-muted-foreground">{t("app.tagline")}</p>
          </div>
        </div>
      )}
      <nav className="flex-1 space-y-6 overflow-y-auto px-3 py-5 [scrollbar-width:thin] [scrollbar-color:var(--border)_transparent]">
        {groups.map((group, index) => (
          <div key={group.labelKey}>
            {/* A superadmin's company sections hold every company's rows: say so once. */}
            {superadmin && index === 1 ? (
              <div className="mb-5 flex items-center gap-2 px-2 text-[11px] font-medium text-muted-foreground">
                <Building2 className={`h-3.5 w-3.5 ${scoped ? "text-amber-600" : ""}`} />
                <span className={`truncate ${scoped ? "font-semibold text-amber-700 dark:text-amber-300" : ""}`}>{scoped ? scoped.name : t("shell.allCompaniesData")}</span>
                <span className="h-px flex-1 bg-border" />
              </div>
            ) : null}
            <p className={`mb-2 px-2 text-[11px] font-medium uppercase tracking-[0.16em] ${superadmin && group.labelKey === "nav.platform" ? "text-violet-600 dark:text-violet-300" : "text-muted-foreground"}`}>{t(group.labelKey)}</p>
            <div className="space-y-1">
              {group.items.map((item) => {
                const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => {
                      setMobileNavOpen(false);
                      // The platform panel is the way out of a company.
                      if (item.href === "/platform") leaveScope();
                    }}
                    className={`flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition duration-[var(--motion-fast)] ${
                      active
                        ? superadmin
                          ? "bg-violet-500/10 text-violet-700 dark:text-violet-300"
                          : "bg-primary/10 text-primary"
                        : "text-muted-foreground hover:bg-muted hover:text-foreground"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    <span className="flex-1">{t(item.labelKey)}</span>
                    {item.badge === "support" && unread > 0 ? (
                      <span className="min-w-5 rounded-full bg-red-600 px-1.5 text-center text-[11px] font-semibold leading-5 text-white" aria-label={`${unread}`}>
                        {unread > 99 ? "99+" : unread}
                      </span>
                    ) : null}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>
      {user ? (
        <div className="flex items-center gap-3 border-t border-border px-4 py-3">
          <span
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold uppercase ${
              superadmin ? "bg-gradient-to-br from-violet-600 to-fuchsia-600 text-white" : "bg-primary/10 text-primary"
            }`}
          >
            {(user.name || user.username || "?").slice(0, 2)}
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-foreground">{user.name || user.username}</p>
            {superadmin ? (
              <span className="mt-0.5 inline-flex items-center gap-1 rounded-full bg-violet-500/10 px-2 py-0.5 text-[11px] font-semibold text-violet-700 dark:text-violet-300">
                <ShieldCheck className="h-3 w-3" />
                {t("roles.superadmin")}
              </span>
            ) : (
              <p className="text-xs text-muted-foreground">{t(operator ? "roles.operator" : "roles.admin")}</p>
            )}
          </div>
        </div>
      ) : null}
    </aside>
  );
}

function ToastViewport() {
  const { toasts, dismissToast } = useUiStore();
  useEffect(() => {
    if (toasts.length === 0) return;
    const timers = toasts.map((toast) => window.setTimeout(() => dismissToast(toast.id), 4200));
    return () => timers.forEach(window.clearTimeout);
  }, [dismissToast, toasts]);

  if (toasts.length === 0) return null;
  return (
    <div className="fixed bottom-4 right-4 z-50 w-[calc(100vw-2rem)] max-w-80 space-y-2">
      {toasts.map((toast) => (
        <button
          key={toast.id}
          className={`w-full animate-[toast-in_var(--motion-normal)_ease-out] rounded-lg border bg-card px-4 py-3 text-left text-sm shadow-xl transition hover:bg-muted ${
            toast.tone === "danger" ? "border-red-300" : toast.tone === "success" ? "border-emerald-300" : toast.tone === "warning" ? "border-amber-300" : toast.tone === "info" ? "border-indigo-300" : "border-border"
          }`}
          onClick={() => dismissToast(toast.id)}
        >
          {toast.title}
        </button>
      ))}
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const t = useT();
  const { accessToken, refreshToken, refresh, logout, forbidden } = useAuthStore();
  const { user, load: loadUser, clear: clearUser } = useSessionStore();
  const { theme, radius, colorPalette, backgroundPalette, surfacePalette, sidebarPalette, motion, setTheme } = useAppearanceStore();
  const { mobileNavOpen, setMobileNavOpen } = useUiStore();
  const { wallet, loadWallet, loadUnread, clear: clearBilling } = useBillingStore();
  const { formatMoney } = useFormatters();
  const isPublic = PUBLIC_ROUTES.includes(pathname);
  const [mounted, setMounted] = useState(false);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [loadingLine, setLoadingLine] = useState(false);

  useEffect(() => {
    const frame = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    const systemDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    const dark = theme === "dark" || (theme === "system" && systemDark);
    const color = palettes[colorPalette];
    const background = palettes[backgroundPalette];
    const surface = palettes[surfacePalette];
    const sidebar = palettes[sidebarPalette];
    root.classList.toggle("dark", dark);
    root.classList.toggle("motion-reduced", motion === "reduced");
    root.style.setProperty("--radius", `${radius}px`);
    root.style.setProperty("--primary", dark ? color.darkPrimary : color.primary);
    root.style.setProperty("--background", dark ? background.darkBackground : background.background);
    root.style.setProperty("--card", dark ? surface.darkCard : surface.card);
    root.style.setProperty("--sidebar", dark ? sidebar.darkCard : sidebar.card);
    root.style.setProperty("--muted", dark ? surface.darkMuted : surface.muted);
    root.style.setProperty("--border", dark ? surface.darkBorder : surface.border);
    root.style.setProperty("--foreground", dark ? "#f3f4f6" : surface.foreground);
    root.style.setProperty("--muted-foreground", dark ? "#a3a3a3" : surface.mutedForeground);
  }, [backgroundPalette, colorPalette, motion, radius, sidebarPalette, surfacePalette, theme]);

  useEffect(() => {
    if (!mounted || isPublic || accessToken) return;
    if (refreshToken) {
      void refresh().then((token) => {
        if (!token) router.replace("/login");
      });
      return;
    }
    router.replace("/login");
  }, [accessToken, isPublic, mounted, refresh, refreshToken, router]);

  // Who is signed in, and with which role — read once per session.
  useEffect(() => {
    if (!mounted || !accessToken || user) return;
    void loadUser();
  }, [accessToken, loadUser, mounted, user]);

  // Balance pill + awaiting banner. Superadmins have no company wallet.
  // Re-read on navigation too, so a page that spends money shows it promptly.
  const role = user?.role;
  const viewRole = useViewRole();
  const scoped = useScopeStore((state) => state.company);
  const leaveScope = useScopeStore((state) => state.leave);
  const scopeKey = scoped ? String(scoped.id) : "platform";
  // Switching company must never show the previous company's balance.
  useEffect(() => {
    useBillingStore.setState({ wallet: null });
  }, [scopeKey]);
  useEffect(() => {
    if (!mounted || isPublic || !accessToken || !viewRole || viewRole === "superadmin") return;
    const frame = requestAnimationFrame(() => void loadWallet());
    const timer = window.setInterval(() => void loadWallet(), 60_000);
    return () => {
      cancelAnimationFrame(frame);
      window.clearInterval(timer);
    };
  }, [accessToken, isPublic, loadWallet, mounted, pathname, viewRole, scopeKey]);

  // Support badge: admins and superadmins only (operators get a 403).
  useEffect(() => {
    if (!mounted || isPublic || !accessToken || !role || role === "operator") return;
    const frame = requestAnimationFrame(() => void loadUnread());
    const timer = window.setInterval(() => void loadUnread(), 30_000);
    return () => {
      cancelAnimationFrame(frame);
      window.clearInterval(timer);
    };
  }, [accessToken, isPublic, loadUnread, mounted, role]);

  useEffect(() => {
    if (!mounted || isPublic) return;
    const frame = window.requestAnimationFrame(() => setLoadingLine(true));
    const timer = window.setTimeout(() => setLoadingLine(false), motion === "reduced" ? 120 : 520);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [isPublic, mounted, motion, pathname]);

  function cycleTheme(event: MouseEvent<HTMLButtonElement>) {
    const next = theme === "dark" ? "light" : "dark";
    const rect = event.currentTarget.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
    const start = document.startViewTransition?.bind(document);

    if (motion === "reduced" || !start) {
      setTheme(next);
      return;
    }

    // The new theme is REVEALED through a growing circle rather than hidden
    // behind a coloured disc: content stays readable the whole way across.
    const transition = start(() => {
      flushSync(() => setTheme(next));
    });
    void transition.ready.then(() => {
      document.documentElement.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
        { duration: 620, easing: "cubic-bezier(0.4, 0, 0.2, 1)", pseudoElement: "::view-transition-new(root)" },
      );
    });
  }

  function confirmLogout() {
    clearUser();
    clearBilling();
    logout();
    setLogoutOpen(false);
    router.replace("/login");
  }

  if (!mounted) return null;
  if (isPublic) return <>{children}</>;

  // No company means every endpoint answers 403 — show one clear reason rather
  // than a shell full of broken panels.
  if (forbidden) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-background p-6">
        <div className="w-full max-w-md rounded-lg border border-border bg-card p-8 text-center shadow-sm">
          <div className="mx-auto mb-5 flex h-12 w-12 items-center justify-center rounded-full border border-red-200 bg-red-50 text-red-600 dark:border-red-500/30 dark:bg-red-500/10">
            <ShieldAlert className="h-5 w-5" />
          </div>
          <h1 className="text-lg font-semibold text-foreground">{t("shell.noCompanyTitle")}</h1>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">{forbidden}</p>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">{t("shell.noCompanyHint")}</p>
          <Button className="mt-6 w-full" variant="primary" icon={<LogOut className="h-4 w-4" />} onClick={confirmLogout}>
            {t("common.logout")}
          </Button>
        </div>
      </main>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      {loadingLine ? <div className="page-loading-line" /> : null}
      <Sidebar />
      {mobileNavOpen ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button className="absolute inset-0 bg-black/30" aria-label={t("common.closeNavigation")} onClick={() => setMobileNavOpen(false)} />
          <div className="absolute inset-y-0 left-0 flex w-80 max-w-[86vw] flex-col border-r border-border bg-card shadow-xl">
            <div className="flex justify-end p-3">
              <button className="rounded-md p-2 hover:bg-muted" onClick={() => setMobileNavOpen(false)} aria-label={t("common.closeNavigation")}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <Sidebar mobile />
          </div>
        </div>
      ) : null}
      <div className="flex min-w-0 flex-1 flex-col lg:pl-68">
        <header
          className={`sticky top-0 z-30 flex h-16 items-center justify-between border-b border-border bg-background/90 px-4 backdrop-blur md:px-6 ${
            role === "superadmin" ? "border-t-[3px] border-t-violet-600" : ""
          }`}
        >
          <div className="flex min-w-0 items-center gap-3">
            <button className="rounded-md p-2 hover:bg-muted lg:hidden" onClick={() => setMobileNavOpen(true)} aria-label={t("common.openNavigation")}>
              <Menu className="h-5 w-5" />
            </button>
            {role === "superadmin" ? (
              <>
                <span className="hidden items-center gap-1.5 rounded-full bg-violet-600 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.1em] text-white xl:inline-flex" title={t("shell.superScope")}>
                  <ShieldCheck className="h-3.5 w-3.5" />
                  {t("roles.superadmin")}
                </span>
                <CompanySwitcher />
              </>
            ) : null}
          </div>
          <div className="flex items-center gap-2">
            {wallet && viewRole !== "superadmin" ? (
              <Link
                href="/billing"
                className={`hidden h-10 items-center gap-2 rounded-md border px-3 text-sm font-semibold tabular-nums transition duration-[var(--motion-fast)] hover:bg-muted sm:inline-flex ${
                  wallet.awaiting_payment.calls > 0 ? "border-amber-300 text-amber-700 dark:border-amber-500/40 dark:text-amber-300" : "border-border text-foreground"
                }`}
                title={t("billing.balance")}
              >
                <Wallet className="h-4 w-4 text-muted-foreground" />
                {formatMoney(wallet.balance)}
              </Link>
            ) : null}
            <LanguageSwitcher compact />
            <Button icon={<RefreshCw className="h-4 w-4" />} onClick={() => router.refresh()}>
              {t("common.refresh")}
            </Button>
            <Button className="overflow-hidden" icon={theme === "dark" ? <Sun className="h-4 w-4 theme-icon" /> : <Moon className="h-4 w-4 theme-icon" />} onClick={cycleTheme} aria-label={t("common.toggleTheme")} />
            <Button
              variant="danger"
              icon={<LogOut className="h-4 w-4" />}
              onClick={() => setLogoutOpen(true)}
            >
              {t("common.logout")}
            </Button>
          </div>
        </header>
        {role === "superadmin" && scoped ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-amber-300 bg-amber-100/70 px-4 py-2 text-sm text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-100 md:px-6 lg:px-8" role="status">
            <ShieldCheck className="h-4 w-4 shrink-0" />
            <span className="flex-1">{t("scope.banner", { name: scoped.name })}</span>
            <button
              type="button"
              onClick={() => {
                leaveScope();
                router.push("/platform");
              }}
              className="inline-flex items-center gap-1 font-semibold underline-offset-4 hover:underline"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              {t("scope.back")}
            </button>
          </div>
        ) : null}
        {wallet && viewRole !== "superadmin" && wallet.awaiting_payment.calls > 0 ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200 md:px-6 lg:px-8" role="status">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span className="flex-1">{t("billing.awaitingBanner", { count: wallet.awaiting_payment.calls })}</span>
            {viewRole === "admin" && role !== "superadmin" ? (
              <Link href="/support" className="font-semibold underline-offset-4 hover:underline">
                {t("billing.contactSupport")}
              </Link>
            ) : null}
          </div>
        ) : null}
        <main key={`${pathname}|${scopeKey}`} className="main-route-transition flex-1 px-4 py-6 md:px-6 lg:px-8">{children}</main>
      </div>
      <ToastViewport />
      <ConfirmDialog
        open={logoutOpen}
        onOpenChange={setLogoutOpen}
        title={t("shell.confirmLogoutTitle")}
        description={t("shell.confirmLogoutDescription")}
        confirmLabel={t("shell.confirmLogout")}
        cancelLabel={t("common.cancel")}
        onConfirm={confirmLogout}
      />
    </div>
  );
}
