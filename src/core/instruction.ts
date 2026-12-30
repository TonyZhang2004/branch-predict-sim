export const WORD_BYTES = 4;
export const REGISTER_COUNT = 32;

export type BranchInstruction = Readonly<{
  op: "BEQ" | "BNE";
  rs1: number;
  rs2: number;
  /** Absolute byte address, including the exit address just past the program. */
  target: number;
}>;

export type Instruction =
  | Readonly<{ op: "ADD" | "SUB"; rd: number; rs1: number; rs2: number }>
  | Readonly<{ op: "ADDI"; rd: number; rs1: number; imm: number }>
  | BranchInstruction;

export interface Program {
  readonly instructions: readonly Instruction[];
  readonly initialRegisters?: Readonly<Record<number, number>>;
}

export function isBranch(instruction: Instruction): instruction is BranchInstruction {
  return instruction.op === "BEQ" || instruction.op === "BNE";
}

function checkRegister(index: number, location: string): void {
  if (!Number.isInteger(index) || index < 0 || index >= REGISTER_COUNT) {
    throw new RangeError(`Invalid register ${index} in ${location}`);
  }
}

function checkWord(value: number, location: string): void {
  // An input word can be written as a signed integer or an unsigned bit pattern.
  if (!Number.isInteger(value) || value < -0x8000_0000 || value > 0xffff_ffff) {
    throw new RangeError(`Invalid 32-bit value ${value} in ${location}`);
  }
}

export function validateProgram(program: Program): void {
  for (const [key, value] of Object.entries(program.initialRegisters ?? {})) {
    checkRegister(Number(key), "initial registers");
    checkWord(value, `initial x${key}`);
  }

  const exit = program.instructions.length * WORD_BYTES;
  for (const [index, instruction] of program.instructions.entries()) {
    const location = `instruction at PC ${index * WORD_BYTES}`;
    const { op } = instruction;
    checkRegister(instruction.rs1, location);
    switch (op) {
      case "ADD":
      case "SUB":
        checkRegister(instruction.rd, location);
        checkRegister(instruction.rs2, location);
        break;
      case "ADDI":
        checkRegister(instruction.rd, location);
        checkWord(instruction.imm, location);
        break;
      case "BEQ":
      case "BNE": {
        checkRegister(instruction.rs2, location);
        const { target } = instruction;
        if (!Number.isInteger(target) || target < 0 || target > exit || target % WORD_BYTES !== 0) {
          throw new RangeError(`Invalid branch target ${target} in ${location}`);
        }
        break;
      }
      default:
        throw new TypeError(`Unknown opcode ${op} in ${location}`);
    }
  }
}
