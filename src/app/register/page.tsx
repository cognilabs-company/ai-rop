"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Building2, Eye, EyeOff, Lock, Mail, Phone, User } from "lucide-react";
import { useT } from "@/i18n/use-t";
import { ApiError, authApi, type FieldErrors, type RegisterPayload } from "@/lib/api/client";
import { useAuthStore } from "@/stores/auth-store";
import { useSessionStore } from "@/stores/session-store";
import { useUiStore } from "@/stores/ui-store";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LanguageSwitcher } from "@/components/ui/language-switcher";
import { Wordmark } from "@/components/shell/wordmark";

const EMPTY: RegisterPayload = { company_name: "", first_name: "", last_name: "", phone: "", email: "", password: "" };

function Field({
  label,
  error,
  hint,
  icon,
  children,
}: {
  label: string;
  error?: string;
  hint?: string;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <label className="block text-sm font-medium text-foreground">
      {label}
      <div className="relative mt-2">
        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">{icon}</span>
        {children}
      </div>
      {error ? <span className="mt-1 block text-xs font-normal text-red-600 dark:text-red-400">{error}</span> : hint ? <span className="mt-1 block text-xs font-normal text-muted-foreground">{hint}</span> : null}
    </label>
  );
}

export default function RegisterPage() {
  const router = useRouter();
  const t = useT();
  const setTokens = useAuthStore((state) => state.setTokens);
  const clearUser = useSessionStore((state) => state.clear);
  const toast = useUiStore((state) => state.toast);
  const [form, setForm] = useState<RegisterPayload>(EMPTY);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  function update(key: keyof RegisterPayload, value: string) {
    setForm((current) => ({ ...current, [key]: value }));
    if (errors[key]) setErrors((current) => ({ ...current, [key]: "" }));
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    setErrors({});
    setFormError(null);
    try {
      const result = await authApi.register({ ...form, email: form.email.trim(), company_name: form.company_name.trim() });
      // Same storage as login: access in memory, refresh persisted.
      clearUser();
      setTokens({ access: result.access, refresh: result.refresh });
      toast({ title: t("register.welcome"), tone: "success" });
      router.replace("/dashboard");
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.status === 429) setFormError(t("register.tooMany"));
        else if (error.status === 0) setFormError(t("auth.networkError"));
        else if (error.status === 400 && Object.keys(error.fieldErrors).length > 0) {
          setErrors(error.fieldErrors);
          // Errors for keys that have no input of their own still need a home.
          const known = Object.keys(EMPTY);
          const stray = Object.entries(error.fieldErrors).filter(([key]) => !known.includes(key));
          if (stray.length) setFormError(stray.map(([, message]) => message).join(" "));
        } else setFormError(error.status === 403 ? error.friendlyMessage || t("register.closed") : error.status === 400 ? error.friendlyMessage : t("register.failed"));
      } else setFormError(t("register.failed"));
    } finally {
      setSubmitting(false);
    }
  }

  const iconClass = "h-4 w-4";

  return (
    <main className="login-canvas relative min-h-screen overflow-hidden px-6 py-8 lg:px-10">
      <div className="pointer-events-none absolute -left-40 -top-40 h-[32rem] w-[32rem] rounded-full bg-primary/15 blur-3xl" />
      <div className="pointer-events-none absolute -right-32 top-1/3 h-[34rem] w-[34rem] rounded-full bg-violet-400/15 blur-3xl" />

      <div className="relative mx-auto flex min-h-[calc(100vh-4rem)] w-full max-w-[92rem] flex-col">
        <header className="mb-8 flex items-center justify-between gap-4">
          <Link href="/login" aria-label={t("auth.signInLink")}>
            <Wordmark />
          </Link>
          <LanguageSwitcher />
        </header>

        <div className="flex flex-1 items-center justify-center pb-6">
          <section className="login-rise w-full max-w-xl rounded-2xl border border-border bg-card/95 p-7 shadow-2xl shadow-indigo-500/10 backdrop-blur-xl sm:p-8">
            <h1 className="text-3xl font-semibold tracking-tight text-foreground sm:text-[2rem]">{t("register.title")}</h1>
            <p className="mt-3 text-sm leading-6 text-muted-foreground">{t("register.description")}</p>

            <form className="mt-8 space-y-5" onSubmit={onSubmit}>
              <Field label={t("register.companyName")} error={errors.company_name} icon={<Building2 className={iconClass} />}>
                <Input className="h-11 pl-10" value={form.company_name} onChange={(event) => update("company_name", event.target.value)} autoComplete="organization" placeholder="Orzu Savdo" required aria-invalid={!!errors.company_name} />
              </Field>
              <div className="grid gap-5 sm:grid-cols-2">
                <Field label={t("register.firstName")} error={errors.first_name} icon={<User className={iconClass} />}>
                  <Input className="h-11 pl-10" value={form.first_name} onChange={(event) => update("first_name", event.target.value)} autoComplete="given-name" required aria-invalid={!!errors.first_name} />
                </Field>
                <Field label={t("register.lastName")} error={errors.last_name} icon={<User className={iconClass} />}>
                  <Input className="h-11 pl-10" value={form.last_name} onChange={(event) => update("last_name", event.target.value)} autoComplete="family-name" required aria-invalid={!!errors.last_name} />
                </Field>
              </div>
              <div className="grid gap-5 sm:grid-cols-2">
                <Field label={t("register.phone")} error={errors.phone} icon={<Phone className={iconClass} />}>
                  <Input className="h-11 pl-10" type="tel" value={form.phone} onChange={(event) => update("phone", event.target.value)} autoComplete="tel" placeholder="+998 90 123 45 67" required aria-invalid={!!errors.phone} />
                </Field>
                <Field label={t("register.email")} error={errors.email} icon={<Mail className={iconClass} />}>
                  <Input className="h-11 pl-10" type="email" value={form.email} onChange={(event) => update("email", event.target.value)} autoComplete="email" placeholder="example@company.uz" required aria-invalid={!!errors.email} />
                </Field>
              </div>
              <Field label={t("register.password")} error={errors.password} hint={t("register.passwordHint")} icon={<Lock className={iconClass} />}>
                <Input
                  className="h-11 pl-10 pr-11"
                  type={showPassword ? "text" : "password"}
                  value={form.password}
                  onChange={(event) => update("password", event.target.value)}
                  autoComplete="new-password"
                  minLength={8}
                  required
                  aria-invalid={!!errors.password}
                />
                <button
                  type="button"
                  className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition duration-[var(--motion-fast)] hover:bg-muted hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
                  onClick={() => setShowPassword((value) => !value)}
                  aria-label={showPassword ? t("auth.hidePassword") : t("auth.showPassword")}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </Field>

              {formError ? (
                <p role="alert" className="animate-[toast-in_var(--motion-fast)_ease-out] rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
                  {formError}
                </p>
              ) : null}

              <Button
                className="group mt-2 h-12 w-full justify-between border-0 bg-gradient-to-r from-primary to-violet-500 text-base text-white shadow-lg shadow-primary/25 hover:brightness-110"
                type="submit"
                loading={submitting}
              >
                <span className="mx-auto">{submitting ? t("register.submitting") : t("register.submit")}</span>
                {submitting ? null : <ArrowRight className="h-5 w-5 transition-transform duration-[var(--motion-fast)] group-hover:translate-x-0.5" />}
              </Button>
            </form>

            <p className="mt-6 text-center text-sm text-muted-foreground">
              {t("auth.haveAccount")}{" "}
              <Link href="/login" className="font-semibold text-primary underline-offset-4 hover:underline">
                {t("auth.signInLink")}
              </Link>
            </p>
          </section>
        </div>
      </div>
    </main>
  );
}
