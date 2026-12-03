import type { Metadata } from "next";
import { StatusBoard } from "@/components/status/status-board";

export const metadata: Metadata = {
  title: "System status",
  description: "Is Stakethread up? Live checks of the app and database, refreshed every minute.",
  alternates: { canonical: "/status" },
};

export default function StatusPage() {
  return <StatusBoard />;
}
