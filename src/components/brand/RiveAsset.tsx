"use client";

import * as React from "react";
import { useRive } from "@rive-app/react-canvas";
import "./rive-runtime";
import { Check, Moon, Sun } from "lucide-react";
import type { AnimationItem } from "lottie-web";
import { OrbitMascot, type OrbitPose } from "./OrbitMascot";
import { LottieArt } from "./LottieArt";

/** Rive files the UI knows about. Each is optional; see RIVE_FILES in layout.tsx. */
export type RiveName = "orbit" | "loader" | "success" | "empty" | "theme-toggle" | "hero";

export const RIVE_SRC: Record<RiveName, string> = {
  orbit: "/mascot/orbit.riv",
  loader: "/rive/loader.riv",
  success: "/rive/success.riv",
  empty: "/rive/empty.riv",
  "theme-toggle": "/rive/theme-toggle.riv",
  hero: "/rive/hero.riv",
};

const noopSubscribe = () => () => {};

/** True when the .riv is shipped (the layout lists available files on <body data-rive>). */
export function useRiveAvailable(name: RiveName) {
  return React.useSyncExternalStore(
    noopSubscribe,
    () => (document.body.dataset.rive ?? "").split(" ").includes(name),
    () => false,
  );
}

interface RiveAssetProps {
  name: RiveName;
  artboard: string;
  stateMachine: string;
  width: number | string;
  height: number | string;
  /** Rendered until (or instead of) the Rive file. Should match the size to avoid layout shift. */
  fallback: React.ReactNode;
  /** The free Lottie version, used when Rive is off (the default). Falls back to `fallback`. */
  lottie?: React.ReactNode;
  boolInput?: { name: string; value: boolean };
  numberInput?: { name: string; value: number };
  /** Change this value to fire the named trigger. */
  trigger?: { name: string; key: number };
  className?: string;
  ariaLabel?: string;
}

function RiveCanvas({
  name,
  artboard,
  stateMachine,
  width,
  height,
  boolInput,
  numberInput,
  trigger,
  onError,
}: Omit<RiveAssetProps, "fallback" | "lottie" | "className" | "ariaLabel"> & { onError: () => void }) {
  const { rive, RiveComponent } = useRive({
    src: RIVE_SRC[name],
    artboard,
    stateMachines: stateMachine,
    autoplay: true,
    onLoadError: onError,
  });
  const input = React.useCallback(
    (inputName?: string) => rive?.stateMachineInputs(stateMachine)?.find((i) => i.name === inputName),
    [rive, stateMachine],
  );
  const boolValue = boolInput?.value;
  const numberValue = numberInput?.value;
  const triggerKey = trigger?.key;

  React.useEffect(() => {
    const i = input(boolInput?.name);
    if (i && boolValue !== undefined) i.value = boolValue;
  }, [input, boolInput?.name, boolValue]);
  React.useEffect(() => {
    const i = input(numberInput?.name);
    if (i && numberValue !== undefined) i.value = numberValue;
  }, [input, numberInput?.name, numberValue]);
  React.useEffect(() => {
    if (triggerKey !== undefined) input(trigger?.name)?.fire();
  }, [input, trigger?.name, triggerKey]);

  return <RiveComponent style={{ width, height }} />;
}

/**
 * An animated UI element. Rive is opt-in (RIVE_ENABLED=1, since the free Rive plan adds a splash);
 * by default the Lottie version plays, and the static fallback covers loading and failures, so
 * nothing shifts or breaks.
 */
export function RiveAsset(props: RiveAssetProps) {
  const available = useRiveAvailable(props.name);
  const [failed, setFailed] = React.useState(false);
  const { fallback, lottie, className = "", ariaLabel, width, height } = props;
  return (
    <div
      className={`inline-flex items-center justify-center shrink-0 ${className}`}
      style={{ width, height }}
      role={ariaLabel ? "img" : undefined}
      aria-label={ariaLabel}
      aria-hidden={ariaLabel ? undefined : true}
    >
      {available && !failed ? <RiveCanvas {...props} onError={() => setFailed(true)} /> : (lottie ?? fallback)}
    </div>
  );
}

/* ---------- Ready-made UI elements ---------- */

export type EmptyKind = "documents" | "people" | "ledger" | "search";
const EMPTY_ARTBOARD: Record<EmptyKind, string> = {
  documents: "EmptyDocuments",
  people: "EmptyPeople",
  ledger: "EmptyLedger",
  search: "EmptySearch",
};
const EMPTY_LOTTIE = {
  documents: "empty-documents",
  people: "empty-people",
  ledger: "empty-ledger",
  search: "empty-search",
} as const;
const EMPTY_POSE: Record<EmptyKind, OrbitPose> = {
  documents: "think",
  people: "wave",
  ledger: "sleep",
  search: "think",
};

