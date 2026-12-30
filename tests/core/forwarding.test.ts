import { describe, expect, it } from "vitest";
import { run } from "./run";

describe("arithmetic and forwarding", () => {
  it("forwards each source independently from MEM and WB", () => {
    const { state, records } = run({
      instructions: [
        { op: "ADDI", rd: 1, rs1: 0, imm: 12 },
        { op: "ADDI", rd: 2, rs1: 0, imm: 5 },
        { op: "SUB", rd: 3, rs1: 1, rs2: 2 },
        { op: "ADD", rd: 4, rs1: 3, rs2: 3 },
      ],
    });
    expect(records[4]?.operands).toEqual({
      rs1: { source: "WB", value: 12 },
      rs2: { source: "MEM", value: 5 },
    });
    expect(state.registers.slice(1, 5)).toEqual([12, 5, 7, 14]);
    expect(state.cycle).toBe(8);
  });

  it("prefers the younger matching write even when the new value is zero", () => {
    const { state, records } = run({
      instructions: [
        { op: "ADDI", rd: 1, rs1: 0, imm: 7 },
        { op: "SUB", rd: 1, rs1: 1, rs2: 1 },
        { op: "ADDI", rd: 2, rs1: 1, imm: 1 },
      ],
    });
    expect(records[4]?.operands?.rs1).toEqual({ source: "MEM", value: 0 });
    expect(state.registers[2]).toBe(1);
  });

  it("makes WB visible to decode when the producer leaves the pipeline before EX", () => {
    const { state, records } = run({
      instructions: [
        { op: "ADDI", rd: 1, rs1: 0, imm: 19 },
        { op: "ADDI", rd: 2, rs1: 0, imm: 2 },
        { op: "ADDI", rd: 3, rs1: 0, imm: 3 },
        { op: "ADDI", rd: 4, rs1: 1, imm: 1 },
      ],
    });
    expect(records[4]?.stages).toMatchObject({ WB: { pc: 0 }, ID: { pc: 12 } });
    expect(records[5]?.operands?.rs1).toEqual({ source: "register", value: 19 });
    expect(state.registers[4]).toBe(20);
  });

  it("keeps x0 zero through initialization, forwarding and retirement", () => {
    const { state, records } = run({
      initialRegisters: { 0: 9 },
      instructions: [
        { op: "ADDI", rd: 0, rs1: 0, imm: 7 },
        { op: "ADD", rd: 1, rs1: 0, rs2: 0 },
        { op: "ADDI", rd: 2, rs1: 0, imm: 3 },
      ],
    });
    expect(records.every((r) => r.registers[0] === 0)).toBe(true);
    expect(records[4]?.write).toBeNull();
    expect(state.registers.slice(0, 3)).toEqual([0, 0, 3]);
    expect(state.retired).toBe(3);
  });

  it("wraps signed 32-bit arithmetic before results are forwarded", () => {
    const { state, records } = run({
      initialRegisters: { 1: 0x7fff_ffff, 2: 1, 3: 0xffff_ffff },
      instructions: [
        { op: "ADD", rd: 4, rs1: 1, rs2: 2 },
        { op: "SUB", rd: 5, rs1: 4, rs2: 2 },
        { op: "ADDI", rd: 6, rs1: 5, imm: 1 },
      ],
    });
    expect(records[3]?.operands?.rs1.value).toBe(-0x8000_0000);
    expect(state.registers.slice(3, 7)).toEqual([-1, -0x8000_0000, 0x7fff_ffff, -0x8000_0000]);
  });
});
