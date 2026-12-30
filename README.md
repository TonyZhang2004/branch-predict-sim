# Branch prediction simulator

Step through a five-stage, single-issue CPU in the browser. The current baseline waits for each branch to resolve in execute. Fetch pauses for two cycles while older instructions continue through the pipeline.

## Run the simulator

Use Node.js 24 and npm. Run `npm ci` and then `npm run dev` from the repository root. Open the local URL printed by Vite.

- Choose **Countdown** or **Branch demo**. Use Play, Pause and Step to follow the instructions. At 1× the clock advances once per second.
- With the simulator focused, press Space to play or pause and Right Arrow to advance one cycle. Buttons and the program selector retain their native keyboard behavior.
- Focus an occupied stage to highlight its instruction in the program. Expand **Cycle timeline** to see each visit to a loop address on its own row.
- At cycle 5 of Countdown, the branch reads 2 from MEM as WB commits 3 to x1. The arrow shows which value the comparison uses.

The [playback controller](src/playback/controller.ts) drives the engine and keeps a record of each cycle. The [React views](src/ui/) render these records. Changing animation speed or enabling reduced motion preserves the instruction trace.

Run `npm run build` to produce the static site in `dist/` and `npm run preview` to serve it locally. The bundle includes Source Code Pro and uses relative asset paths.

## Run the checks

Run `npm run check` for strict TypeScript checks and the Vitest suite. Use `npm test` for just the unit tests.

Install the Chromium headless shell once with `npx playwright install chromium --only-shell`. Run `npm run test:browser` to build the app and test it under the `/branch-predict-sim/` subpath on a local preview server.

## Use the engine directly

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

The [countdown example](src/examples/programs.ts) retires eight instructions in 18 cycles. Its branch takes the loop twice and falls through once.

## Program format

- Supply decoded `ADD`, `SUB`, `ADDI`, `BEQ` and `BNE` instructions and optional initial registers using the [Program type](src/core/instruction.ts).
- Registers are signed 32-bit words with wraparound arithmetic. Register `x0` always reads zero. Immediate values may span a full word in this teaching model.
- Each instruction occupies four bytes. Branch targets are absolute byte addresses. The address immediately after the program is a valid exit.
- A program may loop indefinitely. The [test runner](tests/core/run.ts) demonstrates how to collect a trace with a cycle limit.
