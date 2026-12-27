"use client";

import { useRouter } from "next/navigation";
import FirmHome from "@/components/cacs/firm-home";

export default function FirmToday() {
  const router = useRouter();
  return (
    <div className="page space-y-6" data-tour="practice">
      <h1 className="page-title text-fg">Today, across your clients</h1>
      <FirmHome onOpenTab={(tab) => router.push(`/practice?tab=${tab}`)} />
    </div>
  );
}
