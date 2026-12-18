import { Suspense } from "react";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { getCurrentUser } from "@/lib/auth/current";
import { getT } from "@/lib/i18n/server";
import { LoginForm } from "./LoginForm";
import { LogoMark } from "@/components/shell/Logo";

export const metadata: Metadata = { title: "Login" };

async function LoginContent({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  if (await getCurrentUser()) redirect("/");
  const { t, locale } = await getT();
  const sp = await searchParams;
  const next = typeof sp.next === "string" ? sp.next : undefined;

  return (
    <div className="glass w-full max-w-[400px] rounded-[22px] p-8">
      <div className="mb-7 flex flex-col items-center text-center">
        <LogoMark size={52} />
        <div className="mt-3 font-[family-name:var(--font-display)] text-[26px] font-bold tracking-[0.22em]">NEXORA</div>
        <div className="mt-0.5 text-[12px] text-muted">{t("app.fullName")}</div>
        <div className="gold-rule mx-auto mt-3" />
      </div>
      <LoginForm
        next={next}
        locale={locale}
        labels={{
          title: t("auth.title"),
          email: t("auth.email"),
          password: t("auth.password"),
          submit: t("auth.submit"),
          submitting: t("auth.submitting"),
          invalid: t("auth.invalid"),
          locked: t("auth.locked", { m: "{m}" }),
        }}
      />
      <p className="mt-6 text-center text-[11.5px] italic text-faint">{t("app.tagline")}</p>
    </div>
  );
}

export default function LoginPage(props: PageProps<"/login">) {
  return (
    <>
      <div className="wallpaper wall-aurora" aria-hidden />
      <main className="flex min-h-screen items-center justify-center p-4">
        <Suspense fallback={<div className="glass h-[460px] w-full max-w-[400px] rounded-[22px]" />}>
          <LoginContent searchParams={props.searchParams} />
        </Suspense>
      </main>
    </>
  );
}
