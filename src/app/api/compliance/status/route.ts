import { NextResponse } from "next/server";
import { getComplianceSnapshot } from "@/lib/queries";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const snapshot = await getComplianceSnapshot();
    return NextResponse.json(snapshot);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load compliance status" },
      { status: 500 },
    );
  }
}
