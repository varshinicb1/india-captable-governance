"use client";

import * as React from "react";
import { useRive } from "@rive-app/react-canvas";
import "./rive-runtime";
import { Check, Moon, Sun } from "lucide-react";
import { OrbitMascot, type OrbitPose } from "./OrbitMascot";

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
  width: number;
  height: number;
  /** Rendered until (or instead of) the Rive file. Should match the size to avoid layout shift. */
  fallback: React.ReactNode;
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
}: Omit<RiveAssetProps, "fallback" | "className" | "ariaLabel"> & { onError: () => void }) {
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
 * A Rive animation with a static fallback of the same size. The fallback shows while the
 * file is missing, loading fails, or the runtime is unavailable, so nothing shifts or breaks.
 */
export function RiveAsset(props: RiveAssetProps) {
  const available = useRiveAvailable(props.name);
  const [failed, setFailed] = React.useState(false);
  const { fallback, className = "", ariaLabel, width, height } = props;
  return (
    <div
      className={`inline-flex items-center justify-center shrink-0 ${className}`}
      style={{ width, height }}
      role={ariaLabel ? "img" : undefined}
      aria-label={ariaLabel}
      aria-hidden={ariaLabel ? undefined : true}
    >
      {available && !failed ? <RiveCanvas {...props} onError={() => setFailed(true)} /> : fallback}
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
      />
      <div className="space-y-1 max-w-sm px-4">
        <p className="text-[15px] font-medium text-fg">{title}</p>
        {children && <div className="text-sm text-fg-muted">{children}</div>}
      </div>
      {action && <div className="pt-1">{action}</div>}
    </div>
  );
}

/** Page-level loading: Rive ledger loader, or Orbit thinking. */
export function PageLoader({ label = "Loading your workspace…" }: { label?: string }) {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3" role="status" aria-live="polite">
      <RiveAsset
        name="loader"
        artboard="Loader"
        stateMachine="Loader"
        width={120}
        height={120}
        fallback={<OrbitMascot pose="think" size={104} />}
      />
      <p className="text-sm text-fg-muted">{label}</p>
    </div>
  );
}

/** Success mark used as the toast icon: Rive check burst, or a drawn CSS check. */
export function SuccessMark({ size = 20 }: { size?: number }) {
  const [key] = React.useState(() => Date.now());
  return (
    <RiveAsset
      name="success"
      artboard="Success"
      stateMachine="Success"
      width={size}
      height={size}
      trigger={{ name: "fire", key }}
      fallback={
        <span
          className="success-pop inline-flex items-center justify-center rounded-full bg-accent text-on-accent"
          style={{ width: size, height: size }}
        >
          <Check className="h-[60%] w-[60%]" strokeWidth={3} />
        </span>
      }
    />
  );
}

/** Light/dark switch: Rive sun-to-moon morph, or icon swap. */
export function ThemeToggleArt({ dark }: { dark: boolean }) {
  return (
    <RiveAsset
      name="theme-toggle"
      artboard="ThemeToggle"
      stateMachine="Toggle"
      width={16}
      height={16}
      boolInput={{ name: "dark", value: dark }}
      fallback={dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
    />
  );
}
