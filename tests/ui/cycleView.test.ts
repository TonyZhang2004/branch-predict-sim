import { describe, expect, it } from "vitest";
import { branchDemo, countdown } from "../../src/examples/programs";
import {
  buildTimeline,
  formatAddress,
  formatInstruction,
  forwardingPaths,
  predictionView,
  recoveryPath,
  referencedRegisters,
  traceState,
} from "../../src/ui/cycleView";
import { run } from "../core/run";

describe("program display", () => {
  it("pads short addresses without truncating longer ones", () => {
    expect([0, 4, 8, 12, 256].map(formatAddress)).toEqual([
      "0x00",
      "0x04",
      "0x08",
      "0x0C",
      "0x100",
    ]);
  });

  it("uses hexadecimal for branch targets and decimal for arithmetic operands", () => {
    expect(countdown.instructions.map(formatInstruction)).toEqual([
      "ADDI x1, x0, 3",
      "ADDI x1, x1, -1",
      "BNE x1, x0, 0x04",
      "ADDI x2, x0, 100",
    ]);
    expect(formatInstruction({ op: "SUB", rd: 4, rs1: 12, rs2: 7 })).toBe("SUB x4, x12, x7");
  });

  it("includes x0 and all referenced registers once in numerical order", () => {
    expect(referencedRegisters(countdown)).toEqual([0, 1, 2]);
    expect(referencedRegisters(branchDemo)).toEqual([0, 1, 2, 3, 4]);
    expect(
      referencedRegisters({
        instructions: [{ op: "ADD", rd: 10, rs1: 31, rs2: 2 }],
      }),
    ).toEqual([0, 2, 10, 31]);
  });
});

describe("forwarding paths", () => {
  it("uses the forwarded value even when WB writes a different value to x1", () => {
    const { records } = run(countdown);
    expect(forwardingPaths(records[0]!)).toEqual([]);
    expect(forwardingPaths(records[4]!)).toEqual([{ source: "MEM", register: 1, value: 2 }]);
    expect(records[4]?.registers[1]).toBe(3);
  });

  it("separates independent sources and combines repeated reads of the same result", () => {
    const { records } = run({
      instructions: [
        { op: "ADDI", rd: 1, rs1: 0, imm: 5 },
        { op: "ADDI", rd: 2, rs1: 0, imm: 4 },
        { op: "SUB", rd: 3, rs1: 1, rs2: 2 },
        { op: "ADD", rd: 4, rs1: 3, rs2: 3 },
      ],
    });
    expect(forwardingPaths(records[4]!)).toEqual([
      { source: "WB", register: 1, value: 5 },
      { source: "MEM", register: 2, value: 4 },
    ]);
    expect(forwardingPaths(records[5]!)).toEqual([{ source: "MEM", register: 3, value: 1 }]);
  });
});

describe("prediction captions", () => {
  it("waits for EX before showing a result and never schedules an already fetched target", () => {
    const { records } = run(branchDemo, 10, "always-taken");
    expect(predictionView(records.slice(0, 2), 16, false)).toMatchObject({
      title: "Predict taken · 0x0C",
      current: null,
      last: null,
    });
    const hit = predictionView(records.slice(0, 3), 16, false);
    expect(hit.current).toMatchObject({
      pc: "0x00",
      cost: "No flush",
      action: "0x0C already in decode",
    });
    expect(predictionView(records, 16, true)).toMatchObject({
      title: "2 retired · 0 cycles lost",
      current: null,
      last: hit.current,
    });
  });

  it("reports a single discarded slot and the full two-cycle delay for each redirect", () => {
    const { records } = run(countdown, 20, "always-not-taken");
    const miss = predictionView(records.slice(0, 5), 16, false);
    expect(miss.current).toMatchObject({
      predicted: { address: "0x0C", direction: "not taken" },
      actual: { address: "0x04", direction: "taken" },
      discarded: "1 flushed",
      cost: "+2 cycles",
      action: "Next fetch 0x04",
    });
    expect(predictionView(records.slice(0, 6), 16, false)).toMatchObject({
      title: "Fetch resumed at 0x04",
      current: null,
      last: miss.current,
    });
    expect(predictionView(records, 16, true)).toMatchObject({
      title: "8 retired · 4 cycles lost",
      last: { cycle: 13, correct: true },
    });
  });

  it("can show a wrong direction with no flush and an immediate exit", () => {
    const { records } = run(
      {
        instructions: [{ op: "BEQ", rs1: 0, rs2: 0, target: 4 }],
      },
      3,
      "always-not-taken",
    );
    expect(predictionView(records, 4, false).current).toMatchObject({
      title: "Misprediction",
      cost: "No flush",
      action: "Program exit",
    });
  });
});

