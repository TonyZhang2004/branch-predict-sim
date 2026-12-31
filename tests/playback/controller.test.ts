import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createCpu } from "../../src/core/cpu";
import { branchDemo, countdown } from "../../src/examples/programs";
import { createPlayback, speeds } from "../../src/playback/controller";
import { run } from "../core/run";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

const policies = [
  "wait",
  "always-taken",
  "always-not-taken",
  "btfnt",
  "one-bit",
  "two-bit",
] as const;
const cases = Object.entries({ countdown, branchDemo }).flatMap(([name, program]) =>
  policies.map((policy) => ({ name, program, policy })),
);

describe.each(cases)("$name playback with $policy", ({ program, policy }) => {
  const expected = run(program, 1000, policy);

  it.each(speeds)("reproduces every CPU record with autoplay at %s×", (speed) => {
    const player = createPlayback(program);
    player.setPolicy(policy);
    player.setSpeed(speed);
    player.play();
    expect(player.getSnapshot().cpu.cycle).toBe(1);
    vi.advanceTimersByTime((expected.records.length - 1) * (1000 / speed));
    const last = player.getSnapshot();
    expect(last.status).toBe("complete");
    expect(last.records).toEqual(expected.records);
    expect(last.cpu).toEqual(expected.state);
    expect(vi.getTimerCount()).toBe(0);
    player.step();
    expect(player.getSnapshot()).toBe(last);

    player.play();
    const replay = player.getSnapshot();
    expect(replay).toMatchObject({ runId: last.runId + 1, cpu: { cycle: 1, policy }, speed });
    expect(replay.records).toEqual(expected.records.slice(0, 1));
    vi.runAllTimers();
    expect(player.getSnapshot().records).toEqual(last.records);
  });

  it("matches direct stepping with manual and mixed controls", () => {
    const player = createPlayback(program);
    player.setPolicy(policy);
    for (const record of expected.records) {
      player.step();
      expect(player.getSnapshot().records.at(-1)).toEqual(record);
    }

    player.reset();
    player.play();
    vi.advanceTimersByTime(1000);
    player.step();
    expect(player.getSnapshot()).toMatchObject({ status: "paused", cpu: { cycle: 3 } });
    expect(vi.getTimerCount()).toBe(0);
    player.play();
    vi.runAllTimers();
    expect(player.getSnapshot().records).toEqual(expected.records);
  });
});

