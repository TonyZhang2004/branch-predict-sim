# Branch prediction simulator

This TypeScript engine models a single-issue, in-order CPU with five stages. The current baseline waits for each branch to resolve in execute. Fetch pauses for two cycles while older instructions continue through the pipeline.

## Run the checks

Use Node.js 24 and npm. From the repository root, run `npm ci` and then `npm run check` for strict TypeScript checks and the Vitest suite. Use `npm test` to run just the tests.

## Step through a program

```ts
import { createCpu, step } from "./src/core/cpu";
import { countdown } from "./src/examples/programs";

const initial = createCpu(countdown);
for (let tick = step(initial); tick; tick = step(tick.state)) {
  const { cycle, stages, branch } = tick.record;
  console.log(cycle, stages.EX?.pc, branch);
}
```

Each call to `step` returns the next immutable CPU state and a [cycle record](src/core/state.ts). Stages show the instructions active during that cycle. Registers reflect writes committed by its end. The first fetch occurs in cycle 1, and stepping after the last write-back returns `null`. Reuse `initial` to replay the run.

The [countdown example](src/examples/programs.ts) retires eight instructions in 18 cycles. Its branch takes the loop twice and falls through once. In cycle 5 the branch reads the decrement's result from MEM even as an older value reaches WB.

## Program format

- Supply decoded `ADD`, `SUB`, `ADDI`, `BEQ` and `BNE` instructions and optional initial registers using the [Program type](src/core/instruction.ts).
- Registers are signed 32-bit words with wraparound arithmetic. Register `x0` always reads zero. Immediate values may span a full word in this teaching model.
- Each instruction occupies four bytes. Branch targets are absolute byte addresses. The address immediately after the program is a valid exit.
- A program may loop indefinitely. The [test runner](tests/core/run.ts) demonstrates how to collect a trace with a cycle limit.
