import { NextResponse } from "next/server";
import { getFirmOverview } from "@/lib/queries";

export async function GET() {
  try {
    const data = await getFirmOverview();
    return NextResponse.json(data);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load startups" },
      { status: 500 },
    );
  }
}
