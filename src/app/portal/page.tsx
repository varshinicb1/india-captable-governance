import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

/** The old portal page is now Account settings. */
export default function PortalPage() {
  redirect("/account");
}
