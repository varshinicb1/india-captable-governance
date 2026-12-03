"use client";

import * as React from "react";
import { useRive } from "@rive-app/react-canvas";
import "./rive-runtime";

/**
 * Dhaagu, the Stakethread mascot: a spool of ink thread with a marigold topknot.
 * (The file keeps its old Orbit name so every caller follows without changes.)
 *
 * Engines, best first:
 *  - Rive (public/mascot/dhaagu.riv), only when the layout lists "dhaagu" in <body data-rive>.
 *  - Animated SVG (public/mascot/dhaagu/<pose>-animated.svg): CSS keyframes inside the file,
 *    no runtime, about 4 KB gzipped, and it stops for reduced motion. Used on the public site
 *    (engine="svg") so the free-plan Rive splash never shows there.
 * Source art: design/mascot/dhaagu.py. Rive project: design/rive/dhaagu/.
 */
export type OrbitPose = "idle" | "wave" | "point" | "think" | "cheer" | "sleep";
export type DhaaguPose = OrbitPose;

const POSES: OrbitPose[] = ["idle", "wave", "point", "think", "cheer", "sleep"];

/** Animated SVG per pose (static stickers for other expressions live next to them). */
const SVG_FOR_POSE: Record<OrbitPose, string> = {
  idle: "happy",
  wave: "hello",
  point: "point",
  think: "think",
  cheer: "celebrate",
  sleep: "sleepy",
};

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
  /** "svg" (or the older "lottie") skips Rive, whose free-plan files open with a splash. */
  engine?: "auto" | "svg" | "lottie";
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
}: OrbitMascotProps) {
  const hasRive = useHasRiveFile() && engine === "auto";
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
        // The SVG animates itself (bob, blink, pose move), so no JS runs for it.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={pose}
          src={`/mascot/dhaagu/${SVG_FOR_POSE[pose]}-animated.svg`}
          alt=""
          width={size}
          height={size}
          draggable={false}
          decoding="async"
          loading="lazy"
          className="orbit-pose h-full w-full object-contain"
        />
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
