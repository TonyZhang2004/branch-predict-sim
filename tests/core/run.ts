import { createCpu, step } from "../../src/core/cpu";
import type { Program } from "../../src/core/instruction";
import type { CycleRecord } from "../../src/core/state";
import type { PredictionPolicy } from "../../src/predictors/predictor";

/** Collect a bounded trace for assertions. The engine itself retains no history. */
export function run(program: Program, maxCycles = 1000, policy: PredictionPolicy = "wait") {
  let state = createCpu(program, policy);
  const records: CycleRecord[] = [];
  while (records.length < maxCycles) {
    const next = step(state);
    if (!next) break;
    records.push(next.record);
    state = next.state;
  }
  return { state, records, reason: state.done ? "complete" : "cycle-limit" } as const;
}
