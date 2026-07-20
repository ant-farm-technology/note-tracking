import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * How long the close animation stays mounted. Keep in sync with the
 * `.collapsible` transition duration in styles.css (0.22s) — this is that
 * plus a small buffer, and doubles as the fallback when `transitionend`
 * never fires (e.g. reduced motion, display: none ancestors).
 */
const COLLAPSE_MS = 240;

interface CollapsibleProps {
  open: boolean;
  children: ReactNode;
}

/**
 * Height-animated disclosure using the CSS grid-rows trick (0fr -> 1fr).
 *
 * The wrapper stays in the DOM for every row so open/close both transition;
 * the children are only mounted while `open` — plus a brief "closing" window
 * so the content slides shut instead of vanishing the instant it unmounts.
 */
export default function Collapsible({ open, children }: CollapsibleProps) {
  const [closing, setClosing] = useState(false);
  const wasOpen = useRef(open);

  useEffect(() => {
    const was = wasOpen.current;
    wasOpen.current = open;
    if (!was || open) return;
    // Just flipped open -> closed: keep content mounted for the animation.
    setClosing(true);
    const timer = window.setTimeout(() => setClosing(false), COLLAPSE_MS);
    return () => window.clearTimeout(timer);
  }, [open]);

  return (
    <div
      className={`collapsible ${open ? "collapsible--open" : ""}`}
      onTransitionEnd={(e) => {
        // Only the wrapper's own grid-template-rows transition, not bubbled
        // transitions from editor controls inside.
        if (e.target === e.currentTarget && !open) setClosing(false);
      }}
    >
      <div className="collapsible-inner">{(open || closing) && children}</div>
    </div>
  );
}
