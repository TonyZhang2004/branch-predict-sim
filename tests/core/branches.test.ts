import { describe, expect, it } from "vitest";
import { branchDemo, countdown } from "../../src/examples/programs";
import { run } from "./run";

describe("branch resolution without prediction", () => {
  it.each([
    { op: "BEQ", x2: 7, taken: true },
    { op: "BEQ", x2: 8, taken: false },
    { op: "BNE", x2: 7, taken: false },
    { op: "BNE", x2: 8, taken: true },
  ] as const)("$op with x1 = 7 and x2 = $x2 resolves to taken = $taken", ({ op, x2, taken }) => {
    const { state, records } = run({
      initialRegisters: { 1: 7, 2: x2 },
      instructions: [
        { op, rs1: 1, rs2: 2, target: 8 },
        { op: "ADDI", rd: 3, rs1: 0, imm: 1 },
      ],
    });

    const nextPc = taken ? 8 : 4;
    expect(records[1]).toMatchObject({ fetchStatus: "blocked", branch: null });
    expect(records[2]).toMatchObject({ fetchStatus: "blocked", branch: { taken, nextPc }, nextPc });
    expect(records[3]?.fetchStatus).toBe(taken ? "end" : "fetched");
    expect(state.registers[3]).toBe(taken ? 0 : 1);
    expect(state.retired).toBe(taken ? 1 : 2);
    // When the branch exits, both fetch waits overlap the pipeline drain.
    expect(state.cycle).toBe(taken ? 5 : 8);
  });

  it("can loop back from the final address before falling through and draining", () => {
    const { state, records, reason } = run({
      initialRegisters: { 1: 2 },
      instructions: [
        { op: "ADDI", rd: 1, rs1: 1, imm: -1 },
        { op: "BNE", rs1: 1, rs2: 0, target: 0 },
      ],
    });

    expect(records[3]?.branch).toEqual({ taken: true, nextPc: 0 });
    expect(records[4]?.stages.IF?.pc).toBe(0);
    expect(records[7]?.branch).toEqual({ taken: false, nextPc: 8 });
    expect(reason).toBe("complete");
    expect(state).toMatchObject({ cycle: 10, retired: 4 });
    expect(state.registers[1]).toBe(0);
  });

  it("waits for EX before fetching the demo target and never fetches the skipped instructions", () => {
    const { state, records } = run(branchDemo);

    expect(records.map(({ stages }) => stages.IF?.pc ?? null)).toEqual([
      0,
      null,
      null,
      12,
      null,
      null,
      null,
      null,
    ]);
    expect(records[2]).toMatchObject({
      stages: { EX: { pc: 0 } },
      branch: { taken: true, nextPc: 12 },
    });
    expect(records[7]).toMatchObject({ stages: { WB: { pc: 12 } }, write: { rd: 4, value: 1 } });
    expect(state.registers.slice(1, 5)).toEqual([1, 0, 0, 1]);
    expect(state.retired).toBe(2);
  });

  it("counts down in 18 cycles with three forwarded comparisons and six blocked fetches", () => {
    const { state, records } = run(countdown);

    const blocked = records.filter((r) => r.fetchStatus === "blocked");
    expect(blocked.map((r) => r.cycle)).toEqual([4, 5, 8, 9, 12, 13]);
    expect(blocked.every((r) => r.stages.IF === null)).toBe(true);

    // At cycle 5 the decrement in MEM is newer than the initializer in WB.
    expect(records[4]?.write).toEqual({ rd: 1, value: 3 });
    expect(records.filter((r) => r.branch)).toMatchObject([
      {
        cycle: 5,
        operands: { rs1: { source: "MEM", value: 2 } },
        branch: { taken: true, nextPc: 4 },
      },
      {
        cycle: 9,
        operands: { rs1: { source: "MEM", value: 1 } },
        branch: { taken: true, nextPc: 4 },
      },
      {
        cycle: 13,
        operands: { rs1: { source: "MEM", value: 0 } },
        branch: { taken: false, nextPc: 12 },
      },
    ]);

    const fetched = records.flatMap((r) => r.stages.IF ?? []);
    expect(fetched.map((i) => i.pc)).toEqual([0, 4, 8, 4, 8, 4, 8, 12]);
    expect(new Set(fetched.map((i) => i.id)).size).toBe(8);
    expect(records.flatMap((r) => r.stages.WB ?? [])).toEqual(fetched);
    expect(records[13]?.stages.IF?.pc).toBe(12);
    expect(records[14]?.stages.WB?.pc).toBe(8);
    expect(records[17]?.write).toEqual({ rd: 2, value: 100 });
    expect(state).toMatchObject({ cycle: 18, retired: 8, done: true });
    expect(state.registers.slice(1, 3)).toEqual([0, 100]);
  });
});
