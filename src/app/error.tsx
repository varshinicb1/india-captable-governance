"use client";

import { ServiceRecovery } from "@/components/recovery/ServiceRecovery";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <ServiceRecovery
      mode="error"
      productName="Stakethread"
      digest={error.digest}
      onRetry={reset}
    />
  );
}
