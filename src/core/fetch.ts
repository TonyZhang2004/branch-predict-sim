import { isBranch, WORD_BYTES } from "./instruction";
import type { BranchDecision, CpuState, CycleRecord, Slot } from "./state";

type FetchResult = {
  slot: Slot | null;
  status: CycleRecord["fetchStatus"];
  nextPc: number | null;
};

export function fetchInstruction(
  { pc, instructions, nextId }: CpuState,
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

  return {
    slot: Object.freeze({ id: nextId, pc, instruction }),
    status: "fetched",
    nextPc: isBranch(instruction) ? null : pc + WORD_BYTES,
  };
}
