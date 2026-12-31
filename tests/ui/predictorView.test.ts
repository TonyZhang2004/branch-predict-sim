import { describe, expect, it } from "vitest";
import { createCpu } from "../../src/core/cpu";
import { initialStats } from "../../src/core/statistics";
import { branchDemo, countdown } from "../../src/examples/programs";
import { accuracy, branchHistory, counterLabel, predictorView } from "../../src/ui/predictorView";
import { run } from "../core/run";

describe("predictor display", () => {
  it("labels cold counters and leaves unscored accuracy undefined", () => {
    const one = predictorView(createCpu(countdown, "one-bit"), []);
    const two = predictorView(createCpu(countdown, "two-bit"), []);
    expect(one).toMatchObject({ value: 0, history: [] });
    expect(two).toMatchObject({ value: 1, history: [] });
    expect(one.accuracy).toEqual({ percent: "—", description: "No scored predictions" });
    expect(counterLabel("one-bit", 0)).toEqual({ bits: "0", name: "Not taken" });
    expect(counterLabel("two-bit", 1)).toEqual({ bits: "01", name: "Weakly not taken" });
    expect(counterLabel("two-bit", 0)).toEqual({ bits: "00", name: "Strongly not taken" });
  });

  it("rounds percentages only for display and reports the scored fraction", () => {
    expect(accuracy({ ...initialStats, scored: 3, misses: 1 })).toEqual({
      percent: "66.7%",
      description: "2 of 3 correct",
    });
    expect(accuracy({ ...initialStats, scored: 3, misses: 2 }).percent).toBe("33.3%");
    expect(accuracy({ ...initialStats, scored: 2, misses: 1 }).percent).toBe("50%");
    expect(accuracy({ ...initialStats, scored: 1, misses: 1 }).percent).toBe("0%");
    expect(accuracy({ ...initialStats, scored: 1, misses: 0 }).percent).toBe("100%");
  });

  it("prioritizes EX over same-cycle lookups and labels the next pending visit separately", () => {
    function frame(cycle: number) {
      const { state, records } = run(countdown, cycle, "two-bit");
      return predictorView(state, records);
    }
    expect(frame(3)).toMatchObject({ slot: { prediction: { cycle: 3, counter: 1 } }, history: [] });
    expect(frame(9)).toMatchObject({
      value: 3,
      slot: { prediction: { cycle: 7, counter: 2 } },
      last: { cycle: 9, resolution: { training: { before: 2, after: 3 } } },
    });
    expect(frame(10)).toMatchObject({
      slot: { prediction: { cycle: 9, counter: 2 } },
      last: { cycle: 9 },
      detail: "The last update was for the branch fetched in cycle 7.",
    });
    const exit = frame(11);
    expect(exit).toMatchObject({
      value: 2,
      slot: { prediction: { cycle: 9, counter: 2 } },
      last: { cycle: 11, resolution: { training: { before: 3, after: 2 } } },
    });
    expect(exit.history.map((row) => [row.fetchCycle, row.cycle])).toEqual([
      [3, 5],
      [7, 9],
      [9, 11],
    ]);
    expect(frame(16)).toEqual(exit);
  });

  it("explains repeated outcomes, saturation, and different forecasts after loop exit", () => {
    const repeated = run(countdown, 9, "one-bit");
    expect(predictorView(repeated.state, repeated.records).detail).toContain("Outcome repeated");
    const saturated = run(
      {
        instructions: [{ op: "BEQ", rs1: 0, rs2: 0, target: 0 }],
      },
      7,
      "two-bit",
    );
    expect(predictorView(saturated.state, saturated.records).detail).toContain("Counter saturated");
    const one = run(countdown, 16, "one-bit");
    const two = run(countdown, 16, "two-bit");
    expect(predictorView(one.state, one.records).detail).toContain("would predict not taken");
    expect(predictorView(two.state, two.records).detail).toContain("would predict taken");
  });

  it("explains both BTFNT choices and shows no counter on a fixed rule", () => {
    const backward = run(countdown, 3, "btfnt");
    const forward = run(branchDemo, 1, "btfnt");
    expect(predictorView(backward.state, backward.records)).toMatchObject({
      value: null,
      detail: "Backward taken, forward not taken. 0x04 < 0x08.",
    });
    expect(predictorView(forward.state, forward.records).detail).toContain("0x0C > 0x00");
  });

  it("counts waits per branch and keeps a blocked but unfinished visit out of history", () => {
    const rows = branchHistory(run(countdown, 12).records);
    expect(
      rows.map(({ fetchCycle, cycle, waits, resolution }) => [
        fetchCycle,
        cycle,
        waits,
        resolution,
      ]),
    ).toEqual([
      [3, 5, 2, null],
      [7, 9, 2, null],
    ]);
  });
});
