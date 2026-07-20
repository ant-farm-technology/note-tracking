/** Nearest ancestor that actually scrolls vertically, or null. */
function findScrollContainer(el: HTMLElement): HTMLElement | null {
  let node = el.parentElement;
  while (node) {
    const { overflowY } = getComputedStyle(node);
    if (
      (overflowY === "auto" || overflowY === "scroll") &&
      node.scrollHeight > node.clientHeight
    ) {
      return node;
    }
    node = node.parentElement;
  }
  return null;
}

/**
 * How long to wait before measuring: the `.collapsible` expand/collapse
 * transition is 0.22s (see styles.css), so 240ms lets BOTH the opening
 * editor and any concurrently-closing one finish before we measure —
 * scrolling earlier races the height changes, and a collapse above the
 * target card shifts its final position.
 */
const EXPAND_SETTLE_MS = 240;

/**
 * Smoothly scroll an expanded todo card so its top lands near the top of its
 * scroll container.
 *
 * Waits for the editor's expand/collapse height animation to settle before
 * measuring, then scrolls the container explicitly (scrollIntoView is only a
 * fallback when no scrollable ancestor exists). Under
 * `prefers-reduced-motion: reduce` there is no height transition, so it
 * measures on the next frame and jumps instantly.
 *
 * Returns a cancel function suitable as a useEffect cleanup.
 */
export function smoothScrollToCard(card: HTMLElement): () => void {
  const reduceMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)"
  ).matches;

  let raf = 0;
  const timer = window.setTimeout(
    () => {
      // One frame after the timeout so post-transition layout is committed.
      raf = requestAnimationFrame(() => {
        const behavior: ScrollBehavior = reduceMotion ? "auto" : "smooth";
        const container = findScrollContainer(card);
        if (container) {
          const top =
            card.getBoundingClientRect().top -
            container.getBoundingClientRect().top +
            container.scrollTop -
            8;
          container.scrollTo({ top: Math.max(0, top), behavior });
        } else {
          card.scrollIntoView({ behavior, block: "start" });
        }
      });
    },
    reduceMotion ? 0 : EXPAND_SETTLE_MS
  );

  return () => {
    window.clearTimeout(timer);
    cancelAnimationFrame(raf);
  };
}
