import { Suspense } from "react";
import { AuthSecurityConsole } from "@/components/auth-security-console";

export const dynamic = "force-dynamic";

export default function AuthPage() {
  return (
    <Suspense fallback={<div className="mx-auto max-w-xl px-4 py-16 text-center text-xs text-zinc-500">Loading sign-in…</div>}>
      <AuthSecurityConsole />
    </Suspense>
  );
}