/** Friendly empty state: Rive illustration, or Orbit when the file isn't there. */
export function EmptyState({
  kind,
  title,
  children,
  action,
  compact = false,
}: {
  kind: EmptyKind;
  title: string;
  children?: React.ReactNode;
  action?: React.ReactNode;
  compact?: boolean;
}) {
  const w = compact ? 160 : 220;
  const h = compact ? 120 : 165;
  return (
    <div className={`flex flex-col items-center text-center ${compact ? "gap-2 py-6" : "gap-3 py-12"}`}>
      <RiveAsset
        name="empty"
        artboard={EMPTY_ARTBOARD[kind]}
        stateMachine="Idle"
        width={w}
        height={h}
        fallback={<OrbitMascot pose={EMPTY_POSE[kind]} size={compact ? 84 : 112} />}
        lottie={<LottieArt name={EMPTY_LOTTIE[kind]} width={w} height={h} />}
      />
      <div className="space-y-1 max-w-sm px-4">
        <p className="text-[15px] font-medium text-fg">{title}</p>
        {children && <div className="text-sm text-fg-muted">{children}</div>}
      </div>
      {action && <div className="pt-1">{action}</div>}
    </div>
  );
}

/**
 * Page-level loading: Rive ledger loader, or Orbit thinking. Fills the screen so the footer stays
 * below the fold while the page streams in (otherwise it jumps down: a big layout shift).
 */
export function PageLoader({ label = "Loading your workspace…" }: { label?: string }) {
  return (
    <div className="flex min-h-[100vh] flex-col items-center justify-center gap-3" role="status" aria-live="polite">
      <RiveAsset
        name="loader"
        artboard="Loader"
        stateMachine="Loader"
        width={120}
        height={120}
        fallback={<OrbitMascot pose="think" size={104} />}
        lottie={<LottieArt name="loader" width={120} height={120} stillFrame={84} />}
      />
      <p className="text-sm text-fg-muted">{label}</p>
    </div>
  );
}

/** Success mark used as the toast icon: Rive check burst, or a drawn CSS check. */
export function SuccessMark({ size = 20 }: { size?: number }) {
  const [key] = React.useState(() => Date.now());
  const check = (
    <span
      className="success-pop inline-flex items-center justify-center rounded-full bg-accent text-on-accent"
      style={{ width: size, height: size }}
    >
      <Check className="h-[60%] w-[60%]" strokeWidth={3} />
    </span>
  );
  return (
    <RiveAsset
      name="success"
      artboard="Success"
      stateMachine="Success"
      width={size}
      height={size}
      trigger={{ name: "fire", key }}
      fallback={check}
      lottie={
        // The artboard pads the 76px disc to 160px; draw it larger so the disc fills the slot.
        <span className="inline-flex items-center justify-center" style={{ width: size, height: size }}>
          <LottieArt name="success" width={size * 2.1} height={size * 2.1} loop={false} stillFrame={41} fallback={check} />
        </span>
      }
    />
  );
}

/** Lottie icon: frame 0 is the moon (shown in light mode), frame 15 the sun (dark mode). */
function LottieThemeIcon({ dark, fallback }: { dark: boolean; fallback: React.ReactNode }) {
  const anim = React.useRef<AnimationItem | null>(null);
  const shown = React.useRef(dark);
  React.useEffect(() => {
    const a = anim.current;
    if (!a || shown.current === dark) return;
    shown.current = dark;
    a.playSegments(dark ? [0, 15] : [15, 0], true);
  }, [dark]);
  return (
    <LottieArt
      name="theme-toggle"
      width={16}
      height={16}
      loop={false}
      autoplay={false}
      fallback={fallback}
      onReady={(a) => {
        anim.current = a;
        shown.current = dark;
        a.goToAndStop(dark ? 15 : 0, true);
      }}
    />
  );
}

/** Light/dark switch: sun-to-moon morph, or icon swap. */
export function ThemeToggleArt({ dark }: { dark: boolean }) {
  const icon = dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />;
  return (
    <RiveAsset
      name="theme-toggle"
      artboard="ThemeToggle"
      stateMachine="Toggle"
      width={16}
      height={16}
      boolInput={{ name: "dark", value: dark }}
      fallback={icon}
      lottie={<LottieThemeIcon dark={dark} fallback={icon} />}
    />
  );
}
