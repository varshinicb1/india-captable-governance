import { NextResponse } from "next/server";
import { publicJwks } from "@/lib/books/pass";
import { serverError } from "@/lib/access/http";

export const dynamic = "force-dynamic";

/** Public keys MyCA uses to check the passes we sign: the current one and the next one. */
export async function GET() {
  try {
    return NextResponse.json(await publicJwks(), { headers: { "cache-control": "public, max-age=300" } });
  } catch (err) {
    return serverError(err, "Public keys");
  }
}
