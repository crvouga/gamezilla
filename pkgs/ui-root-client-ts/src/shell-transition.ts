import { flush } from 'solid-js';

type TransitionDocument = Document & {
  startViewTransition?: (update: () => void) => unknown;
};

/**
 * Runs a change of the shell's state (minimizing a space into its pill,
 * reopening it) as one view transition: the open space carries the
 * `live-space` transition name and so does the pill, so the browser draws
 * the space shrinking into the pill and growing back out of it. The motion
 * is `motion.css`'s: transform and opacity only, a plain cross-fade under
 * either reduced-motion setting. Where the browser has no view transitions
 * the change simply happens.
 */
export function runShellTransition(change: () => void): void {
  const doc = globalThis.document as TransitionDocument | undefined;
  if (doc?.startViewTransition === undefined) {
    change();
    return;
  }
  doc.startViewTransition(() => {
    change();
    // Solid batches writes to a microtask; the new state must be in the
    // DOM before the browser takes its "after" picture.
    flush();
  });
}
