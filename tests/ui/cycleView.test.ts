import { describe, expect, it } from "vitest";
import { branchDemo, countdown } from "../../src/examples/programs";
import {
  buildTimeline,
  formatAddress,
  formatInstruction,
  forwardingPaths,
  referencedRegisters,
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

describe("cycle timeline", () => {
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
});
