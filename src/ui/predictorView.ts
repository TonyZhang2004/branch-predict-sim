import { isBranch } from "../core/instruction";
import type { BranchDecision, CpuState, CycleRecord, Resolution, Slot } from "../core/state";
import type { BranchStats } from "../core/statistics";
import {
  type AdaptivePolicy,
  type Counter,
  type PredictionPolicy,
  initialCounter,
  isAdaptive,
  predictsTaken,
} from "../predictors/predictor";
import { formatAddress } from "./cycleView";

export const policyLabels = {
  wait: "Wait",
  "always-taken": "Always taken",
  "always-not-taken": "Always not taken",
  btfnt: "BTFNT",
  "one-bit": "One-bit",
  "two-bit": "Two-bit",
} as const satisfies Record<PredictionPolicy, string>;

export function direction(taken: boolean) {
  return taken ? "taken" : "not taken";
}

const twoBitStates = [
  "Strongly not taken",
  "Weakly not taken",
  "Weakly taken",
  "Strongly taken",
] as const;

export function counterLabel(policy: AdaptivePolicy, value: Counter) {
  return {
    bits: value.toString(2).padStart(policy === "two-bit" ? 2 : 1, "0"),
    name: policy === "two-bit" ? twoBitStates[value] : value ? "Taken" : "Not taken",
  };
}

export function accuracy({ scored, misses }: BranchStats) {
  if (!scored) return { percent: "—", description: "No scored predictions" };
  const hits = scored - misses;
  return {
    percent: `${Math.round((1000 * hits) / scored) / 10}%`,
    description: `${hits} of ${scored} correct`,
  };
}

export type BranchVisit = {
  slot: Slot;
  fetchCycle: number;
  cycle: number;
  actual: BranchDecision;
  resolution: Resolution | null;
  waits: number;
};

/** Only a real EX decision adds a row. A speculative fetch can disappear before EX. */
export function branchHistory(records: readonly CycleRecord[]) {
  const visits: BranchVisit[] = [];
  let waitFetch = 0;
  let previousWaits = 0;
  for (const { cycle, stages, stats, branch, resolution } of records) {
    // Wait allows only one outstanding branch and has no saved prediction.
    if (stages.IF && !stages.IF.prediction && isBranch(stages.IF.instruction)) waitFetch = cycle;
    if (!branch || !stages.EX) continue;
    visits.push({
      slot: stages.EX,
      fetchCycle: resolution?.prediction.cycle ?? waitFetch,
      cycle,
      actual: branch,
      resolution,
      waits: stats.fetchWaits - previousWaits,
    });
    previousWaits = stats.fetchWaits;
  }
  return visits;
}

function rule(policy: PredictionPolicy) {
  switch (policy) {
    case "wait":
      return "Fetch pauses for two cycles while the branch reaches EX.";
    case "always-taken":
      return "Always fetch the branch target.";
    case "always-not-taken":
      return "Always fetch the next sequential instruction.";
    case "btfnt":
      return "Backward taken, forward not taken.";
    case "one-bit":
      return "Remember the last outcome at each branch address.";
    case "two-bit":
      return "Predict taken at 10 or 11. Taken adds one, not taken subtracts one.";
  }
}

export function predictorView(
  cpu: Pick<CpuState, "policy" | "table" | "stats">,
  records: readonly CycleRecord[],
) {
  const { policy, table } = cpu;
  const history = branchHistory(records);
  const last = history.at(-1);
  const current = records.at(-1);
  // EX takes priority over a concurrent (possibly squashed) IF. Between
  // resolutions, keep the last training event alongside the next lookup.
  const pending = current?.branch
    ? undefined
    : [current?.stages.ID, current?.stages.IF].find((slot) => slot && isBranch(slot.instruction));
  const slot = pending ?? last?.slot;
  const adaptive = isAdaptive(policy) ? policy : null;
  const value = adaptive && ((slot && table[slot.pc]) ?? initialCounter(adaptive));
  const pc = slot && formatAddress(slot.pc);
  const training = last?.resolution?.training;
  const unchanged = training && training.after === training.before;
  let detail = rule(policy);
  if (adaptive && value !== null && pc && training) {
    if (pending) {
      // The lookup and the most recent update can even share a PC and cycle.
      detail = `The last update was for the branch fetched in cycle ${last.fetchCycle}.`;
    } else {
      detail = `Another visit to ${pc} would predict ${direction(predictsTaken(adaptive, value))}.`;
      if (unchanged) {
        detail = (policy === "two-bit" ? "Counter saturated. " : "Outcome repeated. ") + detail;
      }
    }
  } else if (policy === "btfnt" && slot && isBranch(slot.instruction)) {
    const { target } = slot.instruction;
    const relation = target < slot.pc ? "<" : target === slot.pc ? "=" : ">";
    detail += ` ${formatAddress(target)} ${relation} ${pc}.`;
  }
  return {
    history,
    last,
    slot,
    adaptive,
    value,
    detail,
    accuracy: accuracy(cpu.stats),
  };
}

export type PredictorView = ReturnType<typeof predictorView>;
