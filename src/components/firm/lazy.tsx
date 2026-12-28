"use client";

// The firm workspace only matters in the browser. Loading it client-side keeps it out of the
// Cloudflare Worker bundle (free plan: 3 MiB).
import dynamic from "next/dynamic";

const Skeleton = () => (
  <div className="page space-y-4" aria-busy>
    <div className="skeleton h-9 w-64 rounded-xl" />
    <div className="skeleton h-72 rounded-2xl" />
  </div>
);

export const PracticeWorkspaceLazy = dynamic(() => import("./practice-workspace"), { ssr: false, loading: Skeleton });
export const FirmTodayLazy = dynamic(() => import("./firm-today"), { ssr: false, loading: Skeleton });
export const ClientRequestsLazy = dynamic(() => import("./client-requests"), { ssr: false, loading: Skeleton });
