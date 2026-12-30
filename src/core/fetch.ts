import { predictDirection } from "../predictors/static";
import { isBranch, WORD_BYTES } from "./instruction";
import type { BranchDecision, CpuState, CycleRecord, Slot } from "./state";

type FetchResult = {
  slot: Slot | null;
  status: CycleRecord["fetchStatus"];
  nextPc: number | null;
};

export function fetchInstruction(
  { pc, instructions, nextId, policy, cycle }: CpuState,
  branch: BranchDecision | null,
): FetchResult {
  // The EX result arrives at the end of the cycle, too late for this fetch.
  if (pc === null) {
    return { slot: null, status: "blocked", nextPc: branch?.nextPc ?? null };
  }

  const instruction = instructions[pc / WORD_BYTES];
  if (!instruction) {
    return { slot: null, status: "end", nextPc: pc };
  }

  const fallThrough = pc + WORD_BYTES;
  let prediction = null;
  let nextPc: number | null = fallThrough;
  if (isBranch(instruction)) {
    const taken = predictDirection(policy);
    if (taken === null) {
      nextPc = null;
    } else {
      nextPc = taken ? instruction.target : fallThrough;
      prediction = Object.freeze({ taken, nextPc, cycle: cycle + 1 });
    }
  }
  return {
    slot: Object.freeze({ id: nextId, pc, instruction, prediction }),
    status: "fetched",
    nextPc,
  };
}
