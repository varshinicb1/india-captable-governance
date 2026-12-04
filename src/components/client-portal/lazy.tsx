"use client";

// Client-only, so none of the portal UI ends up in the Cloudflare Worker bundle.
import dynamic from "next/dynamic";

const Skeleton = () => <div className="skeleton h-72 rounded-2xl" aria-busy />;

export const ClientPortalLazy = dynamic(() => import("./client-portal"), { ssr: false, loading: Skeleton });
export const PortalsPanelLazy = dynamic(() => import("./portals-panel"), { ssr: false, loading: Skeleton });
