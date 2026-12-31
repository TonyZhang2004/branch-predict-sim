import { describe, expect, it } from "vitest";
import { branchDemo, countdown } from "../../src/examples/programs";
import { run } from "./run";

const programs = { branchDemo, countdown };

describe("branch prediction traces", () => {
  it.each([
    // Program, policy, EX cycles, forecasts, flushed slots, lost cycles, waits, finish.
    ["branchDemo", "wait", [3], "", 0, 0, 2, 8],
    ["branchDemo", "always-taken", [3], "T", 0, 0, 0, 6],
    ["branchDemo", "always-not-taken", [3], "N", 2, 2, 0, 8],
    ["branchDemo", "btfnt", [3], "N", 2, 2, 0, 8],
    ["branchDemo", "one-bit", [3], "N", 2, 2, 0, 8],
    ["branchDemo", "two-bit", [3], "N", 2, 2, 0, 8],
    ["countdown", "wait", [5, 9, 13], "", 0, 0, 6, 18],
    ["countdown", "always-taken", [5, 7, 9], "TTT", 2, 2, 0, 14],
    ["countdown", "always-not-taken", [5, 9, 13], "NNN", 2, 4, 0, 16],
    ["countdown", "btfnt", [5, 7, 9], "TTT", 2, 2, 0, 14],
    ["countdown", "one-bit", [5, 9, 11], "NTT", 3, 4, 0, 16],
    ["countdown", "two-bit", [5, 9, 11], "NTT", 3, 4, 0, 16],
  ] as const)(
    "%s with %s",
    (name, policy, ex, forecasts, flushed, lostCycles, fetchWaits, finish) => {
      const { state, records, reason } = run(programs[name], 20, policy);
      expect(reason).toBe("complete");
      expect(state).toMatchObject({ policy, cycle: finish });
      expect(records.filter((r) => r.branch).map((r) => r.cycle)).toEqual(ex);
      const resolutions = records.flatMap((r) => r.resolution ?? []);
      expect(records.filter((r) => r.resolution).map((r) => r.cycle)).toEqual(
        policy === "wait" ? [] : ex,
      );
      const actual = name === "branchDemo" ? "T" : "TTN";
      const scores = [...forecasts].map((direction, i) => direction === actual[i]);
      expect(resolutions.map((r) => (r.prediction.taken ? "T" : "N")).join("")).toBe(forecasts);
      expect(resolutions.map((r) => r.directionCorrect)).toEqual(scores);
      expect(state.stats).toEqual({
        resolved: ex.length,
        scored: scores.length,
        misses: scores.filter((hit) => !hit).length,
        lostCycles,
        fetchWaits,
      });
      if (policy !== "one-bit" && policy !== "two-bit") {
        expect(state.table).toEqual({});
        expect(resolutions.every((r) => r.prediction.counter === null && r.training === null)).toBe(
          true,
        );
      }
      const discarded = records.flatMap((r) => r.flushed.map((f) => f.slot.id));
      expect(discarded).toHaveLength(flushed);

      const fetched = records.flatMap((r) => r.stages.IF ?? []);
      expect(new Set(fetched.map((slot) => slot.id)).size).toBe(fetched.length);
      expect(records.flatMap((r) => r.stages.EX ?? [])).toEqual(
        fetched.filter((slot) => !discarded.includes(slot.id)),
      );
      if (policy === "wait") {
        expect(fetched.every((slot) => slot.prediction === null)).toBe(true);
        return;
      }

      const baseline = run(programs[name]);
      expect(state.registers).toEqual(baseline.state.registers);
      expect(state.retired).toBe(baseline.state.retired);
      expect(records.flatMap((r) => r.stages.WB?.pc ?? [])).toEqual(
        baseline.records.flatMap((r) => r.stages.WB?.pc ?? []),
      );
      expect(records.flatMap((r) => r.write ?? [])).toEqual(
        baseline.records.flatMap((r) => r.write ?? []),
      );
      const penalty = resolutions.reduce((sum, r) => sum + r.lostCycles, 0);
      expect(state.cycle).toBe(state.retired + 4 + penalty);
    },
  );

  it("keeps the predicted target in ID without fetching it twice", () => {
    const { records } = run(branchDemo, 10, "always-taken");
    const prediction = { cycle: 1, taken: true, nextPc: 12 };
    expect(records[0]).toMatchObject({ stages: { IF: { prediction } }, nextPc: 12 });
    expect(records[1]).toMatchObject({
      stages: { IF: { pc: 12, prediction: null }, ID: { prediction } },
      speculation: { IF: "pending" },
    });
    expect(records[2]).toMatchObject({
      fetchStatus: "end",
      nextPc: 16,
      stages: { IF: null, ID: { pc: 12 }, EX: { prediction } },
      speculation: { IF: null, ID: "keep" },
      resolution: { pc: 0, prediction, actual: { taken: true, nextPc: 12 }, redirect: false },
    });
    expect(records[3]?.stages.EX).toEqual(records[1]?.stages.IF);
  });

  it("shows both wrong-path slots at EX resolution and discards them before execution", () => {
    const { records } = run(branchDemo, 10, "always-not-taken");
    expect(records[1]?.speculation.IF).toBe("pending");
    expect(records[2]).toMatchObject({
      stages: { IF: { pc: 8 }, ID: { pc: 4 }, EX: { pc: 0 } },
      speculation: { IF: "flushed", ID: "flushed" },
      resolution: {
        prediction: { cycle: 1, taken: false, nextPc: 4 },
        actual: { taken: true, nextPc: 12 },
        redirect: true,
        lostCycles: 2,
      },
      nextPc: 12,
    });
    expect(records[2]?.flushed).toEqual(
      expect.arrayContaining([
        { stage: "IF", slot: records[2]?.stages.IF },
        { stage: "ID", slot: records[2]?.stages.ID },
      ]),
    );
    expect(records[3]?.stages).toMatchObject({
      IF: { pc: 12 },
      ID: null,
      EX: null,
      MEM: { pc: 0 },
    });
  });

  it("redirects over a younger prediction at the same PC, using the original forecast", () => {
    const { records } = run(countdown, 20, "always-taken");
    expect(records[8]).toMatchObject({
      stages: {
        IF: { pc: 8, prediction: { cycle: 9, nextPc: 4 } },
        ID: { pc: 4 },
        EX: { pc: 8, prediction: { cycle: 7, nextPc: 4 } },
      },
      operands: { rs1: { source: "MEM", value: 0 } },
      resolution: { pc: 8, prediction: { cycle: 7 }, actual: { taken: false, nextPc: 12 } },
      nextPc: 12,
    });
    expect(records[8]?.flushed.map((f) => f.slot)).toEqual(
      expect.arrayContaining([records[8]?.stages.IF, records[8]?.stages.ID]),
    );
    expect(records[9]?.stages.IF?.pc).toBe(12);
  });

  it("overrides speculative End without disrupting older writes", () => {
    const { records } = run(countdown, 20, "always-not-taken");
    for (const cycle of [5, 9]) {
      expect(records[cycle - 1]).toMatchObject({
        fetchStatus: "end",
        nextPc: 4,
        flushed: [{ stage: "ID", slot: { pc: 12 } }],
        resolution: { lostCycles: 2 },
      });
      expect(records[cycle]?.stages.IF?.pc).toBe(4);
    }
    expect(records[4]?.write).toEqual({ rd: 1, value: 3 });
    expect(records[15]?.write).toEqual({ rd: 2, value: 100 });
  });
});

