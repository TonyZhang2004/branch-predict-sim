import { describe, expect, it } from "vitest";
import { countdown } from "../../src/examples/programs";
import { historyWindow, stageTrace, visibleCycles } from "../../src/ui/historyWindow";
import { run } from "../core/run";

describe("stage matrix", () => {
  const { records } = run(countdown, 16, "two-bit");

  it("caps the window at eight columns and adapts to the output pane", () => {
    expect([1024, 500, 390, 320, 240].map(visibleCycles)).toEqual([8, 8, 6, 4, 4]);
  });

  it("only shows recorded cycles, even at startup and after a reset", () => {
    expect(historyWindow([], 8, null, 11)).toMatchObject({
      columns: [],
      selected: 0,
      earlier: null,
      later: null,
    });
    const first = historyWindow(records.slice(0, 2), 8, null, 11);
    expect(first.columns.map((r) => r.cycle)).toEqual([1, 2]);
    expect(first.selected).toBe(2);
  });

  it("follows the latest cycle and keeps work fetched before the first visible column", () => {
    const at11 = historyWindow(records.slice(0, 11), 8, null, 0);
    expect(at11).toMatchObject({ start: 4, end: 11, selected: 11, earlier: 8, later: null });
    expect(at11.columns).toHaveLength(8);
    expect(at11.columns[0]?.stages.MEM).toBe(records[0]?.stages.IF);
    expect(at11.columns[0]?.stages.EX).toBe(records[1]?.stages.IF);
    expect(at11.columns[0]?.stages.ID).toBe(records[2]?.stages.IF);
    expect(historyWindow(records.slice(0, 12), 8, null, 8)).toMatchObject({ start: 5, end: 12 });
  });

  it("holds the inspected cycle in view while paging and resizing", () => {
    expect(historyWindow(records, 8, 8, 8)).toMatchObject({
      start: 1,
      end: 8,
      earlier: null,
      later: 16,
    });
    expect(historyWindow(records, 8, 9, 16)).toMatchObject({ start: 9, end: 16, selected: 9 });
    expect(historyWindow(records, 4, 9, 16)).toMatchObject({ start: 9, end: 12, selected: 9 });
    expect(historyWindow(records, 8, 2, 4)).toMatchObject({ start: 1, end: 8, selected: 2 });
  });

  it("preserves recovery at the left edge and distinguishes three visits to the same PC", () => {
    const { columns } = historyWindow(records.slice(0, 11), 6, null, 0);
    expect(stageTrace(records, columns[0]!, "IF")).toBe("recovered");
    expect(stageTrace(records, columns[3]!, "IF")).toBe("kept");
    expect(stageTrace(records, columns[3]!, "ID")).toBe("kept");
    const last = columns.at(-1)!;
    expect(stageTrace(records, last, "IF")).toBe("flushed");
    expect(stageTrace(records, last, "ID")).toBe("flushed");
    expect(stageTrace(records, last, "EX")).toBeNull();
    expect(stageTrace(records, last, "WB")).toBeNull();
    expect(last.stages.EX).toBe(columns[3]!.stages.IF);
    expect(last.stages.WB).toBe(columns[1]!.stages.IF);
  });

  it("limits a long loop to one page without renumbering cycles", () => {
    const loop = { instructions: [{ op: "BEQ", rs1: 0, rs2: 0, target: 0 }] } as const;
    const trace = run(loop, 10_000, "always-taken");
    expect(historyWindow(trace.records, 8, null, 0)).toMatchObject({
      start: 9993,
      end: 10000,
      selected: 10000,
      earlier: 9992,
      later: null,
    });
  });
});
