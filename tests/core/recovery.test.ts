import { expect, it } from "vitest";
import { branchDemo } from "../../src/examples/programs";
import { branchDemoTraces } from "../../src/examples/recovery";
import { run } from "./run";

it("compares the same target write at cycles 6 and 8 using the complete engine traces", () => {
  const { taken, notTaken } = branchDemoTraces();
  expect(taken).toEqual(run(branchDemo, 10, "always-taken").records);
  expect(notTaken).toEqual(run(branchDemo, 10, "always-not-taken").records);
  const target = { stages: { WB: { pc: 0x0c } }, write: { rd: 4, value: 1 } };
  expect(taken.at(-1)).toMatchObject({ ...target, cycle: 6 });
  expect(notTaken.at(-1)).toMatchObject({ ...target, cycle: 8 });
});
