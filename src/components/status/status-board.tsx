"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Activity, CheckCircle2, CircleAlert, Database, Globe, RefreshCw, XCircle } from "lucide-react";
import { cn } from "@/components/ui/primitives";

type State = "checking" | "up" | "slow" | "down";
interface Check {
  id: string;
  label: string;
  detail: string;
  url: string;
  icon: typeof Globe;
}
interface Result {
  state: State;
  ms: number | null;
}

const CHECKS: Check[] = [
  { id: "app", label: "App and sign-in", detail: "Pages, sign-in and the API", url: "/api/health/live", icon: Globe },
  { id: "db", label: "Database", detail: "Your cap tables, registers and documents", url: "/api/health/ready?light=1", icon: Database },
];
const SLOW_MS = 2500;
const REFRESH_MS = 60_000;

async function probe(url: string): Promise<Result> {
  const started = performance.now();
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 10_000);
    const res = await fetch(url, { cache: "no-store", signal: ctrl.signal });
    clearTimeout(timer);
    const ms = Math.round(performance.now() - started);
    const body = (await res.json().catch(() => ({}))) as { ok?: boolean };
    if (!res.ok || body.ok === false) return { state: "down", ms };
    return { state: ms > SLOW_MS ? "slow" : "up", ms };
  } catch {
    return { state: "down", ms: null };
  }
}

const LABEL: Record<State, string> = { checking: "Checking…", up: "Working", slow: "Slow", down: "Not responding" };

export function StatusBoard() {
  const [results, setResults] = useState<Record<string, Result>>({});
  const [checkedAt, setCheckedAt] = useState<Date | null>(null);
  const [busy, setBusy] = useState(false);

  const run = useCallback(async () => {
    setBusy(true);
    const out = await Promise.all(CHECKS.map(async (c) => [c.id, await probe(c.url)] as const));
    setResults(Object.fromEntries(out));
    setCheckedAt(new Date());
    setBusy(false);
  }, []);

  useEffect(() => {
    // Defer the first probe so it does not run inside the effect body itself.
    const first = setTimeout(() => void run(), 0);
    const id = setInterval(() => {
      if (document.visibilityState === "visible") void run();
    }, REFRESH_MS);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [run]);

  const states = CHECKS.map((c) => results[c.id]?.state ?? "checking");
  const overall: State = states.includes("checking") ? "checking" : states.includes("down") ? "down" : states.includes("slow") ? "slow" : "up";
  const headline =
    overall === "checking"
      ? "Checking Stakethread…"
      : overall === "up"
        ? "Everything is working"
        : overall === "slow"
          ? "Working, but slower than usual"
          : "Part of Stakethread is down";

  return (
    <div className="page py-8 sm:py-10 px-4 sm:px-8">
      <div className="max-w-2xl">
        <p className="eyebrow flex items-center gap-2">
          <Activity className="h-4 w-4" aria-hidden /> System status
        </p>
        <div className="surface-card mt-4 flex items-center gap-4 p-5 sm:p-6" role="status" aria-live="polite">
          <StateIcon state={overall} large />
          <div className="min-w-0 flex-1">
            <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-fg">{headline}</h1>
            <p className="mt-1 text-sm text-fg-muted">
              {checkedAt ? `Checked at ${checkedAt.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}. Refreshes every minute.` : "Running live checks from your browser."}
            </p>
          </div>
          <button type="button" onClick={() => void run()} disabled={busy} className="btn btn-secondary btn-icon shrink-0" aria-label="Check again">
            <RefreshCw className={cn("h-4 w-4", busy && "animate-spin")} aria-hidden />
          </button>
        </div>

        <ul className="mt-4 grid gap-3">
          {CHECKS.map((c) => {
            const r = results[c.id];
            const state = r?.state ?? "checking";
            return (
              <li key={c.id} className="surface-card flex items-center gap-3 p-4">
                <c.icon className="h-5 w-5 shrink-0 text-fg-muted" aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] font-semibold text-fg">{c.label}</p>
                  <p className="text-sm text-fg-muted">{c.detail}</p>
                </div>
                <div className="flex shrink-0 items-center gap-2 text-sm">
                  {r?.ms != null && <span className="tabular-nums text-fg-muted">{r.ms} ms</span>}
                  <StateIcon state={state} />
                  <span className={cn("font-semibold", state === "down" ? "text-late" : state === "slow" ? "text-due" : "text-fg")}>{LABEL[state]}</span>
                </div>
              </li>
            );
          })}
        </ul>

        <div className="mt-6 text-sm text-fg-muted space-y-2">
          <p>
            We also check the app every 10 minutes from outside, and browser errors are reported to us automatically (without your data).
          </p>
          <p>
            Something broken that shows as working here? <Link href="/contact" className="font-semibold text-fg hover:underline">Tell us</Link>.
          </p>
        </div>
      </div>
    </div>
  );
}

function StateIcon({ state, large }: { state: State; large?: boolean }) {
  const size = large ? "h-9 w-9" : "h-[18px] w-[18px]";
  if (state === "up") return <CheckCircle2 className={cn(size, "text-pos")} aria-hidden />;
  if (state === "slow") return <CircleAlert className={cn(size, "text-due")} aria-hidden />;
  if (state === "down") return <XCircle className={cn(size, "text-late")} aria-hidden />;
  return <RefreshCw className={cn(size, "text-fg-muted animate-spin")} aria-hidden />;
}
