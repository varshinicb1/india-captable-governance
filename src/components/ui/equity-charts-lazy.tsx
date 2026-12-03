"use client";

// Recharts is ~700 KB of server code. These charts only matter in the browser, so they load
// client-side and stay out of the Cloudflare Worker bundle (free plan: 3 MiB).
import dynamic from "next/dynamic";

export { OwnershipSvgBar, type EquitySegment } from "./equity-bar";
export type { WaterfallCurvePoint } from "./equity-charts";

export const EquityDonutChart = dynamic(() => import("./equity-charts").then((m) => m.EquityDonutChart), { ssr: false });
export const DilutionBarChart = dynamic(() => import("./equity-charts").then((m) => m.DilutionBarChart), { ssr: false });
export const ExitWaterfallAreaChart = dynamic(() => import("./equity-charts").then((m) => m.ExitWaterfallAreaChart), { ssr: false });
