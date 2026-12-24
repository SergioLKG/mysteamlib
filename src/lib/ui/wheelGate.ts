// Turns a stream of wheel events into single steps: one gesture, one section. A trackpad keeps
// sending smaller and smaller events after the fingers leave; those belong to the same gesture.

/** Silence that ends a gesture. */
export const GESTURE_GAP_MS = 140;
/** After a step, nothing counts for this long: the page is still moving. */
export const STEP_LOCK_MS = 450;
/** Pixels a gesture needs before it counts, so a brush of the trackpad does nothing. */
export const STEP_THRESHOLD_PX = 24;
/** A notch this much bigger than the previous event is a new push, not inertia. */
const NEW_PUSH_RATIO = 1.5;

export type Step = -1 | 0 | 1;

/** Returns a function that takes each event (pixels, milliseconds) and says whether to move. */
export function createWheelGate(): (delta: number, time: number) => Step {
  let lastTime = -Infinity;
  let lastSize = 0;
  let steppedAt = -Infinity;
  let total = 0;
  let spent = false;

  return (delta, time) => {
    const size = Math.abs(delta);
    const locked = time - steppedAt < STEP_LOCK_MS;
    const newPush = size >= STEP_THRESHOLD_PX && size > lastSize * NEW_PUSH_RATIO;
    // A notched wheel sends equal events: once unlocked, each one is a gesture of its own.
    const notch = size >= 100 && size === lastSize;
    if (!locked && (time - lastTime > GESTURE_GAP_MS || (spent && (newPush || notch)))) {
      total = 0;
      spent = false;
    }
    lastTime = time;
    lastSize = size;
    if (locked || spent) return 0;
    total = Math.sign(delta) === Math.sign(total) ? total + delta : delta;
    if (Math.abs(total) < STEP_THRESHOLD_PX) return 0;
    steppedAt = time;
    spent = true;
    return delta > 0 ? 1 : -1;
  };
}
