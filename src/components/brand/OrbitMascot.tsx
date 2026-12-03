"use client";

import * as React from "react";
import { useRive } from "@rive-app/react-canvas";
import "./rive-runtime";
import type { AnimationItem } from "lottie-web";
import { LottieArt, markerSegments } from "./LottieArt";

export type OrbitPose = "idle" | "wave" | "point" | "think" | "cheer" | "sleep";

const POSES: OrbitPose[] = ["idle", "wave", "point", "think", "cheer", "sleep"];

/** Rive file contract: artboard "Orbit", state machine "OrbitStateMachine", number input "pose" (index into POSES). */
export const ORBIT_RIVE = {
  src: "/mascot/orbit.riv",
  artboard: "Orbit",
  stateMachine: "OrbitStateMachine",
  poseInput: "pose",
} as const;

interface OrbitMascotProps {
  pose?: OrbitPose;
  size?: number;
  className?: string;
  /** Gentle idle float. Off for small inline uses where motion would distract. */
  float?: boolean;
  onClick?: () => void;
  ariaLabel?: string;
  /** "lottie" skips Rive (whose free-plan files open with a splash), for the public site. */
  engine?: "auto" | "lottie";
}

/**
 * The layout lists "orbit" in <body data-rive> only when public/mascot/orbit.riv exists, so the app
 * never requests a missing file. Until then Orbit renders the pre-rendered pose images.
 */
const noopSubscribe = () => () => {};
function useHasRiveFile() {
  return React.useSyncExternalStore(
    noopSubscribe,
    () => (document.body.dataset.rive ?? "").split(" ").includes("orbit"),
    () => false,
  );
}

function RiveOrbit({ pose, size, onError }: { pose: OrbitPose; size: number; onError: () => void }) {
  const { rive, RiveComponent } = useRive({
    src: ORBIT_RIVE.src,
    artboard: ORBIT_RIVE.artboard,
    stateMachines: ORBIT_RIVE.stateMachine,
    autoplay: true,
    onLoadError: onError,
  });
  React.useEffect(() => {
    const input = rive?.stateMachineInputs(ORBIT_RIVE.stateMachine)?.find((i) => i.name === ORBIT_RIVE.poseInput);
    if (input) input.value = POSES.indexOf(pose);
  }, [rive, pose]);

  return <RiveComponent style={{ width: size, height: size }} />;
}

/** Orbit from public/lottie/orbit.json: one timeline with a marker per pose, each looped on its own. */
function LottieOrbit({
  pose,
  size,
  fallback,
  onReady,
}: {
  pose: OrbitPose;
  size: number;
  fallback: React.ReactNode;
  onReady: () => void;
}) {
  const anim = React.useRef<{ item: AnimationItem; reduced: boolean } | null>(null);
  const show = React.useCallback((p: OrbitPose) => {
    const a = anim.current;
    const seg = a && markerSegments(a.item)[p];
    if (!a || !seg) return;
    // A still pose for reduced motion: hold a frame a third of the way in, where each pose reads best.
    if (a.reduced) a.item.goToAndStop(seg[0] + Math.round((seg[1] - seg[0]) / 3), true);
    else a.item.playSegments(seg, true);
  }, []);
  React.useEffect(() => show(pose), [pose, show]);
  return (
    <LottieArt
      name="orbit"
      width={size}
      height={size}
      autoplay={false}
      fallback={fallback}
      onReady={(item, reduced) => {
        anim.current = { item, reduced };
        show(pose);
        onReady();
      }}
    />
  );
}

/**
 * Orbit, SutraLedger's guide. Shows up where a human would: greetings, empty states,
 * errors, loading and the app tour. Animated with Rive (Lottie when RIVE_ENABLED=0); the
 * pose images show while it loads. A new still pose fades in through a touch of blur, so the
 * swap reads as one character changing rather than two images.
 */
export function OrbitMascot({
  pose = "idle",
  size = 88,
  className = "",
  float = true,
  onClick,
  ariaLabel = "Orbit, your SutraLedger guide",
  engine = "auto",
}: OrbitMascotProps) {
  const hasRive = useHasRiveFile() && engine !== "lottie";
  const [riveFailed, setRiveFailed] = React.useState(false);
  // The Lottie Orbit floats on its own; the CSS float is only for the still image.
  const [animated, setAnimated] = React.useState(false);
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
      className={`orbit relative inline-flex shrink-0 select-none items-center justify-center ${
        onClick ? "cursor-pointer" : ""
      } ${float && !animated ? "orbit-float" : ""} ${className}`}
      style={{ width: size, height: size }}
    >
      {hasRive && !riveFailed ? (
        <RiveOrbit pose={pose} size={size} onError={() => setRiveFailed(true)} />
      ) : (
        <LottieOrbit
          pose={pose}
          size={size}
          onReady={() => setAnimated(true)}
          fallback={
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={pose}
              src={`/mascot/orbit-${pose}.webp`}
              alt=""
              width={size}
              height={size}
              draggable={false}
              decoding="async"
              className="orbit-pose h-full w-full object-contain"
            />
          }
        />
      )}
    </div>
  );
}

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
