import { UNIX_INSTALLER } from "@/lib/desktop/install-unix.sh";
import { WINDOWS_INSTALLER } from "@/lib/desktop/install-windows.ps1";

// One-line installers for the firm desktop app. People use the short addresses, rewritten here in next.config.ts:
//   curl -fsSL https://stakethread.mldynamic.com/install.sh | sh          (Mac, Linux)  -> /api/desktop-install/unix
//   irm https://stakethread.mldynamic.com/install/windows.ps1 | iex       (Windows)     -> /api/desktop-install/windows
export const dynamic = "force-dynamic";

const SCRIPTS: Record<string, { body: string; type: string }> = {
  unix: { body: UNIX_INSTALLER, type: "text/x-shellscript; charset=utf-8" },
  // text/plain makes Invoke-RestMethod return the script as one string for "| iex".
  windows: { body: WINDOWS_INSTALLER, type: "text/plain; charset=utf-8" },
};

export async function GET(_req: Request, ctx: { params: Promise<{ os: string }> }) {
  const script = SCRIPTS[(await ctx.params).os];
  if (!script) return new Response("Not found", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
  return new Response(script.body, {
    headers: { "content-type": script.type, "cache-control": "public, max-age=300", "x-content-type-options": "nosniff" },
  });
}
