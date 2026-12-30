import { type Instruction, isBranch, type Program } from "../core/instruction";
import type { CycleRecord, Operand, Slot } from "../core/state";

export type Stage = keyof CycleRecord["stages"];
export const stageNames = {
  IF: "Fetch",
  ID: "Decode",
  EX: "Execute",
  MEM: "Memory",
  WB: "Write-back",
} as const satisfies Record<Stage, string>;
export const stageOrder = Object.keys(stageNames) as readonly Stage[];

export function formatAddress(pc: number): string {
  return `0x${pc.toString(16).toUpperCase().padStart(2, "0")}`;
}

export function formatInstruction(instruction: Instruction): string {
  const { op, rs1 } = instruction;
  if (isBranch(instruction)) {
    return `${op} x${rs1}, x${instruction.rs2}, ${formatAddress(instruction.target)}`;
  }
  const right = instruction.op === "ADDI" ? instruction.imm : `x${instruction.rs2}`;
  return `${op} x${instruction.rd}, x${rs1}, ${right}`;
}

export function referencedRegisters(program: Program): number[] {
  const registers = new Set([0]);
  for (const instruction of program.instructions) {
    registers.add(instruction.rs1);
    if ("rs2" in instruction) registers.add(instruction.rs2);
    if ("rd" in instruction) registers.add(instruction.rd);
  }
  return [...registers].sort((a, b) => a - b);
}

export type ForwardingPath = Readonly<{
  source: "MEM" | "WB";
  register: number;
  value: number;
}>;

export function forwardingPaths(record: CycleRecord): readonly ForwardingPath[] {
  const { operands, stages } = record;
  if (!stages.EX || !operands) return [];

  const { instruction } = stages.EX;
  const paths: ForwardingPath[] = [];
  function addPath(register: number, operand: Operand | null) {
    if (!operand || operand.source === "register") return;
    // A single stage can forward the same result to both EX inputs.
    if (paths.some((path) => path.source === operand.source)) return;
    paths.push({ source: operand.source, register, value: operand.value });
  }
  addPath(instruction.rs1, operands.rs1);
  if ("rs2" in instruction) addPath(instruction.rs2, operands.rs2);
  return paths;
}

export type TimelineRow = {
  slot: Slot;
  fetchedAt: number;
  stages: (Stage | null)[];
};

/** A fetch starts a new row, even on repeated visits to the same PC. */
export function buildTimeline(records: readonly CycleRecord[]): TimelineRow[] {
  const rows = new Map<number, TimelineRow>();
  for (const [column, record] of records.entries()) {
    const fetched = record.stages.IF;
    if (fetched) {
      rows.set(fetched.id, {
        slot: fetched,
        fetchedAt: record.cycle,
        stages: Array<Stage | null>(records.length).fill(null),
      });
    }
    for (const stage of stageOrder) {
      const slot = record.stages[stage];
      const row = slot && rows.get(slot.id);
      if (row) row.stages[column] = stage;
    }
  }
  return [...rows.values()];
}
