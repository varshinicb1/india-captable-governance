"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import type { StartupRow } from "@/lib/queries";
import type { FilingPack } from "@/lib/filings/packs";
import { PackList, QueueSummary, type PackItem } from "@/components/filings/pack-list";
import { cn } from "@/components/ui/primitives";

export function FilingsTab({
  startup,
  packs,
  onRefresh,
}: {
  startup: StartupRow;
  packs: FilingPack[];
  onRefresh: () => Promise<void>;
}) {
  const [show, setShow] = useState<"open" | "all">("open");
  const company = useMemo(
    () => ({
      slug: startup.slug,
      name: startup.name,
      cin: startup.cin,
      faceValueInr: startup.faceValueInr,
      authorisedShares: startup.authorisedShares,
      city: startup.city,
      state: startup.state,
    }),
    [startup],
  );
  const items: PackItem[] = packs.map((pack) => ({ company, pack }));
  const visible = show === "open" ? items.filter((i) => i.pack.status !== "filed") : items;

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="max-w-2xl">
          <h2 className="text-lg font-semibold tracking-[-0.015em] text-fg">MCA and FEMA filing packs</h2>
          <p className="text-xs text-fg-muted mt-0.5">
            Generated from the registers: every allotment raises PAS-3 and MGT-14, non-resident investors add FC-GPR, cross-border transfers add
            FC-TRS, and capital headroom raises SH-7. Each pack is prefilled and checked; a CS reviews and files it.{" "}
            <Link href="/filings" className="underline underline-offset-2 hover:text-fg">
              See all clients
            </Link>
            {" · "}
            <Link href={`/filings/${startup.slug}`} className="underline underline-offset-2 hover:text-fg">
              Secretarial desk: directors, DIR-3 KYC, late fees, annual filings
            </Link>
          </p>
        </div>
        <div className="inline-flex rounded-md bg-fg/[0.045] p-0.5 text-xs shrink-0" role="tablist" aria-label="Show">
          {(
            [
              ["open", `Open (${items.filter((i) => i.pack.status !== "filed").length})`],
              ["all", `All (${items.length})`],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              role="tab"
              aria-selected={show === k}
              onClick={() => setShow(k)}
              className={cn("rounded px-3 py-1.5 font-medium cursor-pointer", show === k ? "bg-surface text-fg shadow-[0_1px_2px_rgba(0,0,0,0.06)]" : "text-fg-muted hover:text-fg")}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <QueueSummary items={items} />
      <PackList
        items={visible}
        onChanged={onRefresh}
        emptyText={show === "open" && items.length ? "Everything here is filed." : undefined}
      />
    </div>
  );
}
