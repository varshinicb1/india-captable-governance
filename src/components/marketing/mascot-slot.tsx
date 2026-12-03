"use client";

import { OrbitMascot, type OrbitPose } from "@/components/brand/OrbitMascot";

/**
 * Where the public site shows the mascot, Dhaagu: the rendered 3D loops (static animated WebP,
 * lazy-loaded, no runtime), so the free-plan Rive splash never shows on the public site.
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
      <OrbitMascot pose={pose} size={size} ariaLabel={label} engine="svg" />
    </span>
  );
}
