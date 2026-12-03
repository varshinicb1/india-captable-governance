"use client";

import dynamic from "next/dynamic";

/**
 * Board screens load in the browser only. Keeping them out of server rendering keeps them out of the
 * Cloudflare Worker bundle, which is close to the free plan's 3 MB limit.
 */
const loading = () => <div className="page"><div className="skeleton h-72 rounded-2xl" /></div>;

export const BoardroomHubLazy = dynamic(() => import("@/components/ops/boardroom-hub").then((m) => m.BoardroomHub), { ssr: false, loading });
export const SignDocumentLazy = dynamic(() => import("./sign-document").then((m) => m.SignDocument), { ssr: false, loading });
