import type { Counter, PredictionPolicy, PredictorTable, Training } from "../predictors/predictor";
import type { Instruction } from "./instruction";
import type { BranchStats } from "./statistics";

export type BranchDecision = Readonly<{ taken: boolean; nextPc: number }>;
/** The lookup belongs to this visit, even if the same PC trains before EX. */
export type Prediction = BranchDecision & Readonly<{ cycle: number; counter: Counter | null }>;

/** One dynamic instruction. Each visit to the same PC gets a new ID. */
export type Slot = Readonly<{
  id: number;
  pc: number;
  instruction: Instruction;
  prediction: Prediction | null;
}>;

export type Resolution = Readonly<{
  pc: number;
  prediction: Prediction;
  actual: BranchDecision;
  directionCorrect: boolean;
  redirect: boolean;
  lostCycles: number;
  training: Training | null;
}>;

type YoungerStage = "IF" | "ID";
export type Speculation = "pending" | "keep" | "flushed" | null;
export type FlushedSlot = Readonly<{ stage: YoungerStage; slot: Slot }>;

export type RegisterWrite = Readonly<{ rd: number; value: number }>;
export type Operand = Readonly<{
  value: number;
  source: "register" | "MEM" | "WB";
}>;
export type Operands = Readonly<{ rs1: Operand; rs2: Operand | null }>;

// Values held between stages, separate from the public timeline.
export type Decoded = Readonly<{
  slot: Slot;
  rs1: number;
  rs2: number | null;
}>;
type Executed = Readonly<{ slot: Slot; write: RegisterWrite | null }>;

export type CpuState = Readonly<{
  policy: PredictionPolicy;
  table: PredictorTable;
  stats: BranchStats;
  instructions: readonly Instruction[];
  registers: readonly number[];
  cycle: number;
  retired: number;
  nextId: number;
  /** The address for the next fetch, or null while waiting for a branch. */
  pc: number | null;
  ifId: Slot | null;
  idEx: Decoded | null;
  exMem: Executed | null;
  memWb: Executed | null;
  done: boolean;
}>;

/** Occupancy during this cycle, with register values after its write-back. */
export type CycleRecord = Readonly<{
  cycle: number;
  retired: number;
  table: PredictorTable;
  stats: BranchStats;
  registers: readonly number[];
  stages: Readonly<Record<"IF" | "ID" | "EX" | "MEM" | "WB", Slot | null>>;
  fetchStatus: "fetched" | "blocked" | "end";
  nextPc: number | null;
  operands: Operands | null;
  branch: BranchDecision | null;
  resolution: Resolution | null;
  speculation: Readonly<Record<YoungerStage, Speculation>>;
  flushed: readonly FlushedSlot[];
  write: RegisterWrite | null;
}>;
