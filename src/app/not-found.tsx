import Link from "next/link";
import { Card } from "@/components/ui/primitives";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-lg px-4 py-20">
      <Card className="p-8 text-center space-y-4">
        <p className="text-xs font-semibold uppercase tracking-widest text-zinc-400">404</p>
        <h2 className="text-xl font-semibold tracking-tight">Workspace or Link Not Found</h2>
        <p className="text-xs text-zinc-500 leading-relaxed">
          The requested synthetic startup client or simulated data-room share token does not exist.
        </p>
        <div>
          <Link
            href="/"
            className="inline-flex items-center justify-center rounded-full bg-[#0071e3] dark:bg-[#2997ff] text-white dark:text-zinc-950 px-4 py-2 text-xs font-medium hover:opacity-90 transition"
          >
            Back to CA/CS Firm Workspace
          </Link>
        </div>
      </Card>
    </div>
  );
}
