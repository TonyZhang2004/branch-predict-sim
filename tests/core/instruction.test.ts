import { describe, expect, it } from "vitest";
import { type Instruction, validateProgram } from "../../src/core/instruction";

describe("validateProgram", () => {
  it("accepts word boundaries, the last register and a branch to the exit", () => {
    expect(() =>
      validateProgram({
        initialRegisters: { 0: 0xffff_ffff, 31: -0x8000_0000 },
        instructions: [
          { op: "ADDI", rd: 31, rs1: 0, imm: 0xffff_ffff },
          { op: "BEQ", rs1: 31, rs2: 0, target: 8 },
        ],
      }),
    ).not.toThrow();
  });

  it.each<Instruction>([
    { op: "ADD", rd: 32, rs1: 0, rs2: 0 },
    { op: "ADDI", rd: 1, rs1: -1, imm: 0 },
    { op: "SUB", rd: 1, rs1: 0, rs2: 1.5 },
    { op: "BNE", rs1: 1, rs2: 32, target: 0 },
  ])("rejects an invalid register in %o", (instruction) => {
    expect(() => validateProgram({ instructions: [instruction] })).toThrow(/register/);
  });

  it("rejects an invalid initial register index", () => {
    expect(() => validateProgram({ instructions: [], initialRegisters: { 32: 1 } })).toThrow(
      /register/,
    );
  });

  it.each([-0x8000_0001, 0x1_0000_0000, 1.5, NaN])("rejects invalid word %s", (value) => {
    const instruction = { op: "ADDI", rd: 1, rs1: 0, imm: value } as const;
    expect(() => validateProgram({ instructions: [instruction] })).toThrow(/32-bit/);
    expect(() => validateProgram({ instructions: [], initialRegisters: { 1: value } })).toThrow(
      /32-bit/,
    );
  });

  it.each([-4, 2, 8, NaN])("rejects invalid target address %s", (target) => {
    const branch = { op: "BEQ", rs1: 0, rs2: 0, target } as const;
    expect(() => validateProgram({ instructions: [branch] })).toThrow(/target/);
  });

  it("rejects unsupported opcodes at load time", () => {
    const instruction = { op: "MUL", rd: 1, rs1: 2, rs2: 3 } as unknown as Instruction;
    expect(() => validateProgram({ instructions: [instruction] })).toThrow(/opcode/);
  });
});
