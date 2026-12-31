import { createCpu, step as stepCpu } from "../core/cpu";
import type { Program } from "../core/instruction";
import type { CpuState, CycleRecord } from "../core/state";
import type { PredictionPolicy } from "../predictors/predictor";
import { type Clock, timeoutClock } from "./clock";

export const speeds = [0.5, 1, 2, 4] as const;
export type Speed = (typeof speeds)[number];
export type PlaybackSnapshot = Readonly<{
  program: Program;
  cpu: CpuState;
  records: readonly CycleRecord[];
  speed: Speed;
  status: "ready" | "playing" | "paused" | "complete";
  runId: number;
}>;

function start(program: Program, cpu: CpuState, speed: Speed, runId: number): PlaybackSnapshot {
  return Object.freeze({
    program,
    cpu,
    records: Object.freeze([]),
    speed,
    status: cpu.done ? "complete" : "ready",
    runId,
  });
}

export function createPlayback(program: Program, clock: Clock = timeoutClock) {
  let initial = createCpu(program);
  let snapshot = start(program, initial, 1, 0);
  const listeners = new Set<() => void>();
  let cancelTick: (() => void) | undefined;

  function publish(next: PlaybackSnapshot) {
    cancelTick?.();
    cancelTick = undefined;
    snapshot = Object.freeze(next);
    if (next.status === "playing") {
      cancelTick = clock(() => {
        // Even an already queued callback belongs only to the snapshot that scheduled it.
        if (snapshot === next) advance(next, "playing");
      }, 1000 / next.speed);
    }
    for (const listener of listeners) listener();
  }

  function advance(from: PlaybackSnapshot, status: "playing" | "paused") {
    const tick = stepCpu(from.cpu);
    if (!tick) return;
    publish({
      ...from,
      cpu: tick.state,
      records: Object.freeze([...from.records, tick.record]),
      status: tick.state.done ? "complete" : status,
    });
  }

  function restart() {
    return start(snapshot.program, initial, snapshot.speed, snapshot.runId + 1);
  }

  function configure(next: Program, policy: PredictionPolicy) {
    initial = createCpu(next, policy);
    publish(start(next, initial, snapshot.speed, snapshot.runId + 1));
  }

  return {
    getSnapshot: () => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    play() {
      if (snapshot.status === "playing") return;
      advance(snapshot.cpu.done ? restart() : snapshot, "playing");
    },
    pause() {
      if (snapshot.status === "playing") publish({ ...snapshot, status: "paused" });
    },
    step() {
      advance(snapshot, "paused");
    },
    reset() {
      publish(restart());
    },
    load(next: Program) {
      configure(next, snapshot.cpu.policy);
    },
    setPolicy(policy: PredictionPolicy) {
      if (policy !== snapshot.cpu.policy) configure(snapshot.program, policy);
    },
    setSpeed(speed: Speed) {
      if (speed !== snapshot.speed) publish({ ...snapshot, speed });
    },
  };
}

export type PlaybackController = ReturnType<typeof createPlayback>;
