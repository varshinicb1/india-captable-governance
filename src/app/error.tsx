"use client";

import { useEffect } from "react";
import { ServiceRecovery } from "@/components/recovery/ServiceRecovery";
import { reportClientError } from "@/components/pwa/error-reporter";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    reportClientError("render", error.message, { stack: error.stack, digest: error.digest });
  }, [error]);
  return (
    <ServiceRecovery
      mode="error"
      productName="Stakethread"
      digest={error.digest}
      onRetry={reset}
    />
  );
}
