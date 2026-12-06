"use client";

import { useState } from "react";
import { Printer } from "lucide-react";
import { toast } from "sonner";
import { logGeneratedDocument } from "@/lib/audit/client";

/** Prints the certificates on screen, after recording the print on the audit trail. */
export function PrintCertificatesButton({
  startupSlug,
  holder,
  count,
  own = false,
}: {
  startupSlug: string;
  holder?: string | null;
  count: number;
  /** An investor printing their own certificates (needs only their own holdings). */
  own?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className="btn btn-primary"
      disabled={busy || count === 0}
      onClick={async () => {
        setBusy(true);
        try {
          await logGeneratedDocument({
            kind: own ? "own_share_certificates" : "share_certificates",
            title: `${count} share certificate${count === 1 ? "" : "s"} (SH-1)${holder ? ` for ${holder}` : ""}`,
            format: "print",
            startupSlug,
          });
        } catch (err) {
          toast.error(err instanceof Error ? err.message : "Printing stopped.");
          setBusy(false);
          return;
        }
        setBusy(false);
        document.body.classList.add("print-certs");
        const done = () => {
          document.body.classList.remove("print-certs");
          window.removeEventListener("afterprint", done);
        };
        window.addEventListener("afterprint", done);
        window.print();
      }}
    >
      <Printer className="h-4 w-4" />
      Print or save as PDF
    </button>
  );
}
