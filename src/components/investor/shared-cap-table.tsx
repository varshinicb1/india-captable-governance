import type { SharedCapTable } from "@/lib/investor/categories";
import { fmtInrCompact, fmtNum } from "@/lib/format";

/** The names-and-holdings cap table shown to investors and share-link viewers. No PAN, address or price paid. */
export function SharedCapTableView({ table }: { table: SharedCapTable }) {
  if (table.rows.length === 0 && table.optionPoolShares === 0) {
    return <p className="text-[14px] text-fg-muted">No holdings are recorded yet.</p>;
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[480px] border-collapse text-[14px]">
        <thead>
          <tr className="border-b border-line text-left text-[13px] text-fg-muted">
            <th className="py-2 pr-3 font-medium">Holder</th>
            <th className="py-2 pr-3 font-medium">Holding</th>
            <th className="py-2 pr-3 text-right font-medium">Shares (as converted)</th>
            <th className="py-2 text-right font-medium">Fully diluted</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {table.rows.map((r, i) => (
            <tr key={`${r.holder}-${r.holding}-${i}`}>
              <td className="py-2.5 pr-3 text-fg">{r.holder}</td>
              <td className="py-2.5 pr-3 text-fg-secondary">{r.holding}</td>
              <td className="py-2.5 pr-3 text-right font-num text-fg">
                {r.shares > 0 ? fmtNum(r.shares) : r.principalInr ? `${fmtInrCompact(r.principalInr)} to convert` : "—"}
              </td>
              <td className="py-2.5 text-right font-num text-fg">{r.shares > 0 ? `${r.fdPct.toFixed(2)}%` : "—"}</td>
            </tr>
          ))}
          {table.optionPoolShares > 0 && (
            <tr>
              <td className="py-2.5 pr-3 text-fg">Employee option pool</td>
              <td className="py-2.5 pr-3 text-fg-secondary">Granted and not yet granted</td>
              <td className="py-2.5 pr-3 text-right font-num text-fg">{fmtNum(table.optionPoolShares)}</td>
              <td className="py-2.5 text-right font-num text-fg">{table.optionPoolPct.toFixed(2)}%</td>
            </tr>
          )}
        </tbody>
        <tfoot>
          <tr className="border-t border-line-strong">
            <td className="py-2.5 pr-3 font-medium text-fg" colSpan={2}>
              Total, fully diluted
            </td>
            <td className="py-2.5 pr-3 text-right font-num font-medium text-fg">{fmtNum(table.totalFdShares)}</td>
            <td className="py-2.5 text-right font-num font-medium text-fg">100%</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
