import { describe, expect, it } from "vitest";
import { createCpu, step } from "../../src/core/cpu";
import { branchDemo, countdown } from "../../src/examples/programs";
import { run } from "./run";

const noBranches = { resolved: 0, scored: 0, misses: 0, lostCycles: 0, fetchWaits: 0 };

describe("adaptive branch training", () => {
  it("looks up the old counter in IF and trains the current counter in EX", () => {
    const { records, state } = run(countdown, 20, "two-bit");
    expect(records[3]).toMatchObject({ table: {}, stats: noBranches });
    expect(records[4]).toMatchObject({
      resolution: { prediction: { cycle: 3, counter: 1 }, training: { before: 1, after: 2 } },
      table: { 8: 2 },
      stats: { resolved: 1, scored: 1, misses: 1, lostCycles: 2 },
    });

    // The third visit starts before the second visit's update is visible.
    expect(records[8]).toMatchObject({
      stages: { IF: { pc: 8, prediction: { cycle: 9, counter: 2 } } },
      resolution: { prediction: { cycle: 7, counter: 2 }, training: { before: 2, after: 3 } },
      table: { 8: 3 },
      stats: { resolved: 2, scored: 2, misses: 1, lostCycles: 2 },
    });
    expect(records[10]).toMatchObject({
      stages: { IF: { pc: 8, prediction: { cycle: 11, counter: 3 } } },
      speculation: { IF: "flushed", ID: "flushed" },
      operands: { rs1: { source: "MEM", value: 0 } },
      resolution: { prediction: { cycle: 9, counter: 2 }, training: { before: 3, after: 2 } },
      stats: { resolved: 3, scored: 3, misses: 2, lostCycles: 4 },
    });
    expect(records[10]?.stages.EX).toBe(records[8]?.stages.IF);
    expect(state.table).toEqual({ 8: 2 });
    expect(records.filter((r) => r.resolution?.training)).toHaveLength(3);
  });

  it("trains one bit even on a repeated outcome, then changes direction on loop exit", () => {
    const { records } = run(countdown, 20, "one-bit");
    expect(records.flatMap((r) => r.resolution?.training ?? [])).toEqual([
      { before: 0, after: 1 },
      { before: 1, after: 1 },
      { before: 1, after: 0 },
    ]);
    expect(records[8]?.table).toBe(records[7]?.table);
    expect(records.at(-1)?.table[8]).toBe(0);
  });

  it("scores a wrong direction with equal successors and trains consecutive PCs separately", () => {
    const { records, state } = run(
      {
        instructions: [
          { op: "BEQ", rs1: 0, rs2: 0, target: 4 },
          { op: "BNE", rs1: 0, rs2: 0, target: 0 },
          { op: "ADDI", rd: 1, rs1: 0, imm: 1 },
        ],
      },
      10,
      "two-bit",
    );
    expect(records[2]).toMatchObject({
      resolution: { redirect: false, directionCorrect: false, training: { before: 1, after: 2 } },
      speculation: { IF: "pending", ID: "keep" },
      flushed: [],
    });
    expect(records[3]?.resolution?.training).toEqual({ before: 1, after: 0 });
    expect(state.table).toEqual({ 0: 2, 4: 0 });
    expect(state.stats).toEqual({ ...noBranches, resolved: 2, scored: 2, misses: 1 });
  });

  it("trains the branch to exit and leaves both younger branch PCs untouched", () => {
    const { records, state } = run(
      {
        instructions: [
          { op: "BEQ", rs1: 0, rs2: 0, target: 12 },
          { op: "BEQ", rs1: 0, rs2: 0, target: 0 },
          { op: "BEQ", rs1: 0, rs2: 0, target: 0 },
        ],
      },
      10,
      "two-bit",
    );
    expect(records[1]?.table).toEqual({});
    expect(records[2]?.flushed).toHaveLength(2);
    expect(records[2]?.resolution).toMatchObject({
      redirect: true,
      training: { before: 1, after: 2 },
    });
    expect(state.cycle).toBe(5);
    expect(state.table).toEqual({ 0: 2 });
    expect(state.stats).toEqual({ ...noBranches, resolved: 1, scored: 1, misses: 1 });
  });

  it("records saturated training and ignores unresolved forecasts at a cycle limit", () => {
    const { records, state, reason } = run(
      {
        instructions: [{ op: "BEQ", rs1: 0, rs2: 0, target: 0 }],
      },
      8,
      "two-bit",
    );
    expect(reason).toBe("cycle-limit");
    expect(records.flatMap((r) => r.resolution?.training ?? [])).toEqual([
      { before: 1, after: 2 },
      { before: 2, after: 3 },
      { before: 3, after: 3 },
      { before: 3, after: 3 },
    ]);
    expect(records[7]?.table).toBe(records[5]?.table);
    expect(state.stats).toEqual({
      resolved: 4,
      scored: 4,
      misses: 1,
      lostCycles: 2,
      fetchWaits: 0,
    });
  });
});

describe("predictor snapshots", () => {
  it("isolates CPUs training opposite outcomes at the same PC, preserving their old snapshots", () => {
    let taken = createCpu(branchDemo, "two-bit");
    let fallThrough = createCpu({ ...branchDemo, initialRegisters: { 1: 0 } }, "two-bit");
    for (let cycle = 1; cycle <= 2; cycle++) {
      taken = step(taken)!.state;
      fallThrough = step(fallThrough)!.state;
    }
    const { state, record } = step(taken)!;
    const other = step(fallThrough)!;
    expect(state.table).toEqual({ 0: 2 });
    expect(other.state.table).toEqual({ 0: 0 });
    expect(state.stats.misses).toBe(1);
    expect(other.state.stats.misses).toBe(0);
    expect(taken.table).toEqual({});
    expect(taken.stats).toEqual(noBranches);
    expect(record.table).toBe(state.table);
    expect(record.stats).toBe(state.stats);
    expect(Object.isFrozen(record.table)).toBe(true);
    expect(Object.isFrozen(record.stats)).toBe(true);
    expect(Object.isFrozen(record.resolution?.training)).toBe(true);
  });

  it("leaves empty and straight-line runs unscored", () => {
    for (const instructions of [[], branchDemo.instructions.slice(1)]) {
      const { state } = run({ instructions }, 10, "one-bit");
      expect(state.stats).toEqual(noBranches);
      expect(state.table).toEqual({});
    }
  });
});
