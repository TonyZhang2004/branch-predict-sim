import type { Program } from "../core/instruction";

function loop(iterations: number): Program {
  return {
    instructions: [
      { op: "ADDI", rd: 1, rs1: 0, imm: iterations },
      { op: "ADDI", rd: 1, rs1: 1, imm: -1 },
      { op: "BNE", rs1: 1, rs2: 0, target: 4 },
      { op: "ADDI", rd: 2, rs1: 0, imm: 100 },
    ],
  };
}

export const countdown = loop(3);
export const longLoop = loop(64);

export const branchDemo: Program = {
  initialRegisters: { 1: 1 },
  instructions: [
    { op: "BNE", rs1: 1, rs2: 0, target: 12 },
    { op: "ADDI", rd: 2, rs1: 2, imm: 1 },
    { op: "ADDI", rd: 3, rs1: 3, imm: 1 },
    { op: "ADDI", rd: 4, rs1: 4, imm: 1 },
  ],
};
