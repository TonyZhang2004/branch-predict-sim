# Branch prediction simulator

Step through a five-stage, single-issue CPU in the browser. See what the processor fetches before a branch resolves, which instructions survive, and how a wrong prediction affects execution time.

## Run the simulator

Use Node.js 24 and npm. Run `npm ci` and then `npm run dev` from the repository root. Open the local URL printed by Vite.

- Choose **Countdown** or **Branch demo**. Use Play, Pause and Step to follow the instructions. At 1× the clock advances once per second.
- Choose a **Prediction** policy. Changing the program or policy clears the trace, learned counters and statistics at cycle 0. **Reset** does the same with the current selections. **Replay** starts a fresh run and advances immediately to cycle 1. All four actions preserve speed.
- With the simulator focused, press Space to play or pause and Right Arrow to advance one cycle. Buttons and selectors retain their native keyboard behavior.
- Focus an occupied stage to highlight its instruction in the program. Expand **Cycle timeline** to see each visit to a loop address on its own row.
- At cycle 5 of Countdown, the branch reads 2 from MEM as WB commits 3 to x1. The arrow shows which value the comparison uses.

The [playback controller](src/playback/controller.ts) drives the engine and keeps a record of each cycle. The [React views](src/ui/) render these records. Changing animation speed or enabling reduced motion preserves the instruction trace.

Run `npm run build` to produce the static site in `dist/` and `npm run preview` to serve it locally. The bundle includes Source Code Pro and uses relative asset paths.

## Choose a predictor

| Policy | Decision at fetch | Branch demo cycles | Countdown cycles | Countdown accuracy |
| --- | --- | ---: | ---: | ---: |
| Wait (default) | Pause fetch until the branch resolves | 8 | 18 | — |
| Always taken | Fetch the target | 6 | 14 | 66.7% |
| Always not taken | Fetch the next sequential instruction | 8 | 16 | 33.3% |
| BTFNT | Backward taken, forward not taken. Predict taken only when the target address is below the branch address. | 8 | 14 | 66.7% |
| One-bit | Remember the last outcome. Start at `0` and predict taken at `1`. | 8 | 16 | 33.3% |
| Two-bit | Start at `01` (weakly not taken). Predict taken at `10` or `11`. | 8 | 16 | 33.3% |

The adaptive predictors keep an independent counter for each branch address. Fetch (IF) reads the counter at the start of the cycle. At the end of execute (EX), the branch trains the current counter once. One-bit stores the actual direction. Two-bit increments on taken and decrements on a fall-through, stopping at `11` or `00`. A flushed branch never trains or scores.

## Watch a loop exit

Choose **Countdown** and **Two-bit**, then expand **Branch history**. The branch at `0x08` jumps back to `0x04` twice before falling through to `0x0C`. Each row appears when the branch resolves.

| IF cycle | Lookup | Forecast | EX cycle | Actual | Training | Cycles lost |
| ---: | --- | --- | ---: | --- | --- | ---: |
| 3 | `01` | Not taken | 5 | Taken | `01 → 10` | 2 |
| 7 | `10` | Taken | 9 | Taken | `10 → 11` | 0 |
| 9 | `10` | Taken | 11 | Not taken | `11 → 10` | 2 |

In cycle 9, IF reads `10` just before EX trains the previous visit to `11`. The last visit therefore uses `10` to predict, then updates `11` when it resolves in cycle 11. The run finishes at cycle 16 with eight instructions retired and one correct forecast out of three.

Repeat with **One-bit**. The forecasts and timing are identical, but the loop exit changes the one-bit counter to `0`. On another visit, One-bit would predict a fall-through and Two-bit would still predict taken.

**Resolved** counts all branches that reach EX. **Misses** counts incorrect directions. **Accuracy** is the fraction of scored forecasts with the correct direction. A dash means there are no scored forecasts yet. **Wait** makes no forecasts and reports blocked fetch cycles separately.

## Follow a redirect

Select **Branch demo**, choose a policy and step to cycle 3. The branch at `0x00` is taken because x1 is 1. The target at `0x0C` increments x4.

| Policy | What happens in cycle 3 | Finish |
| --- | --- | --- |
| Wait | Fetch has waited two cycles for EX. It can fetch the target in cycle 4. | Cycle 8 |
| Always taken | The target is already in decode. **Keep** confirms it can continue. | Cycle 6 |
| Always not taken | **Flushed** marks `0x04` and `0x08`. Fetch restarts at `0x0C` in cycle 4. | Cycle 8 |

BTFNT and both adaptive policies follow the same path as Always not taken on this first forward branch. In all six runs, only x4 changes. **Pending** marks instructions fetched behind an unresolved prediction. A red × in the timeline marks each discarded instruction's final stage. None of these instructions can write a register.

Open **Cycle timeline** during either example. A navy column header marks each prediction's resolution. Follow the green check for work that continues or the blue arrow for the corrected fetch. The **Cycles lost** row shows the delay at each resolution.

After **Branch demo** finishes, open **Recovery trace** to compare Always taken and Always not taken on one time axis. Both traces run independently of playback. The shared branch is omitted so you can see why the same instruction at `0x0C` writes back in cycle 6 or cycle 8.

This model knows branch targets at fetch and resolves branches at the end of execute. A redirect delays the next useful instruction by two cycles even if only one slot was occupied. A redirect to the exit adds no time because only the pipeline drain remains.

## Run the checks

Run `npm run check` for strict TypeScript checks and the Vitest suite. Use `npm test` for just the unit tests.

Install the Chromium headless shell once with `npx playwright install chromium --only-shell`. Run `npm run test:browser` to build the app and test it under the `/branch-predict-sim/` subpath on a local preview server.

## Use the engine directly

```ts
import { createCpu, step } from "./src/core/cpu";
import { countdown } from "./src/examples/programs";

const initial = createCpu(countdown, "two-bit");
for (let tick = step(initial); tick; tick = step(tick.state)) {
  const { cycle, resolution, stats } = tick.record;
  if (resolution) {
    console.log(cycle, resolution.prediction.counter, resolution.training, stats);
  }
}
```

Each call to `step` returns the next immutable CPU state and a [cycle record](src/core/state.ts). Stages show the instructions active during that cycle. Registers reflect writes committed by its end. The first fetch occurs in cycle 1, and stepping after the last write-back returns `null`. Reuse `initial` to replay the run.

The [policy](src/predictors/predictor.ts) defaults to `"wait"`. CPU states and records expose the post-cycle `table` and cumulative [statistics](src/core/statistics.ts). Missing entries use the policy's initial value. For an adaptive branch, `resolution.prediction.counter` holds the original lookup and `resolution.training` holds the values before and after EX, even when they match.

Each predicted branch carries its original forecast in `slot.prediction`. At EX, `resolution` records the direction match and whether the successor address requires a redirect. Those can differ when the target equals fall-through. `speculation` describes younger slots, `flushed` identifies discarded work, and `nextPc` is the following fetch address.

## Program format

- Supply decoded `ADD`, `SUB`, `ADDI`, `BEQ` and `BNE` instructions and optional initial registers using the [Program type](src/core/instruction.ts).
- Registers are signed 32-bit words with wraparound arithmetic. Register `x0` always reads zero. Immediate values may span a full word in this teaching model.
- Each instruction occupies four bytes. Branch targets are absolute byte addresses. The address immediately after the program is a valid exit.
- A program may loop indefinitely. The [test runner](tests/core/run.ts) demonstrates how to collect a trace with a cycle limit.
