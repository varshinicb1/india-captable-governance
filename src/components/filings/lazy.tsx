"use client";

import dynamic from "next/dynamic";

/**
 * The secretarial desk and extensions admin run only in the browser: they are pure calculations over data the
 * page already sends, and keeping them out of server rendering keeps the Cloudflare Worker under its size limit.
 */
const Loading = () => <div className="page text-sm text-fg-muted">Loading…</div>;

export const SecretarialDeskLazy = dynamic(() => import("./secretarial-desk").then((m) => m.SecretarialDesk), { ssr: false, loading: Loading });
export const DueDateExtensionsLazy = dynamic(() => import("./due-date-extensions").then((m) => m.DueDateExtensions), { ssr: false, loading: Loading });
export const DisclosureFormLazy = dynamic(() => import("./disclosure-form").then((m) => m.DisclosureForm), { ssr: false, loading: Loading });
