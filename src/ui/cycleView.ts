import { type Instruction, isBranch, type Program } from "../core/instruction";
import type { BranchDecision, CycleRecord, Operand, Slot } from "../core/state";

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

function describePath({ taken, nextPc }: BranchDecision) {
  return { address: formatAddress(nextPc), direction: taken ? "taken" : "not taken" };
}

/** Keep the latest result readable after a brief resolution frame has passed. */
function lastResolution(records: readonly CycleRecord[], exitPc: number) {
  for (let i = records.length - 1; i >= 0; i--) {
    const { cycle, resolution, flushed } = records[i]!;
    if (!resolution) continue;
    const { pc, prediction, actual, directionCorrect, redirect, lostCycles } = resolution;
    const next = formatAddress(actual.nextPc);
    const action =
      actual.nextPc === exitPc
        ? "Program exit"
        : redirect
          ? `Next fetch ${next}`
          : `${next} already in decode`;
    return {
      cycle,
      pc: formatAddress(pc),
      title: directionCorrect ? "Correct prediction" : "Misprediction",
      correct: directionCorrect,
      predicted: describePath(prediction),
      actual: describePath(actual),
      cost: redirect ? `+${lostCycles} cycles` : "No flush",
      discarded: redirect ? `${flushed.length} flushed` : null,
      action,
    };
  }
  return null;
}

export type PredictionView = ReturnType<typeof predictionView>;

export function predictionView(records: readonly CycleRecord[], exitPc: number, complete: boolean) {
  const record = records.at(-1);
  const last = lastResolution(records, exitPc);
  const current = record?.resolution ? last : null;
  const pending = [record?.stages.ID, record?.stages.IF].find((slot) => slot?.prediction);
  const nextPc = record?.nextPc ?? 0;
  let title = nextPc === exitPc ? "Draining pipeline" : `Next fetch ${formatAddress(nextPc)}`;
  let detail = "";

  if (current) {
    title = current.title;
  } else if (complete) {
    const lost = records.reduce((sum, r) => sum + (r.resolution?.lostCycles ?? 0), 0);
    title = `${record?.retired ?? 0} retired · ${lost} cycles lost`;
  } else if (pending?.prediction) {
    const { address, direction } = describePath(pending.prediction);
    title = `Predict ${direction} · ${address}`;
    detail = `Branch ${formatAddress(pending.pc)} resolves in EX`;
  } else if (records.at(-2)?.resolution?.redirect && record?.stages.IF) {
    title = `Fetch resumed at ${formatAddress(record.stages.IF.pc)}`;
  }
  return { title, detail, current, last };
}

export type TimelineRow = {
  slot: Slot;
  fetchedAt: number;
  pendingAt: number | null;
  keptAt: number | null;
  recovered: boolean;
  flushedAt: number | null;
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
        pendingAt: record.speculation.IF === "pending" ? record.cycle : null,
        keptAt: null,
        // A redirect to the program exit has no subsequent fetch to mark.
        recovered: records[column - 1]?.resolution?.redirect === true,
        flushedAt: null,
        stages: Array<Stage | null>(records.length).fill(null),
      });
    }
    for (const stage of stageOrder) {
      const slot = record.stages[stage];
      const row = slot && rows.get(slot.id);
      if (!row) continue;
      row.stages[column] = stage;
      if ((stage === "IF" || stage === "ID") && record.speculation[stage] === "keep") {
        row.keptAt = record.cycle;
      }
    }
    for (const { slot } of record.flushed) {
      const row = rows.get(slot.id);
      if (row) row.flushedAt = record.cycle;
    }
  }
  return [...rows.values()];
}

/** The timeline starts at cycle 1. Leave cells beyond each instruction's lifetime blank. */
export function traceState(row: TimelineRow, cycle: number) {
  if (!row.stages[cycle - 1]) return null;
  if (cycle === row.flushedAt) return "flushed";
  if (row.keptAt !== null) return "kept";
  if (row.recovered) return "recovered";
  if (cycle === row.pendingAt) return "pending";
  return null;
}

/** The fixed demo has one branch and ends with the target's register write. */
export function recoveryPath(records: readonly CycleRecord[]) {
  const branch = records.find((record) => record.resolution);
  const writeBack = records.at(-1);
  if (!branch?.resolution || !writeBack?.write) {
    throw new Error("The recovery trace needs a completed Branch demo prediction.");
  }
  const { resolution } = branch;
  return {
    resolution,
    resolvedAt: branch.cycle,
    writeBackAt: writeBack.cycle,
    // Both scenarios have the same branch. Show only the instructions after it.
    rows: buildTimeline(records).filter((row) => row.fetchedAt > resolution.prediction.cycle),
  };
}
