import type { BranchDecision, CycleRecord, Resolution } from "./state";

export type BranchStats = Readonly<{
  resolved: number;
  scored: number;
  misses: number;
  lostCycles: number;
  fetchWaits: number;
}>;

export const initialStats: BranchStats = Object.freeze({
  resolved: 0,
  scored: 0,
  misses: 0,
  lostCycles: 0,
  fetchWaits: 0,
});

/** Only EX can score a prediction. A blocked fetch can coincide with a Wait decision. */
export function advanceStats(
  previous: BranchStats,
  branch: BranchDecision | null,
  resolution: Resolution | null,
  fetchStatus: CycleRecord["fetchStatus"],
): BranchStats {
  const blocked = fetchStatus === "blocked";
  if (!branch && !blocked) return previous;
  return Object.freeze({
    resolved: previous.resolved + (branch ? 1 : 0),
    scored: previous.scored + (resolution ? 1 : 0),
    misses: previous.misses + (resolution?.directionCorrect === false ? 1 : 0),
    lostCycles: previous.lostCycles + (resolution?.lostCycles ?? 0),
    fetchWaits: previous.fetchWaits + (blocked ? 1 : 0),
  });
}
