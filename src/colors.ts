import type { NoteColor } from "./types";

export interface AccentTheme {
  /** Solid accent color. */
  accent: string;
  /** Accent at 18% alpha, for tinted backgrounds. */
  soft: string;
}

export const ACCENTS: Record<NoteColor, AccentTheme> = {
  yellow: { accent: "#FFD60A", soft: "rgba(255, 214, 10, 0.18)" },
  green: { accent: "#34D399", soft: "rgba(52, 211, 153, 0.18)" },
  pink: { accent: "#F472B6", soft: "rgba(244, 114, 182, 0.18)" },
  purple: { accent: "#A78BFA", soft: "rgba(167, 139, 250, 0.18)" },
  blue: { accent: "#38BDF8", soft: "rgba(56, 189, 248, 0.18)" },
  charcoal: { accent: "#9CA3AF", soft: "rgba(156, 163, 175, 0.18)" },
};

export const COLOR_ORDER: NoteColor[] = [
  "yellow",
  "green",
  "pink",
  "purple",
  "blue",
  "charcoal",
];
