import { Suspense } from "react";
import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { getT } from "@/lib/i18n/server";

async function Content({ searchParams }: { searchParams: PageProps<"/forbidden">["searchParams"] }) {
  const { t } = await getT();
  const sp = await searchParams;
  const need = typeof sp.need === "string" ? sp.need.replace(/[^a-z_:]/g, "") : "";
  return (
    <div className="glass max-w-md rounded-2xl p-8 text-center">
      <ShieldAlert size={36} className="mx-auto text-neg" />
      <h1 className="mt-3 text-lg font-semibold">{t("forbidden.title")}</h1>
      <p className="mt-2 text-[13.5px] text-muted">{t("forbidden.body", { need })}</p>
      <Link href="/" className="btn mt-5">
        {t("common.back")}
      </Link>
    </div>
  );
}

export default function ForbiddenPage(props: PageProps<"/forbidden">) {
  return (
    <>
      <div className="wallpaper wall-aurora" aria-hidden />
      <main className="flex min-h-screen items-center justify-center p-4">
        <Suspense>
          <Content searchParams={props.searchParams} />
        </Suspense>
      </main>
    </>
  );
}
