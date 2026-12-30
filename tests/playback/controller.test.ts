import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { branchDemo, countdown } from "../../src/examples/programs";
import { createPlayback, speeds } from "../../src/playback/controller";
import { run } from "../core/run";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe.each(Object.entries({ countdown, branchDemo }))("%s playback", (_name, program) => {
  const expected = run(program);

  it.each(speeds)("reproduces every CPU record with autoplay at %s×", (speed) => {
    const player = createPlayback(program);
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
    expect(player.getSnapshot()).toMatchObject({ runId: last.runId + 1, cpu: { cycle: 1 }, speed });
    vi.runAllTimers();
    expect(player.getSnapshot().records).toEqual(last.records);
  });

  it("matches direct stepping with manual and mixed controls", () => {
    const player = createPlayback(program);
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
    const latest = callbacks.pop()!;
    const current = player.getSnapshot();
    callbacks.forEach((tick) => tick());
    expect(player.getSnapshot()).toBe(current);
    latest();
    expect(player.getSnapshot().cpu.cycle).toBe(2);
  });

  it("drops previous history on reset or program change and retains speed", () => {
    const player = createPlayback(countdown);
    const initial = player.getSnapshot();
    player.setSpeed(2);
    player.play();
    player.reset();
    expect(player.getSnapshot()).toEqual({ ...initial, runId: 1, speed: 2 });
    player.play();
    player.load(branchDemo);
    const loaded = player.getSnapshot();
    expect(loaded).toMatchObject({ status: "ready", records: [], speed: 2, runId: 2 });
    expect(loaded.cpu.registers[1]).toBe(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("publishes a stable snapshot once per change and respects unsubscribe", () => {
    const player = createPlayback(countdown);
    const first = player.getSnapshot();
    const notify = vi.fn();
    const unsubscribe = player.subscribe(notify);
    player.pause();
    player.setSpeed(1);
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
