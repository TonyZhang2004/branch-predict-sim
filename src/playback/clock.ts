/** Schedule one tick and return its cancellation function. */
export type Clock = (tick: () => void, delayMs: number) => () => void;

export const timeoutClock: Clock = (tick, delayMs) => {
  const timer = setTimeout(tick, delayMs);
  return () => clearTimeout(timer);
};
