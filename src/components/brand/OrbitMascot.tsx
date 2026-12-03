"use client";

import * as React from "react";
import { useRive } from "@rive-app/react-canvas";
import "./rive-runtime";

/**
 * Dhaagu, the Stakethread mascot: a spool of ink thread with a marigold topknot.
 * (The file keeps its old Orbit name so every caller follows without changes.)
 *
 * Engines:
 *  - Film (default): the 3D Dhaagu rendered in Blender (design/mascot/3d/). Each pose is a short
 *    seamless animated WebP loop (public/mascot/dhaagu3d/loop-<pose>.webp, about 100-200 KB, lazy),
 *    with a still WebP for reduced motion. Static files only, nothing added to the Worker bundle.
 *  - Rive (public/mascot/dhaagu.riv): only with engine="rive" and when the layout lists "dhaagu" in
 *    <body data-rive> (RIVE_ENABLED=1). It still carries the older flat art and the free-plan splash.
 * Pass `look` to show one of the 14 expressions as a still (for example "done" or "facepalm").
 */
export type OrbitPose = "idle" | "wave" | "point" | "think" | "cheer" | "sleep";
export type DhaaguPose = OrbitPose;
export type DhaaguLook =
  | "hello"
  | "happy"
  | "point"
  | "think"
  | "panic"
  | "smug"
  | "cool"
  | "celebrate"
  | "love"
  | "sleepy"
  | "facepalm"
  | "ca-mode"
  | "done"
  | "sad";

const POSES: OrbitPose[] = ["idle", "wave", "point", "think", "cheer", "sleep"];

/** The expression each animated pose is built from (its still is the reduced-motion frame). */
const LOOK_FOR_POSE: Record<OrbitPose, DhaaguLook> = {
  idle: "happy",
  wave: "hello",
  point: "point",
  think: "think",
  cheer: "celebrate",
  sleep: "sleepy",
};

export const dhaaguStill = (look: DhaaguLook) => `/mascot/dhaagu3d/${look}.webp`;
export const dhaaguLoop = (pose: OrbitPose) => `/mascot/dhaagu3d/loop-${pose}.webp`;

/** Rive file contract: artboard "Dhaagu", state machine "DhaaguStateMachine", number input "pose" (index into POSES). */
export const DHAAGU_RIVE = {
  src: "/mascot/dhaagu.riv",
  artboard: "Dhaagu",
  stateMachine: "DhaaguStateMachine",
  poseInput: "pose",
} as const;
/** @deprecated kept for older imports; Orbit was replaced by Dhaagu. */
export const ORBIT_RIVE = DHAAGU_RIVE;

interface OrbitMascotProps {
  pose?: OrbitPose;
  size?: number;
  className?: string;
  /** Gentle idle float. Off for small inline uses where motion would distract. */
  float?: boolean;
  onClick?: () => void;
  ariaLabel?: string;
  /** A still expression instead of the animated pose. */
  look?: DhaaguLook;
  /** "rive" opts into the Rive file; every other value plays the 3D film loops. */
  engine?: "auto" | "svg" | "lottie" | "rive";
}

const noopSubscribe = () => () => {};
function useHasRiveFile() {
  return React.useSyncExternalStore(
    noopSubscribe,
    () => (document.body.dataset.rive ?? "").split(" ").includes("dhaagu"),
    () => false,
  );
}

function RiveDhaagu({ pose, size, onError }: { pose: OrbitPose; size: number; onError: () => void }) {
  const { rive, RiveComponent } = useRive({
    src: DHAAGU_RIVE.src,
    artboard: DHAAGU_RIVE.artboard,
    stateMachines: DHAAGU_RIVE.stateMachine,
    autoplay: true,
    onLoadError: onError,
  });
  React.useEffect(() => {
    const input = rive?.stateMachineInputs(DHAAGU_RIVE.stateMachine)?.find((i) => i.name === DHAAGU_RIVE.poseInput);
    if (input) input.value = POSES.indexOf(pose);
  }, [rive, pose]);

  return <RiveComponent style={{ width: size, height: size }} />;
}

/**
 * Dhaagu shows up where a human would: greetings, empty states, errors, loading and the app
 * tour. A new pose fades in through a touch of blur, so the swap reads as one character
 * changing rather than two images.
 */
export function OrbitMascot({
  pose = "idle",
  size = 88,
  className = "",
  float = false,
  onClick,
  ariaLabel = "Dhaagu, your Stakethread guide",
  engine = "auto",
  look,
}: OrbitMascotProps) {
  const hasRive = useHasRiveFile() && engine === "rive" && !look;
  const [riveFailed, setRiveFailed] = React.useState(false);
  const interactiveProps = onClick
    ? {
        role: "button" as const,
        tabIndex: 0,
        onClick,
        onKeyDown: (e: React.KeyboardEvent) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onClick();
          }
        },
      }
    : { role: "img" as const };

  return (
    <div
      {...interactiveProps}
      aria-label={ariaLabel}
      className={`orbit dhaagu relative inline-flex shrink-0 select-none items-center justify-center ${
        onClick ? "cursor-pointer" : ""
      } ${float ? "orbit-float" : ""} ${className}`}
      style={{ width: size, height: size }}
    >
      {hasRive && !riveFailed ? (
        <RiveDhaagu pose={pose} size={size} onError={() => setRiveFailed(true)} />
      ) : (
        // Rendered 3D Dhaagu: an animated WebP loop, or a still for reduced motion and fixed looks.
        <picture key={look ?? pose} className="contents">
          {!look && <source media="(prefers-reduced-motion: reduce)" srcSet={dhaaguStill(LOOK_FOR_POSE[pose])} />}
          <img
            src={look ? dhaaguStill(look) : dhaaguLoop(pose)}
            alt=""
            width={size}
            height={size}
            draggable={false}
            decoding="async"
            loading="lazy"
            className="orbit-pose h-full w-full object-contain"
          />
        </picture>
      )}
    </div>
  );
}

/** The same component under the mascot's own name. */
export const DhaaguMascot = OrbitMascot;

/** Mascot + message block for empty states, errors and first-run moments. */
export function OrbitNote({
  pose = "think",
  title,
  children,
  action,
  size = 96,
  className = "",
}: {
  pose?: OrbitPose;
  title: string;
  children?: React.ReactNode;
  action?: React.ReactNode;
  size?: number;
  className?: string;
}) {
  return (
    <div className={`flex flex-col items-center text-center gap-3 py-10 ${className}`}>
      <OrbitMascot pose={pose} size={size} />
      <div className="space-y-1 max-w-sm">
        <p className="text-[15px] font-medium text-fg">{title}</p>
        {children && <div className="text-sm text-fg-muted">{children}</div>}
      </div>
      {action && <div className="pt-1">{action}</div>}
    </div>
  );
}