describe("branch recovery boundaries", () => {
  it("keeps work behind a second branch pending when the first prediction succeeds", () => {
    const { records } = run(
      {
        instructions: [
          { op: "BEQ", rs1: 0, rs2: 0, target: 4 },
          { op: "BNE", rs1: 0, rs2: 0, target: 12 },
          { op: "ADDI", rd: 1, rs1: 0, imm: 1 },
          { op: "ADDI", rd: 2, rs1: 1, imm: 1 },
        ],
      },
      15,
      "always-taken",
    );
    expect(records[2]).toMatchObject({
      stages: { IF: { pc: 12 }, ID: { pc: 4 }, EX: { pc: 0 } },
      speculation: { IF: "pending", ID: "keep" },
      nextPc: 16,
    });
    expect(records[3]).toMatchObject({
      speculation: { IF: null, ID: "flushed" },
      nextPc: 8,
    });
    expect(records.at(-1)?.write).toEqual({ rd: 2, value: 2 });
  });

  it("scores a wrong direction without flushing when target equals fall-through", () => {
    const { records, state } = run(
      {
        instructions: [
          { op: "BEQ", rs1: 0, rs2: 0, target: 4 },
          { op: "ADDI", rd: 1, rs1: 0, imm: 1 },
        ],
      },
      10,
      "always-not-taken",
    );
    expect(records[2]).toMatchObject({
      resolution: { directionCorrect: false, redirect: false, lostCycles: 0 },
      speculation: { ID: "keep" },
      flushed: [],
    });
    expect(state).toMatchObject({ retired: 2, cycle: 6 });
  });

  it("hides the cost of a redirect to the exit in the final drain", () => {
    const { records, state } = run(
      {
        initialRegisters: { 1: 2 },
        instructions: [
          { op: "ADDI", rd: 1, rs1: 1, imm: -1 },
          { op: "BNE", rs1: 1, rs2: 0, target: 0 },
        ],
      },
      10,
      "always-taken",
    );
    expect(records[5]).toMatchObject({
      resolution: { redirect: true, lostCycles: 0 },
      nextPc: 8,
    });
    expect(records[5]?.flushed).toHaveLength(2);
    expect(state).toMatchObject({ retired: 4, cycle: 8, done: true });
    expect(state.registers[1]).toBe(0);
  });

  it("can redirect a self-loop with no occupied younger slots after speculative End", () => {
    const { records, reason } = run(
      {
        instructions: [{ op: "BEQ", rs1: 0, rs2: 0, target: 0 }],
      },
      9,
      "always-not-taken",
    );
    expect(reason).toBe("cycle-limit");
    expect(records.filter((r) => r.resolution).map((r) => r.cycle)).toEqual([3, 6, 9]);
    expect(records[2]).toMatchObject({
      fetchStatus: "end",
      nextPc: 0,
      resolution: { redirect: true, lostCycles: 2 },
      flushed: [],
    });
  });
});
