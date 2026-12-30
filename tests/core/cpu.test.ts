import { describe, expect, it } from "vitest";
import { createCpu, step } from "../../src/core/cpu";
import { countdown } from "../../src/examples/programs";
import { run } from "./run";

describe("clock and retirement", () => {
  it("starts and finishes an empty program at cycle zero", () => {
    const { state, records, reason } = run({ instructions: [] });
    expect(state).toMatchObject({ cycle: 0, retired: 0, done: true });
    expect(state.registers).toEqual(Array(32).fill(0));
    expect(reason).toBe("complete");
    expect(records).toEqual([]);
    expect(step(state)).toBeNull();
  });

  it("commits a single instruction only in cycle five and stops there", () => {
    const { state, records, reason } = run(
      {
        instructions: [{ op: "ADDI", rd: 31, rs1: 0, imm: -5 }],
      },
      5,
    );

    expect(records.map((r) => r.registers[31])).toEqual([0, 0, 0, 0, -5]);
    expect(records.map((r) => r.retired)).toEqual([0, 0, 0, 0, 1]);
    expect(records[4]?.write).toEqual({ rd: 31, value: -5 });
    expect(reason).toBe("complete");
    expect(step(state)).toBeNull();
  });

  it("advances three instructions one stage per cycle and drains in order", () => {
    const { records } = run({
      instructions: [
        { op: "ADDI", rd: 1, rs1: 0, imm: 1 },
        { op: "ADDI", rd: 2, rs1: 0, imm: 2 },
        { op: "ADDI", rd: 3, rs1: 0, imm: 3 },
      ],
    });
    const order = ["IF", "ID", "EX", "MEM", "WB"] as const;
    const timeline = records.map(({ stages }) =>
      order.map((stage) => stages[stage]?.id ?? "-").join(""),
    );
    expect(timeline).toEqual(["1----", "21---", "321--", "-321-", "--321", "---32", "----3"]);
    expect(records.map((r) => r.nextPc)).toEqual([4, 8, 12, 12, 12, 12, 12]);
    expect(records.map((r) => r.retired)).toEqual([0, 0, 0, 0, 1, 2, 3]);
  });

  it("distinguishes a bounded run from a program that has finished", () => {
    const { state, records, reason } = run(
      {
        instructions: [{ op: "BEQ", rs1: 0, rs2: 0, target: 0 }],
      },
      30,
    );
    expect(reason).toBe("cycle-limit");
    expect(records).toHaveLength(30);
    expect(state.done).toBe(false);
    expect(step(state)?.record.cycle).toBe(31);
  });
});

describe("replay", () => {
  it("retains earlier states and reproduces every cycle after reset", () => {
    const initial = createCpu(countdown);
    const expected = run(countdown);
    let current = initial;
    for (const record of expected.records) {
      const next = step(current)!;
      expect(next.record).toEqual(record);
      current = next.state;
    }
    expect(current).toEqual(expected.state);
    expect(initial).toEqual(createCpu(countdown));
    expect(step(initial)?.record).toEqual(expected.records[0]);
  });

  it("isolates the loaded program and snapshots from mutable inputs", () => {
    const instruction = { op: "ADDI" as const, rd: 2, rs1: 1, imm: 3 };
    const initialRegisters = { 1: 5 };
    const initial = createCpu({ instructions: [instruction], initialRegisters });
    instruction.imm = 100;
    initialRegisters[1] = 200;
    const { record } = step(initial)!;
    expect(record.stages.IF?.instruction).toMatchObject({ imm: 3 });
    expect(record.registers[1]).toBe(5);
    expect(Object.isFrozen(record)).toBe(true);
    expect(Object.isFrozen(record.registers)).toBe(true);
    expect(Object.isFrozen(record.stages.IF?.instruction)).toBe(true);
  });
});
