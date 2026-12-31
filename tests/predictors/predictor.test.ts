import { describe, expect, it } from "vitest";
import { createTable, lookup, train } from "../../src/predictors/predictor";

describe("fixed policies", () => {
  it.each([
    ["wait", null, null, null],
    ["always-taken", true, true, true],
    ["always-not-taken", false, false, false],
    ["btfnt", true, false, false],
  ] as const)("%s chooses a direction without training", (policy, backward, equal, forward) => {
    const table = createTable();
    const choices = [4, 8, 12].map((target) => lookup(policy, table, 8, target));
    expect(choices).toEqual(
      [backward, equal, forward].map((taken) => (taken === null ? null : { taken, counter: null })),
    );
    const result = train(policy, table, 8, true);
    expect(result.training).toBeNull();
    expect(result.table).toBe(table);
  });
});

describe("adaptive policies", () => {
  it.each([
    // Policy, initial entry, forecast, counter after taken, counter after not taken.
    ["one-bit", 0, false, 1, 0],
    ["one-bit", 1, true, 1, 0],
    ["two-bit", 0, false, 1, 0],
    ["two-bit", 1, false, 2, 0],
    ["two-bit", 2, true, 3, 1],
    ["two-bit", 3, true, 3, 2],
  ] as const)(
    "%s predicts and trains from %i",
    (policy, before, forecast, onTaken, onFallThrough) => {
      const table = Object.freeze({ 8: before });
      expect(lookup(policy, table, 8, 0)).toEqual({ taken: forecast, counter: before });
      for (const taken of [true, false]) {
        const after = taken ? onTaken : onFallThrough;
        const result = train(policy, table, 8, taken);
        expect(result.training).toEqual({ before, after });
        expect(result.table[8]).toBe(after);
        expect(result.table === table).toBe(before === after);
        expect(Object.isFrozen(result.training)).toBe(true);
        expect(Object.isFrozen(result.table)).toBe(true);
      }
    },
  );

  it.each([
    ["one-bit", 0, [false, true, true, false]],
    ["two-bit", 1, [false, true, true, true]],
  ] as const)("%s starts cold and follows T T N T", (policy, initial, expected) => {
    let table = createTable();
    expect(lookup(policy, table, 8, 4)?.counter).toBe(initial);
    const forecasts = [true, true, false, true].map((actual) => {
      const forecast = lookup(policy, table, 8, 4);
      table = train(policy, table, 8, actual).table;
      return forecast?.taken;
    });
    expect(forecasts).toEqual(expected);
  });

  it("preserves snapshots, isolates full PCs and never writes on speculative reads", () => {
    const cold = createTable();
    const first = train("two-bit", cold, 8, true).table;
    const lookupAtFetch = lookup("two-bit", first, 8, 4);
    expect(lookup("two-bit", first, 0x108, 4)?.counter).toBe(1);
    expect(first).toEqual({ 8: 2 });
    const latest = train("two-bit", first, 8, true).table;
    const result = train("two-bit", latest, 8, false);
    expect(lookupAtFetch).toEqual({ taken: true, counter: 2 });
    expect(result.training).toEqual({ before: 3, after: 2 });
    expect(train("two-bit", latest, 0x108, false).table).toEqual({ 8: 3, 0x108: 0 });
    expect(first).toEqual({ 8: 2 });
    expect(latest).toEqual({ 8: 3 });
    expect(cold).toEqual({});
  });
});
