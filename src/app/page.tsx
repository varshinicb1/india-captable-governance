import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE_NAME, validateSessionToken } from "@/lib/security/auth";
import { MarketingWebsite } from "@/components/marketing-website";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (await validateSessionToken(token).catch(() => null)) {
    redirect("/dashboard");
  }
  return <MarketingWebsite />;
}
