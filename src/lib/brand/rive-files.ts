/**
 * Which Rive files the client may load. Rive is opt-in (RIVE_ENABLED=1): the files come from a
 * free Rive workspace, so every artboard opens with a Rive splash. Off, each element plays its
 * splash-free Lottie or animated SVG version instead.
 */
export function availableRiveNames(
  files: Record<string, string>,
  enabledFlag: string | undefined,
  exists: (file: string) => boolean,
): string {
  if (enabledFlag !== "1") return "";
  return Object.entries(files)
    .filter(([, file]) => exists(file))
    .map(([name]) => name)
    .join(" ");
}