describe("playback clock", () => {
  it("adjusts the next delay without advancing or scheduling duplicate ticks", () => {
    const player = createPlayback(countdown);
    player.play();
    player.play();
    vi.advanceTimersByTime(999);
    player.setSpeed(4);
    expect(vi.getTimerCount()).toBe(1);
    vi.advanceTimersByTime(249);
    expect(player.getSnapshot().cpu.cycle).toBe(1);
    vi.advanceTimersByTime(1);
    expect(player.getSnapshot().cpu.cycle).toBe(2);
    player.pause();
    expect(vi.getTimerCount()).toBe(0);
    player.play();
    player.pause();
    expect(player.getSnapshot().cpu.cycle).toBe(3);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("ignores stale callbacks even if cancellation came too late", () => {
    const callbacks: (() => void)[] = [];
    const player = createPlayback(countdown, (tick) => {
      callbacks.push(tick);
      return () => {};
    });
    player.play();
    player.setSpeed(2);
    player.pause();
    player.play();
    player.reset();
    player.play();
    player.load(branchDemo);
    player.play();
    player.setPolicy("always-not-taken");
    player.play();
    const latest = callbacks.pop()!;
    const current = player.getSnapshot();
    callbacks.forEach((tick) => tick());
    expect(player.getSnapshot()).toBe(current);
    latest();
    expect(player.getSnapshot().cpu.cycle).toBe(2);
  });

  it("keeps learned entries across pause and speed changes and clears them on reset", () => {
    const player = createPlayback(countdown);
    player.setPolicy("two-bit");
    player.play();
    vi.advanceTimersByTime(4000);
    const trained = player.getSnapshot();
    expect(trained.cpu.table[0x08]).toBe(2);
    player.pause();
    player.setSpeed(4);
    vi.advanceTimersByTime(1000);
    expect(player.getSnapshot().cpu).toBe(trained.cpu);
    player.play();
    vi.advanceTimersByTime(750);
    expect(player.getSnapshot().cpu.table[0x08]).toBe(3);

    player.reset();
    const cold = player.getSnapshot();
    expect(cold.cpu).toEqual(createCpu(countdown, "two-bit"));
    expect(cold.records).toEqual([]);
    expect(cold.speed).toBe(4);
    expect(vi.getTimerCount()).toBe(0);
    expect(trained.cpu.table[0x08]).toBe(2);
    expect(trained.cpu.stats.resolved).toBe(1);
  });

  it("isolates a new policy and program from a queued branch resolution", () => {
    const callbacks: (() => void)[] = [];
    const player = createPlayback(countdown, (tick) => {
      callbacks.push(tick);
      return () => {};
    });
    player.setPolicy("two-bit");
    for (let cycle = 1; cycle <= 9; cycle++) player.step();
    player.play(); // Cycle 10. A late tick would train the third branch at cycle 11.
    const oldRun = player.getSnapshot();
    player.setPolicy("one-bit");
    expect(player.getSnapshot().cpu).toEqual(createCpu(countdown, "one-bit"));
    for (let cycle = 1; cycle <= 5; cycle++) player.step();
    expect(player.getSnapshot().cpu.table[0x08]).toBe(1);
    player.load(branchDemo);
    const cold = player.getSnapshot();
    expect(cold.cpu).toEqual(createCpu(branchDemo, "one-bit"));
    expect(cold.records).toEqual([]);
    callbacks[0]!();
    expect(player.getSnapshot()).toBe(cold);
    expect(oldRun.cpu.table[0x08]).toBe(3);
    expect(oldRun.cpu.stats.resolved).toBe(2);
  });

  it("cancels a speculative run on policy change and preserves the new policy on load", () => {
    const player = createPlayback(branchDemo);
    player.setSpeed(4);
    player.setPolicy("always-not-taken");
    player.play();
    vi.advanceTimersByTime(250);
    const pending = player.getSnapshot();
    expect(pending.records.at(-1)?.stages.IF?.pc).toBe(4);

    player.setPolicy("always-taken");
    const reset = player.getSnapshot();
    expect(reset).toMatchObject({
      runId: pending.runId + 1,
      status: "ready",
      speed: 4,
      records: [],
      cpu: { policy: "always-taken", cycle: 0 },
    });
    expect(vi.getTimerCount()).toBe(0);

    player.play();
    vi.advanceTimersByTime(250);
    expect(player.getSnapshot().records.at(-1)?.stages.IF?.pc).toBe(12);
    player.load(countdown);
    const loaded = player.getSnapshot();
    expect(loaded).toMatchObject({
      program: countdown,
      runId: reset.runId + 1,
      status: "ready",
      speed: 4,
      records: [],
      cpu: { policy: "always-taken", cycle: 0 },
    });
    expect(loaded.cpu.registers[1]).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each(policies)("reset during an unresolved branch preserves %s and speed", (policy) => {
    const player = createPlayback(branchDemo);
    player.setPolicy(policy);
    player.setSpeed(2);
    const initial = player.getSnapshot();
    player.play();
    vi.advanceTimersByTime(500);
    player.reset();
    expect(player.getSnapshot()).toEqual({ ...initial, runId: initial.runId + 1 });
    expect(vi.getTimerCount()).toBe(0);
  });

  it("publishes a stable snapshot once per change and respects unsubscribe", () => {
    const player = createPlayback(countdown);
    const first = player.getSnapshot();
    const notify = vi.fn();
    const unsubscribe = player.subscribe(notify);
    player.pause();
    player.setSpeed(1);
    player.setPolicy("wait");
    expect(player.getSnapshot()).toBe(first);
    player.step();
    expect(notify).toHaveBeenCalledOnce();
    expect(first.records).toEqual([]);
    unsubscribe();
    player.reset();
    expect(notify).toHaveBeenCalledOnce();
  });

  it("never schedules or records cycles for an empty program", () => {
    const player = createPlayback({ instructions: [] });
    player.play();
    player.step();
    expect(player.getSnapshot()).toMatchObject({ status: "complete", records: [] });
    expect(vi.getTimerCount()).toBe(0);
  });
});