describe("cycle timeline", () => {
  it("tracks kept work only after confirmation and leaves all other cells empty", () => {
    const { records } = run(branchDemo, 10, "always-taken");
    const pending = buildTimeline(records.slice(0, 2))[1]!;
    expect(traceState(pending, 2)).toBe("pending");
    const { rows, resolvedAt, writeBackAt } = recoveryPath(records);
    expect([resolvedAt, writeBackAt]).toEqual([3, 6]);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.keptAt).toBe(3);
    expect(Array.from({ length: 8 }, (_, i) => traceState(rows[0]!, i + 1))).toEqual([
      null,
      "kept",
      "kept",
      "kept",
      "kept",
      "kept",
      null,
      null,
    ]);
    expect(traceState(pending, 2)).toBe("pending");
  });

  it("keeps discarded loop visits separate from later recovery fetches", () => {
    const { records } = run(countdown, 20, "always-not-taken");
    const rows = buildTimeline(records);
    expect(rows.filter((row) => row.recovered).map((row) => row.fetchedAt)).toEqual([6, 10]);
    const exits = rows.filter((row) => row.slot.pc === 12);
    expect(exits.map((row) => row.flushedAt)).toEqual([5, 9, null]);
    expect(exits.map((row) => row.keptAt)).toEqual([null, null, 13]);
    expect(records.map((r) => traceState(exits[0]!, r.cycle)).filter(Boolean)).toEqual([
      "pending",
      "flushed",
    ]);
    expect(buildTimeline(run(countdown).records).some((row) => row.recovered)).toBe(false);
  });

  it("includes only elapsed cycles and instructions actually fetched", () => {
    expect(buildTimeline([])).toEqual([]);
    const { records } = run(countdown, 5);
    expect(buildTimeline(records).map((row) => row.stages)).toEqual([
      ["IF", "ID", "EX", "MEM", "WB"],
      [null, "IF", "ID", "EX", "MEM"],
      [null, null, "IF", "ID", "EX"],
    ]);
    const rows = buildTimeline(run(branchDemo).records);
    expect(rows.map((row) => row.slot.pc)).toEqual([0, 12]);
  });

  it("keeps each loop visit in a separate row", () => {
    const rows = buildTimeline(run(countdown).records);
    const decrements = rows.filter((row) => row.slot.pc === 4);
    expect(decrements.map((row) => row.fetchedAt)).toEqual([2, 6, 10]);
    for (const { stages, fetchedAt } of decrements) {
      expect(stages.indexOf("IF")).toBe(fetchedAt - 1);
      expect(stages.filter(Boolean)).toEqual(["IF", "ID", "EX", "MEM", "WB"]);
    }
  });

  it("marks the last cell of only the discarded visits, including a branch fetched during EX", () => {
    const { records } = run(countdown, 20, "always-taken");
    const rows = buildTimeline(records);
    expect(rows.filter((row) => row.slot.pc === 8).map((row) => row.flushedAt)).toEqual([
      null,
      null,
      null,
      9,
    ]);
    const discarded = rows.filter((row) => row.flushedAt !== null);
    expect(discarded.map((row) => row.stages.filter(Boolean))).toEqual([["IF", "ID"], ["IF"]]);
    expect(discarded.map((row) => row.stages[8])).toEqual(["ID", "IF"]);
  });
});
