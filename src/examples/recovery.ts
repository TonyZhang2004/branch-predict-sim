import { createCpu, step } from "../core/cpu";
import type { CycleRecord } from "../core/state";
import { branchDemo } from "./programs";

function trace(policy: "always-taken" | "always-not-taken"): readonly CycleRecord[] {
  const initial = createCpu(branchDemo, policy);
  const records: CycleRecord[] = [];
  for (let tick = step(initial); tick; tick = step(tick.state)) {
    records.push(tick.record);
  }
  return Object.freeze(records);
}

/** Run the finite Branch demo under each policy independently of playback. */
export function branchDemoTraces() {
  return { taken: trace("always-taken"), notTaken: trace("always-not-taken") };
}
