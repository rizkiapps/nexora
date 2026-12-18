"use client";

import { useActionState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { login, setLoginLocale, type LoginState } from "@/app/actions/auth";
import { ErrorState } from "@/components/ui/States";

export function LoginForm({
  next,
  locale,
  labels,
}: {
  next?: string;
  locale: "id" | "en";
  labels: Record<"title" | "email" | "password" | "submit" | "submitting" | "invalid" | "locked", string>;
}) {
  const [state, action, pending] = useActionState<LoginState, FormData>(login, undefined);
  const [, start] = useTransition();
  const router = useRouter();

  return (
    <form action={action} className="space-y-4" noValidate>
      <h1 className="sr-only">{labels.title}</h1>
      {state?.error && (
        <ErrorState title={state.error === "locked" ? labels.locked.replace("{m}", String(state.minutes ?? 15)) : labels.invalid} />
      )}
      {next && <input type="hidden" name="next" value={next} />}
      <div>
        <label htmlFor="email" className="label">
          {labels.email}
        </label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="username"
          required
          defaultValue={state?.email}
          className="input"
          autoFocus
        />
      </div>
      <div>
        <label htmlFor="password" className="label">
          {labels.password}
        </label>
        <input id="password" name="password" type="password" autoComplete="current-password" required className="input" />
      </div>
      <button type="submit" className="btn btn-primary w-full !h-10" disabled={pending}>
        {pending ? labels.submitting : labels.submit}
      </button>
      <div className="flex justify-center gap-1 pt-1 text-[12px]">
        {(["id", "en"] as const).map((l) => (
          <button
            key={l}
            type="button"
            className={`rounded-md px-2 py-0.5 ${l === locale ? "font-bold text-fg" : "text-muted hover:text-fg"}`}
            aria-pressed={l === locale}
            onClick={() =>
              start(async () => {
                await setLoginLocale(l);
                router.refresh();
              })
            }
          >
            {l === "id" ? "Bahasa Indonesia" : "English"}
          </button>
        ))}
      </div>
    </form>
  );
}
