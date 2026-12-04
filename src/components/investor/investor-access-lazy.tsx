"use client";

import dynamic from "next/dynamic";

/** Loads in the browser only, which keeps the admin form out of the Worker bundle. */
export const InvestorAccessAdmin = dynamic(() => import("./investor-access-admin"), {
  ssr: false,
  loading: () => <div className="skeleton h-96 rounded-2xl" />,
});
