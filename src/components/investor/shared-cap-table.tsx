import type { SharedCapTable } from "@/lib/investor/categories";
import { fmtInrCompact, fmtNum } from "@/lib/format";

/** The names-and-holdings cap table shown to investors and share-link viewers. No PAN, address or price paid. */
export function SharedCapTableView({ table }: { table: SharedCapTable }) {
  if (table.rows.length === 0 && table.optionPoolShares === 0) {
    return <p className="text-[14px] text-fg-muted">No holdings are recorded yet.</p>;
  }
  const rows = [
    ...table.rows.map((r) => ({
      name: r.holder,
      sub: `${r.holding}${r.shares === 0 && r.principalInr ? ", amount to convert" : ""}`,
      main: r.shares > 0 ? fmtNum(r.shares) : r.principalInr ? fmtInrCompact(r.principalInr) : "—",
      pct: r.shares > 0 ? `${r.fdPct.toFixed(2)}%` : "",
    })),
    ...(table.optionPoolShares > 0
      ? [{ name: "Employee option pool", sub: "Granted and not yet granted", main: fmtNum(table.optionPoolShares), pct: `${table.optionPoolPct.toFixed(2)}%` }]
      : []),
  ];
  return (
    <div>
      <p className="mb-2 text-[13px] text-fg-muted">Shares as converted, with the fully diluted percentage. Debentures and iSAFEs show the amount waiting to convert.</p>
      <ul className="divide-y divide-line">
        {rows.map((r, i) => (
          <li key={`${r.name}-${i}`} className="flex items-start justify-between gap-4 py-2.5">
            <div className="min-w-0">
              <p className="text-[14px] text-fg">{r.name}</p>
              <p className="text-[13px] text-fg-muted">{r.sub}</p>
            </div>
            <div className="shrink-0 text-right">
              <p className="font-num text-[14px] text-fg">{r.main}</p>
              {r.pct && <p className="font-num text-[13px] text-fg-muted">{r.pct}</p>}
            </div>
          </li>
        ))}
        <li className="flex items-start justify-between gap-4 border-t border-line-strong py-2.5">
          <p className="text-[14px] font-medium text-fg">Total, fully diluted</p>
          <div className="shrink-0 text-right">
            <p className="font-num text-[14px] font-medium text-fg">{fmtNum(table.totalFdShares)}</p>
            <p className="font-num text-[13px] text-fg-muted">100%</p>
          </div>
        </li>
      </ul>
    </div>
  );
}
