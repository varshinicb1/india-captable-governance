import type { ReactNode } from "react";

/**
 * Re-mounts on every navigation, so each page settles in with a short rise and fade
 * (CSS only, no JS animation library; reduced motion gets a plain fade).
 */
export default function Template({ children }: { children: ReactNode }) {
  return <div className="route-enter">{children}</div>;
}
