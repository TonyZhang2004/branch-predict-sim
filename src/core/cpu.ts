import { createTable, train, type PredictionPolicy } from "../predictors/predictor";
import { execute } from "./execute";
import { fetchInstruction } from "./fetch";
import { resolveOperands } from "./forwarding";
import { type Program, REGISTER_COUNT, validateProgram, WORD_BYTES } from "./instruction";
import { advanceStats, initialStats } from "./statistics";
import type {
  BranchDecision,
  CpuState,
  CycleRecord,
  Decoded,
  FlushedSlot,
  RegisterWrite,
  Resolution,
  Slot,
} from "./state";

/** Keep this immutable starting state to reset a run without reloading it. */
export function createCpu(program: Program, policy: PredictionPolicy = "wait"): CpuState {
  validateProgram(program);
  const instructions = program.instructions.map((instruction) => Object.freeze({ ...instruction }));
  const registers = Array<number>(REGISTER_COUNT).fill(0);
  for (const [index, value] of Object.entries(program.initialRegisters ?? {})) {
    const register = Number(index);
    if (register !== 0) registers[register] = value | 0;
  }

  return Object.freeze({
    policy,
    table: createTable(),
    stats: initialStats,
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

function resolvePrediction(cpu: CpuState, actual: BranchDecision | null) {
  const slot = cpu.idEx?.slot;
  if (!actual || !slot?.prediction) return { table: cpu.table, resolution: null };
  const { pc, prediction } = slot;
  // Score the saved forecast, but train the latest value at this PC.
  const { table, training } = train(cpu.policy, cpu.table, pc, actual.taken);
  // Predicting the wrong direction still follows the right path if target == PC + 4.
  const redirect = prediction.nextPc !== actual.nextPc;
  const exitPc = cpu.instructions.length * WORD_BYTES;
  const resolution: Resolution = Object.freeze({
    pc,
    prediction,
    training,
    actual,
    redirect,
    directionCorrect: prediction.taken === actual.taken,
    // The two lost fetch opportunities cost nothing if only the drain remains.
    lostCycles: redirect && actual.nextPc !== exitPc ? 2 : 0,
  });
  return { table, resolution };
}

function youngerWork(fetched: Slot | null, decoded: Slot | null, resolution: Resolution | null) {
  const flushed: FlushedSlot[] = [];
  if (resolution?.redirect) {
    if (fetched) flushed.push(Object.freeze({ stage: "IF", slot: fetched }));
    if (decoded) flushed.push(Object.freeze({ stage: "ID", slot: decoded }));
  }
  const outcome = resolution ? (resolution.redirect ? "flushed" : "keep") : null;
  // Even after an EX hit, a branch in ID can still invalidate the current fetch.
  const pending = decoded?.prediction && !resolution?.redirect;
  const speculation: CycleRecord["speculation"] = Object.freeze({
    IF: fetched && (pending ? "pending" : outcome),
    ID: decoded && outcome,
  });
  return { speculation, flushed: Object.freeze(flushed) };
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
  // IF reads the starting table. EX updates are visible from the next cycle.
  const fetch = fetchInstruction(cpu, branch);
  const { table, resolution } = resolvePrediction(cpu, branch);
  const stats = advanceStats(cpu.stats, branch, resolution, fetch.status);
  const redirect = resolution?.redirect;
  const { speculation, flushed } = youngerWork(fetch.slot, ifId, resolution);

  // Preserve same-cycle occupancy in the record. Only the next latches are squashed.
  const state: CpuState = Object.freeze({
    policy: cpu.policy,
    table,
    stats,
    instructions: cpu.instructions,
    registers,
    cycle: cpu.cycle + 1,
    retired: cpu.retired + (memWb ? 1 : 0),
    nextId: cpu.nextId + (fetch.slot ? 1 : 0),
    pc: redirect ? resolution.actual.nextPc : fetch.nextPc,
    ifId: redirect ? null : fetch.slot,
    idEx: redirect ? null : decoded,
    exMem: idEx && Object.freeze({ slot: idEx.slot, write: result?.write ?? null }),
    memWb: exMem,
    done: fetch.status === "end" && !ifId && !idEx && !exMem,
  });

  const record: CycleRecord = Object.freeze({
    cycle: state.cycle,
    retired: state.retired,
    table,
    stats,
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
    resolution,
    speculation,
    flushed,
    write,
  });
  return { state, record };
}
