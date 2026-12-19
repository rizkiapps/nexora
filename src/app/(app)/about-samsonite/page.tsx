import type { Metadata } from "next";
import { ExternalLink, FileDown, FileText } from "lucide-react";
import { can, requirePermission } from "@/lib/auth/current";
import { getT } from "@/lib/i18n/server";
import { ABOUT_BODY, ABOUT_COVER, ABOUT_DOCX, anchorOf } from "@/lib/about-samsonite";
import { PageHeader } from "@/components/ui/PageHeader";

export const metadata: Metadata = { title: "About Samsonite" };

export default async function AboutSamsonitePage() {
  const user = await requirePermission("knowledge", "view");
  const { t } = await getT();
  const toc = ABOUT_BODY.filter((b) => b.type === "h1" && "text" in b && !/^DAFTAR ISI$/i.test(b.text)) as { text: string }[];
  const canDownload = can(user, "knowledge", "export");

  return (
    <>
      <PageHeader
        title={t("nav.aboutSamsonite")}
        subtitle={t("about.subtitle")}
        crumbs={[{ label: t("nav.home"), href: "/" }, { label: t("nav.aboutSamsonite") }]}
        actions={
          canDownload && (
            <div className="flex flex-wrap gap-2">
              <a className="btn" href={ABOUT_DOCX} download="Sejarah_Lengkap_Samsonite_Group.docx">
                <FileDown size={16} aria-hidden /> Word
              </a>
              <a className="btn" href="/api/about/pdf" download>
                <FileText size={16} aria-hidden /> PDF
              </a>
            </div>
          )
        }
      />

      <section className="panel mb-5 overflow-hidden">
        <div className="bg-[linear-gradient(135deg,#0b1a3f,#1d47c2)] px-6 py-10 text-white sm:px-10">
          <div className="text-[13px] font-bold tracking-[0.3em] text-[#f0d79a]">{ABOUT_COVER.slice(0, 2).join(" ")}</div>
          <h1 className="mt-2 text-[24px] font-bold leading-tight sm:text-[30px]">{ABOUT_COVER[2]}</h1>
          <div className="mt-3 text-[15px] font-semibold text-white/85">{ABOUT_COVER[3]}</div>
          <p className="mt-2 max-w-2xl text-[13px] text-white/70">{ABOUT_COVER.slice(4).join(" ")}</p>
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-[240px_1fr]">
        <nav aria-label={t("about.toc")} className="panel h-fit p-4 lg:sticky lg:top-4">
          <div className="mb-2 text-[11px] font-bold uppercase tracking-[0.1em] text-muted">{t("about.toc")}</div>
          <ol className="space-y-1 text-[13px]">
            {toc.map((h) => (
              <li key={h.text}>
                <a href={`#${anchorOf(h.text)}`} className="block rounded-md px-2 py-1 hover:bg-panel-2 hover:text-sapphire">
                  {h.text}
                </a>
              </li>
            ))}
          </ol>
        </nav>

        <article className="panel min-w-0 p-5 sm:p-8">
          {ABOUT_BODY.map((b, i) => {
            if (b.type === "table") {
              const [head, ...rows] = b.rows;
              return (
                <div key={i} className="my-4 overflow-x-auto rounded-xl border border-line">
                  <table className="table">
                    <thead>
                      <tr>
                        {head.map((c, j) => (
                          <th key={j}>{c}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((r, k) => (
                        <tr key={k}>
                          {r.map((c, j) => (
                            <td key={j} className={`wrap ${j === 0 ? "font-semibold" : ""}`}>
                              {c}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              );
            }
            if (/^DAFTAR ISI$/i.test(b.text)) return null;
            if (b.type === "h1")
              return (
                <h2 key={i} id={anchorOf(b.text)} className="mb-3 mt-8 scroll-mt-4 border-b border-line pb-2 text-[18px] font-bold text-fg first:mt-0">
                  {b.text}
                </h2>
              );
            if (b.type === "h2")
              return (
                <h3 key={i} className="mb-2 mt-6 text-[15.5px] font-bold text-sapphire">
                  {b.text}
                </h3>
              );
            if (b.type === "h3")
              return (
                <h4 key={i} className="mb-1.5 mt-4 text-[14px] font-semibold">
                  {b.text}
                </h4>
              );
            if (b.type === "li")
              return (
                <p key={i} className="my-1 flex gap-2 pl-1 text-[14px] leading-relaxed">
                  <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-gold" aria-hidden />
                  <span>{b.text.replace(/^\d+\.\s*/, "")}</span>
                </p>
              );
            if (/^REFERENSI FOTO:/i.test(b.text))
              return (
                <p key={i} className="my-3 rounded-lg bg-panel-2 px-3 py-2 text-[12.5px] text-muted">
                  {b.href ? (
                    <a href={b.href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 hover:text-sapphire hover:underline">
                      <ExternalLink size={13} aria-hidden /> {b.text}
                    </a>
                  ) : (
                    b.text
                  )}
                </p>
              );
            return (
              <p key={i} className="my-2.5 text-[14px] leading-relaxed">
                {b.href ? (
                  <a href={b.href} target="_blank" rel="noopener noreferrer" className="text-sapphire hover:underline">
                    {b.text}
                  </a>
                ) : (
                  b.text
                )}
              </p>
            );
          })}
        </article>
      </div>
    </>
  );
}
