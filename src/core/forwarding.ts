import type { Decoded, Operand, Operands, RegisterWrite } from "./state";

export function resolveOperands(
  decoded: Decoded,
  mem: RegisterWrite | null,
  wb: RegisterWrite | null,
): Operands {
  function read(register: number, captured: number): Operand {
    // A matching writer in MEM is one instruction newer than the one in WB.
    // preventing Read-After-Write problem
    if (mem?.rd === register) {
      return Object.freeze({ value: mem.value, source: "MEM" });
    }
    if (wb?.rd === register) {
      return Object.freeze({ value: wb.value, source: "WB" });
    }
    return Object.freeze({ value: captured, source: "register" });
  }

  const { instruction } = decoded.slot;
  return Object.freeze({
    rs1: read(instruction.rs1, decoded.rs1),
    rs2: instruction.op === "ADDI" ? null : read(instruction.rs2, decoded.rs2!),
  });
}
