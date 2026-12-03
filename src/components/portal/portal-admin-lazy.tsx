"use client";

import dynamic from "next/dynamic";

/** Admin portal widgets load in the browser only, which keeps them out of the Worker bundle. */
const skeleton = () => <div className="skeleton h-40 rounded-2xl" />;
export const RequestInbox = dynamic(() => import("./request-inbox"), { ssr: false, loading: skeleton });
export const UpdateComposer = dynamic(() => import("./update-composer").then((m) => m.UpdateComposer), { ssr: false, loading: skeleton });
