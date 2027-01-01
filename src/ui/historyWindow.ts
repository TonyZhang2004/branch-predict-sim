import type { CycleRecord } from "../core/state";
import type { Stage } from "./cycleView";

/** Leave room for a four-digit address and its outcome mark at narrow widths. */
export function visibleCycles(width: number) {
  return Math.min(8, Math.max(4, Math.floor((width - 60) / 55)));
}

/** Cycle numbers are absolute and one-based. A pinned cycle must survive resizing. */
export function historyWindow(
  records: readonly CycleRecord[],
  span: number,
  inspected: number | null,
  pageEnd: number,
) {
  const latest = records.length;
  const selected = inspected ?? latest;
  const end = Math.min(latest, Math.max(span, selected, Math.min(pageEnd, selected + span - 1)));
  const start = Math.max(1, end - span + 1);
  return {
    selected,
    start,
    end,
    columns: records.slice(start - 1, end),
    earlier: start > 1 ? Math.max(span, end - span) : null,
    later: end < latest ? Math.min(latest, end + span) : null,
  };
}

/** The restart marker can depend on the cycle immediately outside the window. */
export function stageTrace(records: readonly CycleRecord[], record: CycleRecord, stage: Stage) {
  if (stage !== "IF" && stage !== "ID") return null;
  if (stage === "IF" && record.stages.IF && records[record.cycle - 2]?.resolution?.redirect) {
    return "recovered";
  }
  const state = record.speculation[stage];
  return state === "keep" ? "kept" : state;
}
