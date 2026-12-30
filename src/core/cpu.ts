import { execute } from "./execute";
import { fetchInstruction } from "./fetch";
import { resolveOperands } from "./forwarding";
import { type Program, REGISTER_COUNT, validateProgram } from "./instruction";
import type { CpuState, CycleRecord, Decoded, RegisterWrite, Slot } from "./state";

/** Keep this immutable starting state to reset a run without reloading it. */
export function createCpu(program: Program): CpuState {
  validateProgram(program);
  const instructions = program.instructions.map((instruction) => Object.freeze({ ...instruction }));
  const registers = Array<number>(REGISTER_COUNT).fill(0);
  for (const [index, value] of Object.entries(program.initialRegisters ?? {})) {
    const register = Number(index);
    if (register !== 0) registers[register] = value | 0;
  }

  return Object.freeze({
    instructions: Object.freeze(instructions),
    registers: Object.freeze(registers),
    cycle: 0,
    retired: 0,
    nextId: 1,
    pc: 0,
    ifId: null,
    idEx: null,
    exMem: null,
    memWb: null,
    done: instructions.length === 0,
  });
}

function writeBack(registers: readonly number[], write: RegisterWrite | null) {
  if (!write) return registers;
  const updated = registers.slice();
  updated[write.rd] = write.value;
  return Object.freeze(updated);
}

function decode(slot: Slot, registers: readonly number[]): Decoded {
  const { instruction } = slot;
  return Object.freeze({
    slot,
    rs1: registers[instruction.rs1]!,
    rs2: instruction.op === "ADDI" ? null : registers[instruction.rs2]!,
  });
}

/** Advance one clock. A drained CPU produces no extra empty cycle. */
export function step(cpu: CpuState): { state: CpuState; record: CycleRecord } | null {
  if (cpu.done) return null;
  const { ifId, idEx, exMem, memWb } = cpu;

  // All stage inputs are the old latches. WB is visible to ID this cycle.
  const write = memWb?.write ?? null;
  const registers = writeBack(cpu.registers, write);
  const decoded = ifId && decode(ifId, registers);
  const operands = idEx && resolveOperands(idEx, exMem?.write ?? null, write);
  const result = idEx && operands && execute(idEx.slot, operands);
  const branch = result?.branch ?? null;
  const fetch = fetchInstruction(cpu, branch);

  // MEM passes through the previous EX result. This subset has no loads or stores.
  const state: CpuState = Object.freeze({
    instructions: cpu.instructions,
    registers,
    cycle: cpu.cycle + 1,
    retired: cpu.retired + (memWb ? 1 : 0),
    nextId: cpu.nextId + (fetch.slot ? 1 : 0),
    pc: fetch.nextPc,
    ifId: fetch.slot,
    idEx: decoded,
    exMem: idEx && Object.freeze({ slot: idEx.slot, write: result?.write ?? null }),
    memWb: exMem,
    done: fetch.status === "end" && !ifId && !idEx && !exMem,
  });

  const record: CycleRecord = Object.freeze({
    cycle: state.cycle,
    retired: state.retired,
    registers,
    stages: Object.freeze({
      IF: fetch.slot,
      ID: ifId,
      EX: idEx?.slot ?? null,
      MEM: exMem?.slot ?? null,
      WB: memWb?.slot ?? null,
    }),
    fetchStatus: fetch.status,
    nextPc: state.pc,
    operands,
    branch,
    write,
  });
  return { state, record };
}
