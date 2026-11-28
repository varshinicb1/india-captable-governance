"use client";

import * as React from "react";
import { motion, AnimatePresence } from "motion/react";
import { useRive } from "@rive-app/react-canvas";

export type OrbitPose = "idle" | "wave" | "point" | "think" | "cheer" | "sleep";

interface OrbitMascotProps {
  pose?: OrbitPose;
  size?: number;
  className?: string;
  /** Optional path to a custom .riv file exported from the Rive Editor (e.g. "/mascot/orbit.riv") */
  riveSrc?: string;
  stateMachine?: string;
  interactive?: boolean;
  onClick?: () => void;
  ariaLabel?: string;
}

const POSE_ANIMATION: Record<OrbitPose, { y: number[]; rotate: number[] }> = {
  idle: { y: [0, -5, 0], rotate: [0, 1.2, 0, -1.2, 0] },
  wave: { y: [0, -7, 0], rotate: [-2, 4, -2] },
  point: { y: [0, -4, 0], rotate: [0, -2.5, 0] },
  think: { y: [0, -3, 0], rotate: [2, 5, 2] },
  cheer: { y: [0, -10, 0], rotate: [-3, 3, -3] },
  sleep: { y: [0, -2, 0], rotate: [-4, -2, -4] },
};

function RiveOrbitCanvas({
  src,
  stateMachine,
  size,
  onFallback,
}: {
  src: string;
  stateMachine: string;
  size: number;
  onFallback: () => void;
}) {
  const { RiveComponent } = useRive({
    src,
    stateMachines: stateMachine,
    autoplay: true,
    onLoadError: onFallback,
  });

  return (
    <div style={{ width: size, height: size }} className="relative select-none">
      <RiveComponent className="h-full w-full" />
    </div>
  );
}

/**
 * Orbit — Blender-rendered 3D Pixar-proportioned mascot with Motion spring choreography
 * and official @rive-app/react-canvas runtime support (drop `/public/mascot/orbit.riv` to upgrade seamlessly).
 */
export function OrbitMascot({
  pose = "idle",
  size = 88,
  className = "",
  riveSrc,
  stateMachine = "OrbitStateMachine",
  interactive = true,
  onClick,
  ariaLabel = "Orbit AI guide",
}: OrbitMascotProps) {
  const [riveFailed, setRiveFailed] = React.useState(!riveSrc);
  const [hovered, setHovered] = React.useState(false);

  const activePose: OrbitPose = hovered && pose === "idle" ? "wave" : pose;
  const anim = POSE_ANIMATION[activePose];

  if (riveSrc && !riveFailed) {
    return (
      <div
        className={`inline-flex items-center justify-center ${className}`}
        onClick={onClick}
        role={onClick ? "button" : undefined}
        tabIndex={onClick ? 0 : undefined}
        aria-label={ariaLabel}
      >
        <RiveOrbitCanvas
          src={riveSrc}
          stateMachine={stateMachine}
          size={size}
          onFallback={() => setRiveFailed(true)}
        />
      </div>
    );
  }

  return (
    <motion.div
      className={`relative inline-flex select-none items-center justify-center ${
        onClick ? "cursor-pointer" : ""
      } ${className}`}
      style={{ width: size, height: size }}
      onHoverStart={() => interactive && setHovered(true)}
      onHoverEnd={() => interactive && setHovered(false)}
      whileTap={onClick ? { scale: 0.94 } : undefined}
      onClick={onClick}
      onKeyDown={(e) => {
        if (onClick && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          onClick();
        }
      }}
      role={onClick ? "button" : "img"}
      tabIndex={onClick ? 0 : undefined}
      aria-label={ariaLabel}
    >
      <motion.div
        animate={{ y: anim.y, rotate: anim.rotate }}
        transition={{
          duration: activePose === "cheer" ? 1.4 : 3.2,
          repeat: Infinity,
          ease: "easeInOut",
        }}
        className="relative h-full w-full"
      >
        <AnimatePresence mode="wait">
          <motion.img
            key={activePose}
            src="/mascot/orbit-studio.jpg"
            alt={ariaLabel}
            width={size}
            height={size}
            draggable={false}
            initial={{ opacity: 0.4, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0.4, scale: 0.94 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="h-full w-full rounded-full object-cover shadow-[0_12px_28px_-8px_rgba(0,0,0,0.22)] ring-1 ring-black/8 dark:ring-white/15"
          />
        </AnimatePresence>
      </motion.div>
    </motion.div>
  );
}
