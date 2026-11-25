"use client";

import { AlertTriangle } from "lucide-react";
import { Button, Card } from "@/components/ui/primitives";

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="mx-auto max-w-lg px-4 py-20">
      <Card className="p-8 text-center space-y-4">
        <div className="mx-auto h-12 w-12 rounded-2xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 flex items-center justify-center">
          <AlertTriangle className="h-6 w-6" />
        </div>
        <h2 className="text-lg font-semibold">Something went wrong</h2>
        <p className="text-xs text-zinc-500 leading-relaxed">{error.message || "Unexpected application error."}</p>
        <Button onClick={reset}>Try again</Button>
      </Card>
    </div>
  );
}
