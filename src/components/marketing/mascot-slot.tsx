"use client";

import { OrbitMascot, type OrbitPose } from "@/components/brand/OrbitMascot";

/**
 * The one place the public site shows a mascot. A new mascot is being designed; when it lands,
 * swap the body of this component (keep the props) and every marketing placement follows.
 * Uses the Lottie engine so the free-plan Rive splash never shows on the public site.
 */
export function MascotSlot({
  pose = "idle",
  size = 96,
  label,
  className = "",
}: {
  pose?: OrbitPose;
  size?: number;
  label: string;
  className?: string;
}) {
  return (
    <span className={`mascot-slot inline-flex ${className}`} data-mascot-slot>
      <OrbitMascot pose={pose} size={size} ariaLabel={label} engine="lottie" />
    </span>
  );
}
