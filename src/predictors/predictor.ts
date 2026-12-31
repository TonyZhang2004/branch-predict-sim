import {
  type AdaptivePolicy,
  type Counter,
  initialCounter,
  nextCounter,
  predictsTaken,
} from "./counters";
import { predictDirection, type StaticPolicy } from "./static";

export { type AdaptivePolicy, type Counter, initialCounter, predictsTaken };
export type PredictionPolicy = StaticPolicy | AdaptivePolicy;
export type PredictorTable = Readonly<Partial<Record<number, Counter>>>;
export type Training = Readonly<{ before: Counter; after: Counter }>;

export function isAdaptive(policy: PredictionPolicy): policy is AdaptivePolicy {
  return policy === "one-bit" || policy === "two-bit";
}

export function createTable(): PredictorTable {
  return Object.freeze({});
}

/** Speculative reads never allocate entries, even on the first visit to a PC. */
export function lookup(
  policy: PredictionPolicy,
  table: PredictorTable,
  pc: number,
  target: number,
): Readonly<{ taken: boolean; counter: Counter | null }> | null {
  if (!isAdaptive(policy)) {
    const taken = predictDirection(policy, pc, target);
    return taken === null ? null : Object.freeze({ taken, counter: null });
  }
  const counter = table[pc] ?? initialCounter(policy);
  return Object.freeze({ taken: predictsTaken(policy, counter), counter });
}

/** Train the current entry at EX. An older visit may have updated it since IF. */
export function train(
  policy: PredictionPolicy,
  table: PredictorTable,
  pc: number,
  taken: boolean,
): Readonly<{ table: PredictorTable; training: Training | null }> {
  if (!isAdaptive(policy)) return Object.freeze({ table, training: null });

  const before = table[pc] ?? initialCounter(policy);
  const after = nextCounter(policy, before, taken);
  return Object.freeze({
    table: before === after ? table : Object.freeze({ ...table, [pc]: after }),
    training: Object.freeze({ before, after }),
  });
}
