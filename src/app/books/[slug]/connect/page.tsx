import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ConnectForm } from "@/components/books/connect-form";
import { TestModeLine } from "@/components/books/test-mode-line";
import { mycaNotice } from "@/lib/books/config";
import { requirePageBooks } from "@/lib/books/page";
import { opsCompanyForStartup } from "@/lib/ops/company-link";
import { getLetterhead } from "@/lib/ops/store";
import { INDIAN_STATES } from "@/lib/templates/context";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Add books" };

const TYPE_OF: Record<string, string> = { private: "company", opc: "company", llp: "llp" };

export default async function ConnectBooksPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { ctx, access } = await requirePageBooks(slug, `/books/${slug}/connect`);
  if (access.role !== "owner") redirect(`/books/${slug}`);
  const startup = ctx.startup!;
  const notice = mycaNotice();
  const opsId = await opsCompanyForStartup(startup.firmId, startup.id);
  const gstin = opsId ? (await getLetterhead(opsId)).gstin : "";
  return (
    <div className="page space-y-6">
      <header className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between lg:gap-8">
        <div className="min-w-0 max-w-2xl">
          <p className="eyebrow">{access.name}</p>
          <h1 className="page-title mt-1 text-fg">{access.linked ? "Books setup" : "Add books"}</h1>
          <p className="mt-2 text-[15px] text-fg-secondary">
            MyCA uses these answers to pick the right returns and dates. Check them with your CA if you aren&apos;t sure.
          </p>
        </div>
        <TestModeLine className="lg:pb-1" />
      </header>
      {notice ? (
        <ConnectForm
          slug={slug}
          companyName={access.name}
          linked={access.linked}
          noticeUrl={notice.url}
          states={INDIAN_STATES}
          defaults={{
            state: INDIAN_STATES.find((s) => s.toLowerCase() === startup.state.trim().toLowerCase()) ?? "",
            entityType: TYPE_OF[startup.entityType ?? ""] ?? "",
            gstin,
          }}
        />
      ) : (
        <section className="surface-card max-w-2xl p-5 sm:p-6">
          <h2 className="section-title">Not ready to connect yet</h2>
          <p className="mt-2 text-[15px] text-fg-secondary">You need to read MyCA&apos;s privacy notice before adding books, and it hasn&apos;t been set up yet.</p>
        </section>
      )}
    </div>
  );
}
