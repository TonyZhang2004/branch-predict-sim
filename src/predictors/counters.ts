export type AdaptivePolicy = "one-bit" | "two-bit";
export type Counter = 0 | 1 | 2 | 3;

export function initialCounter(policy: AdaptivePolicy): Counter {
  return policy === "one-bit" ? 0 : 1;
}

export function predictsTaken(policy: AdaptivePolicy, counter: Counter): boolean {
  return policy === "one-bit" ? counter === 1 : counter >= 2;
}

// Index by the current counter. Repeated endpoints implement saturation.
const increment = [1, 2, 3, 3] as const;
const decrement = [0, 0, 1, 2] as const;

export function nextCounter(policy: AdaptivePolicy, before: Counter, taken: boolean): Counter {
  if (policy === "one-bit") return taken ? 1 : 0;
  return taken ? increment[before] : decrement[before];
}
