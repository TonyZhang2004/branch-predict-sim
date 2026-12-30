import { isBranch, WORD_BYTES } from "./instruction";
import type { BranchDecision, Operands, RegisterWrite, Slot } from "./state";

export function execute(
  { instruction, pc }: Slot,
  operands: Operands,
): { write: RegisterWrite | null; branch: BranchDecision | null } {
  const left = operands.rs1.value;
  const right = instruction.op === "ADDI" ? instruction.imm : operands.rs2!.value;

  if (isBranch(instruction)) {
    const taken = instruction.op === "BEQ" ? left === right : left !== right;
    const nextPc = taken ? instruction.target : pc + WORD_BYTES;
    return { write: null, branch: Object.freeze({ taken, nextPc }) };
  }

  // Suppress writes to x0 before the result can enter either bypass path.
  const { rd } = instruction;
  const value = (instruction.op === "SUB" ? left - right : left + right) | 0; // | 0 converts the result into signed int
  return { write: rd === 0 ? null : Object.freeze({ rd, value }), branch: null }; // discards writes to reg 0
}
