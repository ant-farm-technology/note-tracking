import type { CSSProperties } from "react";
import type { GlassLevel } from "./types";

/** iOS-like glass transparency presets — override the :root --lg-* tokens. */
const GLASS_VARS: Record<GlassLevel, { bg: string; card: string }> = {
  solid: { bg: "rgba(13, 15, 24, 0.88)", card: "rgba(255, 255, 255, 0.10)" },
  medium: { bg: "rgba(13, 15, 24, 0.62)", card: "rgba(255, 255, 255, 0.07)" },
  clear: { bg: "rgba(13, 15, 24, 0.36)", card: "rgba(255, 255, 255, 0.05)" },
};

/** Inline-style vars for a window root (overrides the :root defaults). */
export function glassStyle(level: GlassLevel | undefined): CSSProperties {
  const g = GLASS_VARS[level ?? "medium"];
  return { "--lg-bg": g.bg, "--lg-card": g.card } as CSSProperties;
}

/** Extra root class when "clear" — subtle text-shadow keeps text readable. */
export function glassClass(level: GlassLevel | undefined): string {
  return level === "clear" ? " glass-clear" : "";
}
