"use client";

import { Printer } from "lucide-react";

export function PrintCertificatesButton() {
  return (
    <button
      type="button"
      className="btn btn-primary"
      onClick={() => {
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
