/**
 * Malware scanning.
 *
 * Every upload already passes the content rules in policy.ts (no executables, macros,
 * PDF scripts or launch actions). When CLAMAV_HOST is set, the bytes are also streamed
 * to a ClamAV daemon (free and open source; run the official clamav/clamav image
 * next to the app) using the INSTREAM protocol, and anything it flags is rejected.
 *
 * If ClamAV is configured but unreachable, uploads fail closed unless
 * CLAMAV_FAIL_OPEN=true. ClamAV needs a long-running daemon, so this applies to
 * self-hosted Node deployments; on Cloudflare Workers leave CLAMAV_HOST unset.
 */
export type ScanResult =
  | { status: "clean"; engine: "clamav" | "rules"; detail: string }
  | { status: "infected"; engine: "clamav"; detail: string }
  | { status: "error"; engine: "clamav"; detail: string };

const CHUNK = 64 * 1024;

export function clamavConfigured(): boolean {
  return Boolean(process.env.CLAMAV_HOST);
}

export async function scanBytes(bytes: Uint8Array): Promise<ScanResult> {
  const host = process.env.CLAMAV_HOST;
  if (!host) return { status: "clean", engine: "rules", detail: "Passed content rules" };
  const port = Number(process.env.CLAMAV_PORT ?? 3310);
  const timeoutMs = Number(process.env.CLAMAV_TIMEOUT_MS ?? 15_000);

  try {
    const net = await import("node:net");
    const reply = await new Promise<string>((resolve, reject) => {
      const socket = net.createConnection({ host, port });
      const chunks: Buffer[] = [];
      socket.setTimeout(timeoutMs, () => socket.destroy(new Error("ClamAV timed out")));
      socket.on("error", reject);
      socket.on("data", (d: Buffer) => chunks.push(d));
      socket.on("end", () => resolve(Buffer.concat(chunks).toString("utf8").replace(/\0/g, "").trim()));
      socket.on("connect", () => {
        socket.write("zINSTREAM\0");
        for (let i = 0; i < bytes.length; i += CHUNK) {
          const part = bytes.subarray(i, i + CHUNK);
          const len = Buffer.alloc(4);
          len.writeUInt32BE(part.length);
          socket.write(len);
          socket.write(part);
        }
        socket.end(Buffer.alloc(4));
      });
    });
    if (/OK$/.test(reply)) return { status: "clean", engine: "clamav", detail: "ClamAV: no threats found" };
    if (/FOUND$/.test(reply)) {
      const sig = reply.replace(/^stream:\s*/, "").replace(/\s*FOUND$/, "");
      return { status: "infected", engine: "clamav", detail: sig };
    }
    return { status: "error", engine: "clamav", detail: reply.slice(0, 200) || "Empty reply" };
  } catch (err) {
    return { status: "error", engine: "clamav", detail: err instanceof Error ? err.message : "Scan failed" };
  }
}

export function scanFailOpen(): boolean {
  return process.env.CLAMAV_FAIL_OPEN === "true";
}
